import { Injectable, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { withTenantContext, jobs, jobStages, jobScreeningQuestions, jobApprovals, departments, locations } from '@hiravo/db';
import { eq, and, desc, ilike } from 'drizzle-orm';
import crypto from 'node:crypto';
import {
  CreateJobDto,
  UpdateJobDto,
  JobQueryDto,
  JobApprovalActionDto,
} from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

export const DEFAULT_PIPELINE_STAGES = [
  { name: 'Sourced', order: 0, type: 'sourced', isDefault: false },
  { name: 'Applied', order: 1, type: 'applied', isDefault: true },
  { name: 'Screening', order: 2, type: 'screening', isDefault: false },
  { name: 'Interview', order: 3, type: 'interview', isDefault: false },
  { name: 'Offer', order: 4, type: 'offer', isDefault: false },
  { name: 'Hired', order: 5, type: 'hired', isDefault: false },
  { name: 'Rejected', order: 6, type: 'rejected', isDefault: false },
] as const;

@Injectable()
export class JobsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  private slugify(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  async createJob(tenantId: string, userId: string, dto: CreateJobDto) {
    const jobId = crypto.randomUUID();
    const baseSlug = dto.slug || this.slugify(dto.title);

    return await withTenantContext(tenantId, async (tx) => {
      // Check slug uniqueness within tenant
      const existing = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.tenantId, tenantId), eq(jobs.slug, baseSlug)))
        .limit(1);

      const finalSlug = existing.length > 0 ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;

      const [newJob] = await tx
        .insert(jobs)
        .values({
          id: jobId,
          tenantId,
          title: dto.title,
          slug: finalSlug,
          departmentId: dto.departmentId || null,
          locationId: dto.locationId || null,
          employmentType: dto.employmentType || 'full_time',
          remotePolicy: dto.remotePolicy || 'remote',
          experienceLevel: dto.experienceLevel || 'mid',
          salaryCurrency: dto.salaryCurrency || 'USD',
          salaryMin: dto.salaryMin ? String(dto.salaryMin) : null,
          salaryMax: dto.salaryMax ? String(dto.salaryMax) : null,
          salaryIsPublic: dto.salaryIsPublic ?? false,
          descriptionHtml: dto.descriptionHtml,
          requirementsHtml: dto.requirementsHtml || null,
          status: 'draft',
          createdBy: userId,
          customFields: dto.customFields || {},
        })
        .returning();

      // Seed stages (either customized or defaults)
      const stagesToInsert = dto.stages && dto.stages.length > 0
        ? dto.stages.map((s, idx) => ({
            id: crypto.randomUUID(),
            tenantId,
            jobId,
            name: s.name,
            stageOrder: s.stageOrder ?? idx,
            stageType: s.stageType,
            isDefault: s.isDefault ?? idx === 1,
          }))
        : DEFAULT_PIPELINE_STAGES.map((s) => ({
            id: crypto.randomUUID(),
            tenantId,
            jobId,
            name: s.name,
            stageOrder: s.order,
            stageType: s.type,
            isDefault: s.isDefault,
          }));

      for (const stage of stagesToInsert) {
        await tx.insert(jobStages).values(stage);
      }

      // Insert screening questions if provided
      if (dto.screeningQuestions && dto.screeningQuestions.length > 0) {
        for (const [idx, q] of dto.screeningQuestions.entries()) {
          await tx.insert(jobScreeningQuestions).values({
            id: crypto.randomUUID(),
            tenantId,
            jobId,
            questionText: q.questionText,
            questionType: q.questionType,
            options: q.options,
            isRequired: q.isRequired ?? false,
            displayOrder: q.displayOrder ?? idx,
            idealAnswer: q.idealAnswer,
          });
        }
      }

      // Outbox event: job.created
      await this.outboxService.emitEvent({
        tenantId,
        eventName: 'job.created',
        aggregateType: 'job',
        aggregateId: jobId,
        payload: { jobId, title: newJob.title, slug: finalSlug, createdBy: userId },
      }, tx);

      // Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'job.created',
        entityType: 'job',
        entityId: jobId,
        diff: { after: newJob },
      });

      return newJob;
    });
  }

  async getJobs(tenantId: string, query: JobQueryDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const conditions = [eq(jobs.tenantId, tenantId)];

      if (query.status) {
        conditions.push(eq(jobs.status, query.status));
      }
      if (query.departmentId) {
        conditions.push(eq(jobs.departmentId, query.departmentId));
      }
      if (query.locationId) {
        conditions.push(eq(jobs.locationId, query.locationId));
      }
      if (query.employmentType) {
        conditions.push(eq(jobs.employmentType, query.employmentType));
      }
      if (query.remotePolicy) {
        conditions.push(eq(jobs.remotePolicy, query.remotePolicy));
      }
      if (query.search) {
        conditions.push(ilike(jobs.title, `%${query.search}%`));
      }

      const limit = query.limit || 20;
      const records = await tx
        .select()
        .from(jobs)
        .where(and(...conditions))
        .orderBy(desc(jobs.createdAt))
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

  async getJobById(tenantId: string, id: string) {
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new NotFoundException(`Job ${id} not found`);
    }

    return await withTenantContext(tenantId, async (tx) => {
      const jobRecords = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
        .limit(1);

      if (jobRecords.length === 0) {
        throw new NotFoundException(`Job ${id} not found`);
      }

      const job = jobRecords[0];

      // Fetch department and location if assigned
      let department = null;
      if (job.departmentId) {
        const [d] = await tx
          .select()
          .from(departments)
          .where(and(eq(departments.id, job.departmentId), eq(departments.tenantId, tenantId)));
        department = d || null;
      }

      let location = null;
      if (job.locationId) {
        const [l] = await tx
          .select()
          .from(locations)
          .where(and(eq(locations.id, job.locationId), eq(locations.tenantId, tenantId)));
        location = l || null;
      }

      // Stages ordered
      const stages = await tx
        .select()
        .from(jobStages)
        .where(and(eq(jobStages.jobId, id), eq(jobStages.tenantId, tenantId)))
        .orderBy(jobStages.stageOrder);

      // Questions ordered
      const screeningQuestions = await tx
        .select()
        .from(jobScreeningQuestions)
        .where(and(eq(jobScreeningQuestions.jobId, id), eq(jobScreeningQuestions.tenantId, tenantId)))
        .orderBy(jobScreeningQuestions.displayOrder);

      return {
        ...job,
        department,
        location,
        stages,
        screeningQuestions,
      };
    });
  }

  async updateJob(tenantId: string, userId: string, id: string, dto: UpdateJobDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const existing = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
        .limit(1);

      if (existing.length === 0) {
        throw new NotFoundException(`Job ${id} not found`);
      }

      const current = existing[0];
      const updateData: any = {
        updatedAt: new Date(),
        version: current.version + 1,
      };

      if (dto.title) updateData.title = dto.title;
      if (dto.departmentId !== undefined) updateData.departmentId = dto.departmentId;
      if (dto.locationId !== undefined) updateData.locationId = dto.locationId;
      if (dto.employmentType) updateData.employmentType = dto.employmentType;
      if (dto.remotePolicy) updateData.remotePolicy = dto.remotePolicy;
      if (dto.experienceLevel) updateData.experienceLevel = dto.experienceLevel;
      if (dto.salaryCurrency) updateData.salaryCurrency = dto.salaryCurrency;
      if (dto.salaryMin !== undefined) updateData.salaryMin = dto.salaryMin ? String(dto.salaryMin) : null;
      if (dto.salaryMax !== undefined) updateData.salaryMax = dto.salaryMax ? String(dto.salaryMax) : null;
      if (dto.salaryIsPublic !== undefined) updateData.salaryIsPublic = dto.salaryIsPublic;
      if (dto.descriptionHtml) updateData.descriptionHtml = dto.descriptionHtml;
      if (dto.requirementsHtml !== undefined) updateData.requirementsHtml = dto.requirementsHtml;
      if (dto.customFields) updateData.customFields = dto.customFields;

      // Status transitions
      if (dto.status && dto.status !== current.status) {
        updateData.status = dto.status;
        if (dto.status === 'published' && !current.publishedAt) {
          updateData.publishedAt = new Date();
        } else if (dto.status === 'closed') {
          updateData.closedAt = new Date();
        }
      }

      const [updated] = await tx
        .update(jobs)
        .set(updateData)
        .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
        .returning();

      // Outbox event
      await this.outboxService.emitEvent({
        tenantId,
        eventName: dto.status === 'published' ? 'job.published' : 'job.updated',
        aggregateType: 'job',
        aggregateId: id,
        payload: { jobId: id, status: updated.status, updatedBy: userId },
      }, tx);

      // Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: dto.status === 'published' ? 'job.published' : 'job.updated',
        entityType: 'job',
        entityId: id,
        diff: { before: current, after: updated },
      });

      return updated;
    });
  }

  async cloneJob(tenantId: string, userId: string, id: string) {
    const existing = await this.getJobById(tenantId, id);

    const clonedTitle = `${existing.title} (Copy)`;
    const clonedSlug = `${this.slugify(clonedTitle)}-${crypto.randomBytes(2).toString('hex')}`;

    return await this.createJob(tenantId, userId, {
      title: clonedTitle,
      slug: clonedSlug,
      departmentId: existing.departmentId,
      locationId: existing.locationId,
      employmentType: existing.employmentType as any,
      remotePolicy: existing.remotePolicy as any,
      experienceLevel: existing.experienceLevel as any,
      salaryCurrency: existing.salaryCurrency,
      salaryMin: existing.salaryMin ? Number(existing.salaryMin) : undefined,
      salaryMax: existing.salaryMax ? Number(existing.salaryMax) : undefined,
      salaryIsPublic: existing.salaryIsPublic,
      descriptionHtml: existing.descriptionHtml,
      requirementsHtml: existing.requirementsHtml,
      customFields: existing.customFields as any,
      stages: existing.stages.map((s) => ({
        name: s.name,
        stageOrder: s.stageOrder,
        stageType: s.stageType as any,
        isDefault: s.isDefault,
      })),
      screeningQuestions: existing.screeningQuestions.map((q) => ({
        questionText: q.questionText,
        questionType: q.questionType as any,
        options: q.options as string[] | undefined,
        isRequired: q.isRequired,
        displayOrder: q.displayOrder,
      })),
    });
  }

  async submitForApproval(tenantId: string, userId: string, id: string, approverUserIds: string[]) {
    if (!approverUserIds || approverUserIds.length === 0) {
      throw new BadRequestException('At least one approver user ID is required');
    }

    return await withTenantContext(tenantId, async (tx) => {
      const [job] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
        .limit(1);

      if (!job) {
        throw new NotFoundException(`Job ${id} not found`);
      }

      // Insert approvals
      for (const [idx, approverId] of approverUserIds.entries()) {
        await tx.insert(jobApprovals).values({
          id: crypto.randomUUID(),
          tenantId,
          jobId: id,
          approverUserId: approverId,
          status: 'pending',
          stepOrder: idx + 1,
        });
      }

      const [updated] = await tx
        .update(jobs)
        .set({ status: 'pending_approval', updatedAt: new Date() })
        .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
        .returning();

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'job.approval_requested',
        entityType: 'job',
        entityId: id,
        diff: { approverUserIds },
      });

      return updated;
    });
  }

  async decideApproval(tenantId: string, approverUserId: string, id: string, dto: JobApprovalActionDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const [approval] = await tx
        .select()
        .from(jobApprovals)
        .where(
          and(
            eq(jobApprovals.tenantId, tenantId),
            eq(jobApprovals.jobId, id),
            eq(jobApprovals.approverUserId, approverUserId),
            eq(jobApprovals.status, 'pending')
          )
        )
        .limit(1);

      if (!approval) {
        throw new NotFoundException('Pending approval task not found for this user and job');
      }

      await tx
        .update(jobApprovals)
        .set({
          status: dto.status,
          comments: dto.comments || null,
          decidedAt: new Date(),
        })
        .where(eq(jobApprovals.id, approval.id));

      if (dto.status === 'rejected') {
        const [rejectedJob] = await tx
          .update(jobs)
          .set({ status: 'draft', updatedAt: new Date() })
          .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
          .returning();

        return { status: 'rejected', job: rejectedJob };
      }

      // Check if any other pending approvals remain
      const remaining = await tx
        .select({ id: jobApprovals.id })
        .from(jobApprovals)
        .where(
          and(
            eq(jobApprovals.tenantId, tenantId),
            eq(jobApprovals.jobId, id),
            eq(jobApprovals.status, 'pending')
          )
        );

      let finalJob;
      if (remaining.length === 0) {
        // All approved -> transition to published
        [finalJob] = await tx
          .update(jobs)
          .set({ status: 'published', publishedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(jobs.id, id), eq(jobs.tenantId, tenantId)))
          .returning();
      }

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: approverUserId,
        action: `job.approval_${dto.status}`,
        entityType: 'job',
        entityId: id,
        diff: { decision: dto.status, comments: dto.comments },
      });

      return { status: dto.status, job: finalJob };
    });
  }
}
