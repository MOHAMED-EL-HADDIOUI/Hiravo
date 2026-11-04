import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  numeric,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  customType,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';
import { jobs, jobStages } from './jobs.js';

export const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

export const pgvector = customType<{ data: number[] }>({
  dataType() {
    return 'vector(1536)';
  },
  toDriver(val: number[]) {
    return `[${val.join(',')}]`;
  },
  fromDriver(val: unknown) {
    if (typeof val === 'string') {
      return val.replace(/[\[\]]/g, '').split(',').map(Number);
    }
    return val as number[];
  },
});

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
    skills: jsonb('skills').$type<string[]>().default([]).notNull(),
    employmentHistory: jsonb('employment_history').$type<any[]>().default([]).notNull(),
    education: jsonb('education').$type<any[]>().default([]).notNull(),
    searchDocument: tsvector('search_document'),
    isMerged: boolean('is_merged').default(false).notNull(),
    mergedIntoCandidateId: uuid('merged_into_candidate_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('candidates_tenant_email_idx').on(table.tenantId, table.email),
    index('candidates_tenant_source_idx').on(table.tenantId, table.source),
    index('candidates_tenant_is_merged_idx').on(table.tenantId, table.isMerged),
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
    assignedRecruiterId: uuid('assigned_recruiter_id').references(() => users.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 30 }).default('active').notNull(), // active, hired, rejected, withdrawn
    rejectionReason: text('rejection_reason'),
    rejectionNote: text('rejection_note'),
    appliedAt: timestamp('applied_at', { withTimezone: true }).defaultNow().notNull(),
    rating: integer('rating'), // 1 to 5
    version: integer('version').default(1).notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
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
    index('applications_tenant_recruiter_idx').on(table.tenantId, table.assignedRecruiterId),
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

export const candidateNotes = pgTable(
  'candidate_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    isPrivate: boolean('is_private').default(false).notNull(),
    mentions: jsonb('mentions').$type<string[]>().default([]).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('candidate_notes_tenant_candidate_idx').on(table.tenantId, table.candidateId),
    index('candidate_notes_tenant_author_idx').on(table.tenantId, table.authorUserId),
  ]
);

export const candidateActivity = pgTable(
  'candidate_activity',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').references(() => applications.id, { onDelete: 'set null' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorType: varchar('actor_type', { length: 32 }).default('user').notNull(), // user, system, candidate
    action: varchar('action', { length: 64 }).notNull(),
    metadata: jsonb('metadata').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('candidate_activity_tenant_candidate_idx').on(table.tenantId, table.candidateId, table.createdAt),
    index('candidate_activity_tenant_app_idx').on(table.tenantId, table.applicationId),
  ]
);

export const bulkOperations = pgTable(
  'bulk_operations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    actionType: varchar('action_type', { length: 64 }).notNull(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, processing, completed, failed
    totalCount: integer('total_count').default(0).notNull(),
    processedCount: integer('processed_count').default(0).notNull(),
    failureCount: integer('failure_count').default(0).notNull(),
    parameters: jsonb('parameters').default({}).notNull(),
    errors: jsonb('errors').$type<any[]>().default([]).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('bulk_operations_tenant_status_idx').on(table.tenantId, table.status, table.createdAt),
  ]
);

export const candidateDuplicateMatches = pgTable(
  'candidate_duplicate_matches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    primaryCandidateId: uuid('primary_candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    duplicateCandidateId: uuid('duplicate_candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    matchType: varchar('match_type', { length: 32 }).notNull(), // exact_email, exact_phone, fuzzy_name
    confidenceScore: numeric('confidence_score', { precision: 5, scale: 2 }).notNull(),
    matchReasons: jsonb('match_reasons').$type<string[]>().default([]).notNull(),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, merged, dismissed
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_candidate_duplicate_pair').on(table.tenantId, table.primaryCandidateId, table.duplicateCandidateId),
    index('candidate_duplicate_tenant_status_idx').on(table.tenantId, table.status),
    index('candidate_duplicate_primary_idx').on(table.tenantId, table.primaryCandidateId),
  ]
);

export const candidateMergeHistory = pgTable(
  'candidate_merge_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    survivingCandidateId: uuid('surviving_candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    mergedCandidateId: uuid('merged_candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    mergedBy: uuid('merged_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    snapshot: jsonb('snapshot').default({}).notNull(),
    mergedAt: timestamp('merged_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('candidate_merge_surviving_idx').on(table.tenantId, table.survivingCandidateId),
    index('candidate_merge_merged_idx').on(table.tenantId, table.mergedCandidateId),
  ]
);

export const resumeExtractions = pgTable(
  'resume_extractions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    attachmentId: uuid('attachment_id')
      .notNull()
      .references(() => attachments.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    parserVersion: varchar('parser_version', { length: 32 }).default('v1.0').notNull(),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, processing, completed, failed
    rawText: text('raw_text'),
    parsedData: jsonb('parsed_data').default({}).notNull(),
    isVerified: boolean('is_verified').default(false).notNull(),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('resume_extractions_tenant_candidate_idx').on(table.tenantId, table.candidateId),
    index('resume_extractions_tenant_attachment_idx').on(table.tenantId, table.attachmentId),
  ]
);

export const candidateEmbeddings = pgTable(
  'candidate_embeddings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    embeddingModel: varchar('embedding_model', { length: 64 }).default('text-embedding-3-small').notNull(),
    vectorDimensions: integer('vector_dimensions').default(1536).notNull(),
    embedding: pgvector('embedding'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('candidate_embeddings_tenant_candidate_idx').on(table.tenantId, table.candidateId),
  ]
);
