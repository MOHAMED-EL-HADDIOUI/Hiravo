import { pgTable, uuid, varchar, text, boolean, integer, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';

/**
 * Subscription Plans Catalog (Global Platform Table)
 */
export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(),
    tier: varchar('tier', { length: 32 }).notNull(), // 'free' | 'starter' | 'professional' | 'business' | 'enterprise'
    description: text('description'),
    currency: varchar('currency', { length: 3 }).default('USD').notNull(),
    monthlyPriceCents: integer('monthly_price_cents').default(0).notNull(),
    annualPriceCents: integer('annual_price_cents').default(0).notNull(),
    trialPeriodDays: integer('trial_period_days').default(14).notNull(),
    quotas: jsonb('quotas').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sub_plans_tier_uq').on(table.tier),
  ]
);

/**
 * Tenant Subscriptions (Tenant-Owned Table with RLS)
 */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id').notNull().references(() => subscriptionPlans.id),
    status: varchar('status', { length: 32 }).default('trialing').notNull(),
    billingInterval: varchar('billing_interval', { length: 16 }).default('month').notNull(),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).defaultNow().notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').default(false).notNull(),
    trialEnd: timestamp('trial_end', { withTimezone: true }),
    stripeCustomerId: varchar('stripe_customer_id', { length: 128 }),
    stripeSubscriptionId: varchar('stripe_subscription_id', { length: 128 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('subscriptions_tenant_idx').on(table.tenantId),
    index('subscriptions_status_idx').on(table.status),
  ]
);

/**
 * Tenant Usage Ledger (Tenant-Owned Table with RLS)
 */
export const usageRecords = pgTable(
  'usage_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    meterKey: varchar('meter_key', { length: 64 }).notNull(), // 'active_jobs', 'tenant_users', 'candidate_applications', 'ai_tokens', etc.
    quantity: integer('quantity').default(1).notNull(),
    billingPeriod: varchar('billing_period', { length: 16 }).notNull(), // e.g. "2026-11"
    source: varchar('source', { length: 64 }).default('api').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    metadata: jsonb('metadata').default({}).notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('usage_records_tenant_period_idx').on(table.tenantId, table.billingPeriod),
    index('usage_records_meter_idx').on(table.tenantId, table.meterKey),
    uniqueIndex('usage_records_idempotency_uq').on(table.tenantId, table.idempotencyKey),
  ]
);

/**
 * Invoices (Tenant-Owned Table with RLS)
 */
export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'set null' }),
    invoiceNumber: varchar('invoice_number', { length: 64 }).notNull(),
    amountDueCents: integer('amount_due_cents').notNull(),
    amountPaidCents: integer('amount_paid_cents').default(0).notNull(),
    currency: varchar('currency', { length: 3 }).default('USD').notNull(),
    status: varchar('status', { length: 32 }).default('draft').notNull(), // 'draft' | 'open' | 'paid' | 'uncollectible' | 'void'
    billingPeriodStart: timestamp('billing_period_start', { withTimezone: true }).notNull(),
    billingPeriodEnd: timestamp('billing_period_end', { withTimezone: true }).notNull(),
    pdfUrl: text('pdf_url'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('invoices_tenant_idx').on(table.tenantId),
    uniqueIndex('invoices_number_uq').on(table.invoiceNumber),
  ]
);

/**
 * Tenant Provisioning Workflow Audit Logs
 */
export const tenantProvisioningLogs = pgTable(
  'tenant_provisioning_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).notNull(), // 'started' | 'completed' | 'failed'
    step: varchar('step', { length: 64 }).notNull(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('provisioning_logs_tenant_idx').on(table.tenantId),
  ]
);
