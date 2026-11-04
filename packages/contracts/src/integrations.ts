import { z } from 'zod';

/**
 * SSO & Identity Federation Schemas
 */
export const SSOProviderTypeSchema = z.enum(['oidc', 'saml']);
export type SSOProviderType = z.infer<typeof SSOProviderTypeSchema>;

export const SSOProviderConfigSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2).max(100),
  providerType: SSOProviderTypeSchema,
  issuer: z.string().url().optional(),
  clientId: z.string().min(1).optional(),
  clientSecret: z.string().min(1).optional(),
  authorizationEndpoint: z.string().url().optional(),
  tokenEndpoint: z.string().url().optional(),
  jwksUri: z.string().url().optional(),
  samlEntityId: z.string().min(1).optional(),
  samlSsoUrl: z.string().url().optional(),
  samlCertificate: z.string().min(1).optional(),
  enforceMfa: z.boolean().default(false),
  allowedDomains: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});
export type SSOProviderConfig = z.infer<typeof SSOProviderConfigSchema>;

export const SSOLoginCallbackSchema = z.object({
  code: z.string().optional(),
  state: z.string().min(1),
  SAMLResponse: z.string().optional(),
  codeVerifier: z.string().optional(),
});
export type SSOLoginCallback = z.infer<typeof SSOLoginCallbackSchema>;

/**
 * SCIM 2.0 Provisioning Schemas (RFC 7643 / RFC 7644)
 */
export const ScimUserSchema = z.object({
  schemas: z.array(z.string()).default(['urn:ietf:params:scim:schemas:core:2.0:User']),
  id: z.string().optional(),
  userName: z.string().email(),
  name: z.object({
    givenName: z.string().optional(),
    familyName: z.string().optional(),
    formatted: z.string().optional(),
  }).optional(),
  emails: z.array(
    z.object({
      value: z.string().email(),
      primary: z.boolean().optional(),
      type: z.string().optional(),
    })
  ).optional(),
  active: z.boolean().default(true),
  roles: z.array(
    z.object({
      value: z.string(),
      primary: z.boolean().optional(),
    })
  ).optional(),
  externalId: z.string().optional(),
});
export type ScimUser = z.infer<typeof ScimUserSchema>;

export const ScimGroupSchema = z.object({
  schemas: z.array(z.string()).default(['urn:ietf:params:scim:schemas:core:2.0:Group']),
  id: z.string().optional(),
  displayName: z.string().min(1),
  members: z.array(
    z.object({
      value: z.string(),
      display: z.string().optional(),
    })
  ).default([]),
});
export type ScimGroup = z.infer<typeof ScimGroupSchema>;

export const ScimListResponseSchema = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    schemas: z.array(z.string()).default(['urn:ietf:params:scim:api:messages:2.0:ListResponse']),
    totalResults: z.number().int().nonnegative(),
    startIndex: z.number().int().positive().default(1),
    itemsPerPage: z.number().int().nonnegative(),
    Resources: z.array(itemSchema),
  });

/**
 * Developer Platform & OAuth 2.0
 */
export const API_SCOPES = [
  'jobs:read',
  'jobs:write',
  'candidates:read',
  'candidates:write',
  'applications:read',
  'interviews:read',
  'offers:read',
  'analytics:read',
  'webhooks:manage',
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const ApiClientCreateSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
  redirectUris: z.array(z.string().url()).default([]),
  scopes: z.array(z.enum(API_SCOPES)).min(1),
  isConfidential: z.boolean().default(true),
});
export type ApiClientCreate = z.infer<typeof ApiClientCreateSchema>;

export const ApiKeyCreateSchema = z.object({
  name: z.string().min(2).max(100),
  scopes: z.array(z.enum(API_SCOPES)).min(1),
  expiresInDays: z.number().int().positive().max(365).optional(),
});
export type ApiKeyCreate = z.infer<typeof ApiKeyCreateSchema>;

/**
 * Webhooks & Event Subscriptions
 */
export const WEBHOOK_EVENT_TYPES = [
  'job.created',
  'job.updated',
  'candidate.created',
  'application.submitted',
  'application.stage_changed',
  'interview.created',
  'interview.completed',
  'interview.decision_made',
  'offer.created',
  'offer.accepted',
  'offer.signed',
  'onboarding.started',
  'onboarding.completed',
  'subscription.created',
  'subscription.updated',
  'subscription.cancelled',
  'invoice.paid',
  'invoice.payment_failed',
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export const WebhookEndpointCreateSchema = z.object({
  url: z.string().url(),
  description: z.string().max(255).optional(),
  subscribedEvents: z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1),
  isActive: z.boolean().default(true),
});
export type WebhookEndpointCreate = z.infer<typeof WebhookEndpointCreateSchema>;

export const WebhookEnvelopeSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.enum(WEBHOOK_EVENT_TYPES),
  eventVersion: z.string().default('v1'),
  tenantId: z.string().uuid(),
  occurredAt: z.string().datetime(),
  correlationId: z.string().uuid().optional(),
  data: z.record(z.any()),
});
export type WebhookEnvelope = z.infer<typeof WebhookEnvelopeSchema>;

/**
 * External Integrations (HRIS, Calendar, E-Signature, Email)
 */
export const INTEGRATION_PROVIDERS = [
  'google_calendar',
  'microsoft_outlook',
  'bamboohr',
  'workday',
  'docusign',
  'dropbox_sign',
  'smtp_email',
] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const IntegrationConnectionSchema = z.object({
  id: z.string().uuid().optional(),
  provider: z.enum(INTEGRATION_PROVIDERS),
  category: z.enum(['calendar', 'hris', 'esignature', 'email']),
  status: z.enum(['connected', 'disconnected', 'error', 'syncing']).default('connected'),
  credentials: z.record(z.any()), // securely encrypted at rest
  metadata: z.record(z.any()).default({}),
  lastSyncAt: z.string().datetime().optional(),
  lastError: z.string().optional(),
});
export type IntegrationConnection = z.infer<typeof IntegrationConnectionSchema>;
