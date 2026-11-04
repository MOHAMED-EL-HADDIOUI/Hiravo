import { Injectable } from '@nestjs/common';
import { outboxEvents, DatabaseTransaction } from '@hiravo/db';
import { migrationPool } from '@hiravo/db';

export interface EmitEventParams {
  tenantId: string;
  eventName: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

@Injectable()
export class OutboxService {
  async emitEvent(params: EmitEventParams, tx: DatabaseTransaction) {
    const [event] = await tx
      .insert(outboxEvents)
      .values({
        tenantId: params.tenantId,
        eventName: params.eventName,
        aggregateType: params.aggregateType,
        aggregateId: params.aggregateId,
        payload: params.payload,
        status: 'pending',
      })
      .returning();

    return event;
  }

  async fetchPendingEvents(batchSize = 50) {
    // Uses migrationPool (or super-admin context) to poll across tenants safely
    const client = await migrationPool.connect();
    try {
      const res = await client.query(
        `SELECT id, tenant_id, event_name, aggregate_type, aggregate_id, payload, retry_count
         FROM outbox_events
         WHERE status = 'pending'
         ORDER BY created_at ASC
         LIMIT $1
         FOR UPDATE SKIP LOCKED`,
        [batchSize]
      );
      return res.rows;
    } finally {
      client.release();
    }
  }

  async markPublished(eventId: string) {
    const client = await migrationPool.connect();
    try {
      await client.query(
        `UPDATE outbox_events
         SET status = 'published', published_at = NOW()
         WHERE id = $1`,
        [eventId]
      );
    } finally {
      client.release();
    }
  }

  async markFailed(eventId: string, error: string) {
    const client = await migrationPool.connect();
    try {
      await client.query(
        `UPDATE outbox_events
         SET status = 'failed',
             retry_count = retry_count + 1,
             last_error = $2,
             next_retry_at = NOW() + INTERVAL '1 minute'
         WHERE id = $1`,
        [eventId, error]
      );
    } finally {
      client.release();
    }
  }
}
