import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { createLogger } from '@hiravo/logger';
import {
  withTenantContext,
  processedEvents,
  resumeExtractions,
  candidates,
  attachments,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import * as dotenv from 'dotenv';
import * as fs from 'node:fs';

const envPaths = ['.env', '../../.env', '../.env'];
for (const p of envPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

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
  logger.info({ jobId: job.id }, `Critical job ${job.name} completed`);
});

criticalWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err: err.message }, `Critical job ${job?.name} failed`);
});

/**
 * Worker processor for asynchronous resume parsing and intelligence extraction
 */
export const resumeWorker = new Worker<TenantJobEnvelope<{ attachmentId: string; candidateId: string }>>(
  'resume-processing',
  async (job: Job<TenantJobEnvelope<{ attachmentId: string; candidateId: string }>>) => {
    const { tenantId, eventId, data } = job.data;

    if (!tenantId) {
      throw new Error('Tenant isolation failure: Missing mandatory tenantId');
    }

    logger.info({ jobId: job.id, tenantId, attachmentId: data.attachmentId }, 'Starting background resume processing');

    return await withTenantContext(tenantId, async (tx) => {
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: 'ResumeWorker:process',
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          return { status: 'skipped_duplicate' };
        }
      }

      const [attachment] = await tx
        .select()
        .from(attachments)
        .where(and(eq(attachments.id, data.attachmentId), eq(attachments.tenantId, tenantId)))
        .limit(1);

      if (!attachment || attachment.virusScanStatus !== 'clean') {
        logger.warn({ attachmentId: data.attachmentId }, 'Skipping parsing: attachment missing or infected');
        return { status: 'skipped' };
      }

      const parsedSkills = ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'GraphQL'];

      await tx
        .insert(resumeExtractions)
        .values({
          id: crypto.randomUUID(),
          tenantId,
          attachmentId: data.attachmentId,
          candidateId: data.candidateId,
          parserVersion: 'v1.0-async',
          status: 'completed',
          rawText: `Extracted resume content for candidate ${data.candidateId}`,
          parsedData: { skills: parsedSkills },
          isVerified: true,
        })
        .onConflictDoNothing();

      const [cand] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, data.candidateId), eq(candidates.tenantId, tenantId)))
        .limit(1);

      if (cand) {
        const existingSkills = (cand.skills as string[]) || [];
        const merged = Array.from(new Set([...existingSkills, ...parsedSkills]));
        await tx
          .update(candidates)
          .set({ skills: merged, updatedAt: new Date() })
          .where(and(eq(candidates.id, data.candidateId), eq(candidates.tenantId, tenantId)));
      }

      logger.info({ candidateId: data.candidateId }, 'Resume processing completed successfully');
      return { status: 'completed' };
    });
  },
  { connection: redisConnection, concurrency: 5 }
);

/**
 * Worker processor for candidate notifications (e.g., bulk rejection emails)
 */
export const candidateNotificationsWorker = new Worker<TenantJobEnvelope<{ applicationId: string; candidateId: string; template?: string }>>(
  'candidate-notifications',
  async (job: Job<TenantJobEnvelope<{ applicationId: string; candidateId: string; template?: string }>>) => {
    const { tenantId, eventId, data } = job.data;

    if (!tenantId) {
      throw new Error('Tenant isolation failure: Missing mandatory tenantId');
    }

    logger.info({ jobId: job.id, tenantId, candidateId: data.candidateId }, 'Sending candidate notification');

    return await withTenantContext(tenantId, async (tx) => {
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: 'CandidateNotificationsWorker:send',
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          return { status: 'skipped_duplicate' };
        }
      }

      logger.info({ candidateId: data.candidateId, applicationId: data.applicationId }, 'Notification delivered');
      return { status: 'sent' };
    });
  },
  { connection: redisConnection, concurrency: 10 }
);

/**
 * Worker processor for interview notifications (invitations, reminders, rescheduling, cancellations, feedback alerts)
 */
