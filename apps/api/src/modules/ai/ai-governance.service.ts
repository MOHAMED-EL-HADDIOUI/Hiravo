import { Injectable } from '@nestjs/common';
import {
  withTenantContext,
  aiModelConfigs,
  aiUsageLogs,
} from '@hiravo/db';
import { eq, desc } from 'drizzle-orm';
import { AIModelConfig } from '@hiravo/contracts';

@Injectable()
export class AIGovernanceService {
  /**
   * Retrieves or initializes the tenant's AI model configuration.
   */
  async getConfig(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [config] = await tx
        .select()
        .from(aiModelConfigs)
        .where(eq(aiModelConfigs.tenantId, tenantId))
        .limit(1);

      if (!config) {
        return {
          provider: 'mock',
          modelName: 'mock-gpt-4',
          embeddingModelName: 'text-embedding-3-small',
          embeddingDimensions: 1536,
          maxMonthlyBudgetUsd: '100.00',
          rateLimitPerMinute: 60,
          isEnabled: true,
        };
      }

      return {
        ...config,
        apiKeyEncrypted: undefined, // Never expose secret keys to clients
      };
    });
  }

  /**
   * Updates the tenant's AI provider and budget configurations.
   */
  async updateConfig(tenantId: string, dto: AIModelConfig) {
    return await withTenantContext(tenantId, async (tx) => {
      const [updated] = await tx
        .insert(aiModelConfigs)
        .values({
          tenantId,
          provider: dto.provider,
          modelName: dto.modelName,
          endpointUrl: dto.endpointUrl,
          embeddingModelName: dto.embeddingModelName,
          embeddingDimensions: dto.embeddingDimensions,
          maxMonthlyBudgetUsd: dto.maxMonthlyBudgetUsd.toString(),
          rateLimitPerMinute: dto.rateLimitPerMinute,
          isEnabled: dto.isEnabled,
        })
        .onConflictDoUpdate({
          target: [aiModelConfigs.tenantId],
          set: {
            provider: dto.provider,
            modelName: dto.modelName,
            endpointUrl: dto.endpointUrl,
            embeddingModelName: dto.embeddingModelName,
            embeddingDimensions: dto.embeddingDimensions,
            maxMonthlyBudgetUsd: dto.maxMonthlyBudgetUsd.toString(),
            rateLimitPerMinute: dto.rateLimitPerMinute,
            isEnabled: dto.isEnabled,
            updatedAt: new Date(),
          },
        })
        .returning();

      return updated;
    });
  }

  /**
   * Aggregates AI usage, token consumption, and estimated expenditure metrics.
   */
  async getUsageMetrics(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const logs = await tx
        .select()
        .from(aiUsageLogs)
        .where(eq(aiUsageLogs.tenantId, tenantId))
        .orderBy(desc(aiUsageLogs.createdAt))
        .limit(50);

      let totalTokens = 0;
      let totalCostUsd = 0;
      let totalRequests = logs.length;
      let errorCount = 0;
      let abstainedCount = 0;

      for (const log of logs) {
        totalTokens += log.totalTokens || 0;
        totalCostUsd += parseFloat(log.estimatedCostUsd || '0');
        if (log.status === 'error') errorCount++;
        if (log.status === 'abstained') abstainedCount++;
      }

      return {
        totalRequests,
        totalTokens,
        totalCostUsd: parseFloat(totalCostUsd.toFixed(4)),
        errorCount,
        abstainedCount,
        recentLogs: logs.slice(0, 10).map((l) => ({
          operationType: l.operationType,
          modelName: l.modelName,
          tokens: l.totalTokens,
          latencyMs: l.latencyMs,
          status: l.status,
          createdAt: l.createdAt,
        })),
      };
    });
  }
}
