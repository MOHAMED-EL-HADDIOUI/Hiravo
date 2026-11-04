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
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';
import { jobs } from './jobs.js';
import { departments, locations } from './jobs.js';
import { candidates, applications, attachments } from './candidates.js';

// 1. Offer Templates
export const offerTemplates = pgTable(
  'offer_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    bodyHtml: text('body_html').notNull(),
    placeholders: jsonb('placeholders').$type<string[]>().default([]).notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_templates_tenant_idx').on(table.tenantId),
  ]
);

// 2. Offers (Primary Entity)
export const offers = pgTable(
  'offers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    reportingManagerId: uuid('reporting_manager_id').references(() => users.id, { onDelete: 'set null' }),
    templateId: uuid('template_id').references(() => offerTemplates.id, { onDelete: 'set null' }),

    positionTitle: varchar('position_title', { length: 200 }).notNull(),
    employmentType: varchar('employment_type', { length: 32 }).default('full_time').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    contractEndDate: timestamp('contract_end_date', { withTimezone: true }),

    // Compensation & Benefits (Protected Sensitive Data)
    baseSalary: numeric('base_salary', { precision: 12, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).default('USD').notNull(),
    payFrequency: varchar('pay_frequency', { length: 32 }).default('annual').notNull(),
    bonusTarget: numeric('bonus_target', { precision: 12, scale: 2 }),
    bonusDescription: text('bonus_description'),
    benefitsSummary: text('benefits_summary'),
    probationPeriodMonths: integer('probation_period_months'),
    workingHoursPerWeek: numeric('working_hours_per_week', { precision: 5, scale: 2 }),
    vacationDaysPerYear: integer('vacation_days_per_year'),
    specialConditions: text('special_conditions'),

    // Lifecycle & OCC
    status: varchar('status', { length: 32 }).default('draft').notNull(),
    version: integer('version').default(1).notNull(),

    // Secure Candidate Token (Hashed storage for security)
    invitationTokenHash: varchar('invitation_token_hash', { length: 128 }),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    viewedAt: timestamp('viewed_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    declinedAt: timestamp('declined_at', { withTimezone: true }),
    declineReason: text('decline_reason'),

    signedDocumentAttachmentId: uuid('signed_document_attachment_id').references(() => attachments.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offers_tenant_idx').on(table.tenantId),
    index('offers_application_idx').on(table.tenantId, table.applicationId),
    index('offers_candidate_idx').on(table.tenantId, table.candidateId),
    index('offers_status_idx').on(table.tenantId, table.status),
    uniqueIndex('offers_token_hash_idx').on(table.invitationTokenHash),
  ]
);

// 3. Offer Versions (Immutable historical snapshots)
export const offerVersions = pgTable(
  'offer_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    snapshot: jsonb('snapshot').$type<Record<string, any>>().notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_versions_tenant_offer_idx').on(table.tenantId, table.offerId),
    uniqueIndex('offer_versions_unique_idx').on(table.tenantId, table.offerId, table.versionNumber),
  ]
);

// 4. Offer Approvals (Parent Chain)
export const offerApprovals = pgTable(
  'offer_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, approved, rejected
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_approvals_tenant_offer_idx').on(table.tenantId, table.offerId),
  ]
);

