import { Injectable, Inject } from '@nestjs/common';
import {
  withTenantContext,
  candidates,
  documentChunks,
  recruiterSavedSearches,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { SemanticSearchQuery } from '@hiravo/contracts';
import { AIProviderFactory } from './providers/ai-provider.factory.js';

@Injectable()
export class SemanticSearchService {
  constructor(
    @Inject(AIProviderFactory)
    private readonly providerFactory: AIProviderFactory
  ) {}

  /**
   * Hybrid Candidate Search combining semantic vector matching, keyword full-text filters, and metadata.
   */
  async searchCandidates(tenantId: string, query: SemanticSearchQuery) {
    const embeddingProvider = this.providerFactory.getEmbeddingProvider();
    const queryVector = await embeddingProvider.embedText(query.query);

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch Candidates within Tenant
      const allCandidates = await tx
        .select()
        .from(candidates)
        .where(eq(candidates.tenantId, tenantId))
        .limit(query.limit + 10);

      // 2. Fetch relevant document chunks within tenant
      const chunks = await tx
        .select()
        .from(documentChunks)
        .where(
          and(
            eq(documentChunks.tenantId, tenantId),
            query.language ? eq(documentChunks.language, query.language) : undefined
          )
        )
        .limit(100);

      const terms = query.query.toLowerCase().split(/\s+/).filter(Boolean);

      // 3. Score candidate relevance
      const results = allCandidates.map((cand) => {
        const fullName = `${cand.firstName} ${cand.lastName}`.toLowerCase();
        const candSkills = ((cand.skills as string[]) || []).map((s) => s.toLowerCase());

        let keywordMatches = 0;
        for (const term of terms) {
          if (fullName.includes(term) || candSkills.some((s) => s.includes(term))) {
            keywordMatches++;
          }
        }

        // Semantic chunk score
        const candChunks = chunks.filter((c) => c.candidateId === cand.id);
        let semanticScore = 0.5;
        if (candChunks.length > 0 && candChunks[0].embedding) {
          semanticScore = this.cosineSimilarity(queryVector, candChunks[0].embedding as number[]);
        }

        const keywordScore = terms.length > 0 ? keywordMatches / terms.length : 0.5;
        const hybridRelevance = parseFloat((semanticScore * 0.6 + keywordScore * 0.4).toFixed(3));

        return {
          candidateId: cand.id,
          fullName: `${cand.firstName} ${cand.lastName}`.trim(),
          email: cand.email,
          location: cand.location,
          skills: cand.skills,
          relevanceScore: hybridRelevance,
          matchedSnippet: candChunks[0]?.chunkText ? candChunks[0].chunkText.slice(0, 150) + '...' : undefined,
          language: candChunks[0]?.language || 'en',
        };
      });

      // Filter and rank
      results.sort((a, b) => b.relevanceScore - a.relevanceScore);
      return {
        query: query.query,
        total: results.length,
        results: results.slice(query.offset, query.offset + query.limit),
      };
    });
  }

  /**
   * Saves a recruiter search query with optional automated match alerts.
   */
  async saveSearch(tenantId: string, userId: string, name: string, query: string, filters: Record<string, unknown>, alerts = false) {
    return await withTenantContext(tenantId, async (tx) => {
      const [saved] = await tx
        .insert(recruiterSavedSearches)
        .values({
          id: crypto.randomUUID(),
          tenantId,
          userId,
          name,
          searchQuery: query,
          filters: filters as any,
          alertsEnabled: alerts,
        })
        .returning();
      return saved;
    });
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
  }
}
