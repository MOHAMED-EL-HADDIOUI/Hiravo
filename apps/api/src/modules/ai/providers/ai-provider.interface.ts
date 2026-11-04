import { SupportedLanguage } from '@hiravo/contracts';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatCompletionOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  tools?: Array<{
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }>;
}

export interface ChatCompletionResult {
  content: string;
  toolCalls?: Array<{
    name: string;
    arguments: Record<string, unknown>;
  }>;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface ChatModelProvider {
  chat(messages: ChatMessage[], options?: ChatCompletionOptions): Promise<ChatCompletionResult>;
}

export interface EmbeddingProvider {
  embedText(text: string, dimensions?: number): Promise<number[]>;
  embedBatch(texts: string[], dimensions?: number): Promise<number[][]>;
  getDimensions(): number;
  getModelName(): string;
}

export interface LanguageDetectionResult {
  language: SupportedLanguage;
  confidence: number;
}

export interface RerankingCandidate {
  id: string;
  text: string;
  score?: number;
}

export interface RerankingProvider {
  rerank(query: string, candidates: RerankingCandidate[], topK?: number): Promise<RerankingCandidate[]>;
}
