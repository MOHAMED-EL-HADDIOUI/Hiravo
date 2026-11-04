import { z } from 'zod';
import { EMPLOYMENT_TYPES } from './jobs.js';

export const OFFER_EMPLOYMENT_TYPES = [
  ...EMPLOYMENT_TYPES,
  'permanent',
  'fixed_term',
] as const;
export type OfferEmploymentType = (typeof OFFER_EMPLOYMENT_TYPES)[number];

export const PAY_FREQUENCIES = ['annual', 'monthly', 'biweekly', 'weekly', 'hourly'] as const;
export type PayFrequency = (typeof PAY_FREQUENCIES)[number];

export const OFFER_STATUSES = [
  'draft',
  'approval_pending',
  'approved',
  'sent',
  'viewed',
  'negotiation',
  'accepted',
  'declined',
  'expired',
  'withdrawn',
  'superseded',
] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const APPROVAL_STEP_STATUSES = ['pending', 'approved', 'rejected', 'bypassed'] as const;
export type ApprovalStepStatus = (typeof APPROVAL_STEP_STATUSES)[number];

export const SIGNATURE_STATUSES = [
  'created',
  'sent',
  'viewed',
  'partially_signed',
  'completed',
  'declined',
  'expired',
  'cancelled',
] as const;
export type SignatureStatus = (typeof SIGNATURE_STATUSES)[number];

export const ONBOARDING_STATUSES = [
  'not_started',
  'in_progress',
  'pending_review',
  'completed',
  'cancelled',
] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export const ONBOARDING_TASK_CATEGORIES = [
  'identity',
  'contract',
  'banking',
  'tax',
  'equipment',
  'security_training',
  'orientation',
  'company_policy',
  'other',
] as const;
export type OnboardingTaskCategory = (typeof ONBOARDING_TASK_CATEGORIES)[number];

export const ONBOARDING_TASK_STATUSES = [
  'pending',
  'in_progress',
  'completed',
  'verified',
  'blocked',
] as const;
export type OnboardingTaskStatus = (typeof ONBOARDING_TASK_STATUSES)[number];

// ==========================================
// Offer Schemas
// ==========================================

export const CreateOfferSchema = z.object({
  applicationId: z.string().uuid(),
  templateId: z.string().uuid().optional(),
  positionTitle: z.string().min(1).max(200),
  departmentId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  employmentType: z.enum(OFFER_EMPLOYMENT_TYPES).default('full_time'),
  startDate: z.string().min(1),
  contractEndDate: z.string().optional(),
  reportingManagerId: z.string().uuid().optional(),
  baseSalary: z.coerce.number().positive(),
  currency: z.string().min(3).max(3).default('USD'),
  payFrequency: z.enum(PAY_FREQUENCIES).default('annual'),
  bonusTarget: z.coerce.number().nonnegative().optional(),
  bonusDescription: z.string().max(1000).optional(),
  benefitsSummary: z.string().max(2000).optional(),
  probationPeriodMonths: z.coerce.number().int().min(0).max(24).optional(),
  workingHoursPerWeek: z.coerce.number().positive().max(168).optional(),
  vacationDaysPerYear: z.coerce.number().int().min(0).max(365).optional(),
  specialConditions: z.string().max(5000).optional(),
  expiresAt: z.string().datetime(),
  approverUserIds: z.array(z.string().uuid()).default([]),
});
export type CreateOfferDto = z.infer<typeof CreateOfferSchema>;

export const UpdateOfferSchema = CreateOfferSchema.partial().extend({
  expectedVersion: z.number().int().positive().optional(),
});
export type UpdateOfferDto = z.infer<typeof UpdateOfferSchema>;

export const SubmitApprovalStepSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().max(1000).optional(),
});
export type SubmitApprovalStepDto = z.infer<typeof SubmitApprovalStepSchema>;

export const SendOfferSchema = z.object({
  customMessage: z.string().max(2000).optional(),
  expiresAt: z.string().datetime().optional(),
});
export type SendOfferDto = z.infer<typeof SendOfferSchema>;

export const CandidateRespondOfferSchema = z.object({
  action: z.enum(['accept', 'decline', 'negotiate']),
  declineReason: z.string().max(1000).optional(),
  negotiationNotes: z.string().max(3000).optional(),
  counterSalary: z.coerce.number().positive().optional(),
  counterStartDate: z.string().optional(),
});
export type CandidateRespondOfferDto = z.infer<typeof CandidateRespondOfferSchema>;

export const SignOfferSchema = z.object({
  signatoryName: z.string().min(1).max(200),
  signatureType: z.enum(['electronic', 'uploaded_scan']).default('electronic'),
  signedDocumentAttachmentId: z.string().uuid().optional(),
  ipAddress: z.string().optional(),
  declarationAccepted: z.boolean().refine((val) => val === true, {
    message: 'Declaration must be accepted',
  }),
});
export type SignOfferDto = z.infer<typeof SignOfferSchema>;

export const OfferQuerySchema = z.object({
  applicationId: z.string().uuid().optional(),
  candidateId: z.string().uuid().optional(),
  jobId: z.string().uuid().optional(),
  status: z.enum(OFFER_STATUSES).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type OfferQueryDto = z.infer<typeof OfferQuerySchema>;

// ==========================================
// Onboarding Schemas
// ==========================================

export const CreateOnboardingProcessSchema = z.object({
  offerId: z.string().uuid(),
  templateId: z.string().uuid().optional(),
  startDate: z.string().min(1),
  coordinatorUserId: z.string().uuid().optional(),
  notes: z.string().max(2000).optional(),
});
export type CreateOnboardingProcessDto = z.infer<typeof CreateOnboardingProcessSchema>;

export const CreateOnboardingTaskSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  category: z.enum(ONBOARDING_TASK_CATEGORIES).default('other'),
  assignedRole: z.enum(['candidate', 'hr', 'manager', 'it']).default('candidate'),
  assignedUserId: z.string().uuid().optional(),
  dueDate: z.string().min(1),
  isRequired: z.boolean().default(true),
  requiredAttachmentType: z.string().optional(),
});
export type CreateOnboardingTaskDto = z.infer<typeof CreateOnboardingTaskSchema>;

export const UpdateOnboardingTaskSchema = z.object({
  status: z.enum(ONBOARDING_TASK_STATUSES),
  notes: z.string().max(2000).optional(),
  attachmentId: z.string().uuid().optional(),
  verified: z.boolean().optional(),
});
export type UpdateOnboardingTaskDto = z.infer<typeof UpdateOnboardingTaskSchema>;

// ==========================================
// Analytics Query Schemas
// ==========================================

export const AnalyticsQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  departmentId: z.string().uuid().optional(),
  jobId: z.string().uuid().optional(),
  recruiterId: z.string().uuid().optional(),
  employmentType: z.enum(OFFER_EMPLOYMENT_TYPES).optional(),
});
export type AnalyticsQueryDto = z.infer<typeof AnalyticsQuerySchema>;
