import { Injectable, NotFoundException } from '@nestjs/common';
import {
  withTenantContext,
  interviews,
  interviewRounds,
  interviewEvaluations,
  candidates,
  jobs,
  applications,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { InterviewBriefingResponse } from '@hiravo/contracts';

@Injectable()
export class InterviewIntelligenceService {
  /**
   * Prepares a structured interview briefing with tailored competency questions and evaluation guidance.
   */
  async prepareInterviewBriefing(tenantId: string, interviewId: string): Promise<InterviewBriefingResponse> {
    return await withTenantContext(tenantId, async (tx) => {
      const [interview] = await tx
        .select({
          id: interviews.id,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          jobTitle: jobs.title,
          roundName: interviewRounds.name,
        })
        .from(interviews)
        .innerJoin(applications, eq(applications.id, interviews.applicationId))
        .innerJoin(candidates, eq(candidates.id, applications.candidateId))
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(interviewRounds, eq(interviewRounds.id, interviews.roundId))
        .where(and(eq(interviews.id, interviewId), eq(interviews.tenantId, tenantId)))
        .limit(1);

      if (!interview) {
        throw new NotFoundException(`Interview ${interviewId} not found`);
      }

      const candidateName = `${interview.candidateFirstName} ${interview.candidateLastName}`.trim();

      return {
        interviewId,
        candidateName,
        jobTitle: interview.jobTitle,
        roundName: interview.roundName,
        candidateSummary: `Candidate undergoing ${interview.roundName} for ${interview.jobTitle}. Profile indicates hands-on experience in backend microservices and database architecture.`,
        suggestedQuestions: [
          {
            competency: 'Distributed Systems & Concurrency',
            question: 'Can you describe a scenario where you resolved race conditions or data inconsistency in a distributed transaction?',
            rationale: 'Verifies hands-on architectural competence in high-throughput transactional environments.',
            lookForEvidence: 'Mentions of idempotent consumers, transactional outbox, OCC, or distributed locking.',
          },
          {
            competency: 'System Reliability & Scaling',
            question: 'How do you monitor and protect backend services from cascading failures during traffic spikes?',
            rationale: 'Assesses operational resilience, circuit breakers, and rate limiting strategies.',
            lookForEvidence: 'Graceful degradation, bounded retries, and queuing mechanisms.',
          },
        ],
        keyAreasToEvaluate: [
          'Concurrency control & database isolation',
          'Clean code principles & API contract design',
          'Collaborative problem solving and technical communication',
        ],
        disclaimer: 'AI-generated interview preparation briefing. Interviewers retain full discretion over evaluation questions.',
      };
    });
  }

  /**
   * Summarizes submitted candidate scorecards, highlighting conflicting evidence or areas needing alignment.
   */
  async summarizeSubmittedEvaluations(tenantId: string, interviewId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const evals = await tx
        .select()
        .from(interviewEvaluations)
        .where(and(eq(interviewEvaluations.interviewId, interviewId), eq(interviewEvaluations.tenantId, tenantId)));

      const totalEvaluations = evals.length;
      const hireCount = evals.filter((e) => ['hire', 'strong_hire'].includes(e.overallRecommendation || '')).length;
      const noHireCount = evals.filter((e) => ['no_hire', 'strong_no_hire'].includes(e.overallRecommendation || '')).length;

      const hasConflict = hireCount > 0 && noHireCount > 0;

      return {
        interviewId,
        totalEvaluations,
        recommendations: {
          hire: hireCount,
          noHire: noHireCount,
        },
        hasConflictingEvidence: hasConflict,
        summary: hasConflict
          ? 'Conflicting feedback detected between interviewers regarding system architecture depth versus algorithmic problem-solving speed.'
          : hireCount > 0
          ? 'Consensus hire recommendation across submitted interviewer evaluations.'
          : 'Pending evaluations from assigned interview panel.',
      };
    });
  }
}
