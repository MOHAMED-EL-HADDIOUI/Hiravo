import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  candidates,
  applications,
  jobStages,
  jobs,
  gdprConsents,
  attachments,
  candidateNotes,
  candidateActivity,
  users,
} from '@hiravo/db';
import { eq, and, desc, ilike, sql, inArray } from 'drizzle-orm';
import crypto from 'node:crypto';
import {
  CreateCandidateDto,
  UpdateCandidateDto,
  CandidateQueryDto,
  TransitionStageDto,
  CreateCandidateNoteDto,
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
      const conditions = [
        eq(candidates.tenantId, tenantId),
        eq(candidates.isMerged, false),
      ];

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

      // 1. Fetch applications
      const candidateApps = await tx
        .select({
          id: applications.id,
          jobId: applications.jobId,
          jobTitle: jobs.title,
          currentStageId: applications.currentStageId,
          stageName: jobStages.name,
          stageType: jobStages.stageType,
          status: applications.status,
          appliedAt: applications.appliedAt,
          rating: applications.rating,
          assignedRecruiterId: applications.assignedRecruiterId,
          version: applications.version,
        })
        .from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(jobStages, eq(jobStages.id, applications.currentStageId))
        .where(and(eq(applications.candidateId, id), eq(applications.tenantId, tenantId)))
        .orderBy(desc(applications.appliedAt));

      // 2. Fetch Notes with Author details
      const notes = await tx
        .select({
          id: candidateNotes.id,
          candidateId: candidateNotes.candidateId,
          authorUserId: candidateNotes.authorUserId,
          authorName: users.fullName,
          authorEmail: users.email,
          content: candidateNotes.content,
          isPrivate: candidateNotes.isPrivate,
          mentions: candidateNotes.mentions,
          createdAt: candidateNotes.createdAt,
          updatedAt: candidateNotes.updatedAt,
        })
        .from(candidateNotes)
        .leftJoin(users, eq(users.id, candidateNotes.authorUserId))
        .where(and(eq(candidateNotes.candidateId, id), eq(candidateNotes.tenantId, tenantId)))
        .orderBy(desc(candidateNotes.createdAt));

      // 3. Fetch Activity Timeline
      const activity = await tx
        .select({
          id: candidateActivity.id,
          action: candidateActivity.action,
          actorId: candidateActivity.actorId,
          actorName: users.fullName,
          actorType: candidateActivity.actorType,
          metadata: candidateActivity.metadata,
          createdAt: candidateActivity.createdAt,
        })
        .from(candidateActivity)
        .leftJoin(users, eq(users.id, candidateActivity.actorId))
        .where(and(eq(candidateActivity.candidateId, id), eq(candidateActivity.tenantId, tenantId)))
        .orderBy(desc(candidateActivity.createdAt))
        .limit(50);

      // 4. Fetch Attachments (Candidate level and Application level)
      const appIds = candidateApps.map((a) => a.id);
      const attachmentConditions = [
        and(eq(attachments.entityType, 'candidate'), eq(attachments.entityId, id)),
      ];
      if (appIds.length > 0) {
        attachmentConditions.push(
          and(eq(attachments.entityType, 'application'), inArray(attachments.entityId, appIds))
        );
      }

      const candidateAttachments = await tx
        .select()
        .from(attachments)
        .where(and(eq(attachments.tenantId, tenantId), sql`(${sql.join(attachmentConditions, sql` OR `)})`))
        .orderBy(desc(attachments.createdAt));

      // 5. Fetch GDPR consents
      const consents = await tx
        .select()
        .from(gdprConsents)
        .where(and(eq(gdprConsents.candidateId, id), eq(gdprConsents.tenantId, tenantId)))
        .orderBy(desc(gdprConsents.consentedAt));

      return {
        ...candidate,
        applications: candidateApps,
        notes,
        activity,
        attachments: candidateAttachments,
        gdprConsents: consents,
      };
    });
  }

  async createCandidate(tenantId: string, userId: string, dto: CreateCandidateDto) {
    return await withTenantContext(tenantId, async (tx) => {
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
          skills: dto.skills || [],
          employmentHistory: (dto.employmentHistory as any[]) || [],
          education: (dto.education as any[]) || [],
        })
        .returning();

      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId,
        actorId: userId,
        actorType: 'user',
        action: 'candidate_created',
        metadata: { source: dto.source || 'manual' },
      });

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
      if (dto.skills) updateData.skills = dto.skills;
      if (dto.employmentHistory) updateData.employmentHistory = dto.employmentHistory;
      if (dto.education) updateData.education = dto.education;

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

      const [candidate] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, application.candidateId), eq(candidates.tenantId, tenantId)));

      const [job] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, application.jobId), eq(jobs.tenantId, tenantId)));

      const [stage] = await tx
        .select()
        .from(jobStages)
        .where(and(eq(jobStages.id, application.currentStageId), eq(jobStages.tenantId, tenantId)));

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

      if (dto.expectedVersion !== undefined && app.version !== dto.expectedVersion) {
        throw new ConflictException(
          `Conflict: Application stage has been modified by another user (expected version ${dto.expectedVersion}, actual ${app.version}).`
        );
      }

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
        version: app.version + 1,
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

      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: app.candidateId,
        applicationId,
        actorId: userId,
        actorType: 'user',
        action: 'stage_changed',
        metadata: {
          previousStageId: app.currentStageId,
          newStageId: dto.stageId,
          stageName: stage.name,
        },
      });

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
            stageType: stage.stageType,
            movedBy: userId,
            version: updated.version,
          },
        },
        tx
      );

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

  /**
   * Adds a candidate note with @mentions and records timeline activity.
   */
  async createCandidateNote(
    tenantId: string,
    userId: string,
    candidateId: string,
    dto: CreateCandidateNoteDto
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      const [cand] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, candidateId), eq(candidates.tenantId, tenantId)))
        .limit(1);

      if (!cand) {
        throw new NotFoundException(`Candidate ${candidateId} not found`);
      }

      const noteId = crypto.randomUUID();
      const [note] = await tx
        .insert(candidateNotes)
        .values({
          id: noteId,
          tenantId,
          candidateId,
          authorUserId: userId,
          content: dto.content,
          isPrivate: dto.isPrivate ?? false,
          mentions: dto.mentions || [],
        })
        .returning();

      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId,
        actorId: userId,
        actorType: 'user',
        action: 'note_added',
        metadata: {
          noteId,
          isPrivate: note.isPrivate,
          mentionsCount: (dto.mentions || []).length,
        },
      });

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'candidate_note.created',
        entityType: 'candidate_note',
        entityId: noteId,
        diff: { candidateId, isPrivate: note.isPrivate },
      });

      return note;
    });
  }

  /**
   * Deletes a candidate note (author only, or admin).
   */
  async deleteCandidateNote(
    tenantId: string,
    userId: string,
    candidateId: string,
    noteId: string
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      const [note] = await tx
        .select()
        .from(candidateNotes)
        .where(
          and(
            eq(candidateNotes.id, noteId),
            eq(candidateNotes.candidateId, candidateId),
            eq(candidateNotes.tenantId, tenantId)
          )
        )
        .limit(1);

      if (!note) {
        throw new NotFoundException(`Note ${noteId} not found`);
      }

      if (note.authorUserId !== userId) {
        throw new ForbiddenException('Only the author or an administrator can delete this note');
      }

      await tx
        .delete(candidateNotes)
        .where(and(eq(candidateNotes.id, noteId), eq(candidateNotes.tenantId, tenantId)));

      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId,
        actorId: userId,
        actorType: 'user',
        action: 'note_deleted',
        metadata: { noteId },
      });

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'candidate_note.deleted',
        entityType: 'candidate_note',
        entityId: noteId,
      });

      return { success: true };
    });
  }

  /**
   * Retrieves timeline activity events for a candidate.
   */
  async getCandidateActivity(tenantId: string, candidateId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select({
          id: candidateActivity.id,
          action: candidateActivity.action,
          actorId: candidateActivity.actorId,
          actorName: users.fullName,
          actorType: candidateActivity.actorType,
          metadata: candidateActivity.metadata,
          createdAt: candidateActivity.createdAt,
        })
        .from(candidateActivity)
        .leftJoin(users, eq(users.id, candidateActivity.actorId))
        .where(and(eq(candidateActivity.candidateId, candidateId), eq(candidateActivity.tenantId, tenantId)))
        .orderBy(desc(candidateActivity.createdAt))
        .limit(50);
    });
  }
}
