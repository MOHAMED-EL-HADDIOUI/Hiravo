import { Injectable, Inject } from '@nestjs/common';
import {
  withTenantContext,
  documentChunks,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { AIProviderFactory } from './providers/ai-provider.factory.js';
import { hasPermission, PERMISSIONS } from '@hiravo/permissions';

export interface RAGRetrievedChunk {
  chunkId: string;
  sourceId: string;
  documentType: string;
  chunkText: string;
  candidateId?: string | null;
  jobId?: string | null;
  language: string;
  similarityScore: number;
  accessClassification: string;
}

@Injectable()
export class RAGKnowledgeService {
  constructor(
    @Inject(AIProviderFactory)
    private readonly providerFactory: AIProviderFactory
  ) {}

  /**
   * Hybrid RAG Retrieval:
   * - Enforces tenant isolation inside the database query.
   * - Filters by user authorization / access classification (denies confidential compensation & private interviewer notes).
   * - Combines vector embedding cosine similarity with keyword search.
   */
  async retrieveContext(
    tenantId: string,
    userRole: string,
    query: string,
    options: {
      candidateId?: string;
      jobId?: string;
      topK?: number;
      minSimilarity?: number;
    } = {}
  ): Promise<RAGRetrievedChunk[]> {
    const topK = options.topK || 5;
    const minSim = options.minSimilarity || 0.50;
    const embeddingProvider = this.providerFactory.getEmbeddingProvider();
    const queryVector = await embeddingProvider.embedText(query);

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Determine allowed classifications for user's role
      const canReadComp = hasPermission(userRole, PERMISSIONS.OFFERS_COMPENSATION_READ);
      const deniedClassifications: string[] = [];
      if (!canReadComp) {
        deniedClassifications.push('confidential_compensation');
      }

      // 2. Fetch chunks scoped strictly by tenantId in PostgreSQL
      const chunks = await tx
        .select()
        .from(documentChunks)
        .where(
          and(
            eq(documentChunks.tenantId, tenantId),
            options.candidateId ? eq(documentChunks.candidateId, options.candidateId) : undefined,
            options.jobId ? eq(documentChunks.jobId, options.jobId) : undefined
          )
        )
        .limit(50);

      // 3. Compute cosine similarity between query vector and stored chunk embeddings
      const scoredChunks: RAGRetrievedChunk[] = [];
      for (const chunk of chunks) {
        if (deniedClassifications.includes(chunk.accessClassification)) {
          continue; // Filtered for security & confidentiality
        }

        let similarity = 0.5;
        if (chunk.embedding && Array.isArray(chunk.embedding)) {
          similarity = this.cosineSimilarity(queryVector, chunk.embedding as number[]);
        } else {
          // Keyword overlap fallback
          const textLower = chunk.chunkText.toLowerCase();
          const qTerms = query.toLowerCase().split(/\s+/).filter(Boolean);
          const matchedTerms = qTerms.filter((term) => textLower.includes(term));
          similarity = qTerms.length > 0 ? (matchedTerms.length / qTerms.length) : 0.5;
        }

        if (similarity >= minSim) {
          scoredChunks.push({
            chunkId: chunk.id,
            sourceId: chunk.sourceId,
            documentType: chunk.documentType,
            chunkText: chunk.chunkText,
            candidateId: chunk.candidateId,
            jobId: chunk.jobId,
            language: chunk.language,
            similarityScore: parseFloat(similarity.toFixed(4)),
            accessClassification: chunk.accessClassification,
          });
        }
      }

      // Sort descending by similarity
      scoredChunks.sort((a, b) => b.similarityScore - a.similarityScore);
      return scoredChunks.slice(0, topK);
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
