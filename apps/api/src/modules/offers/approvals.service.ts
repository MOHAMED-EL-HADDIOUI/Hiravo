import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  offers,
  offerApprovals,
  offerApprovalSteps,
} from '@hiravo/db';
import { eq, and, asc } from 'drizzle-orm';
import { SubmitApprovalStepDto } from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class ApprovalsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Retrieves all pending approval steps assigned to a user across the tenant.
   */
  async getPendingApprovalsForUser(tenantId: string, userId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select({
          stepId: offerApprovalSteps.id,
          approvalId: offerApprovalSteps.approvalId,
          offerId: offerApprovalSteps.offerId,
          stepOrder: offerApprovalSteps.stepOrder,
          status: offerApprovalSteps.status,
          positionTitle: offers.positionTitle,
          baseSalary: offers.baseSalary,
          currency: offers.currency,
          candidateId: offers.candidateId,
          applicationId: offers.applicationId,
          version: offers.version,
          createdAt: offerApprovalSteps.createdAt,
        })
        .from(offerApprovalSteps)
        .innerJoin(offers, and(eq(offers.id, offerApprovalSteps.offerId), eq(offers.tenantId, tenantId)))
        .where(
          and(
            eq(offerApprovalSteps.tenantId, tenantId),
            eq(offerApprovalSteps.approverUserId, userId),
            eq(offerApprovalSteps.status, 'pending')
          )
        )
        .orderBy(asc(offerApprovalSteps.createdAt));
    });
  }

  /**
   * Submits an approval or rejection decision for an offer approval step.
   * Enforces separation of duties: a user cannot approve their own created offer.
   */
  async submitStepDecision(
    tenantId: string,
    userId: string,
    stepId: string,
    dto: SubmitApprovalStepDto
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch approval step and parent offer
      const [step] = await tx
        .select({
          id: offerApprovalSteps.id,
          approvalId: offerApprovalSteps.approvalId,
          offerId: offerApprovalSteps.offerId,
          approverUserId: offerApprovalSteps.approverUserId,
          status: offerApprovalSteps.status,
          stepOrder: offerApprovalSteps.stepOrder,
          createdBy: offers.createdBy,
          offerStatus: offers.status,
          offerVersion: offers.version,
          applicationId: offers.applicationId,
          candidateId: offers.candidateId,
        })
        .from(offerApprovalSteps)
        .innerJoin(offers, and(eq(offers.id, offerApprovalSteps.offerId), eq(offers.tenantId, tenantId)))
        .where(and(eq(offerApprovalSteps.id, stepId), eq(offerApprovalSteps.tenantId, tenantId)))
        .limit(1);

      if (!step) {
        throw new NotFoundException(`Approval step ${stepId} not found`);
      }

      // Authorization check
      if (step.approverUserId !== userId) {
        throw new ForbiddenException('You are not authorized to decide this approval step');
      }

      if (step.status !== 'pending') {
        throw new BadRequestException(`Approval step is already ${step.status}`);
      }

      // Separation of duties: Creator cannot approve their own offer
      if (step.createdBy === userId) {
        throw new ForbiddenException(
          'Separation of duties violation: You cannot approve an offer that you created'
        );
      }

      const now = new Date();

      if (dto.action === 'reject') {
        if (!dto.reason || dto.reason.trim().length === 0) {
          throw new BadRequestException('A reason is mandatory when rejecting an offer approval');
        }

        // Update step to rejected
        await tx
          .update(offerApprovalSteps)
          .set({
            status: 'rejected',
            decisionReason: dto.reason.trim(),
            decidedAt: now,
          })
          .where(and(eq(offerApprovalSteps.id, stepId), eq(offerApprovalSteps.tenantId, tenantId)));

        // Update parent approval chain to rejected
        await tx
          .update(offerApprovals)
          .set({ status: 'rejected', updatedAt: now })
          .where(and(eq(offerApprovals.id, step.approvalId), eq(offerApprovals.tenantId, tenantId)));

        // Transition offer back to draft with notice
        await tx
          .update(offers)
          .set({ status: 'draft', updatedAt: now })
          .where(and(eq(offers.id, step.offerId), eq(offers.tenantId, tenantId)));

        await this.outboxService.emitEvent(
          {
            tenantId,
            eventName: 'offer.rejected',
            aggregateType: 'offer',
            aggregateId: step.offerId,
            payload: {
              offerId: step.offerId,
              stepId,
              decidedBy: userId,
              reason: dto.reason,
            },
          },
          tx
        );

        await this.auditService.recordLogWithTx(tx, tenantId, {
          actorId: userId,
          action: 'offer.approval_rejected',
          entityType: 'offer',
          entityId: step.offerId,
          diff: { reason: dto.reason, stepId },
        });

        return { status: 'rejected', stepId, decidedAt: now };
      }

      // Approve action
      await tx
        .update(offerApprovalSteps)
        .set({
          status: 'approved',
          decisionReason: dto.reason || null,
          decidedAt: now,
        })
        .where(and(eq(offerApprovalSteps.id, stepId), eq(offerApprovalSteps.tenantId, tenantId)));

      // Check if all steps in this approval are approved
      const remainingSteps = await tx
        .select({ id: offerApprovalSteps.id, status: offerApprovalSteps.status })
        .from(offerApprovalSteps)
        .where(and(eq(offerApprovalSteps.approvalId, step.approvalId), eq(offerApprovalSteps.tenantId, tenantId)));

      const allApproved = remainingSteps.every(
        (s) => s.id === stepId || s.status === 'approved' || s.status === 'bypassed'
      );

      if (allApproved) {
        await tx
          .update(offerApprovals)
          .set({ status: 'approved', updatedAt: now })
          .where(and(eq(offerApprovals.id, step.approvalId), eq(offerApprovals.tenantId, tenantId)));

        // Release offer to 'approved' status, enabling sending to candidate
        await tx
          .update(offers)
          .set({ status: 'approved', updatedAt: now })
          .where(and(eq(offers.id, step.offerId), eq(offers.tenantId, tenantId)));

        await this.outboxService.emitEvent(
          {
            tenantId,
            eventName: 'offer.approved',
            aggregateType: 'offer',
            aggregateId: step.offerId,
            payload: {
              offerId: step.offerId,
              decidedBy: userId,
              allStepsApproved: true,
            },
          },
          tx
        );
      }

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'offer.step_approved',
        entityType: 'offer',
        entityId: step.offerId,
        diff: { stepId, allApproved },
      });

      return { status: 'approved', stepId, allApproved, decidedAt: now };
    });
  }
}
