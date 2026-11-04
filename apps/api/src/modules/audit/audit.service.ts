import { Injectable } from '@nestjs/common';
import { desc, eq, and } from 'drizzle-orm';
import { withTenantContext, DatabaseTransaction } from '@hiravo/db';
import { auditLogs } from '@hiravo/db';
import { AuditLogQuery, AuditLogItem, PaginatedResult } from '@hiravo/contracts';

@Injectable()
export class AuditService {
  async recordLogWithTx(
    tx: DatabaseTransaction,
    tenantId: string,
    entry: {
      actorId?: string;
      actorType?: 'user' | 'api_key' | 'system' | 'candidate';
      action: string;
      entityType: string;
      entityId: string;
      ipAddress?: string;
      userAgent?: string;
      diff?: Record<string, unknown>;
    }
  ) {
    const [newLog] = await tx
      .insert(auditLogs)
      .values({
        tenantId,
        actorId: entry.actorId,
        actorType: entry.actorType || 'user',
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        diff: entry.diff,
      })
      .returning();

    return newLog;
  }

  async recordLog(
    tenantId: string,
    entry: {
      actorId?: string;
      actorType?: 'user' | 'api_key' | 'system' | 'candidate';
      action: string;
      entityType: string;
      entityId: string;
      ipAddress?: string;
      userAgent?: string;
      diff?: Record<string, unknown>;
    }
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      return await this.recordLogWithTx(tx, tenantId, entry);
    });
  }

  async queryLogs(
    tenantId: string,
    query: AuditLogQuery
  ): Promise<PaginatedResult<AuditLogItem>> {
    const limit = query.limit || 25;

    return await withTenantContext(tenantId, async (tx) => {
      const conditions = [eq(auditLogs.tenantId, tenantId)];

      if (query.entity_type) {
        conditions.push(eq(auditLogs.entityType, query.entity_type));
      }
      if (query.entity_id) {
        conditions.push(eq(auditLogs.entityId, query.entity_id));
      }
      if (query.actor_id) {
        conditions.push(eq(auditLogs.actorId, query.actor_id));
      }
      if (query.action) {
        conditions.push(eq(auditLogs.action, query.action));
      }

      const rows = await tx
        .select()
        .from(auditLogs)
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit + 1);

      const hasNextPage = rows.length > limit;
      const data = hasNextPage ? rows.slice(0, limit) : rows;

      const formatted: AuditLogItem[] = data.map((r) => ({
        id: r.id,
        tenant_id: r.tenantId,
        actor_id: r.actorId,
        actor_type: r.actorType as AuditLogItem['actor_type'],
        action: r.action,
        entity_type: r.entityType,
        entity_id: r.entityId,
        ip_address: r.ipAddress,
        user_agent: r.userAgent,
        diff: r.diff,
        created_at: r.createdAt.toISOString(),
      }));

      const startCursor = data.length > 0 ? data[0].id : null;
      const endCursor = data.length > 0 ? data[data.length - 1].id : null;

      return {
        data: formatted,
        page_info: {
          has_next_page: hasNextPage,
          has_previous_page: false,
          start_cursor: startCursor,
          end_cursor: endCursor,
        },
      };
    });
  }
}
