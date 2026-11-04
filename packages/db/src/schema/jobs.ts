import { pgTable, uuid, varchar, text, boolean, integer, numeric, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    code: varchar('code', { length: 20 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('departments_tenant_id_idx').on(table.tenantId),
  ]
);

export const locations = pgTable(
  'locations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    city: varchar('city', { length: 100 }),
    stateProvince: varchar('state_province', { length: 100 }),
    country: varchar('country', { length: 2 }).notNull(), // ISO-2
    isRemote: boolean('is_remote').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('locations_tenant_id_idx').on(table.tenantId),
  ]
);

export const customFieldDefinitions = pgTable(
  'custom_field_definitions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    entityType: varchar('entity_type', { length: 50 }).notNull(), // 'job', 'candidate', 'application'
    name: varchar('name', { length: 100 }).notNull(),
    key: varchar('key', { length: 50 }).notNull(),
    fieldType: varchar('field_type', { length: 30 }).notNull(), // 'text', 'number', 'date', 'boolean', 'single_select', 'multi_select'
    options: jsonb('options').$type<string[]>(),
    isRequired: boolean('is_required').default(false).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('custom_fields_tenant_entity_key_idx').on(table.tenantId, table.entityType, table.key),
  ]
);

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 200 }).notNull(),
    slug: varchar('slug', { length: 220 }).notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    employmentType: varchar('employment_type', { length: 30 }).notNull().default('full_time'),
    remotePolicy: varchar('remote_policy', { length: 30 }).notNull().default('remote'),
    experienceLevel: varchar('experience_level', { length: 30 }).notNull().default('mid'),
    salaryCurrency: varchar('salary_currency', { length: 3 }).notNull().default('USD'),
    salaryMin: numeric('salary_min', { precision: 12, scale: 2 }),
    salaryMax: numeric('salary_max', { precision: 12, scale: 2 }),
    salaryIsPublic: boolean('salary_is_public').default(false).notNull(),
    descriptionHtml: text('description_html').notNull(),
    requirementsHtml: text('requirements_html'),
    status: varchar('status', { length: 30 }).notNull().default('draft'), // draft, pending_approval, published, closed, archived
    publishedAt: timestamp('published_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    customFields: jsonb('custom_fields').default({}).notNull(),
    version: integer('version').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('jobs_tenant_slug_idx').on(table.tenantId, table.slug),
    index('jobs_tenant_status_idx').on(table.tenantId, table.status),
    index('jobs_tenant_department_idx').on(table.tenantId, table.departmentId),
    index('jobs_tenant_location_idx').on(table.tenantId, table.locationId),
  ]
);

export const jobApprovals = pgTable(
  'job_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    approverUserId: uuid('approver_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 30 }).notNull().default('pending'), // pending, approved, rejected
    comments: text('comments'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    stepOrder: integer('step_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('job_approvals_tenant_job_idx').on(table.tenantId, table.jobId),
  ]
);

export const jobStages = pgTable(
  'job_stages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    stageOrder: integer('stage_order').notNull(),
    stageType: varchar('stage_type', { length: 30 }).notNull(), // sourced, applied, screening, interview, offer, hired, rejected
    isDefault: boolean('is_default').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('job_stages_tenant_job_order_idx').on(table.tenantId, table.jobId, table.stageOrder),
  ]
);

export const jobScreeningQuestions = pgTable(
  'job_screening_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    questionText: text('question_text').notNull(),
    questionType: varchar('question_type', { length: 30 }).notNull(), // text, yes_no, single_choice, multi_choice, numeric, file
    options: jsonb('options').$type<string[]>(),
    isRequired: boolean('is_required').default(false).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    idealAnswer: jsonb('ideal_answer'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('job_screening_questions_tenant_job_idx').on(table.tenantId, table.jobId),
  ]
);
