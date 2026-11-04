import { pgTable, uuid, varchar, text, boolean, integer, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';
import { jobs, jobStages } from './jobs.js';

export const candidates = pgTable(
  'candidates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 50 }),
    location: varchar('location', { length: 150 }),
    linkedinUrl: text('linkedin_url'),
    githubUrl: text('github_url'),
    portfolioUrl: text('portfolio_url'),
    tags: jsonb('tags').$type<string[]>().default([]).notNull(),
    source: varchar('source', { length: 50 }).default('careers_portal').notNull(),
    referrerName: varchar('referrer_name', { length: 100 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('candidates_tenant_email_idx').on(table.tenantId, table.email),
    index('candidates_tenant_source_idx').on(table.tenantId, table.source),
  ]
);

export const applications = pgTable(
  'applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    currentStageId: uuid('current_stage_id')
      .notNull()
      .references(() => jobStages.id, { onDelete: 'restrict' }),
    status: varchar('status', { length: 30 }).default('active').notNull(), // active, hired, rejected, withdrawn
    rejectionReason: text('rejection_reason'),
    rejectionNote: text('rejection_note'),
    appliedAt: timestamp('applied_at', { withTimezone: true }).defaultNow().notNull(),
    rating: integer('rating'), // 1 to 5
    customFieldValues: jsonb('custom_field_values').default({}).notNull(),
    screeningAnswers: jsonb('screening_answers').default({}).notNull(),
    sourceDetails: jsonb('source_details').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('applications_tenant_job_idx').on(table.tenantId, table.jobId),
    index('applications_tenant_candidate_idx').on(table.tenantId, table.candidateId),
    index('applications_tenant_stage_idx').on(table.tenantId, table.currentStageId),
    index('applications_tenant_status_idx').on(table.tenantId, table.status),
  ]
);

export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    entityType: varchar('entity_type', { length: 50 }).notNull(), // candidate, application
    entityId: uuid('entity_id').notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    mimeType: varchar('mime_type', { length: 150 }).notNull(),
    storageKey: text('storage_key').notNull(),
    fileHashSha256: varchar('file_hash_sha256', { length: 64 }).notNull(),
    virusScanStatus: varchar('virus_scan_status', { length: 30 }).default('clean').notNull(), // clean, infected, quarantined, pending
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('attachments_tenant_entity_idx').on(table.tenantId, table.entityType, table.entityId),
  ]
);

export const gdprConsents = pgTable(
  'gdpr_consents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    consentType: varchar('consent_type', { length: 50 }).notNull(), // data_processing, talent_pool_retention, marketing
    isGranted: boolean('is_granted').default(true).notNull(),
    consentVersion: varchar('consent_version', { length: 20 }).notNull(),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    retentionExpiresAt: timestamp('retention_expires_at', { withTimezone: true }),
    consentedAt: timestamp('consented_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    index('gdpr_consents_tenant_candidate_idx').on(table.tenantId, table.candidateId),
  ]
);
