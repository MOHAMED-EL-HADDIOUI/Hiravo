import { z } from 'zod';

/**
 * Subscription Plans & Pricing Catalog
 */
export const BillingIntervalSchema = z.enum(['month', 'year']);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;

export const PlanTierSchema = z.enum(['free', 'starter', 'professional', 'business', 'enterprise']);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const PlanQuotasSchema = z.object({
  maxActiveJobs: z.number().int().nonnegative(),
  maxUsers: z.number().int().nonnegative(),
  maxStorageBytes: z.number().int().nonnegative(),
  maxMonthlyAIOperations: z.number().int().nonnegative(),
  maxMonthlyApplications: z.number().int().nonnegative(),
  maxMonthlyResumeParses: z.number().int().nonnegative(),
  hasCustomDomain: z.boolean().default(false),
  hasSSO: z.boolean().default(false),
  hasSCIM: z.boolean().default(false),
  hasWebhooks: z.boolean().default(false),
  hasDeveloperApi: z.boolean().default(false),
});
export type PlanQuotas = z.infer<typeof PlanQuotasSchema>;

export const SubscriptionPlanSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2).max(100),
  tier: PlanTierSchema,
  description: z.string().max(500).optional(),
  currency: z.string().length(3).default('USD'),
  monthlyPriceCents: z.number().int().nonnegative(),
  annualPriceCents: z.number().int().nonnegative(),
  trialPeriodDays: z.number().int().nonnegative().default(14),
  quotas: PlanQuotasSchema,
  isActive: z.boolean().default(true),
});
export type SubscriptionPlan = z.infer<typeof SubscriptionPlanSchema>;

/**
 * Subscription Lifecycle
 */
export const SubscriptionStatusSchema = z.enum([
  'trialing',
  'active',
  'past_due',
  'unpaid',
  'paused',
  'cancel_at_period_end',
  'cancelled',
  'incomplete',
  'expired',
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;

export const SubscriptionSchema = z.object({
  id: z.string().uuid().optional(),
  tenantId: z.string().uuid(),
  planId: z.string().uuid(),
  status: SubscriptionStatusSchema,
  billingInterval: BillingIntervalSchema,
  currentPeriodStart: z.string().datetime(),
  currentPeriodEnd: z.string().datetime(),
  cancelAtPeriodEnd: z.boolean().default(false),
  trialEnd: z.string().datetime().optional(),
  stripeCustomerId: z.string().optional(),
  stripeSubscriptionId: z.string().optional(),
});
export type Subscription = z.infer<typeof SubscriptionSchema>;

/**
 * Usage Metering Events & Aggregates
 */
export const METER_KEYS = [
  'active_jobs',
  'tenant_users',
  'candidate_applications',
  'resume_parses',
  'ai_tokens',
  'ai_operations',
  'storage_bytes',
  'api_requests',
  'webhook_deliveries',
] as const;
export type MeterKey = (typeof METER_KEYS)[number];

export const UsageEventSchema = z.object({
  meterKey: z.enum(METER_KEYS),
  quantity: z.number().int().positive().default(1),
  source: z.string().max(64).default('api'),
  idempotencyKey: z.string().uuid().optional(),
  metadata: z.record(z.any()).default({}),
});
export type UsageEvent = z.infer<typeof UsageEventSchema>;

export const TenantUsageAggregateSchema = z.object({
  tenantId: z.string().uuid(),
  billingPeriod: z.string(), // e.g. "2026-11"
  meterKey: z.enum(METER_KEYS),
  totalQuantity: z.number().int().nonnegative(),
  quotaLimit: z.number().int().nonnegative(),
  percentUsed: z.number().min(0),
  isExceeded: z.boolean(),
});
export type TenantUsageAggregate = z.infer<typeof TenantUsageAggregateSchema>;

/**
 * Invoicing & Billing Portal
 */
export const InvoiceStatusSchema = z.enum(['draft', 'open', 'paid', 'uncollectible', 'void']);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

export const InvoiceSchema = z.object({
  id: z.string().uuid().optional(),
  tenantId: z.string().uuid(),
  invoiceNumber: z.string(),
  amountDueCents: z.number().int().nonnegative(),
  amountPaidCents: z.number().int().nonnegative(),
  currency: z.string().length(3).default('USD'),
  status: InvoiceStatusSchema,
  billingPeriodStart: z.string().datetime(),
  billingPeriodEnd: z.string().datetime(),
  pdfUrl: z.string().url().optional(),
  paidAt: z.string().datetime().optional(),
});
export type Invoice = z.infer<typeof InvoiceSchema>;

export const TenantProvisionRequestSchema = z.object({
  companyName: z.string().min(2).max(100),
  subdomain: z.string().min(3).max(64).regex(/^[a-z0-9-]+$/),
  adminEmail: z.string().email(),
  adminFullName: z.string().min(2).max(100),
  adminPassword: z.string().min(8),
  planTier: PlanTierSchema.default('starter'),
  billingInterval: BillingIntervalSchema.default('month'),
});
export type TenantProvisionRequest = z.infer<typeof TenantProvisionRequestSchema>;
