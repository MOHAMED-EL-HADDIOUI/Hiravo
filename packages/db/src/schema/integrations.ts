import { pgTable, uuid, varchar, text, boolean, integer, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';

/**
 * Enterprise SSO & Identity Federation Providers
 */
export const ssoProviders = pgTable(
  'sso_providers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    providerType: varchar('provider_type', { length: 16 }).notNull(), // 'oidc' | 'saml'
    issuer: text('issuer'),
    clientId: varchar('client_id', { length: 255 }),
    clientSecretEncrypted: text('client_secret_encrypted'),
    authorizationEndpoint: text('authorization_endpoint'),
    tokenEndpoint: text('token_endpoint'),
    jwksUri: text('jwks_uri'),
    samlEntityId: varchar('saml_entity_id', { length: 255 }),
    samlSsoUrl: text('saml_sso_url'),
    samlCertificate: text('saml_certificate'),
    enforceMfa: boolean('enforce_mfa').default(false).notNull(),
    allowedDomains: jsonb('allowed_domains').default([]).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sso_providers_tenant_idx').on(table.tenantId),
  ]
);

/**
 * SCIM 2.0 Provisioning Bearer Tokens
 */
export const scimTokens = pgTable(
  'scim_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('scim_tokens_tenant_idx').on(table.tenantId),
    uniqueIndex('scim_tokens_hash_uq').on(table.tokenHash),
  ]
);

/**
 * Developer Platform: OAuth 2.0 Clients
 */
export const apiClients = pgTable(
  'api_clients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    clientId: varchar('client_id', { length: 64 }).notNull(),
    clientSecretHash: varchar('client_secret_hash', { length: 128 }).notNull(),
    redirectUris: jsonb('redirect_uris').default([]).notNull(),
    scopes: jsonb('scopes').default([]).notNull(),
    isConfidential: boolean('is_confidential').default(true).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('api_clients_tenant_idx').on(table.tenantId),
    uniqueIndex('api_clients_client_id_uq').on(table.clientId),
  ]
);

/**
 * Developer Platform: API Keys
 */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id').references(() => apiClients.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    keyPrefix: varchar('key_prefix', { length: 16 }).notNull(), // e.g. "hrv_live_"
    keyHash: varchar('key_hash', { length: 128 }).notNull(),
    scopes: jsonb('scopes').default([]).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('api_keys_tenant_idx').on(table.tenantId),
    uniqueIndex('api_keys_hash_uq').on(table.keyHash),
  ]
);

/**
 * Webhooks: Registered Endpoints
 */
export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    description: text('description'),
    secret: varchar('secret', { length: 128 }).notNull(),
    subscribedEvents: jsonb('subscribed_events').default([]).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    consecutiveFailures: integer('consecutive_failures').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('webhook_endpoints_tenant_idx').on(table.tenantId),
  ]
);

/**
 * Webhooks: Delivery Log & Replay Queue
 */
export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    endpointId: uuid('endpoint_id').notNull().references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id').notNull(),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    payload: jsonb('payload').notNull(),
    status: varchar('status', { length: 32 }).notNull().default('success'), // 'success' | 'failed' | 'retrying'
    httpStatusCode: integer('http_status_code'),
    responseBody: text('response_body'),
    attemptNumber: integer('attempt_number').default(1).notNull(),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('webhook_deliveries_tenant_idx').on(table.tenantId),
    index('webhook_deliveries_endpoint_idx').on(table.endpointId),
    index('webhook_deliveries_event_idx').on(table.eventId),
  ]
);

/**
 * External Integrations (HRIS, Calendar, E-Signature, Email)
 */
export const integrationConnections = pgTable(
  'integration_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 64 }).notNull(), // 'google_calendar' | 'microsoft_outlook' | 'bamboohr' | 'docusign' | 'smtp_email'
    category: varchar('category', { length: 32 }).notNull(), // 'calendar' | 'hris' | 'esignature' | 'email'
    status: varchar('status', { length: 32 }).notNull().default('connected'), // 'connected' | 'disconnected' | 'error' | 'syncing'
    credentialsEncrypted: text('credentials_encrypted').notNull(),
    metadata: jsonb('metadata').default({}).notNull(),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('integration_conn_tenant_idx').on(table.tenantId),
    uniqueIndex('integration_conn_tenant_provider_uq').on(table.tenantId, table.provider),
  ]
);

/**
 * External Integration Synchronization Logs
 */
export const integrationSyncLogs = pgTable(
  'integration_sync_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id').notNull().references(() => integrationConnections.id, { onDelete: 'cascade' }),
    syncType: varchar('sync_type', { length: 64 }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('success'), // 'success' | 'failed' | 'partial'
    recordsProcessed: integer('records_processed').default(0).notNull(),
    errorDetails: text('error_details'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('integration_sync_tenant_idx').on(table.tenantId),
    index('integration_sync_conn_idx').on(table.connectionId),
  ]
);
