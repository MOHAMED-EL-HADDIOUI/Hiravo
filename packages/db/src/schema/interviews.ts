import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './iam.js';
import { jobs, jobStages } from './jobs.js';
import { candidates, applications } from './candidates.js';

export const interviewRounds = pgTable(
  'interview_rounds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    roundOrder: integer('round_order').default(1).notNull(),
    interviewType: varchar('interview_type', { length: 32 }).default('remote').notNull(), // onsite, remote, telephone
    defaultDurationMinutes: integer('default_duration_minutes').default(45).notNull(),
    isFeedbackMandatory: boolean('is_feedback_mandatory').default(true).notNull(),
    evaluationCriteria: jsonb('evaluation_criteria').$type<string[]>().default([]).notNull(),
    passingRequirements: text('passing_requirements'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interview_rounds_tenant_job_idx').on(table.tenantId, table.jobId),
    index('interview_rounds_tenant_order_idx').on(table.tenantId, table.roundOrder),
  ]
);

export const interviewKits = pgTable(
  'interview_kits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    objectives: text('objectives'),
    instructions: text('instructions'),
    version: integer('version').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interview_kits_tenant_name_idx').on(table.tenantId, table.name),
  ]
);

export const interviewKitVersions = pgTable(
  'interview_kit_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    kitId: uuid('kit_id')
      .notNull()
      .references(() => interviewKits.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    snapshot: jsonb('snapshot').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_kit_version_tenant_kit_ver').on(table.tenantId, table.kitId, table.version),
    index('interview_kit_versions_tenant_kit_idx').on(table.tenantId, table.kitId),
  ]
);

export const interviewQuestions = pgTable(
  'interview_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    kitId: uuid('kit_id')
      .notNull()
      .references(() => interviewKits.id, { onDelete: 'cascade' }),
    questionText: text('question_text').notNull(),
    questionType: varchar('question_type', { length: 32 }).default('free_text').notNull(), // free_text, single_choice, multiple_choice, rating, competency
    competencyCategory: varchar('competency_category', { length: 100 }).default('technical').notNull(),
    expectedEvidence: text('expected_evidence'),
    options: jsonb('options').$type<string[]>().default([]).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    isRequired: boolean('is_required').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interview_questions_tenant_kit_idx').on(table.tenantId, table.kitId),
  ]
);

export const interviews = pgTable(
  'interviews',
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
    roundId: uuid('round_id').references(() => interviewRounds.id, { onDelete: 'set null' }),
    kitId: uuid('kit_id').references(() => interviewKits.id, { onDelete: 'set null' }),
    kitVersionId: uuid('kit_version_id').references(() => interviewKitVersions.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 200 }).notNull(),
    interviewType: varchar('interview_type', { length: 32 }).default('remote').notNull(), // onsite, remote, telephone
    status: varchar('status', { length: 32 }).default('scheduled').notNull(), // draft, scheduled, confirmed, in_progress, completed, cancelled, rescheduled, no_show
    startTime: timestamp('start_time', { withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { withTimezone: true }).notNull(),
    timezone: varchar('timezone', { length: 64 }).default('UTC').notNull(),
    location: text('location'),
    meetingDetails: jsonb('meeting_details').default({}).notNull(),
    cancellationReason: text('cancellation_reason'),
    invitationToken: varchar('invitation_token', { length: 128 }),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    candidateConfirmedAt: timestamp('candidate_confirmed_at', { withTimezone: true }),
    candidateRescheduleRequestedAt: timestamp('candidate_reschedule_requested_at', { withTimezone: true }),
    candidateRescheduleReason: text('candidate_reschedule_reason'),
    version: integer('version').default(1).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interviews_tenant_app_idx').on(table.tenantId, table.applicationId),
    index('interviews_tenant_cand_idx').on(table.tenantId, table.candidateId),
    index('interviews_tenant_job_idx').on(table.tenantId, table.jobId),
    index('interviews_tenant_time_idx').on(table.tenantId, table.startTime, table.endTime),
    index('interviews_tenant_status_idx').on(table.tenantId, table.status),
    uniqueIndex('uq_interview_invitation_token').on(table.invitationToken),
  ]
);

export const interviewParticipants = pgTable(
  'interview_participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    interviewId: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 32 }).default('interviewer').notNull(), // lead, interviewer, shadow, observer
    isRequired: boolean('is_required').default(true).notNull(),
    acceptedStatus: varchar('accepted_status', { length: 32 }).default('pending').notNull(), // pending, accepted, declined
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_interview_participant').on(table.tenantId, table.interviewId, table.userId),
    index('interview_participants_tenant_user_idx').on(table.tenantId, table.userId),
  ]
);

export const interviewerAvailability = pgTable(
  'interviewer_availability',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Sunday, 1 = Monday ... 6 = Saturday
    startTimeMinutes: integer('start_time_minutes').notNull(), // e.g. 540 = 09:00
    endTimeMinutes: integer('end_time_minutes').notNull(), // e.g. 1020 = 17:00
    timezone: varchar('timezone', { length: 64 }).default('UTC').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interviewer_avail_tenant_user_idx').on(table.tenantId, table.userId),
  ]
);

export const interviewEvaluations = pgTable(
  'interview_evaluations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    interviewId: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => candidates.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    interviewerUserId: uuid('interviewer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).default('draft').notNull(), // draft, submitted, reopened, finalized
    overallRecommendation: varchar('overall_recommendation', { length: 32 }), // strong_hire, hire, lean_hire, lean_no_hire, no_hire
    generalNotes: text('general_notes'),
    privateNotes: text('private_notes'),
    strengths: text('strengths'),
    areasForImprovement: text('areas_for_improvement'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    version: integer('version').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_interview_evaluation_interviewer').on(table.tenantId, table.interviewId, table.interviewerUserId),
    index('interview_eval_tenant_app_idx').on(table.tenantId, table.applicationId),
    index('interview_eval_tenant_user_idx').on(table.tenantId, table.interviewerUserId),
  ]
);

export const interviewEvaluationScores = pgTable(
  'interview_evaluation_scores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    evaluationId: uuid('evaluation_id')
      .notNull()
      .references(() => interviewEvaluations.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id').references(() => interviewQuestions.id, { onDelete: 'set null' }),
    competencyCategory: varchar('competency_category', { length: 100 }).notNull(),
    ratingNumeric: integer('rating_numeric'), // 1 to 5
    ratingText: varchar('rating_text', { length: 32 }),
    observations: text('observations'),
    evidence: text('evidence'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interview_eval_scores_tenant_eval_idx').on(table.tenantId, table.evaluationId),
  ]
);

export const interviewDecisions = pgTable(
  'interview_decisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    decidedBy: uuid('decided_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    decision: varchar('decision', { length: 32 }).notNull(), // pending, awaiting_feedback, under_review, approved, rejected, deferred
    decisionNotes: text('decision_notes'),
    nextStageId: uuid('next_stage_id').references(() => jobStages.id, { onDelete: 'set null' }),
    rejectionReason: text('rejection_reason'),
    decidedAt: timestamp('decided_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('interview_decisions_tenant_app_idx').on(table.tenantId, table.applicationId),
  ]
);
