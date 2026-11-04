import { Injectable, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import {
  withTenantContext,
  tenants,
  tenantDomains,
  jobs,
  jobStages,
  jobScreeningQuestions,
  departments,
  locations,
  candidates,
  applications,
  attachments,
  gdprConsents,
} from '@hiravo/db';
import { eq, and, desc, ilike } from 'drizzle-orm';
import crypto from 'node:crypto';
import {
  PublicJobQueryDto,
  PublicApplicationSubmitDto,
} from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class PublicCareersService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Resolves tenant metadata from slug or custom domain.
   */
  async resolveTenant(slugOrDomain: string) {
    // 1. Try slug match first
    const bySlug = await withTenantContext(null, async (tx) => {
      return await tx
        .select()
        .from(tenants)
        .where(eq(tenants.slug, slugOrDomain))
        .limit(1);
    }, { isSuperAdmin: true });

    if (bySlug.length > 0) {
      const t = bySlug[0];
      return {
        id: t.id,
        slug: t.slug,
        name: t.name,
        logoUrl: t.logoUrl,
        settings: t.settings,
      };
    }

    // 2. Try custom domain match
    const byDomain = await withTenantContext(null, async (tx) => {
      return await tx
        .select({
          id: tenants.id,
          slug: tenants.slug,
          name: tenants.name,
          logoUrl: tenants.logoUrl,
          settings: tenants.settings,
        })
        .from(tenantDomains)
        .innerJoin(tenants, eq(tenantDomains.tenantId, tenants.id))
        .where(eq(tenantDomains.domain, slugOrDomain))
        .limit(1);
    }, { isSuperAdmin: true });

    if (byDomain.length > 0) {
      return byDomain[0];
    }

    throw new NotFoundException(`Careers portal for '${slugOrDomain}' not found`);
  }

  /**
   * Lists published jobs for a public careers portal with filters.
   */
  async getPublicJobs(slugOrDomain: string, query: PublicJobQueryDto) {
    const tenant = await this.resolveTenant(slugOrDomain);

    return await withTenantContext(tenant.id, async (tx) => {
      const conditions = [
        eq(jobs.tenantId, tenant.id),
        eq(jobs.status, 'published'),
      ];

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
      const jobList = await tx
        .select()
        .from(jobs)
        .where(and(...conditions))
        .orderBy(desc(jobs.publishedAt))
        .limit(limit + 1);

      const hasMore = jobList.length > limit;
      const rawItems = hasMore ? jobList.slice(0, limit) : jobList;

      // Map items and mask confidential salary if not public
      const items = rawItems.map((j) => ({
        id: j.id,
        title: j.title,
        slug: j.slug,
        departmentId: j.departmentId,
        locationId: j.locationId,
        employmentType: j.employmentType,
        remotePolicy: j.remotePolicy,
        experienceLevel: j.experienceLevel,
        salary: j.salaryIsPublic
          ? {
              currency: j.salaryCurrency,
              min: j.salaryMin,
              max: j.salaryMax,
            }
          : null,
        publishedAt: j.publishedAt,
      }));

      const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

      return {
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          logoUrl: tenant.logoUrl,
        },
        items,
        pagination: {
          hasMore,
          nextCursor,
        },
      };
    });
  }

  /**
   * Retrieves single published job detail with screening questions.
   */
  async getPublicJobBySlug(slugOrDomain: string, jobSlug: string) {
    const tenant = await this.resolveTenant(slugOrDomain);

    return await withTenantContext(tenant.id, async (tx) => {
      const records = await tx
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.tenantId, tenant.id),
            eq(jobs.slug, jobSlug),
            eq(jobs.status, 'published')
          )
        )
        .limit(1);

      if (records.length === 0) {
        throw new NotFoundException(`Job '${jobSlug}' not found or no longer active`);
      }

      const job = records[0];

      // Fetch department and location
      let department = null;
      if (job.departmentId) {
        const [d] = await tx
          .select({ id: departments.id, name: departments.name })
          .from(departments)
          .where(and(eq(departments.id, job.departmentId), eq(departments.tenantId, tenant.id)));
        department = d || null;
      }

      let location = null;
      if (job.locationId) {
        const [l] = await tx
          .select({
            id: locations.id,
            name: locations.name,
            city: locations.city,
            stateProvince: locations.stateProvince,
            country: locations.country,
            isRemote: locations.isRemote,
          })
          .from(locations)
          .where(and(eq(locations.id, job.locationId), eq(locations.tenantId, tenant.id)));
        location = l || null;
      }

      // Fetch public screening questions
      const questions = await tx
        .select({
          id: jobScreeningQuestions.id,
          questionText: jobScreeningQuestions.questionText,
          questionType: jobScreeningQuestions.questionType,
          options: jobScreeningQuestions.options,
          isRequired: jobScreeningQuestions.isRequired,
          displayOrder: jobScreeningQuestions.displayOrder,
        })
        .from(jobScreeningQuestions)
        .where(
          and(
            eq(jobScreeningQuestions.jobId, job.id),
            eq(jobScreeningQuestions.tenantId, tenant.id)
          )
        )
        .orderBy(jobScreeningQuestions.displayOrder);

      return {
        id: job.id,
        title: job.title,
        slug: job.slug,
        department,
        location,
        employmentType: job.employmentType,
        remotePolicy: job.remotePolicy,
        experienceLevel: job.experienceLevel,
        salary: job.salaryIsPublic
          ? {
              currency: job.salaryCurrency,
              min: job.salaryMin,
              max: job.salaryMax,
            }
          : null,
        descriptionHtml: job.descriptionHtml,
        requirementsHtml: job.requirementsHtml,
        publishedAt: job.publishedAt,
        screeningQuestions: questions,
      };
    });
  }

  /**
   * Submits candidate application to a published job.
   */
  async applyToJob(
    slugOrDomain: string,
    jobSlug: string,
    dto: PublicApplicationSubmitDto,
    ipAddress?: string,
    userAgent?: string
  ) {
    const tenant = await this.resolveTenant(slugOrDomain);

    return await withTenantContext(tenant.id, async (tx) => {
      // 1. Verify Job exists and is published
      const [job] = await tx
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.tenantId, tenant.id),
            eq(jobs.slug, jobSlug),
            eq(jobs.status, 'published')
          )
        )
        .limit(1);

      if (!job) {
        throw new NotFoundException(`Job '${jobSlug}' not found or no longer active`);
      }

      // 2. Validate mandatory screening questions
      const questions = await tx
        .select()
        .from(jobScreeningQuestions)
        .where(
          and(
            eq(jobScreeningQuestions.jobId, job.id),
            eq(jobScreeningQuestions.tenantId, tenant.id)
          )
        );

      for (const q of questions) {
        if (q.isRequired && (dto.screeningAnswers[q.id] === undefined || dto.screeningAnswers[q.id] === '')) {
          throw new BadRequestException(`Question '${q.questionText}' is required`);
        }
      }

      // 3. Verify Resume Attachment exists and is clean
      const [attachment] = await tx
        .select()
        .from(attachments)
        .where(
          and(
            eq(attachments.id, dto.resumeAttachmentId),
            eq(attachments.tenantId, tenant.id)
          )
        )
        .limit(1);

      if (!attachment) {
        throw new BadRequestException('Uploaded resume attachment not found');
      }

      if (attachment.virusScanStatus !== 'clean') {
        throw new BadRequestException('Resume attachment failed security inspection');
      }

      // 4. Find or create candidate by email within tenant (duplicate detection)
      let candidateId: string;
      const [existingCandidate] = await tx
        .select()
        .from(candidates)
        .where(
          and(
            eq(candidates.tenantId, tenant.id),
            eq(candidates.email, dto.email.toLowerCase().trim())
          )
        )
        .limit(1);

      if (existingCandidate) {
        candidateId = existingCandidate.id;
        // Update candidate contact info if provided
        await tx
          .update(candidates)
          .set({
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone || existingCandidate.phone,
            location: dto.location || existingCandidate.location,
            linkedinUrl: dto.linkedinUrl || existingCandidate.linkedinUrl,
            githubUrl: dto.githubUrl || existingCandidate.githubUrl,
            portfolioUrl: dto.portfolioUrl || existingCandidate.portfolioUrl,
            updatedAt: new Date(),
          })
          .where(eq(candidates.id, candidateId));
      } else {
        candidateId = crypto.randomUUID();
        await tx.insert(candidates).values({
          id: candidateId,
          tenantId: tenant.id,
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email.toLowerCase().trim(),
          phone: dto.phone || null,
          location: dto.location || null,
          linkedinUrl: dto.linkedinUrl || null,
          githubUrl: dto.githubUrl || null,
          portfolioUrl: dto.portfolioUrl || null,
          source: 'careers_portal',
        });
      }

      // 5. Find initial applied stage for the job
      const [appliedStage] = await tx
        .select()
        .from(jobStages)
        .where(
          and(
            eq(jobStages.tenantId, tenant.id),
            eq(jobStages.jobId, job.id),
            eq(jobStages.stageType, 'applied')
          )
        )
        .limit(1);

      const stageId = appliedStage
        ? appliedStage.id
        : (
            await tx
              .select({ id: jobStages.id })
              .from(jobStages)
              .where(
                and(
                  eq(jobStages.tenantId, tenant.id),
                  eq(jobStages.jobId, job.id)
                )
              )
              .orderBy(jobStages.stageOrder)
              .limit(1)
          )[0]?.id;

      if (!stageId) {
        throw new BadRequestException('Job has no configured pipeline stages');
      }

      // 6. Create Application Record
      const applicationId = crypto.randomUUID();
      await tx
        .insert(applications)
        .values({
          id: applicationId,
          tenantId: tenant.id,
          candidateId,
          jobId: job.id,
          currentStageId: stageId,
          status: 'active',
          appliedAt: new Date(),
          screeningAnswers: dto.screeningAnswers,
          customFieldValues: dto.customFieldValues,
          sourceDetails: dto.sourceDetails || {},
        });

      // 7. Associate Attachment with Application
      await tx
        .update(attachments)
        .set({
          entityType: 'application',
          entityId: applicationId,
        })
        .where(eq(attachments.id, dto.resumeAttachmentId));

      // 8. Record GDPR Consent Record
      await tx.insert(gdprConsents).values({
        id: crypto.randomUUID(),
        tenantId: tenant.id,
        candidateId,
        consentType: dto.consent.consentType,
        isGranted: dto.consent.isGranted,
        consentVersion: dto.consent.consentVersion,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      });

      // 9. Publish Transactional Outbox Event
      await this.outboxService.emitEvent({
        tenantId: tenant.id,
        eventName: 'candidate.application_submitted',
        aggregateType: 'application',
        aggregateId: applicationId,
        payload: {
          applicationId,
          candidateId,
          jobId: job.id,
          jobTitle: job.title,
          candidateEmail: dto.email,
          stageId,
        },
      }, tx);

      // 10. Audit Log
      await this.auditService.recordLogWithTx(tx, tenant.id, {
        actorType: 'candidate',
        action: 'application.submitted',
        entityType: 'application',
        entityId: applicationId,
        ipAddress,
        userAgent,
        diff: {
          candidateId,
          jobId: job.id,
        },
      });

      return {
        applicationId,
        candidateId,
        status: 'received',
        message: 'Your application has been received successfully.',
      };
    });
  }
}