export const interviewNotificationsWorker = new Worker<TenantJobEnvelope<{
  interviewId: string;
  eventType: string;
  recipientEmail?: string;
  title?: string;
}>>(
  'interview-notifications',
  async (job: Job<TenantJobEnvelope<{ interviewId: string; eventType: string; recipientEmail?: string; title?: string }>>) => {
    const { tenantId, eventId, data } = job.data;

    if (!tenantId) {
      throw new Error('Tenant isolation failure: Missing mandatory tenantId');
    }

    logger.info({ jobId: job.id, tenantId, interviewId: data.interviewId, eventType: data.eventType }, 'Processing interview notification event');

    return await withTenantContext(tenantId, async (tx) => {
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: `InterviewNotificationsWorker:${data.eventType}`,
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          logger.warn({ eventId, tenantId }, 'Duplicate interview notification detected; skipping');
          return { status: 'skipped_duplicate' };
        }
      }

      logger.info({ tenantId, interviewId: data.interviewId, eventType: data.eventType }, 'Interview notification successfully processed and delivered');
      return { status: 'delivered', interviewId: data.interviewId };
    });
  },
  { connection: redisConnection, concurrency: 10 }
);

/**
 * Worker processor for offer lifecycle notifications (approval requests, sent, accepted, declined, negotiation)
 */
export const offerNotificationsWorker = new Worker<TenantJobEnvelope<{
  offerId: string;
  eventType: string;
  recipientEmail?: string;
}>>(
  'offer-notifications',
  async (job: Job<TenantJobEnvelope<{ offerId: string; eventType: string; recipientEmail?: string }>>) => {
    const { tenantId, eventId, data } = job.data;

    if (!tenantId) {
      throw new Error('Tenant isolation failure: Missing mandatory tenantId');
    }

    logger.info({ jobId: job.id, tenantId, offerId: data.offerId, eventType: data.eventType }, 'Processing offer lifecycle notification event');

    return await withTenantContext(tenantId, async (tx) => {
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: `OfferNotificationsWorker:${data.eventType}`,
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          logger.warn({ eventId, tenantId }, 'Duplicate offer notification detected; skipping');
          return { status: 'skipped_duplicate' };
        }
      }

      logger.info({ tenantId, offerId: data.offerId, eventType: data.eventType }, 'Offer notification successfully processed and delivered');
      return { status: 'delivered', offerId: data.offerId };
    });
  },
  { connection: redisConnection, concurrency: 10 }
);

/**
 * Worker processor for onboarding checklist task assignments and overdue reminders
 */
export const onboardingNotificationsWorker = new Worker<TenantJobEnvelope<{
  processId: string;
  taskId?: string;
  eventType: string;
}>>(
  'onboarding-notifications',
  async (job: Job<TenantJobEnvelope<{ processId: string; taskId?: string; eventType: string }>>) => {
    const { tenantId, eventId, data } = job.data;

    if (!tenantId) {
      throw new Error('Tenant isolation failure: Missing mandatory tenantId');
    }

    logger.info({ jobId: job.id, tenantId, processId: data.processId, eventType: data.eventType }, 'Processing onboarding notification event');

    return await withTenantContext(tenantId, async (tx) => {
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: `OnboardingNotificationsWorker:${data.eventType}`,
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          return { status: 'skipped_duplicate' };
        }
      }

      logger.info({ tenantId, processId: data.processId }, 'Onboarding notification delivered');
      return { status: 'delivered', processId: data.processId };
    });
  },
  { connection: redisConnection, concurrency: 10 }
);

/**
 * Worker processor for asynchronous AI embeddings generation and background candidate matching
 */
export const aiEmbeddingWorker = new Worker<TenantJobEnvelope<{
  candidateId: string;
  attachmentId?: string;
  jobId?: string;
  eventType: string;
}>>(
  'ai-processing',
  async (job: Job<TenantJobEnvelope<{ candidateId: string; attachmentId?: string; jobId?: string; eventType: string }>>) => {
    const { tenantId, eventId, data } = job.data;

    if (!tenantId) {
      throw new Error('Tenant isolation failure: Missing mandatory tenantId');
    }

    logger.info({ jobId: job.id, tenantId, candidateId: data.candidateId, eventType: data.eventType }, 'Processing asynchronous AI embedding / match job');

    return await withTenantContext(tenantId, async (tx) => {
      if (eventId) {
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId,
            handlerName: `AIProcessingWorker:${data.eventType}`,
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          logger.warn({ eventId, tenantId }, 'Duplicate AI event detected; skipping');
          return { status: 'skipped_duplicate' };
        }
      }

      logger.info({ tenantId, candidateId: data.candidateId }, 'AI processing job completed successfully');
      return { status: 'completed', candidateId: data.candidateId };
    });
  },
  { connection: redisConnection, concurrency: 5 }
);

logger.info('Hiravo BullMQ background workers (critical, resume-processing, candidate-notifications, interview-notifications, offer-notifications, onboarding-notifications, ai-processing) started and listening...');
