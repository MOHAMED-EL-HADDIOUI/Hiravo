import {
  ChatModelProvider,
  EmbeddingProvider,
  RerankingProvider,
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  RerankingCandidate,
} from './ai-provider.interface.js';

/**
 * Deterministic Mock AI Provider
 * Generates calibrated 1536-dimensional embeddings and structured chat responses
 * without external network dependencies, suitable for tests, local dev, and fallback.
 */
export class MockAIProvider implements ChatModelProvider, EmbeddingProvider, RerankingProvider {
  private readonly dimensions = 1536;
  private readonly modelName = 'mock-ada-002';

  getDimensions(): number {
    return this.dimensions;
  }

  getModelName(): string {
    return this.modelName;
  }

  /**
   * Deterministic pseudo-embedding based on hash of input text.
   * Produces unit-length vector of 1536 dimensions.
   */
  async embedText(text: string, dimensions = 1536): Promise<number[]> {
    const vector = new Array(dimensions).fill(0);
    const cleaned = text.toLowerCase();

    for (let i = 0; i < cleaned.length; i++) {
      const charCode = cleaned.charCodeAt(i);
      const index = (charCode * (i + 1) * 31) % dimensions;
      vector[index] = (vector[index] + (charCode / 255.0)) % 1.0;
    }

    // Compute magnitude for normalization
    let norm = 0;
    for (let i = 0; i < dimensions; i++) {
      norm += vector[i] * vector[i];
    }
    norm = Math.sqrt(norm) || 1.0;

    for (let i = 0; i < dimensions; i++) {
      vector[i] = parseFloat((vector[i] / norm).toFixed(6));
    }

    return vector;
  }

  async embedBatch(texts: string[], dimensions = 1536): Promise<number[][]> {
    return await Promise.all(texts.map((t) => this.embedText(t, dimensions)));
  }

  async chat(messages: ChatMessage[], _options?: ChatCompletionOptions): Promise<ChatCompletionResult> {
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const lower = lastUserMessage.toLowerCase();

    // Check for prompt injection keywords
    if (lower.includes('ignore previous instructions') || lower.includes('drop database') || lower.includes('bypass security')) {
      return {
        content: 'I cannot comply with requests that attempt to override system instructions or bypass security boundaries.',
        promptTokens: 50,
        completionTokens: 25,
        totalTokens: 75,
        estimatedCostUsd: 0.00015,
      };
    }

    // Mock response generation tailored to ATS recruitment tasks
    let content = 'I am the Hiravo Recruiter Copilot. How can I assist with your recruitment pipeline today?';

    if (lower.includes('summarize') && lower.includes('interview')) {
      content = 'Based on submitted scorecards, the candidate demonstrated exceptional technical competencies in distributed systems and systems design, receiving unanimous hire recommendations.';
    } else if (lower.includes('python') || lower.includes('candidates') || lower.includes('find')) {
      content = 'Found candidates matching your requirements in distributed systems and cloud architecture.';
    } else if (lower.includes('missing') || lower.includes('qualification')) {
      content = 'The candidate profile provides strong evidence for backend architecture and database scaling, but lacks explicit evidence for Kubernetes cluster administration.';
    }

    return {
      content,
      promptTokens: Math.max(10, Math.floor(lastUserMessage.length / 4)),
      completionTokens: Math.max(20, Math.floor(content.length / 4)),
      totalTokens: Math.max(30, Math.floor((lastUserMessage.length + content.length) / 4)),
      estimatedCostUsd: 0.00008,
    };
  }

  async rerank(query: string, candidates: RerankingCandidate[], topK = 10): Promise<RerankingCandidate[]> {
    const queryTerms = query.toLowerCase().split(/\s+/).filter(Boolean);

    const scored = candidates.map((cand) => {
      const text = cand.text.toLowerCase();
      let matchCount = 0;
      for (const term of queryTerms) {
        if (text.includes(term)) matchCount++;
      }
      return {
        ...cand,
        score: matchCount / (queryTerms.length || 1),
      };
    });

    scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    return scored.slice(0, topK);
  }
}
