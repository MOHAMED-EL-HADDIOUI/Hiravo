import { Injectable, NotFoundException, ConflictException, BadRequestException, Inject } from '@nestjs/common';
import { withTenantContext, candidates, applications, jobStages, jobs, gdprConsents, attachments } from '@hiravo/db';
import { eq, and, desc, ilike, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import {
  CreateCandidateDto,
  UpdateCandidateDto,
  CandidateQueryDto,
  TransitionStageDto,
} from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class CandidatesService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  async getCandidates(tenantId: string, query: CandidateQueryDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const conditions = [eq(candidates.tenantId, tenantId)];

      if (query.source) {
        conditions.push(eq(candidates.source, query.source));
      }
      if (query.search) {
        conditions.push(
          sql`(${ilike(candidates.firstName, `%${query.search}%`)} OR ${ilike(candidates.lastName, `%${query.search}%`)} OR ${ilike(candidates.email, `%${query.search}%`)})`
        );
      }

      const limit = query.limit || 20;
      const records = await tx
        .select()
        .from(candidates)
        .where(and(...conditions))
        .orderBy(desc(candidates.createdAt))
        .limit(limit + 1);

      const hasMore = records.length > limit;
      const items = hasMore ? records.slice(0, limit) : records;
      const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

      return {
        items,
        pagination: {
          hasMore,
          nextCursor,
        },
      };
    });
  }

  async getCandidateById(tenantId: string, id: string) {
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new NotFoundException(`Candidate ${id} not found`);
    }

    return await withTenantContext(tenantId, async (tx) => {
      const candidateRecords = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, id), eq(candidates.tenantId, tenantId)))
        .limit(1);

      if (candidateRecords.length === 0) {
        throw new NotFoundException(`Candidate ${id} not found`);
      }

      const candidate = candidateRecords[0];

      // Fetch all applications submitted by candidate in this tenant
      const candidateApps = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.candidateId, id), eq(applications.tenantId, tenantId)))
        .orderBy(desc(applications.appliedAt));

      // Fetch GDPR consents
      const consents = await tx
        .select()
        .from(gdprConsents)
        .where(and(eq(gdprConsents.candidateId, id), eq(gdprConsents.tenantId, tenantId)))
        .orderBy(desc(gdprConsents.consentedAt));

      return {
        ...candidate,
        applications: candidateApps,
        gdprConsents: consents,
      };
    });
  }

  async createCandidate(tenantId: string, userId: string, dto: CreateCandidateDto) {
    return await withTenantContext(tenantId, async (tx) => {
      // Check duplicate by email within tenant
      const existing = await tx
        .select({ id: candidates.id })
        .from(candidates)
        .where(and(eq(candidates.tenantId, tenantId), eq(candidates.email, dto.email)))
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException(`Candidate with email ${dto.email} already exists in this tenant`);
      }

      const candidateId = crypto.randomUUID();
      const [newCandidate] = await tx
        .insert(candidates)
        .values({
          id: candidateId,
          tenantId,
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          phone: dto.phone || null,
          location: dto.location || null,
          linkedinUrl: dto.linkedinUrl || null,
          githubUrl: dto.githubUrl || null,
          portfolioUrl: dto.portfolioUrl || null,
          tags: dto.tags || [],
          source: dto.source || 'careers_portal',
          referrerName: dto.referrerName || null,
        })
        .returning();

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'candidate.created',
        entityType: 'candidate',
        entityId: candidateId,
        diff: { after: newCandidate },
      });

      return newCandidate;
    });
  }

  async updateCandidate(tenantId: string, userId: string, id: string, dto: UpdateCandidateDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const existing = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, id), eq(candidates.tenantId, tenantId)))
        .limit(1);

      if (existing.length === 0) {
        throw new NotFoundException(`Candidate ${id} not found`);
      }

      const current = existing[0];
      const updateData: any = { updatedAt: new Date() };

      if (dto.firstName) updateData.firstName = dto.firstName;
      if (dto.lastName) updateData.lastName = dto.lastName;
      if (dto.phone !== undefined) updateData.phone = dto.phone;
      if (dto.location !== undefined) updateData.location = dto.location;
      if (dto.linkedinUrl !== undefined) updateData.linkedinUrl = dto.linkedinUrl;
      if (dto.githubUrl !== undefined) updateData.githubUrl = dto.githubUrl;
      if (dto.portfolioUrl !== undefined) updateData.portfolioUrl = dto.portfolioUrl;
      if (dto.tags) updateData.tags = dto.tags;

      const [updated] = await tx
        .update(candidates)
        .set(updateData)
        .where(and(eq(candidates.id, id), eq(candidates.tenantId, tenantId)))
        .returning();

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'candidate.updated',
        entityType: 'candidate',
        entityId: id,
        diff: { before: current, after: updated },
      });

      return updated;
    });
  }

  async getApplicationById(tenantId: string, applicationId: string) {
    if (!applicationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(applicationId)) {
      throw new NotFoundException(`Application ${applicationId} not found`);
    }

    return await withTenantContext(tenantId, async (tx) => {
      const appRecords = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)))
        .limit(1);

      if (appRecords.length === 0) {
        throw new NotFoundException(`Application ${applicationId} not found`);
      }

      const application = appRecords[0];

      // Fetch candidate
      const [candidate] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, application.candidateId), eq(candidates.tenantId, tenantId)));

      // Fetch job
      const [job] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, application.jobId), eq(jobs.tenantId, tenantId)));

      // Fetch current stage
      const [stage] = await tx
        .select()
        .from(jobStages)
        .where(and(eq(jobStages.id, application.currentStageId), eq(jobStages.tenantId, tenantId)));

      // Fetch attachments
      const appAttachments = await tx
        .select()
        .from(attachments)
        .where(and(eq(attachments.entityId, applicationId), eq(attachments.tenantId, tenantId)));

      return {
        ...application,
        candidate,
        job,
        currentStage: stage,
        attachments: appAttachments,
      };
    });
  }

  async transitionApplicationStage(tenantId: string, userId: string, applicationId: string, dto: TransitionStageDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const [app] = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)))
        .limit(1);

      if (!app) {
        throw new NotFoundException(`Application ${applicationId} not found`);
      }

      // Verify stage exists
      const [stage] = await tx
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

      if (!stage) {
        throw new BadRequestException(`Target stage ${dto.stageId} does not belong to this job`);
      }

      const updateData: any = {
        currentStageId: dto.stageId,
        updatedAt: new Date(),
      };

      if (stage.stageType === 'rejected') {
        updateData.status = 'rejected';
        updateData.rejectionReason = dto.rejectionReason || null;
        updateData.rejectionNote = dto.rejectionNote || null;
      } else if (stage.stageType === 'hired') {
        updateData.status = 'hired';
      }

      const [updated] = await tx
        .update(applications)
        .set(updateData)
        .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)))
        .returning();

      // Transactional outbox event
      await this.outboxService.emitEvent({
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
          stageType: stage.stageType,
          movedBy: userId,
        },
      }, tx);

      // Audit log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'application.stage_transitioned',
        entityType: 'application',
        entityId: applicationId,
        diff: { fromStageId: app.currentStageId, toStageId: dto.stageId, status: updated.status },
      });

      return updated;
    });
  }
}
