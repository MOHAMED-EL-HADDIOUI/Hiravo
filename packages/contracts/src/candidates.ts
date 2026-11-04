import { z } from 'zod';

export const CANDIDATE_SOURCES = ['careers_portal', 'referral', 'agency', 'sourced', 'job_board'] as const;
export type CandidateSource = (typeof CANDIDATE_SOURCES)[number];

export const APPLICATION_STATUSES = ['active', 'hired', 'rejected', 'withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const CONSENT_TYPES = ['data_processing', 'talent_pool_retention', 'marketing'] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

// Candidate & Application Intake Schemas
export const CandidateConsentSchema = z.object({
  consentType: z.enum(CONSENT_TYPES).default('data_processing'),
  isGranted: z.boolean().refine((val) => val === true, {
    message: 'Mandatory data processing consent must be granted to apply',
  }),
  consentVersion: z.string().default('v1.0'),
});
export type CandidateConsentDto = z.infer<typeof CandidateConsentSchema>;

export const PublicApplicationSubmitSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  email: z.string().email().max(255),
  phone: z.string().max(50).optional(),
  location: z.string().max(150).optional(),
  linkedinUrl: z.string().url().optional().or(z.literal('')),
  githubUrl: z.string().url().optional().or(z.literal('')),
  portfolioUrl: z.string().url().optional().or(z.literal('')),
  resumeAttachmentId: z.string().uuid(),
  screeningAnswers: z.record(z.any()).default({}),
  customFieldValues: z.record(z.any()).default({}),
  consent: CandidateConsentSchema,
  sourceDetails: z.record(z.any()).optional().default({}),
});
export type PublicApplicationSubmitDto = z.infer<typeof PublicApplicationSubmitSchema>;

// Internal Candidate & Application Schemas
export const CreateCandidateSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  email: z.string().email().max(255),
  phone: z.string().max(50).optional(),
  location: z.string().max(150).optional(),
  linkedinUrl: z.string().url().optional().or(z.literal('')),
  githubUrl: z.string().url().optional().or(z.literal('')),
  portfolioUrl: z.string().url().optional().or(z.literal('')),
  tags: z.array(z.string()).default([]),
  source: z.enum(CANDIDATE_SOURCES).default('careers_portal'),
  referrerName: z.string().max(100).optional(),
});
export type CreateCandidateDto = z.infer<typeof CreateCandidateSchema>;

export const UpdateCandidateSchema = CreateCandidateSchema.partial();
export type UpdateCandidateDto = z.infer<typeof UpdateCandidateSchema>;

export const TransitionStageSchema = z.object({
  stageId: z.string().uuid(),
  rejectionReason: z.string().optional(),
  rejectionNote: z.string().optional(),
});
export type TransitionStageDto = z.infer<typeof TransitionStageSchema>;

export const CandidateQuerySchema = z.object({
  jobId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  search: z.string().optional(),
  source: z.enum(CANDIDATE_SOURCES).optional(),
  tag: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CandidateQueryDto = z.infer<typeof CandidateQuerySchema>;
