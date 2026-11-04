import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  offers,
  offerVersions,
  offerApprovals,
  offerApprovalSteps,
  applications,
  candidates,
  jobs,
  candidateActivity,
  users,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { CreateOfferDto, SendOfferDto } from '@hiravo/contracts';
import { Role, hasPermission, PERMISSIONS } from '@hiravo/permissions';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { DocumentService } from './document.service.js';

@Injectable()
export class OffersService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService,
    @Inject(DocumentService)
    private readonly documentService: DocumentService
  ) {}

  /**
   * Creates a new employment offer for an application, initializing version 1 and approval chains.
   */
  async createOffer(tenantId: string, userId: string, dto: CreateOfferDto) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch Application & Candidate
      const [app] = await tx
        .select({
          id: applications.id,
          candidateId: applications.candidateId,
          jobId: applications.jobId,
          status: applications.status,
        })
        .from(applications)
        .where(and(eq(applications.id, dto.applicationId), eq(applications.tenantId, tenantId)))
        .limit(1);

      if (!app) {
        throw new NotFoundException(`Application ${dto.applicationId} not found`);
      }

      const offerId = crypto.randomUUID();
      const now = new Date();
      const hasApprovers = dto.approverUserIds && dto.approverUserIds.length > 0;
      const initialStatus = hasApprovers ? 'approval_pending' : 'draft';

      // 2. Insert Offer record
      const [newOffer] = await tx
        .insert(offers)
        .values({
          id: offerId,
          tenantId,
          applicationId: app.id,
          candidateId: app.candidateId,
          jobId: app.jobId,
          departmentId: dto.departmentId || null,
          locationId: dto.locationId || null,
          reportingManagerId: dto.reportingManagerId || null,
          templateId: dto.templateId || null,
          positionTitle: dto.positionTitle,
          employmentType: dto.employmentType,
          startDate: new Date(dto.startDate),
          contractEndDate: dto.contractEndDate ? new Date(dto.contractEndDate) : null,
          baseSalary: String(dto.baseSalary),
          currency: dto.currency || 'USD',
          payFrequency: dto.payFrequency || 'annual',
          bonusTarget: dto.bonusTarget !== undefined ? String(dto.bonusTarget) : null,
          bonusDescription: dto.bonusDescription || null,
          benefitsSummary: dto.benefitsSummary || null,
          probationPeriodMonths: dto.probationPeriodMonths || null,
          workingHoursPerWeek: dto.workingHoursPerWeek !== undefined ? String(dto.workingHoursPerWeek) : null,
          vacationDaysPerYear: dto.vacationDaysPerYear || null,
          specialConditions: dto.specialConditions || null,
          status: initialStatus,
          version: 1,
          expiresAt: new Date(dto.expiresAt),
          createdBy: userId,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      // 3. Create Immutable Version 1 Snapshot
      await tx.insert(offerVersions).values({
        id: crypto.randomUUID(),
        tenantId,
        offerId,
        versionNumber: 1,
        snapshot: dto,
        createdBy: userId,
        createdAt: now,
      });

      // 4. Create Approval Chain if configured
      if (hasApprovers) {
        const approvalId = crypto.randomUUID();
        await tx.insert(offerApprovals).values({
          id: approvalId,
          tenantId,
          offerId,
          versionNumber: 1,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        });

        for (let i = 0; i < dto.approverUserIds.length; i++) {
          await tx.insert(offerApprovalSteps).values({
            id: crypto.randomUUID(),
            tenantId,
            approvalId,
            offerId,
            approverUserId: dto.approverUserIds[i],
            stepOrder: i + 1,
            status: 'pending',
            createdAt: now,
          });
        }
      }

      // 5. Timeline Activity
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: app.candidateId,
        applicationId: app.id,
        actorId: userId,
        actorType: 'user',
        action: 'offer_created',
        metadata: {
          offerId,
          positionTitle: dto.positionTitle,
          status: initialStatus,
          requiresApproval: hasApprovers,
        },
      });

      // 6. Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'offer.created',
          aggregateType: 'offer',
          aggregateId: offerId,
          payload: {
            offerId,
            applicationId: app.id,
            candidateId: app.candidateId,
            status: initialStatus,
          },
        },
        tx
      );

      // 7. Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'offer.created',
        entityType: 'offer',
        entityId: offerId,
        diff: { status: initialStatus, positionTitle: dto.positionTitle },
      });

      return newOffer;
    });
  }

  /**
   * Retrieves an offer by ID with compensation masking for unauthorized roles.
   */
  async getOfferById(tenantId: string, userRole: Role | string, offerId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [offer] = await tx
        .select({
          offer: offers,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
          creatorName: users.fullName,
        })
        .from(offers)
        .innerJoin(candidates, and(eq(candidates.id, offers.candidateId), eq(candidates.tenantId, tenantId)))
        .innerJoin(jobs, and(eq(jobs.id, offers.jobId), eq(jobs.tenantId, tenantId)))
        .leftJoin(users, eq(users.id, offers.createdBy))
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)))
        .limit(1);

      if (!offer) {
        throw new NotFoundException(`Offer ${offerId} not found`);
      }

      // Approval steps
      const approvalSteps = await tx
        .select({
          id: offerApprovalSteps.id,
          stepOrder: offerApprovalSteps.stepOrder,
          status: offerApprovalSteps.status,
          decisionReason: offerApprovalSteps.decisionReason,
          decidedAt: offerApprovalSteps.decidedAt,
          approverName: users.fullName,
          approverEmail: users.email,
        })
        .from(offerApprovalSteps)
        .leftJoin(users, eq(users.id, offerApprovalSteps.approverUserId))
        .where(and(eq(offerApprovalSteps.offerId, offerId), eq(offerApprovalSteps.tenantId, tenantId)))
        .orderBy(offerApprovalSteps.stepOrder);

      // Mask sensitive compensation if caller lacks permission
      const canReadComp = hasPermission(userRole, PERMISSIONS.OFFERS_COMPENSATION_READ);

      return {
        ...offer.offer,
        candidateName: `${offer.candidateFirstName} ${offer.candidateLastName}`.trim(),
        candidateEmail: offer.candidateEmail,
        jobTitle: offer.jobTitle,
        creatorName: offer.creatorName,
        approvalSteps,
        baseSalary: canReadComp ? offer.offer.baseSalary : '*** MASKED ***',
        bonusTarget: canReadComp ? offer.offer.bonusTarget : null,
        bonusDescription: canReadComp ? offer.offer.bonusDescription : null,
      };
    });
  }

  /**
   * Sends an approved offer to the candidate, generating a secure token and PDF/HTML document.
   */
  async sendOffer(tenantId: string, userId: string, offerId: string, dto: SendOfferDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const [offer] = await tx
        .select()
        .from(offers)
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)))
        .limit(1);

      if (!offer) {
        throw new NotFoundException(`Offer ${offerId} not found`);
      }

      if (offer.status !== 'approved' && offer.status !== 'draft') {
        throw new BadRequestException(
          `Cannot send offer in status '${offer.status}'. Offer must be approved first.`
        );
      }

      // Generate high-entropy 64-char token & cryptographic SHA256 hash
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const now = new Date();
      const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : offer.expiresAt;

      // Update offer status to 'sent'
      await tx
        .update(offers)
        .set({
          status: 'sent',
          invitationTokenHash: tokenHash,
          tokenExpiresAt: expiresAt,
          sentAt: now,
          updatedAt: now,
          version: offer.version + 1,
        })
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)));

      // Generate document snapshot
      await this.documentService.generateOfferDocument(tenantId, offerId, userId, tx);

      // Record Activity
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: offer.candidateId,
        applicationId: offer.applicationId,
        actorId: userId,
        actorType: 'user',
        action: 'offer_sent',
        metadata: {
          offerId,
          expiresAt: expiresAt.toISOString(),
        },
      });

      // Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'offer.sent',
          aggregateType: 'offer',
          aggregateId: offerId,
          payload: {
            offerId,
            applicationId: offer.applicationId,
            candidateId: offer.candidateId,
            expiresAt: expiresAt.toISOString(),
          },
        },
        tx
      );

      // Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'offer.sent',
        entityType: 'offer',
        entityId: offerId,
        diff: { status: 'sent', sentAt: now },
      });

      return {
        offerId,
        status: 'sent',
        token: rawToken, // Returned once upon sending for email dispatch
        expiresAt,
      };
    });
  }

  /**
   * Withdraws an offer.
   */
  async withdrawOffer(tenantId: string, userId: string, offerId: string, reason?: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [offer] = await tx
        .select()
        .from(offers)
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)))
        .limit(1);

      if (!offer) {
        throw new NotFoundException(`Offer ${offerId} not found`);
      }

      if (['accepted', 'declined', 'superseded'].includes(offer.status)) {
        throw new BadRequestException(`Cannot withdraw offer in status '${offer.status}'`);
      }

      const now = new Date();
      await tx
        .update(offers)
        .set({
          status: 'withdrawn',
          updatedAt: now,
          version: offer.version + 1,
        })
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)));

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'offer.withdrawn',
        entityType: 'offer',
        entityId: offerId,
        diff: { reason },
      });

      return { status: 'withdrawn', offerId, withdrawnAt: now };
    });
  }
}
