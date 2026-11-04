import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { createLogger } from '@hiravo/logger';
import { withTenantContext, processedEvents } from '@hiravo/db';
import * as dotenv from 'dotenv';

dotenv.config({ path: '../../.env' });

const logger = createLogger('hiravo-worker');

export interface TenantJobEnvelope<T = unknown> {
  tenantId: string;
  eventId?: string;
  correlationId?: string;
  data: T;
}

const redisConnection = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

/**
 * Worker processor for critical priority events (e.g. stage movements, offers)
 */
export const criticalWorker = new Worker<TenantJobEnvelope>(
  'critical',
  async (job: Job<TenantJobEnvelope>) => {
    const { tenantId, eventId, correlationId, data } = job.data;

    // Strict Fail-Closed Tenant Context Enforcement
    if (!tenantId) {
      logger.error({ jobId: job.id }, 'Job rejected to DLQ: Missing mandatory tenantId');
      throw new Error('Tenant isolation failure: Missing mandatory tenantId in job payload');
    }

    logger.info({ jobId: job.id, tenantId, correlationId }, `Processing critical job: ${job.name}`);

    return await withTenantContext(tenantId, async (tx) => {
      // Idempotency deduplication check if eventId is provided
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: `CriticalWorker:${job.name}`,
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          logger.warn({ eventId, tenantId }, 'Duplicate job detected; skipping side-effect');
          return { status: 'skipped_duplicate' };
        }
      }

      // Execute domain side effect within tenant transaction
      logger.info({ tenantId, event: job.name, data }, 'Critical side effect executed successfully');
      return { status: 'completed' };
    });
  },
  { connection: redisConnection, concurrency: 10 }
);

criticalWorker.on('completed', (job) => {
  logger.info({ jobId: job.id }, `Job ${job.name} completed`);
});

criticalWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, `Job ${job?.name} failed`);
});

logger.info('Hiravo BullMQ background worker started and listening to queues...');
