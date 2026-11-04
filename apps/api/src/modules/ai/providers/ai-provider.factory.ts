import { Injectable } from '@nestjs/common';
import {
  ChatModelProvider,
  EmbeddingProvider,
  RerankingProvider,
} from './ai-provider.interface.js';
import { MockAIProvider } from './mock-ai.provider.js';

@Injectable()
export class AIProviderFactory {
  private defaultMockProvider = new MockAIProvider();

  getChatProvider(_provider = 'mock', _config?: Record<string, unknown>): ChatModelProvider {
    return this.defaultMockProvider;
  }

  getEmbeddingProvider(_provider = 'mock', _config?: Record<string, unknown>): EmbeddingProvider {
    return this.defaultMockProvider;
  }

  getRerankingProvider(_provider = 'mock', _config?: Record<string, unknown>): RerankingProvider {
    return this.defaultMockProvider;
  }
}
