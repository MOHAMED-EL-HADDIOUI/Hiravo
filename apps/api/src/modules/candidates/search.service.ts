import { Injectable } from '@nestjs/common';
import {
  withTenantContext,
  candidates,
  applications,
  candidateEmbeddings,
} from '@hiravo/db';
import { eq, and, sql, desc } from 'drizzle-orm';
import crypto from 'node:crypto';
import { IntelligentSearchDto } from '@hiravo/contracts';

@Injectable()
export class SearchService {
  /**
   * Performs hybrid candidate search using PostgreSQL Full-Text Search (tsvector),
   * trigram fuzzy similarity (pg_trgm), and structured faceted filtering.
   */
  async searchCandidates(tenantId: string, dto: IntelligentSearchDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const conditions = [
        eq(candidates.tenantId, tenantId),
        eq(candidates.isMerged, false),
      ];

      // 1. Text Search: tsvector FTS + pg_trgm fuzzy matching
      if (dto.query && dto.query.trim().length > 0) {
        const q = dto.query.trim();
        conditions.push(
          sql`(
            ${candidates.searchDocument} @@ plainto_tsquery('english', ${q})
            OR
            similarity(${candidates.firstName} || ' ' || ${candidates.lastName}, ${q}) >= 0.3
            OR
            ${candidates.firstName} ILIKE ${`%${q}%`}
            OR
            ${candidates.lastName} ILIKE ${`%${q}%`}
            OR
            ${candidates.email} ILIKE ${`%${q}%`}
          )`
        );
      }

      // 2. Location Filter
      if (dto.location) {
        conditions.push(sql`${candidates.location} ILIKE ${`%${dto.location}%`}`);
      }

      // 3. Tags Filter (JSONB containment)
      if (dto.tags && dto.tags.length > 0) {
        conditions.push(sql`${candidates.tags} @> ${JSON.stringify(dto.tags)}::jsonb`);
      }

      // 4. Skills Filter (JSONB containment)
      if (dto.skills && dto.skills.length > 0) {
        conditions.push(sql`${candidates.skills} @> ${JSON.stringify(dto.skills)}::jsonb`);
      }

      // 5. Stage & Recruiter Application Filters
      let results: any[];

      if (dto.stageId || dto.recruiterId) {
        const appConditions = [
          eq(applications.tenantId, tenantId),
          eq(applications.isArchived, false),
        ];

        if (dto.stageId) {
          appConditions.push(eq(applications.currentStageId, dto.stageId));
        }
        if (dto.recruiterId) {
          appConditions.push(eq(applications.assignedRecruiterId, dto.recruiterId));
        }

        results = await tx
          .select({
            candidate: candidates,
            applicationId: applications.id,
            jobId: applications.jobId,
            currentStageId: applications.currentStageId,
            assignedRecruiterId: applications.assignedRecruiterId,
          })
          .from(candidates)
          .innerJoin(
            applications,
            and(eq(applications.candidateId, candidates.id), ...appConditions)
          )
          .where(and(...conditions))
          .orderBy(desc(candidates.createdAt))
          .limit(dto.limit || 20)
          .offset(dto.offset || 0);
      } else {
        const candidateRows = await tx
          .select()
          .from(candidates)
          .where(and(...conditions))
          .orderBy(desc(candidates.createdAt))
          .limit(dto.limit || 20)
          .offset(dto.offset || 0);

        results = candidateRows.map((c) => ({ candidate: c }));
      }

      return {
        total: results.length,
        items: results.map((r) => r.candidate),
      };
    });
  }

  /**
   * Stores candidate vector embeddings for semantic search.
   */
  async saveCandidateEmbedding(
    tenantId: string,
    candidateId: string,
    embedding: number[],
    model: string = 'text-embedding-3-small'
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      const embeddingString = `[${embedding.join(',')}]`;
      const [record] = await tx
        .insert(candidateEmbeddings)
        .values({
          id: crypto.randomUUID(),
          tenantId,
          candidateId,
          embeddingModel: model,
          vectorDimensions: embedding.length,
          embedding: sql`${embeddingString}::vector`,
        })
        .returning();

      return record;
    });
  }

  /**
   * Performs semantic vector search on candidates via cosine distance (<=>).
   */
  async searchSemanticCandidates(
    tenantId: string,
    queryEmbedding: number[],
    limit: number = 10
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      const vectorStr = `[${queryEmbedding.join(',')}]`;
      const records = await tx
        .select({
          candidate: candidates,
          similarityScore: sql<number>`1 - (${candidateEmbeddings.embedding} <=> ${vectorStr}::vector)`,
        })
        .from(candidateEmbeddings)
        .innerJoin(candidates, and(eq(candidates.id, candidateEmbeddings.candidateId), eq(candidates.tenantId, tenantId)))
        .where(
          and(
            eq(candidateEmbeddings.tenantId, tenantId),
            eq(candidates.isMerged, false)
          )
        )
        .orderBy(sql`${candidateEmbeddings.embedding} <=> ${vectorStr}::vector`)
        .limit(limit);

      return records;
    });
  }
}
