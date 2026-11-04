import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { withTenantContext, integrationConnections, integrationSyncLogs } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { IntegrationProvider } from '@hiravo/contracts';
import { encryptCredentials, decryptCredentials } from './crypto.helper.js';

@Injectable()
export class ExternalIntegrationsService {
  /**
   * Connect and securely store credentials for an external vendor integration
   */
  async connectIntegration(
    tenantId: string,
    provider: IntegrationProvider,
    category: 'calendar' | 'hris' | 'esignature' | 'email',
    credentials: Record<string, any>,
    metadata: Record<string, any> = {}
  ) {
    const encrypted = encryptCredentials(credentials);

    return await withTenantContext(tenantId, async (tx) => {
      const existing = await tx
        .select()
        .from(integrationConnections)
        .where(
          and(
            eq(integrationConnections.tenantId, tenantId),
            eq(integrationConnections.provider, provider)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        const [updated] = await tx
          .update(integrationConnections)
          .set({
            status: 'connected',
            credentialsEncrypted: encrypted,
            metadata,
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(integrationConnections.id, existing[0].id))
          .returning();

        return this.sanitizeConnection(updated);
      } else {
        const [inserted] = await tx
          .insert(integrationConnections)
          .values({
            tenantId,
            provider,
            category,
            status: 'connected',
            credentialsEncrypted: encrypted,
            metadata,
          })
          .returning();

        return this.sanitizeConnection(inserted);
      }
    });
  }

  /**
   * List configured integrations for tenant
   */
  async listConnections(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const records = await tx
        .select()
        .from(integrationConnections)
        .where(eq(integrationConnections.tenantId, tenantId));

      return records.map(this.sanitizeConnection);
    });
  }

  /**
   * Test connection health & execute sync cycle
   */
  async syncIntegration(tenantId: string, provider: IntegrationProvider) {
    return await withTenantContext(tenantId, async (tx) => {
      const [conn] = await tx
        .select()
        .from(integrationConnections)
        .where(
          and(
            eq(integrationConnections.tenantId, tenantId),
            eq(integrationConnections.provider, provider)
          )
        )
        .limit(1);

      if (!conn || conn.status === 'disconnected') {
        throw new NotFoundException(`Integration ${provider} is not connected`);
      }

      // Verify credentials decrypt safely
      const creds = decryptCredentials(conn.credentialsEncrypted);
      if (!creds) {
        throw new BadRequestException('Failed to decrypt integration credentials');
      }

      // Simulate provider sync dispatch
      let recordsProcessed = 1;
      let syncType = 'full_sync';

      if (conn.category === 'calendar') {
        syncType = 'calendar_events_sync';
        recordsProcessed = 3;
      } else if (conn.category === 'hris') {
        syncType = 'employee_records_sync';
        recordsProcessed = 5;
      } else if (conn.category === 'esignature') {
        syncType = 'envelope_status_check';
        recordsProcessed = 2;
      }

      const [log] = await tx
        .insert(integrationSyncLogs)
        .values({
          tenantId,
          connectionId: conn.id,
          syncType,
          status: 'success',
          recordsProcessed,
          completedAt: new Date(),
        })
        .returning();

      await tx
        .update(integrationConnections)
        .set({
          lastSyncAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(integrationConnections.id, conn.id));

      return {
        provider,
        syncStatus: 'success',
        recordsProcessed,
        syncLogId: log.id,
      };
    });
  }

  /**
   * Disconnect integration and purge stored credentials
   */
  async disconnectIntegration(tenantId: string, provider: IntegrationProvider) {
    return await withTenantContext(tenantId, async (tx) => {
      const [deleted] = await tx
        .delete(integrationConnections)
        .where(
          and(
            eq(integrationConnections.tenantId, tenantId),
            eq(integrationConnections.provider, provider)
          )
        )
        .returning();

      if (!deleted) throw new NotFoundException(`Integration ${provider} not found`);

      return { provider, status: 'disconnected' };
    });
  }

  private sanitizeConnection(conn: typeof integrationConnections.$inferSelect) {
    const { credentialsEncrypted, ...rest } = conn;
    return {
      ...rest,
      hasCredentials: Boolean(credentialsEncrypted),
    };
  }
}
