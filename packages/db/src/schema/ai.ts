import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  numeric,
  index,
  customType,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';
import { candidates, applications } from './candidates.js';
import { jobs } from './jobs.js';

// Custom pgvector type for Drizzle (1536 dimensions default)
const vector = customType<{ data: number[] }>({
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

/**
 * AI Provider Configurations per Tenant
 */
export const aiModelConfigs = pgTable(
  'ai_model_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 32 }).notNull().default('mock'), // 'mock' | 'openai' | 'anthropic' | 'gemini' | 'local'
    modelName: varchar('model_name', { length: 64 }).notNull().default('mock-gpt-4'),
    apiKeyEncrypted: text('api_key_encrypted'),
    endpointUrl: varchar('endpoint_url', { length: 255 }),
    embeddingModelName: varchar('embedding_model_name', { length: 64 }).notNull().default('text-embedding-3-small'),
    embeddingDimensions: integer('embedding_dimensions').notNull().default(1536),
    maxMonthlyBudgetUsd: numeric('max_monthly_budget_usd', { precision: 10, scale: 2 }).notNull().default('100.00'),
    rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(60),
    isEnabled: boolean('is_enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_model_configs_tenant_idx').on(table.tenantId),
  ]
);

/**
 * Enterprise RAG Knowledge: Document Chunks with Vector Embeddings
 */
export const documentChunks = pgTable(
  'document_chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id').notNull(), // attachment_id, job_id, etc.
    documentType: varchar('document_type', { length: 32 }).notNull(), // 'resume', 'job_description', 'scorecard', 'policy'
    sourceVersion: varchar('source_version', { length: 32 }).notNull().default('v1'),
    candidateId: uuid('candidate_id').references(() => candidates.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'cascade' }),
    language: varchar('language', { length: 16 }).notNull().default('en'), // 'en', 'fr', 'ar'
    chunkIndex: integer('chunk_index').notNull().default(0),
    chunkText: text('chunk_text').notNull(),
    sectionHeader: varchar('section_header', { length: 128 }),
    accessClassification: varchar('access_classification', { length: 32 }).notNull().default('internal'), // 'public', 'internal', 'confidential_notes', 'confidential_compensation'
    embeddingModel: varchar('embedding_model', { length: 64 }).notNull().default('text-embedding-3-small'),
    vectorDimensions: integer('vector_dimensions').notNull().default(1536),
    embedding: vector('embedding'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('document_chunks_tenant_idx').on(table.tenantId),
    index('document_chunks_tenant_source_idx').on(table.tenantId, table.sourceId),
    index('document_chunks_tenant_candidate_idx').on(table.tenantId, table.candidateId),
    index('document_chunks_tenant_job_idx').on(table.tenantId, table.jobId),
  ]
);

/**
 * Candidate-Job Compatibility Match Results (Explainable AI)
 */
export const candidateMatchResults = pgTable(
  'candidate_match_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id').notNull().references(() => candidates.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id').notNull().references(() => jobs.id, { onDelete: 'cascade' }),
    overallScore: integer('overall_score').notNull(),
    skillMatchScore: integer('skill_match_score').notNull(),
    experienceMatchScore: integer('experience_match_score').notNull(),
    educationMatchScore: integer('education_match_score').notNull(),
    matchedRequirements: jsonb('matched_requirements').notNull().default('[]'),
    missingRequirements: jsonb('missing_requirements').notNull().default('[]'),
    uncertainRequirements: jsonb('uncertain_requirements').notNull().default('[]'),
    explanation: text('explanation').notNull(),
    calibratedConfidence: numeric('calibrated_confidence', { precision: 4, scale: 3 }).notNull().default('0.850'),
    isAbstained: boolean('is_abstained').notNull().default(false),
    abstentionReason: text('abstention_reason'),
    evaluationVersion: varchar('evaluation_version', { length: 32 }).notNull().default('v1.0'),
    modelUsed: varchar('model_used', { length: 64 }).notNull(),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('candidate_match_tenant_candidate_job_idx').on(table.tenantId, table.candidateId, table.jobId),
  ]
);

/**
 * AI Recruiter Copilot Conversations & Multi-Turn History
 */
export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull().default('New Recruitment Copilot Chat'),
    candidateId: uuid('candidate_id').references(() => candidates.id, { onDelete: 'set null' }),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
    applicationId: uuid('application_id').references(() => applications.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_conversations_tenant_user_idx').on(table.tenantId, table.userId),
  ]
);

/**
 * AI Recruiter Copilot Conversation Turns (Messages & Trace Citations)
 */
export const aiMessages = pgTable(
  'ai_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').notNull().references(() => aiConversations.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 16 }).notNull(), // 'user', 'assistant', 'system'
    content: text('content').notNull(),
    citations: jsonb('citations').notNull().default('[]'),
    toolCallsExecuted: jsonb('tool_calls_executed').notNull().default('[]'),
    isAbstained: boolean('is_abstained').notNull().default(false),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 8, scale: 6 }).notNull().default('0.000000'),
    latencyMs: integer('latency_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_messages_tenant_conversation_idx').on(table.tenantId, table.conversationId),
  ]
);

/**
 * AI Observability, Usage Audits & Token Cost Metering
 */
export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    operationType: varchar('operation_type', { length: 64 }).notNull(), // 'resume_extraction', 'job_matching', 'copilot_chat', 'interview_briefing', 'semantic_search'
    provider: varchar('provider', { length: 32 }).notNull(),
    modelName: varchar('model_name', { length: 64 }).notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 8, scale: 6 }).notNull().default('0.000000'),
    latencyMs: integer('latency_ms').notNull().default(0),
    status: varchar('status', { length: 32 }).notNull().default('success'), // 'success', 'rate_limited', 'timeout', 'error', 'abstained'
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_usage_logs_tenant_created_idx').on(table.tenantId, table.createdAt),
    index('ai_usage_logs_tenant_op_idx').on(table.tenantId, table.operationType),
  ]
);

/**
 * Recruiter Saved Searches & Matching Alerts
 */
export const recruiterSavedSearches = pgTable(
  'recruiter_saved_searches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 128 }).notNull(),
    searchQuery: text('search_query').notNull(),
    filters: jsonb('filters').notNull().default('{}'),
    alertsEnabled: boolean('alerts_enabled').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('recruiter_saved_searches_tenant_user_idx').on(table.tenantId, table.userId),
  ]
);
