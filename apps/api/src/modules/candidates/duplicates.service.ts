import { Injectable, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import {
  withTenantContext,
  candidates,
  applications,
  attachments,
  candidateNotes,
  candidateActivity,
  gdprConsents,
  candidateDuplicateMatches,
  candidateMergeHistory,
} from '@hiravo/db';
import { eq, and, sql, or, ne, inArray } from 'drizzle-orm';
import crypto from 'node:crypto';
import { MergeCandidatesDto } from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class DuplicateDetectionService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Scans a specific candidate for exact and fuzzy duplicates within the tenant.
   */
  async findDuplicatesForCandidate(tenantId: string, candidateId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [target] = await tx
        .select()
        .from(candidates)
        .where(
          and(
            eq(candidates.id, candidateId),
            eq(candidates.tenantId, tenantId),
            eq(candidates.isMerged, false)
          )
        )
        .limit(1);

      if (!target) {
        throw new NotFoundException(`Candidate ${candidateId} not found`);
      }

      const targetFullName = `${target.firstName} ${target.lastName}`.trim();
      const targetEmail = target.email.toLowerCase().trim();
      const targetPhone = target.phone ? target.phone.replace(/[^0-9+]/g, '') : null;

      // 1. Exact Email Match (other candidates)
      const exactEmailMatches = await tx
        .select()
        .from(candidates)
        .where(
          and(
            eq(candidates.tenantId, tenantId),
            ne(candidates.id, candidateId),
            eq(candidates.isMerged, false),
            sql`LOWER(TRIM(${candidates.email})) = ${targetEmail}`
          )
        );

      // 2. Exact Phone Match
      let exactPhoneMatches: typeof exactEmailMatches = [];
      if (targetPhone && targetPhone.length >= 7) {
        exactPhoneMatches = await tx
          .select()
          .from(candidates)
          .where(
            and(
              eq(candidates.tenantId, tenantId),
              ne(candidates.id, candidateId),
              eq(candidates.isMerged, false),
              sql`REGEXP_REPLACE(COALESCE(${candidates.phone}, ''), '[^0-9+]', '', 'g') = ${targetPhone}`
            )
          );
      }

      // 3. Trigram Fuzzy Name Matches using pg_trgm similarity
      const fuzzyMatches = await tx
        .select({
          candidate: candidates,
          similarity: sql<number>`similarity(${candidates.firstName} || ' ' || ${candidates.lastName}, ${targetFullName})`,
        })
        .from(candidates)
        .where(
          and(
            eq(candidates.tenantId, tenantId),
            ne(candidates.id, candidateId),
            eq(candidates.isMerged, false),
            sql`similarity(${candidates.firstName} || ' ' || ${candidates.lastName}, ${targetFullName}) >= 0.35`
          )
        )
        .orderBy(sql`similarity DESC`);

      const results = new Map<
        string,
        {
          duplicateCandidate: any;
          matchType: 'exact_email' | 'exact_phone' | 'fuzzy_name';
          confidenceScore: number;
          matchReasons: string[];
        }
      >();

      for (const m of exactEmailMatches) {
        results.set(m.id, {
          duplicateCandidate: m,
          matchType: 'exact_email',
          confidenceScore: 100.0,
          matchReasons: [`Exact email match: ${targetEmail}`],
        });
      }

      for (const m of exactPhoneMatches) {
        const existing = results.get(m.id);
        if (existing) {
          existing.matchReasons.push(`Exact phone match: ${targetPhone}`);
        } else {
          results.set(m.id, {
            duplicateCandidate: m,
            matchType: 'exact_phone',
            confidenceScore: 95.0,
            matchReasons: [`Exact phone match: ${targetPhone}`],
          });
        }
      }

      for (const { candidate: m, similarity } of fuzzyMatches) {
        const score = Math.round(Number(similarity) * 100 * 100) / 100;
        const reason = `Fuzzy name similarity (${score}%): "${targetFullName}" vs "${m.firstName} ${m.lastName}"`;
        const existing = results.get(m.id);
        if (existing) {
          existing.matchReasons.push(reason);
        } else {
          results.set(m.id, {
            duplicateCandidate: m,
            matchType: 'fuzzy_name',
            confidenceScore: score,
            matchReasons: [reason],
          });
        }
      }

      return Array.from(results.values());
    });
  }

  /**
   * Scans all candidate pairs in tenant and records detected duplicates into candidate_duplicate_matches
   */
  async scanTenantDuplicates(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const activeCandidates = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.tenantId, tenantId), eq(candidates.isMerged, false)));

      let detectedCount = 0;

      for (let i = 0; i < activeCandidates.length; i++) {
        for (let j = i + 1; j < activeCandidates.length; j++) {
          const c1 = activeCandidates[i];
          const c2 = activeCandidates[j];

          const isExactEmail = c1.email.toLowerCase().trim() === c2.email.toLowerCase().trim();
          const p1 = c1.phone?.replace(/[^0-9+]/g, '');
          const p2 = c2.phone?.replace(/[^0-9+]/g, '');
          const isExactPhone = p1 && p2 && p1.length >= 7 && p1 === p2;

          let matchType: 'exact_email' | 'exact_phone' | 'fuzzy_name' | null = null;
          let confidenceScore = 0;
          const matchReasons: string[] = [];

          if (isExactEmail) {
            matchType = 'exact_email';
            confidenceScore = 100.0;
            matchReasons.push(`Exact email match: ${c1.email}`);
          } else if (isExactPhone) {
            matchType = 'exact_phone';
            confidenceScore = 95.0;
            matchReasons.push(`Exact phone match: ${p1}`);
          }

          if (matchType) {
            await tx
              .insert(candidateDuplicateMatches)
              .values({
                id: crypto.randomUUID(),
                tenantId,
                primaryCandidateId: c1.id,
                duplicateCandidateId: c2.id,
                matchType,
                confidenceScore: confidenceScore.toFixed(2),
                matchReasons,
                status: 'pending',
              })
              .onConflictDoNothing();

            detectedCount++;
          }
        }
      }

      return { detectedCount };
    });
  }

  /**
   * Gets pending candidate duplicate matches for review
   */
  async getPendingDuplicates(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const matches = await tx
        .select()
        .from(candidateDuplicateMatches)
        .where(
          and(
            eq(candidateDuplicateMatches.tenantId, tenantId),
            eq(candidateDuplicateMatches.status, 'pending')
          )
        );

      if (matches.length === 0) return [];

      const candidateIds = Array.from(
        new Set(matches.flatMap((m) => [m.primaryCandidateId, m.duplicateCandidateId]))
      );

      const candidateList = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.tenantId, tenantId), inArray(candidates.id, candidateIds)));

      const candMap = new Map(candidateList.map((c) => [c.id, c]));

      return matches.map((m) => ({
        ...m,
        primaryCandidate: candMap.get(m.primaryCandidateId) || null,
        duplicateCandidate: candMap.get(m.duplicateCandidateId) || null,
      }));
    });
  }

  /**
   * Safely merges duplicate candidate into primary candidate in a single atomic transaction.
   * Preserves applications, attachments, GDPR consents, notes, activities.
   * Records candidate_merge_history and emits outbox event.
   */
  async mergeCandidates(tenantId: string, userId: string, dto: MergeCandidatesDto) {
    if (dto.primaryCandidateId === dto.duplicateCandidateId) {
      throw new BadRequestException('Primary candidate and duplicate candidate cannot be the same');
    }

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch both candidates
      const [primary] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, dto.primaryCandidateId), eq(candidates.tenantId, tenantId)))
        .limit(1);

      const [duplicate] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, dto.duplicateCandidateId), eq(candidates.tenantId, tenantId)))
        .limit(1);

      if (!primary) {
        throw new NotFoundException(`Primary candidate ${dto.primaryCandidateId} not found`);
      }
      if (!duplicate) {
        throw new NotFoundException(`Duplicate candidate ${dto.duplicateCandidateId} not found`);
      }

      if (primary.isMerged) {
        throw new BadRequestException(`Primary candidate ${dto.primaryCandidateId} is already merged`);
      }
      if (duplicate.isMerged) {
        throw new BadRequestException(`Duplicate candidate ${dto.duplicateCandidateId} is already merged`);
      }

      // 2. Fetch duplicate candidate's related records for immutable snapshot
      const dupApps = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.candidateId, duplicate.id), eq(applications.tenantId, tenantId)));

      const dupAttachments = await tx
        .select()
        .from(attachments)
        .where(
          and(
            eq(attachments.entityId, duplicate.id),
            eq(attachments.entityType, 'candidate'),
            eq(attachments.tenantId, tenantId)
          )
        );

      const dupNotes = await tx
        .select()
        .from(candidateNotes)
        .where(and(eq(candidateNotes.candidateId, duplicate.id), eq(candidateNotes.tenantId, tenantId)));

      const dupConsents = await tx
        .select()
        .from(gdprConsents)
        .where(and(eq(gdprConsents.candidateId, duplicate.id), eq(gdprConsents.tenantId, tenantId)));

      const snapshot = {
        candidate: duplicate,
        applications: dupApps,
        attachments: dupAttachments,
        notes: dupNotes,
        gdprConsents: dupConsents,
      };

      // 3. Combine Tags, Skills, Employment History, Education
      const primaryTags = (primary.tags as string[]) || [];
      const dupTags = (duplicate.tags as string[]) || [];
      const combinedTags = Array.from(new Set([...primaryTags, ...dupTags]));

      const primarySkills = (primary.skills as string[]) || [];
      const dupSkills = (duplicate.skills as string[]) || [];
      const combinedSkills = Array.from(new Set([...primarySkills, ...dupSkills]));

      const primaryEmployment = (primary.employmentHistory as any[]) || [];
      const dupEmployment = (duplicate.employmentHistory as any[]) || [];
      const combinedEmployment = [...primaryEmployment, ...dupEmployment];

      const primaryEducation = (primary.education as any[]) || [];
      const dupEducation = (duplicate.education as any[]) || [];
      const combinedEducation = [...primaryEducation, ...dupEducation];

      // 4. Update surviving primary candidate with combined profile data
      const [updatedPrimary] = await tx
        .update(candidates)
        .set({
          tags: combinedTags,
          skills: combinedSkills,
          employmentHistory: combinedEmployment,
          education: combinedEducation,
          phone: primary.phone || duplicate.phone,
          location: primary.location || duplicate.location,
          linkedinUrl: primary.linkedinUrl || duplicate.linkedinUrl,
          githubUrl: primary.githubUrl || duplicate.githubUrl,
          portfolioUrl: primary.portfolioUrl || duplicate.portfolioUrl,
          updatedAt: new Date(),
        })
        .where(and(eq(candidates.id, primary.id), eq(candidates.tenantId, tenantId)))
        .returning();

      // 5. Re-link Applications to primary candidate
      if (dupApps.length > 0) {
        await tx
          .update(applications)
          .set({ candidateId: primary.id, updatedAt: new Date() })
          .where(and(eq(applications.candidateId, duplicate.id), eq(applications.tenantId, tenantId)));
      }

      // 6. Re-link Attachments to primary candidate
      if (dupAttachments.length > 0) {
        await tx
          .update(attachments)
          .set({ entityId: primary.id })
          .where(
            and(
              eq(attachments.entityId, duplicate.id),
              eq(attachments.entityType, 'candidate'),
              eq(attachments.tenantId, tenantId)
            )
          );
      }

      // 7. Re-link Notes to primary candidate
      if (dupNotes.length > 0) {
        await tx
          .update(candidateNotes)
          .set({ candidateId: primary.id, updatedAt: new Date() })
          .where(and(eq(candidateNotes.candidateId, duplicate.id), eq(candidateNotes.tenantId, tenantId)));
      }

      // 8. Re-link Activity Timeline to primary candidate
      await tx
        .update(candidateActivity)
        .set({ candidateId: primary.id })
        .where(and(eq(candidateActivity.candidateId, duplicate.id), eq(candidateActivity.tenantId, tenantId)));

      // 9. Re-link GDPR Consents to primary candidate
      if (dupConsents.length > 0) {
        await tx
          .update(gdprConsents)
          .set({ candidateId: primary.id })
          .where(and(eq(gdprConsents.candidateId, duplicate.id), eq(gdprConsents.tenantId, tenantId)));
      }

      // 10. Mark duplicate candidate as merged (tombstoned)
      await tx
        .update(candidates)
        .set({
          isMerged: true,
          mergedIntoCandidateId: primary.id,
          updatedAt: new Date(),
        })
        .where(and(eq(candidates.id, duplicate.id), eq(candidates.tenantId, tenantId)));

      // 11. Record in Candidate Merge History
      const mergeHistoryId = crypto.randomUUID();
      await tx.insert(candidateMergeHistory).values({
        id: mergeHistoryId,
        tenantId,
        survivingCandidateId: primary.id,
        mergedCandidateId: duplicate.id,
        mergedBy: userId,
        snapshot,
        mergedAt: new Date(),
      });

      // 12. Record in Candidate Activity Timeline on primary candidate
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: primary.id,
        actorId: userId,
        actorType: 'user',
        action: 'candidate_merged',
        metadata: {
          mergedCandidateId: duplicate.id,
          mergedCandidateName: `${duplicate.firstName} ${duplicate.lastName}`,
          mergedCandidateEmail: duplicate.email,
          reassignedApplicationsCount: dupApps.length,
          reassignedAttachmentsCount: dupAttachments.length,
        },
        createdAt: new Date(),
      });

      // 13. Update duplicate match status
      await tx
        .update(candidateDuplicateMatches)
        .set({
          status: 'merged',
          reviewedBy: userId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(candidateDuplicateMatches.tenantId, tenantId),
            or(
              and(
                eq(candidateDuplicateMatches.primaryCandidateId, primary.id),
                eq(candidateDuplicateMatches.duplicateCandidateId, duplicate.id)
              ),
              and(
                eq(candidateDuplicateMatches.primaryCandidateId, duplicate.id),
                eq(candidateDuplicateMatches.duplicateCandidateId, primary.id)
              )
            )
          )
        );

      // 14. Transactional Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'candidate.merged',
          aggregateType: 'candidate',
          aggregateId: primary.id,
          payload: {
            survivingCandidateId: primary.id,
            mergedCandidateId: duplicate.id,
            mergedBy: userId,
          },
        },
        tx
      );

      // 15. Immutable Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'candidate.merged',
        entityType: 'candidate',
        entityId: primary.id,
        diff: {
          survivingCandidateId: primary.id,
          mergedCandidateId: duplicate.id,
          applicationsCount: dupApps.length,
        },
      });

      return {
        survivingCandidate: updatedPrimary,
        mergedCandidateId: duplicate.id,
        mergedAt: new Date(),
      };
    });
  }

  /**
   * Dismisses a duplicate candidate match as a false positive
   */
  async dismissDuplicateMatch(tenantId: string, userId: string, matchId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [updated] = await tx
        .update(candidateDuplicateMatches)
        .set({
          status: 'dismissed',
          reviewedBy: userId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(candidateDuplicateMatches.id, matchId),
            eq(candidateDuplicateMatches.tenantId, tenantId)
          )
        )
        .returning();

      if (!updated) {
        throw new NotFoundException(`Duplicate match ${matchId} not found`);
      }

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'candidate_duplicate.dismissed',
        entityType: 'candidate_duplicate_match',
        entityId: matchId,
      });

      return updated;
    });
  }
}
