import { Injectable, NotFoundException, Inject } from '@nestjs/common';
import {
  withTenantContext,
  interviewRounds,
  interviewKits,
  interviewKitVersions,
  interviewQuestions,
} from '@hiravo/db';
import { eq, and, asc } from 'drizzle-orm';
import crypto from 'node:crypto';
import { CreateInterviewRoundDto, CreateInterviewKitDto } from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class InterviewRoundsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService
  ) {}

  async createRound(tenantId: string, userId: string, dto: CreateInterviewRoundDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const roundId = crypto.randomUUID();
      const [round] = await tx
        .insert(interviewRounds)
        .values({
          id: roundId,
          tenantId,
          jobId: dto.jobId || null,
          name: dto.name,
          description: dto.description || null,
          roundOrder: dto.roundOrder ?? 1,
          interviewType: dto.interviewType || 'remote',
          defaultDurationMinutes: dto.defaultDurationMinutes || 45,
          isFeedbackMandatory: dto.isFeedbackMandatory ?? true,
          evaluationCriteria: dto.evaluationCriteria || [],
          passingRequirements: dto.passingRequirements || null,
        })
        .returning();

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'interview_round.created',
        entityType: 'interview_round',
        entityId: roundId,
        diff: { after: round },
      });

      return round;
    });
  }

  async getRounds(tenantId: string, jobId?: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const conditions = [eq(interviewRounds.tenantId, tenantId)];
      if (jobId) {
        conditions.push(eq(interviewRounds.jobId, jobId));
      }

      return await tx
        .select()
        .from(interviewRounds)
        .where(and(...conditions))
        .orderBy(asc(interviewRounds.roundOrder));
    });
  }

  async getRoundById(tenantId: string, id: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [round] = await tx
        .select()
        .from(interviewRounds)
        .where(and(eq(interviewRounds.id, id), eq(interviewRounds.tenantId, tenantId)))
        .limit(1);

      if (!round) {
        throw new NotFoundException(`Interview round ${id} not found`);
      }

      return round;
    });
  }

  async createKit(tenantId: string, userId: string, dto: CreateInterviewKitDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const kitId = crypto.randomUUID();

      const [kit] = await tx
        .insert(interviewKits)
        .values({
          id: kitId,
          tenantId,
          name: dto.name,
          description: dto.description || null,
          objectives: dto.objectives || null,
          instructions: dto.instructions || null,
          version: 1,
        })
        .returning();

      // Insert questions
      const createdQuestions: any[] = [];
      if (dto.questions && dto.questions.length > 0) {
        for (const q of dto.questions) {
          const qId = crypto.randomUUID();
          const [question] = await tx
            .insert(interviewQuestions)
            .values({
              id: qId,
              tenantId,
              kitId,
              questionText: q.questionText,
              questionType: q.questionType,
              competencyCategory: q.competencyCategory,
              expectedEvidence: q.expectedEvidence || null,
              options: q.options || [],
              displayOrder: q.displayOrder || 0,
              isRequired: q.isRequired ?? true,
            })
            .returning();
          createdQuestions.push(question);
        }
      }

      // Preserve historical version snapshot
      const versionId = crypto.randomUUID();
      await tx.insert(interviewKitVersions).values({
        id: versionId,
        tenantId,
        kitId,
        version: 1,
        snapshot: {
          kit,
          questions: createdQuestions,
        },
      });

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'interview_kit.created',
        entityType: 'interview_kit',
        entityId: kitId,
        diff: { kit, questionsCount: createdQuestions.length },
      });

      return {
        ...kit,
        questions: createdQuestions,
        currentVersionId: versionId,
      };
    });
  }

  async getKits(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select()
        .from(interviewKits)
        .where(eq(interviewKits.tenantId, tenantId))
        .orderBy(asc(interviewKits.name));
    });
  }

  async getKitById(tenantId: string, id: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [kit] = await tx
        .select()
        .from(interviewKits)
        .where(and(eq(interviewKits.id, id), eq(interviewKits.tenantId, tenantId)))
        .limit(1);

      if (!kit) {
        throw new NotFoundException(`Interview kit ${id} not found`);
      }

      const questions = await tx
        .select()
        .from(interviewQuestions)
        .where(and(eq(interviewQuestions.kitId, id), eq(interviewQuestions.tenantId, tenantId)))
        .orderBy(asc(interviewQuestions.displayOrder));

      const versions = await tx
        .select()
        .from(interviewKitVersions)
        .where(and(eq(interviewKitVersions.kitId, id), eq(interviewKitVersions.tenantId, tenantId)))
        .orderBy(asc(interviewKitVersions.version));

      return {
        ...kit,
        questions,
        versions,
      };
    });
  }
}
