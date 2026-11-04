import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { withTenantContext, apiClients, apiKeys } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ApiClientCreate, ApiKeyCreate, ApiScope } from '@hiravo/contracts';
import { generateApiKey, hashSecret } from './crypto.helper.js';

@Injectable()
export class DeveloperPlatformService {
  private readonly jwtSecret = process.env.JWT_SECRET || 'hiravo-super-secret-jwt-key-for-dev-and-testing-only!';

  /**
   * Register a new OAuth 2.0 Application / API Client
   */
  async createClient(tenantId: string, userId: string, dto: ApiClientCreate) {
    const clientId = `client_${crypto.randomBytes(16).toString('hex')}`;
    const rawSecret = `sec_${crypto.randomBytes(32).toString('hex')}`;
    const clientSecretHash = hashSecret(rawSecret);

    const [client] = await withTenantContext(tenantId, async (tx) => {
      return await tx
        .insert(apiClients)
        .values({
          tenantId,
          name: dto.name,
          description: dto.description || null,
          clientId,
          clientSecretHash,
          redirectUris: dto.redirectUris,
          scopes: dto.scopes,
          isConfidential: dto.isConfidential,
          createdBy: userId,
        })
        .returning();
    });

    return {
      id: client.id,
      name: client.name,
      clientId: client.clientId,
      clientSecret: rawSecret, // Returned once on creation
      scopes: client.scopes,
      createdAt: client.createdAt,
    };
  }

  /**
   * Generate a scoped API Key (e.g. hrv_live_...)
   */
  async createApiKey(tenantId: string, clientId: string | undefined, dto: ApiKeyCreate) {
    const { key, prefix, hash } = generateApiKey();

    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 86400000)
      : null;

    const [apiKeyRecord] = await withTenantContext(tenantId, async (tx) => {
      return await tx
        .insert(apiKeys)
        .values({
          tenantId,
          clientId: clientId || null,
          name: dto.name,
          keyPrefix: prefix,
          keyHash: hash,
          scopes: dto.scopes,
          expiresAt,
        })
        .returning();
    });

    return {
      id: apiKeyRecord.id,
      name: apiKeyRecord.name,
      apiKey: key, // Returned once on creation
      keyPrefix: prefix,
      scopes: apiKeyRecord.scopes,
      expiresAt: apiKeyRecord.expiresAt,
    };
  }

  /**
   * List API keys for tenant
   */
  async listApiKeys(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const keys = await tx.select().from(apiKeys).where(eq(apiKeys.tenantId, tenantId));
      return keys.map((k) => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        scopes: k.scopes,
        isActive: k.isActive,
        lastUsedAt: k.lastUsedAt,
        expiresAt: k.expiresAt,
        createdAt: k.createdAt,
      }));
    });
  }

  /**
   * Revoke an API key
   */
  async revokeApiKey(tenantId: string, apiKeyId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [updated] = await tx
        .update(apiKeys)
        .set({ isActive: false })
        .where(and(eq(apiKeys.tenantId, tenantId), eq(apiKeys.id, apiKeyId)))
        .returning();

      if (!updated) throw new NotFoundException('API key not found');
      return { id: updated.id, isActive: false };
    });
  }

  /**
   * OAuth 2.0 Client Credentials Token Exchange
   */
  async exchangeClientCredentials(clientId: string, clientSecret: string, requestedScopes: ApiScope[] = []) {
    const secretHash = hashSecret(clientSecret);

    const client = await withTenantContext(null, async (tx) => {
      const [record] = await tx
        .select()
        .from(apiClients)
        .where(and(eq(apiClients.clientId, clientId), eq(apiClients.clientSecretHash, secretHash)))
        .limit(1);

      return record;
    }, { isSuperAdmin: true });

    if (!client || !client.isActive) {
      throw new UnauthorizedException('Invalid client credentials or inactive client');
    }

    const allowedScopes = (client.scopes as string[]) || [];

    // Filter or validate requested scopes
    const effectiveScopes = requestedScopes.length > 0
      ? requestedScopes.filter((s) => allowedScopes.includes(s))
      : allowedScopes;

    const accessToken = jwt.sign(
      {
        sub: client.id,
        tenantId: client.tenantId,
        clientId: client.id,
        scopes: effectiveScopes,
        tokenType: 'developer_client',
      },
      this.jwtSecret,
      { expiresIn: '2h' }
    );

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 7200,
      scope: effectiveScopes.join(' '),
    };
  }

  /**
   * Authenticate API Key or Developer Bearer Token
   */
  async validateApiKey(apiKey: string): Promise<{ tenantId: string; scopes: string[] }> {
    const hash = hashSecret(apiKey);

    const keyRecord = await withTenantContext(null, async (tx) => {
      const [record] = await tx
        .select()
        .from(apiKeys)
        .where(eq(apiKeys.keyHash, hash))
        .limit(1);

      if (record) {
        await tx
          .update(apiKeys)
          .set({ lastUsedAt: new Date() })
          .where(eq(apiKeys.id, record.id));
      }

      return record;
    }, { isSuperAdmin: true });

    if (!keyRecord || !keyRecord.isActive) {
      throw new UnauthorizedException('Invalid or inactive API key');
    }

    if (keyRecord.expiresAt && new Date(keyRecord.expiresAt) < new Date()) {
      throw new UnauthorizedException('API key has expired');
    }

    return {
      tenantId: keyRecord.tenantId,
      scopes: keyRecord.scopes as string[],
    };
  }
}
