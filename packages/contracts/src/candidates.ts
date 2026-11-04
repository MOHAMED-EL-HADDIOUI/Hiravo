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

// Employment and Education Schemas
export const EmploymentHistoryItemSchema = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  location: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  isCurrent: z.boolean().default(false),
  description: z.string().optional(),
});
export type EmploymentHistoryItem = z.infer<typeof EmploymentHistoryItemSchema>;

export const EducationItemSchema = z.object({
  degree: z.string().min(1),
  institution: z.string().min(1),
  fieldOfStudy: z.string().optional(),
  startYear: z.number().optional(),
  graduationYear: z.number().optional(),
});
export type EducationItem = z.infer<typeof EducationItemSchema>;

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
  skills: z.array(z.string()).default([]),
  employmentHistory: z.array(EmploymentHistoryItemSchema).default([]),
  education: z.array(EducationItemSchema).default([]),
  source: z.enum(CANDIDATE_SOURCES).default('careers_portal'),
  referrerName: z.string().max(100).optional(),
});
export type CreateCandidateDto = z.infer<typeof CreateCandidateSchema>;

export const UpdateCandidateSchema = CreateCandidateSchema.partial();
export type UpdateCandidateDto = z.infer<typeof UpdateCandidateSchema>;

export const TransitionStageSchema = z.object({
  stageId: z.string().uuid(),
  expectedVersion: z.number().int().positive().optional(),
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
  assignedRecruiterId: z.string().uuid().optional(),
  includeArchived: z.coerce.boolean().default(false),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CandidateQueryDto = z.infer<typeof CandidateQuerySchema>;

// Candidate Notes Schemas
export const CreateCandidateNoteSchema = z.object({
  content: z.string().min(1).max(5000),
  isPrivate: z.boolean().default(false),
  mentions: z.array(z.string().uuid()).default([]),
});
export type CreateCandidateNoteDto = z.infer<typeof CreateCandidateNoteSchema>;

export const UpdateCandidateNoteSchema = z.object({
  content: z.string().min(1).max(5000),
});
export type UpdateCandidateNoteDto = z.infer<typeof UpdateCandidateNoteSchema>;

// Bulk Operations Schemas
export const BULK_ACTION_TYPES = [
  'stage_transition',
  'add_tags',
  'remove_tags',
  'assign_recruiter',
  'reject',
  'archive',
] as const;
export type BulkActionType = (typeof BULK_ACTION_TYPES)[number];

export const BulkCandidateActionSchema = z.object({
  action: z.enum(BULK_ACTION_TYPES),
  applicationIds: z.array(z.string().uuid()).min(1).max(100),
  targetStageId: z.string().uuid().optional(),
  tags: z.array(z.string()).optional(),
  recruiterUserId: z.string().uuid().optional().nullable(),
  rejectionReason: z.string().optional(),
  rejectionNote: z.string().optional(),
  sendRejectionEmail: z.boolean().default(false),
});
export type BulkCandidateActionDto = z.infer<typeof BulkCandidateActionSchema>;

// Duplicate Detection & Merge Schemas
export const DUPLICATE_MATCH_TYPES = ['exact_email', 'exact_phone', 'fuzzy_name', 'combined'] as const;
export type DuplicateMatchType = (typeof DUPLICATE_MATCH_TYPES)[number];

export const MergeCandidatesSchema = z.object({
  primaryCandidateId: z.string().uuid(),
  duplicateCandidateId: z.string().uuid(),
  options: z.object({
    mergeTags: z.boolean().default(true),
    mergeSkills: z.boolean().default(true),
    mergeHistory: z.boolean().default(true),
  }).optional(),
});
export type MergeCandidatesDto = z.infer<typeof MergeCandidatesSchema>;

export const DismissDuplicateMatchSchema = z.object({
  matchId: z.string().uuid(),
});
export type DismissDuplicateMatchDto = z.infer<typeof DismissDuplicateMatchSchema>;

// Intelligent Search Schema
export const IntelligentSearchSchema = z.object({
  query: z.string().optional(),
  skills: z.union([z.string().transform((v) => [v]), z.array(z.string())]).optional(),
  jobId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  recruiterId: z.string().uuid().optional(),
  tags: z.union([z.string().transform((v) => [v]), z.array(z.string())]).optional(),
  location: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type IntelligentSearchDto = z.infer<typeof IntelligentSearchSchema>;
