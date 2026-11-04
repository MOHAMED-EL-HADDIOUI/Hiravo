import { z } from 'zod';

export const JOB_STATUSES = ['draft', 'pending_approval', 'published', 'closed', 'archived'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'internship'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const REMOTE_POLICIES = ['remote', 'hybrid', 'on_site'] as const;
export type RemotePolicy = (typeof REMOTE_POLICIES)[number];

export const EXPERIENCE_LEVELS = ['entry', 'mid', 'senior', 'lead', 'executive'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const STAGE_TYPES = ['sourced', 'applied', 'screening', 'interview', 'offer', 'hired', 'rejected'] as const;
export type StageType = (typeof STAGE_TYPES)[number];

export const FIELD_TYPES = ['text', 'number', 'date', 'boolean', 'single_select', 'multi_select'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

// Department Schemas
export const CreateDepartmentSchema = z.object({
  name: z.string().min(1).max(100),
  code: z.string().max(20).optional(),
});
export type CreateDepartmentDto = z.infer<typeof CreateDepartmentSchema>;

// Location Schemas
export const CreateLocationSchema = z.object({
  name: z.string().min(1).max(100),
  city: z.string().max(100).optional(),
  stateProvince: z.string().max(100).optional(),
  country: z.string().length(2).toUpperCase(),
  isRemote: z.boolean().default(false),
});
export type CreateLocationDto = z.infer<typeof CreateLocationSchema>;

// Custom Field Definition Schema
export const CreateCustomFieldSchema = z.object({
  entityType: z.enum(['job', 'candidate', 'application']),
  name: z.string().min(1).max(100),
  key: z.string().min(1).max(50).regex(/^[a-z0-9_]+$/, 'Key must be alphanumeric lowercase with underscores'),
  fieldType: z.enum(FIELD_TYPES),
  options: z.array(z.string()).optional(),
  isRequired: z.boolean().default(false),
  displayOrder: z.number().int().default(0),
});
export type CreateCustomFieldDto = z.infer<typeof CreateCustomFieldSchema>;

// Job Stage Schema
export const JobStageSchema = z.object({
  name: z.string().min(1).max(100),
  stageOrder: z.number().int(),
  stageType: z.enum(STAGE_TYPES),
  isDefault: z.boolean().default(false),
});
export type JobStageDto = z.infer<typeof JobStageSchema>;

// Screening Question Schema
export const ScreeningQuestionSchema = z.object({
  questionText: z.string().min(1).max(500),
  questionType: z.enum(['text', 'yes_no', 'single_choice', 'multi_choice', 'numeric', 'file']),
  options: z.array(z.string()).optional(),
  isRequired: z.boolean().default(false),
  displayOrder: z.number().int().default(0),
  idealAnswer: z.any().optional(),
});
export type ScreeningQuestionDto = z.infer<typeof ScreeningQuestionSchema>;

// Job CRUD Schemas
export const CreateJobSchema = z.object({
  title: z.string().min(2).max(200),
  slug: z.string().min(2).max(220).regex(/^[a-z0-9-]+$/, 'Slug must be alphanumeric lowercase with dashes').optional(),
  departmentId: z.string().uuid().optional().nullable(),
  locationId: z.string().uuid().optional().nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES).default('full_time'),
  remotePolicy: z.enum(REMOTE_POLICIES).default('remote'),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).default('mid'),
  salaryCurrency: z.string().length(3).toUpperCase().default('USD'),
  salaryMin: z.number().positive().optional().nullable(),
  salaryMax: z.number().positive().optional().nullable(),
  salaryIsPublic: z.boolean().default(false),
  descriptionHtml: z.string().min(10),
  requirementsHtml: z.string().optional().nullable(),
  customFields: z.record(z.any()).optional().default({}),
  stages: z.array(JobStageSchema).optional(),
  screeningQuestions: z.array(ScreeningQuestionSchema).optional(),
});
export type CreateJobDto = z.infer<typeof CreateJobSchema>;

export const UpdateJobSchema = CreateJobSchema.partial().extend({
  status: z.enum(JOB_STATUSES).optional(),
});
export type UpdateJobDto = z.infer<typeof UpdateJobSchema>;

export const JobApprovalActionSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  comments: z.string().max(1000).optional(),
});
export type JobApprovalActionDto = z.infer<typeof JobApprovalActionSchema>;

// Job Query Schemas
export const JobQuerySchema = z.object({
  status: z.enum(JOB_STATUSES).optional(),
  departmentId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  remotePolicy: z.enum(REMOTE_POLICIES).optional(),
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type JobQueryDto = z.infer<typeof JobQuerySchema>;

export const PublicJobQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  remotePolicy: z.enum(REMOTE_POLICIES).optional(),
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type PublicJobQueryDto = z.infer<typeof PublicJobQuerySchema>;
