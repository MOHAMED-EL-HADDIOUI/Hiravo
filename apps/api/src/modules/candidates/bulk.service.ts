import { Injectable, BadRequestException, Inject } from '@nestjs/common';
import {
  withTenantContext,
  bulkOperations,
  applications,
  candidates,
  jobStages,
  users,
  candidateActivity,
} from '@hiravo/db';
import { eq, and, inArray } from 'drizzle-orm';
import crypto from 'node:crypto';
import { BulkCandidateActionDto } from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class BulkOperationsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  async executeBulkAction(
    tenantId: string,
    userId: string,
    dto: BulkCandidateActionDto
  ) {
    if (dto.applicationIds.length === 0) {
      throw new BadRequestException('At least one application must be selected');
    }

    return await withTenantContext(tenantId, async (tx) => {
      const bulkOpId = crypto.randomUUID();

      // 1. Initialize bulk operation record
      await tx.insert(bulkOperations).values({
        id: bulkOpId,
        tenantId,
        actionType: dto.action,
        actorId: userId,
        status: 'processing',
        totalCount: dto.applicationIds.length,
        processedCount: 0,
        failureCount: 0,
        parameters: dto,
        errors: [],
      });

      // 2. Fetch all target applications within tenant
      const targetApps = await tx
        .select()
        .from(applications)
        .where(
          and(
            eq(applications.tenantId, tenantId),
            inArray(applications.id, dto.applicationIds)
          )
        );

      if (targetApps.length === 0) {
        throw new BadRequestException('No matching applications found in this tenant');
      }

      const candidateIds = targetApps.map((a) => a.candidateId);
      const errors: Array<{ id: string; error: string }> = [];
      let processedCount = 0;

      // 3. Execute requested bulk action
      switch (dto.action) {
        case 'stage_transition': {
          if (!dto.targetStageId) {
            throw new BadRequestException('targetStageId is required for stage_transition');
          }

          // Verify destination stage exists
          const [stage] = await tx
            .select()
            .from(jobStages)
            .where(and(eq(jobStages.id, dto.targetStageId), eq(jobStages.tenantId, tenantId)))
            .limit(1);

          if (!stage) {
            throw new BadRequestException(`Target stage ${dto.targetStageId} not found`);
          }

          for (const app of targetApps) {
            const updateData: any = {
              currentStageId: dto.targetStageId,
              version: app.version + 1,
              updatedAt: new Date(),
            };

            if (stage.stageType === 'rejected') {
              updateData.status = 'rejected';
              updateData.rejectionReason = dto.rejectionReason || null;
              updateData.rejectionNote = dto.rejectionNote || null;
            } else if (stage.stageType === 'hired') {
              updateData.status = 'hired';
            } else if (app.status === 'rejected') {
              updateData.status = 'active';
            }

            await tx
              .update(applications)
              .set(updateData)
              .where(and(eq(applications.id, app.id), eq(applications.tenantId, tenantId)));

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
                newStageId: dto.targetStageId,
                stageName: stage.name,
                bulkOperationId: bulkOpId,
              },
            });

            processedCount++;
          }
          break;
        }

        case 'add_tags': {
          if (!dto.tags || dto.tags.length === 0) {
            throw new BadRequestException('tags array cannot be empty for add_tags');
          }
          const tagsToAdd = dto.tags;

          const targetCandidates = await tx
            .select()
            .from(candidates)
            .where(and(eq(candidates.tenantId, tenantId), inArray(candidates.id, candidateIds)));

          for (const c of targetCandidates) {
            const currentTags = (c.tags as string[]) || [];
            const mergedTags = Array.from(new Set([...currentTags, ...tagsToAdd]));

            await tx
              .update(candidates)
              .set({ tags: mergedTags, updatedAt: new Date() })
              .where(and(eq(candidates.id, c.id), eq(candidates.tenantId, tenantId)));

            await tx.insert(candidateActivity).values({
              id: crypto.randomUUID(),
              tenantId,
              candidateId: c.id,
              actorId: userId,
              actorType: 'user',
              action: 'tags_updated',
              metadata: { addedTags: tagsToAdd, bulkOperationId: bulkOpId },
            });

            processedCount++;
          }
          break;
        }

        case 'remove_tags': {
          if (!dto.tags || dto.tags.length === 0) {
            throw new BadRequestException('tags array cannot be empty for remove_tags');
          }
          const tagsToRemove = dto.tags;

          const targetCandidates = await tx
            .select()
            .from(candidates)
            .where(and(eq(candidates.tenantId, tenantId), inArray(candidates.id, candidateIds)));

          for (const c of targetCandidates) {
            const currentTags = (c.tags as string[]) || [];
            const filteredTags = currentTags.filter((t) => !tagsToRemove.includes(t));

            await tx
              .update(candidates)
              .set({ tags: filteredTags, updatedAt: new Date() })
              .where(and(eq(candidates.id, c.id), eq(candidates.tenantId, tenantId)));

            await tx.insert(candidateActivity).values({
              id: crypto.randomUUID(),
              tenantId,
              candidateId: c.id,
              actorId: userId,
              actorType: 'user',
              action: 'tags_updated',
              metadata: { removedTags: tagsToRemove, bulkOperationId: bulkOpId },
            });

            processedCount++;
          }
          break;
        }

        case 'assign_recruiter': {
          if (!dto.recruiterUserId) {
            throw new BadRequestException('recruiterUserId is required for assign_recruiter');
          }

          // Verify user exists
          const [recruiter] = await tx
            .select()
            .from(users)
            .where(eq(users.id, dto.recruiterUserId))
            .limit(1);

          if (!recruiter) {
            throw new BadRequestException(`Recruiter ${dto.recruiterUserId} not found`);
          }

          for (const app of targetApps) {
            await tx
              .update(applications)
              .set({
                assignedRecruiterId: dto.recruiterUserId,
                version: app.version + 1,
                updatedAt: new Date(),
              })
              .where(and(eq(applications.id, app.id), eq(applications.tenantId, tenantId)));

            await tx.insert(candidateActivity).values({
              id: crypto.randomUUID(),
              tenantId,
              candidateId: app.candidateId,
              applicationId: app.id,
              actorId: userId,
              actorType: 'user',
              action: 'recruiter_assigned',
              metadata: {
                recruiterUserId: dto.recruiterUserId,
                recruiterName: recruiter.fullName,
                bulkOperationId: bulkOpId,
              },
            });

            processedCount++;
          }
          break;
        }

        case 'reject': {
          for (const app of targetApps) {
            await tx
              .update(applications)
              .set({
                status: 'rejected',
                rejectionReason: dto.rejectionReason || 'Bulk rejection',
                rejectionNote: dto.rejectionNote || null,
                version: app.version + 1,
                updatedAt: new Date(),
              })
              .where(and(eq(applications.id, app.id), eq(applications.tenantId, tenantId)));

            await tx.insert(candidateActivity).values({
              id: crypto.randomUUID(),
              tenantId,
              candidateId: app.candidateId,
              applicationId: app.id,
              actorId: userId,
              actorType: 'user',
              action: 'rejected',
              metadata: {
                rejectionReason: dto.rejectionReason || 'Bulk rejection',
                sendEmail: !!dto.sendRejectionEmail,
                bulkOperationId: bulkOpId,
              },
            });

            if (dto.sendRejectionEmail) {
              await this.outboxService.emitEvent(
                {
                  tenantId,
                  eventName: 'candidate.rejected_notification',
                  aggregateType: 'application',
                  aggregateId: app.id,
                  payload: {
                    applicationId: app.id,
                    candidateId: app.candidateId,
                    rejectionReason: dto.rejectionReason || null,
                  },
                },
                tx
              );
            }

            processedCount++;
          }
          break;
        }

        case 'archive': {
          for (const app of targetApps) {
            await tx
              .update(applications)
              .set({
                isArchived: true,
                version: app.version + 1,
                updatedAt: new Date(),
              })
              .where(and(eq(applications.id, app.id), eq(applications.tenantId, tenantId)));

            await tx.insert(candidateActivity).values({
              id: crypto.randomUUID(),
              tenantId,
              candidateId: app.candidateId,
              applicationId: app.id,
              actorId: userId,
              actorType: 'user',
              action: 'archived',
              metadata: { bulkOperationId: bulkOpId },
            });

            processedCount++;
          }
          break;
        }
      }

      // 4. Update bulk operation status
      const status = errors.length > 0 ? (processedCount > 0 ? 'completed' : 'failed') : 'completed';
      const [updatedOp] = await tx
        .update(bulkOperations)
        .set({
          status,
          processedCount,
          failureCount: errors.length,
          errors,
          completedAt: new Date(),
        })
        .where(and(eq(bulkOperations.id, bulkOpId), eq(bulkOperations.tenantId, tenantId)))
        .returning();

      // 5. Audit log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'bulk_operation.executed',
        entityType: 'bulk_operation',
        entityId: bulkOpId,
        diff: {
          action: dto.action,
          total: dto.applicationIds.length,
          processed: processedCount,
        },
      });

      return updatedOp;
    });
  }

  async getBulkOperation(tenantId: string, id: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [op] = await tx
        .select()
        .from(bulkOperations)
        .where(and(eq(bulkOperations.id, id), eq(bulkOperations.tenantId, tenantId)))
        .limit(1);

      return op || null;
    });
  }
}
