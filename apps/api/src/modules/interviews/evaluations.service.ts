import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  interviews,
  interviewParticipants,
  interviewEvaluations,
  interviewEvaluationScores,
  candidateActivity,
  users,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { SubmitEvaluationDto, SaveDraftEvaluationDto } from '@hiravo/contracts';
import { ROLES, Role, PERMISSIONS, hasPermission } from '@hiravo/permissions';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class EvaluationsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Saves or updates a draft scorecard for an assigned interviewer.
   */
  async saveDraftEvaluation(
    tenantId: string,
    userId: string,
    userRole: Role | string,
    interviewId: string,
    dto: SaveDraftEvaluationDto
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Verify interview exists
      const [interview] = await tx
        .select()
        .from(interviews)
        .where(and(eq(interviews.id, interviewId), eq(interviews.tenantId, tenantId)))
        .limit(1);

      if (!interview) {
        throw new NotFoundException(`Interview ${interviewId} not found`);
      }

      // 2. Authorization: Interviewer must be an assigned participant
      const [participant] = await tx
        .select()
        .from(interviewParticipants)
        .where(
          and(
            eq(interviewParticipants.interviewId, interviewId),
            eq(interviewParticipants.userId, userId),
            eq(interviewParticipants.tenantId, tenantId)
          )
        )
        .limit(1);

      if (!participant && userRole === ROLES.INTERVIEWER) {
        throw new ForbiddenException('You are not assigned as an interviewer for this interview');
      }

      // 3. Check for existing evaluation
      const [existing] = await tx
        .select()
        .from(interviewEvaluations)
        .where(
          and(
            eq(interviewEvaluations.interviewId, interviewId),
            eq(interviewEvaluations.interviewerUserId, userId),
            eq(interviewEvaluations.tenantId, tenantId)
          )
        )
        .limit(1);

      let evaluationId: string;
      let savedEvaluation: any;

      if (existing) {
        if (existing.status === 'submitted' || existing.status === 'finalized') {
          throw new BadRequestException('Evaluation has already been submitted and cannot be edited as draft');
        }

        evaluationId = existing.id;
        const [updated] = await tx
          .update(interviewEvaluations)
          .set({
            overallRecommendation: dto.overallRecommendation || existing.overallRecommendation,
            generalNotes: dto.generalNotes !== undefined ? dto.generalNotes : existing.generalNotes,
            privateNotes: dto.privateNotes !== undefined ? dto.privateNotes : existing.privateNotes,
            strengths: dto.strengths !== undefined ? dto.strengths : existing.strengths,
            areasForImprovement: dto.areasForImprovement !== undefined ? dto.areasForImprovement : existing.areasForImprovement,
            version: existing.version + 1,
            updatedAt: new Date(),
          })
          .where(and(eq(interviewEvaluations.id, evaluationId), eq(interviewEvaluations.tenantId, tenantId)))
          .returning();

        savedEvaluation = updated;
      } else {
        evaluationId = crypto.randomUUID();
        const [inserted] = await tx
          .insert(interviewEvaluations)
          .values({
            id: evaluationId,
            tenantId,
            interviewId,
            candidateId: interview.candidateId,
            applicationId: interview.applicationId,
            interviewerUserId: userId,
            status: 'draft',
            overallRecommendation: dto.overallRecommendation || null,
            generalNotes: dto.generalNotes || null,
            privateNotes: dto.privateNotes || null,
            strengths: dto.strengths || null,
            areasForImprovement: dto.areasForImprovement || null,
            version: 1,
          })
          .returning();

        savedEvaluation = inserted;
      }

      // 4. Update criteria scores if provided
      if (dto.scores && dto.scores.length > 0) {
        await tx
          .delete(interviewEvaluationScores)
          .where(
            and(
              eq(interviewEvaluationScores.evaluationId, evaluationId),
              eq(interviewEvaluationScores.tenantId, tenantId)
            )
          );

        for (const score of dto.scores) {
          await tx.insert(interviewEvaluationScores).values({
            id: crypto.randomUUID(),
            tenantId,
            evaluationId,
            questionId: score.questionId || null,
            competencyCategory: score.competencyCategory,
            ratingNumeric: score.ratingNumeric || null,
            ratingText: score.ratingText || null,
            observations: score.observations || null,
            evidence: score.evidence || null,
          });
        }
      }

      return savedEvaluation;
    });
  }

  /**
   * Submits a finalized evaluation scorecard. Enforces mandatory recommendations and criteria.
   */
  async submitEvaluation(
    tenantId: string,
    userId: string,
    userRole: Role | string,
    interviewId: string,
    dto: SubmitEvaluationDto
  ) {
    if (!dto.overallRecommendation) {
      throw new BadRequestException('Overall recommendation is mandatory for evaluation submission');
    }

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Verify interview exists
      const [interview] = await tx
        .select()
        .from(interviews)
        .where(and(eq(interviews.id, interviewId), eq(interviews.tenantId, tenantId)))
        .limit(1);

      if (!interview) {
        throw new NotFoundException(`Interview ${interviewId} not found`);
      }

      // 2. Authorization
      const [participant] = await tx
        .select()
        .from(interviewParticipants)
        .where(
          and(
            eq(interviewParticipants.interviewId, interviewId),
            eq(interviewParticipants.userId, userId),
            eq(interviewParticipants.tenantId, tenantId)
          )
        )
        .limit(1);

      if (!participant && userRole === ROLES.INTERVIEWER) {
        throw new ForbiddenException('You are not assigned as an interviewer for this interview');
      }

      // 3. Check existing evaluation
      const [existing] = await tx
        .select()
        .from(interviewEvaluations)
        .where(
          and(
            eq(interviewEvaluations.interviewId, interviewId),
            eq(interviewEvaluations.interviewerUserId, userId),
            eq(interviewEvaluations.tenantId, tenantId)
          )
        )
        .limit(1);

      let evaluationId = existing?.id || crypto.randomUUID();
      const now = new Date();
      let submittedEval: any;

      if (existing) {
        const [updated] = await tx
          .update(interviewEvaluations)
          .set({
            status: 'submitted',
            overallRecommendation: dto.overallRecommendation,
            generalNotes: dto.generalNotes || existing.generalNotes,
            privateNotes: dto.privateNotes !== undefined ? dto.privateNotes : existing.privateNotes,
            strengths: dto.strengths || existing.strengths,
            areasForImprovement: dto.areasForImprovement || existing.areasForImprovement,
            submittedAt: now,
            version: existing.version + 1,
            updatedAt: now,
          })
          .where(and(eq(interviewEvaluations.id, evaluationId), eq(interviewEvaluations.tenantId, tenantId)))
          .returning();

        submittedEval = updated;
      } else {
        const [inserted] = await tx
          .insert(interviewEvaluations)
          .values({
            id: evaluationId,
            tenantId,
            interviewId,
            candidateId: interview.candidateId,
            applicationId: interview.applicationId,
            interviewerUserId: userId,
            status: 'submitted',
            overallRecommendation: dto.overallRecommendation,
            generalNotes: dto.generalNotes || null,
            privateNotes: dto.privateNotes || null,
            strengths: dto.strengths || null,
            areasForImprovement: dto.areasForImprovement || null,
            submittedAt: now,
            version: 1,
          })
          .returning();

        submittedEval = inserted;
      }

      // 4. Save question / competency scores
      if (dto.scores && dto.scores.length > 0) {
        await tx
          .delete(interviewEvaluationScores)
          .where(
            and(
              eq(interviewEvaluationScores.evaluationId, evaluationId),
              eq(interviewEvaluationScores.tenantId, tenantId)
            )
          );

        for (const score of dto.scores) {
          await tx.insert(interviewEvaluationScores).values({
            id: crypto.randomUUID(),
            tenantId,
            evaluationId,
            questionId: score.questionId || null,
            competencyCategory: score.competencyCategory,
            ratingNumeric: score.ratingNumeric || null,
            ratingText: score.ratingText || null,
            observations: score.observations || null,
            evidence: score.evidence || null,
          });
        }
      }

      // 5. Check if all required participants submitted -> transition interview to 'completed'
      const allParticipants = await tx
        .select({ userId: interviewParticipants.userId, isRequired: interviewParticipants.isRequired })
        .from(interviewParticipants)
        .where(
          and(
            eq(interviewParticipants.interviewId, interviewId),
            eq(interviewParticipants.tenantId, tenantId)
          )
        );

      const allSubmissions = await tx
        .select({ userId: interviewEvaluations.interviewerUserId })
        .from(interviewEvaluations)
        .where(
          and(
            eq(interviewEvaluations.interviewId, interviewId),
            eq(interviewEvaluations.status, 'submitted'),
            eq(interviewEvaluations.tenantId, tenantId)
          )
        );

      const submittedUserIds = new Set(allSubmissions.map((s) => s.userId));
      const allRequiredSubmitted = allParticipants
        .filter((p) => p.isRequired)
        .every((p) => submittedUserIds.has(p.userId));

      if (allRequiredSubmitted && interview.status !== 'completed') {
        await tx
          .update(interviews)
          .set({ status: 'completed', updatedAt: now, version: interview.version + 1 })
          .where(and(eq(interviews.id, interviewId), eq(interviews.tenantId, tenantId)));
      }

      // 6. Record timeline activity
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: interview.candidateId,
        applicationId: interview.applicationId,
        actorId: userId,
        actorType: 'user',
        action: 'feedback_submitted',
        metadata: {
          interviewId,
          recommendation: dto.overallRecommendation,
          scoresCount: (dto.scores || []).length,
        },
      });

      // 7. Transactional outbox event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'interview.feedback_submitted',
          aggregateType: 'interview_evaluation',
          aggregateId: evaluationId,
          payload: {
            interviewId,
            applicationId: interview.applicationId,
            candidateId: interview.candidateId,
            interviewerUserId: userId,
            overallRecommendation: dto.overallRecommendation,
          },
        },
        tx
      );

      // 8. Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'evaluation.submitted',
        entityType: 'interview_evaluation',
        entityId: evaluationId,
        diff: {
          interviewId,
          recommendation: dto.overallRecommendation,
          submittedAt: now,
        },
      });

      return submittedEval;
    });
  }

  /**
   * Retrieves evaluations for an interview.
   * If user is an interviewer, hides others' feedback until own evaluation is submitted,
   * and always strips others' privateNotes.
   */
  async getEvaluationsForInterview(
    tenantId: string,
    userId: string,
    userRole: Role | string,
    interviewId: string
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch evaluations with interviewer name
      const evals = await tx
        .select({
          evaluation: interviewEvaluations,
          interviewerName: users.fullName,
          interviewerEmail: users.email,
        })
        .from(interviewEvaluations)
        .innerJoin(users, eq(users.id, interviewEvaluations.interviewerUserId))
        .where(
          and(
            eq(interviewEvaluations.interviewId, interviewId),
            eq(interviewEvaluations.tenantId, tenantId)
          )
        );

      const hasFullReadAccess = hasPermission(userRole, PERMISSIONS.SCORECARDS_READ_ALL);

      // Check if current user has submitted their evaluation
      const userEvaluation = evals.find((e) => e.evaluation.interviewerUserId === userId);
      const isUserSubmitted = userEvaluation?.evaluation.status === 'submitted';

      return evals
        .filter((e) => {
          if (hasFullReadAccess) return true;
          // An interviewer can only see their own evaluation if not submitted
          if (!isUserSubmitted) {
            return e.evaluation.interviewerUserId === userId;
          }
          // Once submitted, interviewer can view other submitted evaluations
          return e.evaluation.status === 'submitted';
        })
        .map((e) => {
          const isOwn = e.evaluation.interviewerUserId === userId;
          return {
            ...e.evaluation,
            interviewerName: e.interviewerName,
            interviewerEmail: e.interviewerEmail,
            // Strip privateNotes: strictly author eyes only (and super_admin for governance audit)
            privateNotes: isOwn || userRole === ROLES.SUPER_ADMIN ? e.evaluation.privateNotes : undefined,
          };
        });
    });
  }
}
