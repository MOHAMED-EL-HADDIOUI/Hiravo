import { Injectable, NotFoundException, BadRequestException, ConflictException, Inject } from '@nestjs/common';
import {
  withTenantContext,
  jobs,
  jobStages,
  applications,
  candidates,
  attachments,
  users,
  candidateActivity,
} from '@hiravo/db';
import { eq, and, asc, desc, inArray } from 'drizzle-orm';
import crypto from 'node:crypto';
import { TransitionStageDto } from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class PipelineService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Retrieves full Kanban board pipeline for a job:
   * ordered stages, candidate cards, recruiter assignments, resume indicators, and stage counts.
   */
  async getJobPipeline(tenantId: string, jobId: string) {
    if (!jobId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId)) {
      throw new NotFoundException(`Job ${jobId} not found`);
    }

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch Job
      const [job] = await tx
        .select({
          id: jobs.id,
          title: jobs.title,
          slug: jobs.slug,
          status: jobs.status,
          departmentId: jobs.departmentId,
          locationId: jobs.locationId,
        })
        .from(jobs)
        .where(and(eq(jobs.id, jobId), eq(jobs.tenantId, tenantId)))
        .limit(1);

      if (!job) {
        throw new NotFoundException(`Job ${jobId} not found`);
      }

      // 2. Fetch Job Stages ordered by stageOrder ASC
      const stages = await tx
        .select()
        .from(jobStages)
        .where(and(eq(jobStages.jobId, jobId), eq(jobStages.tenantId, tenantId)))
        .orderBy(asc(jobStages.stageOrder));

      // 3. Fetch all active applications for this job
      const apps = await tx
        .select({
          applicationId: applications.id,
          candidateId: applications.candidateId,
          currentStageId: applications.currentStageId,
          status: applications.status,
          appliedAt: applications.appliedAt,
          rating: applications.rating,
          version: applications.version,
          assignedRecruiterId: applications.assignedRecruiterId,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          candidatePhone: candidates.phone,
          candidateLocation: candidates.location,
          candidateTags: candidates.tags,
          recruiterId: users.id,
          recruiterFullName: users.fullName,
          recruiterEmail: users.email,
        })
        .from(applications)
        .innerJoin(candidates, and(eq(candidates.id, applications.candidateId), eq(candidates.tenantId, tenantId)))
        .leftJoin(users, eq(users.id, applications.assignedRecruiterId))
        .where(
          and(
            eq(applications.jobId, jobId),
            eq(applications.tenantId, tenantId),
            eq(applications.isArchived, false),
            eq(candidates.isMerged, false)
          )
        )
        .orderBy(desc(applications.appliedAt));

      // 4. Check resume attachments for these applications
      const appIds = apps.map((a) => a.applicationId);
      const resumeMap = new Map<string, { attachmentId: string; fileName: string }>();

      if (appIds.length > 0) {
        const resumeAttachments = await tx
          .select({
            id: attachments.id,
            entityId: attachments.entityId,
            fileName: attachments.fileName,
          })
          .from(attachments)
          .where(
            and(
              eq(attachments.tenantId, tenantId),
              inArray(attachments.entityId, appIds),
              eq(attachments.mimeType, 'application/pdf')
            )
          );

        for (const att of resumeAttachments) {
          resumeMap.set(att.entityId, { attachmentId: att.id, fileName: att.fileName });
        }
      }

      // 5. Group candidate cards into stages
      const stagesWithCards = stages.map((stage) => {
        const stageApps = apps
          .filter((a) => a.currentStageId === stage.id)
          .map((a) => {
            const resumeInfo = resumeMap.get(a.applicationId);
            return {
              applicationId: a.applicationId,
              candidateId: a.candidateId,
              candidateName: `${a.candidateFirstName} ${a.candidateLastName}`,
              email: a.candidateEmail,
              phone: a.candidatePhone,
              location: a.candidateLocation,
              appliedAt: a.appliedAt,
              rating: a.rating,
              status: a.status,
              version: a.version,
              tags: a.candidateTags,
              assignedRecruiter: a.recruiterId
                ? {
                    id: a.recruiterId,
                    fullName: a.recruiterFullName,
                    email: a.recruiterEmail,
                  }
                : null,
              hasResume: !!resumeInfo,
              resumeAttachmentId: resumeInfo?.attachmentId || null,
              resumeFileName: resumeInfo?.fileName || null,
            };
          });

        return {
          id: stage.id,
          name: stage.name,
          stageType: stage.stageType,
          stageOrder: stage.stageOrder,
          isDefault: stage.isDefault,
          candidateCount: stageApps.length,
          candidates: stageApps,
        };
      });

      return {
        job,
        totalCandidates: apps.length,
        stages: stagesWithCards,
      };
    });
  }

  /**
   * Transitions an application stage with optimistic concurrency control,
   * stage validation, timeline activity logging, audit logging, and outbox event.
   */
  async transitionStage(
    tenantId: string,
    userId: string,
    applicationId: string,
    dto: TransitionStageDto
  ) {
    if (!applicationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(applicationId)) {
      throw new NotFoundException(`Application ${applicationId} not found`);
    }

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch Application
      const [app] = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)))
        .limit(1);

      if (!app) {
        throw new NotFoundException(`Application ${applicationId} not found`);
      }

      // 2. Optimistic Concurrency Control (OCC)
      if (dto.expectedVersion !== undefined && app.version !== dto.expectedVersion) {
        throw new ConflictException(
          `Conflict: Application has been modified by another user (expected version ${dto.expectedVersion}, actual version ${app.version}). Please refresh.`
        );
      }

      // 3. Verify destination stage exists and belongs to the job
      const [destStage] = await tx
        .select()
        .from(jobStages)
        .where(
          and(
            eq(jobStages.id, dto.stageId),
            eq(jobStages.jobId, app.jobId),
            eq(jobStages.tenantId, tenantId)
          )
        )
        .limit(1);

      if (!destStage) {
        throw new BadRequestException(`Target stage ${dto.stageId} does not belong to this job`);
      }

      // 4. Compute status update based on stageType
      const updateData: any = {
        currentStageId: dto.stageId,
        version: app.version + 1,
        updatedAt: new Date(),
      };

      if (destStage.stageType === 'rejected') {
        updateData.status = 'rejected';
        updateData.rejectionReason = dto.rejectionReason || null;
        updateData.rejectionNote = dto.rejectionNote || null;
      } else if (destStage.stageType === 'hired') {
        updateData.status = 'hired';
      } else if (app.status === 'rejected' && destStage.stageType !== 'rejected') {
        // Re-activating from rejected back to active pipeline stage
        updateData.status = 'active';
      }

      // 5. Update Application
      const [updatedApp] = await tx
        .update(applications)
        .set(updateData)
        .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)))
        .returning();

      // 6. Record in Candidate Activity Timeline
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: app.candidateId,
        applicationId: app.id,
        actorId: userId,
        actorType: 'user',
        action: 'stage_changed',
        metadata: {
          previousStageId: app.currentStageId,
          newStageId: dto.stageId,
          stageName: destStage.name,
          stageType: destStage.stageType,
          rejectionReason: dto.rejectionReason || null,
        },
        createdAt: new Date(),
      });

      // 7. Transactional Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'candidate.stage_changed',
          aggregateType: 'application',
          aggregateId: applicationId,
          payload: {
            applicationId,
            candidateId: app.candidateId,
            jobId: app.jobId,
            previousStageId: app.currentStageId,
            newStageId: dto.stageId,
            stageName: destStage.name,
            stageType: destStage.stageType,
            movedBy: userId,
            version: updatedApp.version,
          },
        },
        tx
      );

      // 8. Immutable Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'application.stage_transitioned',
        entityType: 'application',
        entityId: applicationId,
        diff: {
          fromStageId: app.currentStageId,
          toStageId: dto.stageId,
          status: updatedApp.status,
          version: updatedApp.version,
        },
      });

      return updatedApp;
    });
  }
}