// 5. Offer Approval Steps
export const offerApprovalSteps = pgTable(
  'offer_approval_steps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    approvalId: uuid('approval_id')
      .notNull()
      .references(() => offerApprovals.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    approverUserId: uuid('approver_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    stepOrder: integer('step_order').default(1).notNull(),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, approved, rejected, bypassed
    decisionReason: text('decision_reason'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_approval_steps_tenant_approval_idx').on(table.tenantId, table.approvalId),
    index('offer_approval_steps_approver_idx').on(table.tenantId, table.approverUserId, table.status),
  ]
);

// 6. Offer Negotiations (Candidate counter-proposals)
export const offerNegotiations = pgTable(
  'offer_negotiations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    notes: text('notes').notNull(),
    counterSalary: numeric('counter_salary', { precision: 12, scale: 2 }),
    counterStartDate: timestamp('counter_start_date', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_negotiations_tenant_offer_idx').on(table.tenantId, table.offerId),
  ]
);

// 7. Offer Documents (Generated PDFs/Agreements)
export const offerDocuments = pgTable(
  'offer_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    attachmentId: uuid('attachment_id')
      .notNull()
      .references(() => attachments.id, { onDelete: 'cascade' }),
    documentType: varchar('document_type', { length: 32 }).default('sent').notNull(), // draft, sent, signed
    documentHash: varchar('document_hash', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_documents_tenant_offer_idx').on(table.tenantId, table.offerId),
  ]
);

// 8. Offer Signatures
export const offerSignatures = pgTable(
  'offer_signatures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    signatoryName: varchar('signatory_name', { length: 200 }).notNull(),
    signatoryEmail: varchar('signatory_email', { length: 255 }).notNull(),
    signatoryRole: varchar('signatory_role', { length: 32 }).default('candidate').notNull(), // candidate, company_rep
    signatureType: varchar('signature_type', { length: 32 }).default('electronic').notNull(), // electronic, uploaded_scan
    status: varchar('status', { length: 32 }).default('completed').notNull(),
    signedDocumentAttachmentId: uuid('signed_document_attachment_id').references(() => attachments.id, { onDelete: 'set null' }),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    signedAt: timestamp('signed_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_signatures_tenant_offer_idx').on(table.tenantId, table.offerId),
  ]
);

// 9. Onboarding Templates
export const onboardingTemplates = pgTable(
  'onboarding_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 150 }).notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    employmentType: varchar('employment_type', { length: 32 }),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('onboarding_templates_tenant_idx').on(table.tenantId),
  ]
);

// 10. Onboarding Processes
export const onboardingProcesses = pgTable(
  'onboarding_processes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    coordinatorUserId: uuid('coordinator_user_id').references(() => users.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 32 }).default('in_progress').notNull(), // not_started, in_progress, pending_review, completed, cancelled
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('onboarding_processes_tenant_idx').on(table.tenantId),
    index('onboarding_processes_candidate_idx').on(table.tenantId, table.candidateId),
    uniqueIndex('onboarding_processes_offer_idx').on(table.tenantId, table.offerId),
  ]
);

// 11. Onboarding Tasks
export const onboardingTasks = pgTable(
  'onboarding_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    processId: uuid('process_id')
      .notNull()
      .references(() => onboardingProcesses.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    category: varchar('category', { length: 50 }).default('other').notNull(),
    assignedRole: varchar('assigned_role', { length: 32 }).default('candidate').notNull(), // candidate, hr, manager, it
    assignedUserId: uuid('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, in_progress, completed, verified, blocked
    isRequired: boolean('is_required').default(true).notNull(),
    dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
    attachmentId: uuid('attachment_id').references(() => attachments.id, { onDelete: 'set null' }),
    verifiedBy: uuid('verified_by').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('onboarding_tasks_tenant_process_idx').on(table.tenantId, table.processId),
    index('onboarding_tasks_status_idx').on(table.tenantId, table.status),
  ]
);

// 12. External Integrations (Clean Provider Abstraction Foundation)
export const externalIntegrations = pgTable(
  'external_integrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 64 }).notNull(), // docusign, dropbox_sign, bamboohr, workday, generic_webhook
    isActive: boolean('is_active').default(false).notNull(),
    config: jsonb('config').$type<Record<string, any>>().default({}).notNull(),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('external_integrations_tenant_provider_idx').on(table.tenantId, table.provider),
  ]
);

// 13. Integration Events
export const integrationEvents = pgTable(
  'integration_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    integrationId: uuid('integration_id')
      .notNull()
      .references(() => externalIntegrations.id, { onDelete: 'cascade' }),
    eventType: varchar('event_type', { length: 100 }).notNull(),
    status: varchar('status', { length: 32 }).default('pending').notNull(), // pending, processed, failed
    payload: jsonb('payload').default({}).notNull(),
    response: jsonb('response'),
    errorMessage: text('error_message'),
    attemptCount: integer('attempt_count').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    index('integration_events_tenant_idx').on(table.tenantId),
    index('integration_events_status_idx').on(table.tenantId, table.status),
  ]
);
