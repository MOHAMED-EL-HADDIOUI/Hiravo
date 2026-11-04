import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  applications,
  candidates,
  jobs,
  jobStages,
  interviews,
  interviewParticipants,
  interviewEvaluations,
  interviewDecisions,
  candidateActivity,
  users,
} from '@hiravo/db';
import { eq, and, desc } from 'drizzle-orm';
import crypto from 'node:crypto';
import { InterviewDecisionDto } from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class DecisionsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Retrieves an aggregated interview summary for an application:
   * all interview rounds, submitted scorecards, pending feedback, strengths, and recommendations.
   */
  async getInterviewSummary(tenantId: string, applicationId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch application, candidate, job
      const [app] = await tx
        .select({
          id: applications.id,
          candidateId: applications.candidateId,
          jobId: applications.jobId,
          currentStageId: applications.currentStageId,
          status: applications.status,
          appliedAt: applications.appliedAt,
          version: applications.version,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
        })
        .from(applications)
        .innerJoin(candidates, and(eq(candidates.id, applications.candidateId), eq(candidates.tenantId, tenantId)))
        .innerJoin(jobs, and(eq(jobs.id, applications.jobId), eq(jobs.tenantId, tenantId)))
        .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)))
        .limit(1);

      if (!app) {
        throw new NotFoundException(`Application ${applicationId} not found`);
      }

      // 2. Fetch all interviews for this application
      const appInterviews = await tx
        .select()
        .from(interviews)
        .where(and(eq(interviews.applicationId, applicationId), eq(interviews.tenantId, tenantId)))
        .orderBy(desc(interviews.startTime));

      const interviewIds = appInterviews.map((i) => i.id);

      // 3. Fetch participants and evaluations
      let participants: any[] = [];
      let evaluations: any[] = [];

      if (interviewIds.length > 0) {
        participants = await tx
          .select({
            interviewId: interviewParticipants.interviewId,
            userId: interviewParticipants.userId,
            role: interviewParticipants.role,
            isRequired: interviewParticipants.isRequired,
            fullName: users.fullName,
            email: users.email,
          })
          .from(interviewParticipants)
          .innerJoin(users, eq(users.id, interviewParticipants.userId))
          .where(eq(interviewParticipants.tenantId, tenantId));

        evaluations = await tx
          .select({
            id: interviewEvaluations.id,
            interviewId: interviewEvaluations.interviewId,
            interviewerUserId: interviewEvaluations.interviewerUserId,
            status: interviewEvaluations.status,
            overallRecommendation: interviewEvaluations.overallRecommendation,
            generalNotes: interviewEvaluations.generalNotes,
            strengths: interviewEvaluations.strengths,
            areasForImprovement: interviewEvaluations.areasForImprovement,
            submittedAt: interviewEvaluations.submittedAt,
            interviewerName: users.fullName,
          })
          .from(interviewEvaluations)
          .innerJoin(users, eq(users.id, interviewEvaluations.interviewerUserId))
          .where(and(eq(interviewEvaluations.applicationId, applicationId), eq(interviewEvaluations.tenantId, tenantId)));
      }

      // 4. Compute recommendation tallies
      const recommendationsTally: Record<string, number> = {
        strong_hire: 0,
        hire: 0,
        lean_hire: 0,
        lean_no_hire: 0,
        no_hire: 0,
      };

      for (const ev of evaluations) {
        if (ev.status === 'submitted' && ev.overallRecommendation) {
          recommendationsTally[ev.overallRecommendation] =
            (recommendationsTally[ev.overallRecommendation] || 0) + 1;
        }
      }

      // 5. Fetch previous decisions
      const decisions = await tx
        .select({
          id: interviewDecisions.id,
          decision: interviewDecisions.decision,
          decisionNotes: interviewDecisions.decisionNotes,
          decidedAt: interviewDecisions.decidedAt,
          decidedByName: users.fullName,
        })
        .from(interviewDecisions)
        .innerJoin(users, eq(users.id, interviewDecisions.decidedBy))
        .where(and(eq(interviewDecisions.applicationId, applicationId), eq(interviewDecisions.tenantId, tenantId)))
        .orderBy(desc(interviewDecisions.decidedAt));

      // 6. Assemble round summaries
      const roundSummaries = appInterviews.map((item) => {
        const itemParticipants = participants.filter((p) => p.interviewId === item.id);
        const itemEvaluations = evaluations.filter((e) => e.interviewId === item.id);

        const submittedUserIds = new Set(
          itemEvaluations.filter((e) => e.status === 'submitted').map((e) => e.interviewerUserId)
        );

        const missingFeedback = itemParticipants
          .filter((p) => p.isRequired && !submittedUserIds.has(p.userId))
          .map((p) => ({ userId: p.userId, name: p.fullName, email: p.email }));

        return {
          interview: item,
          participants: itemParticipants,
          evaluations: itemEvaluations,
          missingFeedback,
          isComplete: missingFeedback.length === 0,
        };
      });

      return {
        application: app,
        candidateName: `${app.candidateFirstName} ${app.candidateLastName}`,
        jobTitle: app.jobTitle,
        totalInterviews: appInterviews.length,
        rounds: roundSummaries,
        recommendations: recommendationsTally,
        recommendationsTally,
        decisions,
      };
    });
  }

  /**
   * Submits a hiring decision (approved, rejected, deferred, etc.) and updates the candidate's recruitment stage.
   */
  async submitInterviewDecision(
    tenantId: string,
    userId: string,
    applicationId: string,
    dto: InterviewDecisionDto
  ) {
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

      const decisionId = crypto.randomUUID();
      const now = new Date();

      // 2. Validate nextStageId if approved
      if (dto.decision === 'approved' && dto.nextStageId) {
        const [stage] = await tx
          .select()
          .from(jobStages)
          .where(
            and(
              eq(jobStages.id, dto.nextStageId),
              eq(jobStages.jobId, app.jobId),
              eq(jobStages.tenantId, tenantId)
            )
          )
          .limit(1);

        if (!stage) {
          throw new BadRequestException(`Target stage ${dto.nextStageId} does not belong to this job`);
        }

        // Advance application stage
        await tx
          .update(applications)
          .set({
            currentStageId: dto.nextStageId,
            status: stage.stageType === 'hired' ? 'hired' : 'active',
            version: app.version + 1,
            updatedAt: now,
          })
          .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)));
      } else if (dto.decision === 'rejected') {
        await tx
          .update(applications)
          .set({
            status: 'rejected',
            rejectionReason: dto.rejectionReason || 'Rejected after interview evaluation',
            version: app.version + 1,
            updatedAt: now,
          })
          .where(and(eq(applications.id, applicationId), eq(applications.tenantId, tenantId)));
      }

      // 3. Record Interview Decision
      const [decisionRecord] = await tx
        .insert(interviewDecisions)
        .values({
          id: decisionId,
          tenantId,
          applicationId,
          decidedBy: userId,
          decision: dto.decision,
          decisionNotes: dto.decisionNotes || null,
          nextStageId: dto.nextStageId || null,
          rejectionReason: dto.rejectionReason || null,
          decidedAt: now,
        })
        .returning();

      // 4. Record Candidate Activity Timeline
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: app.candidateId,
        applicationId,
        actorId: userId,
        actorType: 'user',
        action: 'hiring_decision_made',
        metadata: {
          decision: dto.decision,
          nextStageId: dto.nextStageId || null,
          rejectionReason: dto.rejectionReason || null,
          decisionNotes: dto.decisionNotes || null,
        },
      });

      // 5. Transactional Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'interview.decision_made',
          aggregateType: 'application',
          aggregateId: applicationId,
          payload: {
            applicationId,
            candidateId: app.candidateId,
            jobId: app.jobId,
            decidedBy: userId,
            decision: dto.decision,
            nextStageId: dto.nextStageId || null,
          },
        },
        tx
      );

      // 6. Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'interview_decision.submitted',
        entityType: 'application',
        entityId: applicationId,
        diff: {
          decision: dto.decision,
          nextStageId: dto.nextStageId || null,
          status: dto.decision === 'rejected' ? 'rejected' : 'active',
        },
      });

      return decisionRecord;
    });
  }
}
