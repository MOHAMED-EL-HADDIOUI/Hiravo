import { z } from 'zod';

export const INTERVIEW_TYPES = ['onsite', 'remote', 'telephone'] as const;
export type InterviewType = (typeof INTERVIEW_TYPES)[number];

export const INTERVIEW_STATUSES = [
  'draft',
  'scheduled',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'rescheduled',
  'no_show',
] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const PARTICIPANT_ROLES = ['lead', 'interviewer', 'shadow', 'observer'] as const;
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number];

export const PARTICIPANT_ACCEPT_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type ParticipantAcceptStatus = (typeof PARTICIPANT_ACCEPT_STATUSES)[number];

export const RECOMMENDATIONS = [
  'strong_hire',
  'hire',
  'lean_hire',
  'lean_no_hire',
  'no_hire',
] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];

export const EVALUATION_STATUSES = ['draft', 'submitted', 'reopened', 'finalized'] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];

export const DECISION_STATUSES = [
  'pending',
  'awaiting_feedback',
  'under_review',
  'approved',
  'rejected',
  'deferred',
] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const QUESTION_TYPES = [
  'free_text',
  'single_choice',
  'multiple_choice',
  'rating',
  'competency',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

// Interview Scheduling Schemas
export const CreateInterviewSchema = z.object({
  applicationId: z.string().uuid(),
  roundId: z.string().uuid().optional(),
  kitId: z.string().uuid().optional(),
  title: z.string().min(1).max(200),
  interviewType: z.enum(INTERVIEW_TYPES).default('remote'),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  timezone: z.string().default('UTC'),
  location: z.string().optional(),
  meetingDetails: z.record(z.any()).default({}),
  participantUserIds: z.array(z.string().uuid()).min(1),
  leadUserId: z.string().uuid().optional(),
});
export type CreateInterviewDto = z.infer<typeof CreateInterviewSchema>;

export const UpdateInterviewSchema = CreateInterviewSchema.partial().extend({
  expectedVersion: z.number().int().positive().optional(),
});
export type UpdateInterviewDto = z.infer<typeof UpdateInterviewSchema>;

export const RescheduleInterviewSchema = z.object({
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  timezone: z.string().optional(),
  reason: z.string().optional(),
  expectedVersion: z.number().int().positive().optional(),
});
export type RescheduleInterviewDto = z.infer<typeof RescheduleInterviewSchema>;

export const CancelInterviewSchema = z.object({
  reason: z.string().min(1).max(1000),
  expectedVersion: z.number().int().positive().optional(),
});
export type CancelInterviewDto = z.infer<typeof CancelInterviewSchema>;

export const CandidateConfirmInterviewSchema = z.object({
  token: z.string().min(1),
  action: z.enum(['confirm', 'request_reschedule']),
  rescheduleReason: z.string().max(1000).optional(),
});
export type CandidateConfirmInterviewDto = z.infer<typeof CandidateConfirmInterviewSchema>;

export const InterviewQuerySchema = z.object({
  jobId: z.string().uuid().optional(),
  candidateId: z.string().uuid().optional(),
  applicationId: z.string().uuid().optional(),
  interviewerUserId: z.string().uuid().optional(),
  status: z.enum(INTERVIEW_STATUSES).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type InterviewQueryDto = z.infer<typeof InterviewQuerySchema>;

// Interview Rounds & Kits Schemas
export const CreateInterviewRoundSchema = z.object({
  jobId: z.string().uuid().optional(),
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  roundOrder: z.number().int().default(1),
  interviewType: z.enum(INTERVIEW_TYPES).default('remote'),
  defaultDurationMinutes: z.number().int().min(15).max(480).default(45),
  isFeedbackMandatory: z.boolean().default(true),
  evaluationCriteria: z.array(z.string()).default([]),
  passingRequirements: z.string().optional(),
});
export type CreateInterviewRoundDto = z.infer<typeof CreateInterviewRoundSchema>;

export const InterviewQuestionSchema = z.object({
  questionText: z.string().min(1),
  questionType: z.enum(QUESTION_TYPES).default('free_text'),
  competencyCategory: z.string().default('technical'),
  expectedEvidence: z.string().optional(),
  options: z.array(z.string()).default([]),
  displayOrder: z.number().int().default(0),
  isRequired: z.boolean().default(true),
});
export type InterviewQuestionDto = z.infer<typeof InterviewQuestionSchema>;

export const CreateInterviewKitSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().optional(),
  objectives: z.string().optional(),
  instructions: z.string().optional(),
  questions: z.array(InterviewQuestionSchema).default([]),
});
export type CreateInterviewKitDto = z.infer<typeof CreateInterviewKitSchema>;

// Evaluation & Scorecard Schemas
export const ScoreItemSchema = z.object({
  questionId: z.string().uuid().optional(),
  competencyCategory: z.string().min(1),
  ratingNumeric: z.number().int().min(1).max(5).optional(),
  ratingText: z.string().optional(),
  observations: z.string().optional(),
  evidence: z.string().optional(),
});
export type ScoreItemDto = z.infer<typeof ScoreItemSchema>;

export const SubmitEvaluationSchema = z.object({
  overallRecommendation: z.enum(RECOMMENDATIONS),
  generalNotes: z.string().optional(),
  privateNotes: z.string().optional(),
  strengths: z.string().optional(),
  areasForImprovement: z.string().optional(),
  scores: z.array(ScoreItemSchema).default([]),
});
export type SubmitEvaluationDto = z.infer<typeof SubmitEvaluationSchema>;

export const SaveDraftEvaluationSchema = SubmitEvaluationSchema.partial();
export type SaveDraftEvaluationDto = z.infer<typeof SaveDraftEvaluationSchema>;

// Hiring Decision Schema
export const InterviewDecisionSchema = z.object({
  decision: z.enum(DECISION_STATUSES),
  decisionNotes: z.string().optional(),
  nextStageId: z.string().uuid().optional(),
  rejectionReason: z.string().optional(),
});
export type InterviewDecisionDto = z.infer<typeof InterviewDecisionSchema>;

// Interviewer Availability Schema
export const InterviewerAvailabilitySchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTimeMinutes: z.number().int().min(0).max(1440),
  endTimeMinutes: z.number().int().min(0).max(1440),
  timezone: z.string().default('UTC'),
});
export type InterviewerAvailabilityDto = z.infer<typeof InterviewerAvailabilitySchema>;
