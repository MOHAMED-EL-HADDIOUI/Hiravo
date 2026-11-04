import { z } from 'zod';

export const AI_PROVIDERS = ['mock', 'openai', 'anthropic', 'gemini', 'local'] as const;
export type AIProvider = (typeof AI_PROVIDERS)[number];

export const SUPPORTED_LANGUAGES = ['en', 'fr', 'ar', 'und'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

// Workstream A: Multilingual Resume Extraction schemas
export const ParsedEmploymentEntrySchema = z.object({
  title: z.string(),
  company: z.string(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  isCurrent: z.boolean().default(false),
  description: z.string().optional(),
  yearsOfExperience: z.number().optional(),
  seniorityIndicator: z.string().optional(),
  evidenceSpan: z.string().optional(),
});

export const ParsedEducationEntrySchema = z.object({
  institution: z.string(),
  degree: z.string(),
  fieldOfStudy: z.string().optional(),
  graduationYear: z.number().optional(),
  evidenceSpan: z.string().optional(),
});

export const StructuredResumeExtractionSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGES).default('en'),
  languageConfidence: z.number().min(0).max(1).default(1),
  professionalSummary: z.string().optional(),
  skills: z.array(z.string()).default([]),
  technicalCompetencies: z.array(z.string()).default([]),
  employmentHistory: z.array(ParsedEmploymentEntrySchema).default([]),
  education: z.array(ParsedEducationEntrySchema).default([]),
  certifications: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  projects: z.array(z.string()).default([]),
  totalYearsOfExperience: z.number().optional(),
  highestSeniority: z.string().optional(),
  contact: z.object({
    email: z.string().optional(),
    phone: z.string().optional(),
    location: z.string().optional(),
  }).default({}),
  confidence: z.number().min(0).max(1).default(0.85),
  provenance: z.object({
    sourceAttachmentId: z.string().uuid(),
    extractedAt: z.string(),
    model: z.string(),
    provider: z.string(),
    parserVersion: z.string().default('v2.0'),
  }),
});

export type StructuredResumeExtraction = z.infer<typeof StructuredResumeExtractionSchema>;

// Workstream B: Candidate-Job Matching schemas
export const RequirementMatchEvidenceSchema = z.object({
  requirement: z.string(),
  status: z.enum(['matched', 'missing', 'uncertain', 'abstain']),
  confidence: z.number().min(0).max(1),
  explanation: z.string(),
  supportingEvidence: z.string().optional(),
  sourceReference: z.string().optional(),
});

export const CandidateJobMatchResultSchema = z.object({
  overallScore: z.number().min(0).max(100),
  skillMatchScore: z.number().min(0).max(100),
  experienceMatchScore: z.number().min(0).max(100),
  educationMatchScore: z.number().min(0).max(100),
  matchedRequirements: z.array(RequirementMatchEvidenceSchema),
  missingRequiredQualifications: z.array(z.string()),
  uncertainQualifications: z.array(z.string()),
  explanation: z.string(),
  calibratedConfidence: z.number().min(0).max(1),
  isAbstained: z.boolean().default(false),
  abstentionReason: z.string().optional(),
  disclaimer: z.string().default('AI decision-support output. Human recruiter review is mandatory before advancing or rejecting.'),
  evaluatedAt: z.string(),
  model: z.string(),
  evaluationVersion: z.string().default('v1.0'),
});

export type CandidateJobMatchResult = z.infer<typeof CandidateJobMatchResultSchema>;

// Workstream C: Copilot Request & Response
export const CopilotMessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  citations: z.array(z.object({
    sourceId: z.string(),
    sourceType: z.string(),
    title: z.string(),
    snippet: z.string(),
    language: z.string().optional(),
  })).optional(),
});

export const CopilotChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1),
  context: z.object({
    candidateId: z.string().uuid().optional(),
    jobId: z.string().uuid().optional(),
    applicationId: z.string().uuid().optional(),
  }).optional(),
});

export type CopilotChatRequest = z.infer<typeof CopilotChatRequestSchema>;

export const CopilotChatResponseSchema = z.object({
  conversationId: z.string().uuid(),
  message: z.string(),
  citations: z.array(z.object({
    sourceId: z.string(),
    sourceType: z.string(),
    title: z.string(),
    snippet: z.string(),
    language: z.string().optional(),
  })),
  toolCallsExecuted: z.array(z.string()).default([]),
  suggestedActions: z.array(z.string()).default([]),
  isAbstained: z.boolean().default(false),
  usage: z.object({
    promptTokens: z.number().default(0),
    completionTokens: z.number().default(0),
    totalTokens: z.number().default(0),
    estimatedCostUsd: z.number().default(0),
  }),
});

export type CopilotChatResponse = z.infer<typeof CopilotChatResponseSchema>;

// Workstream D & F: Semantic Search Query
export const SemanticSearchQuerySchema = z.object({
  query: z.string().min(1),
  jobId: z.string().uuid().optional(),
  stage: z.string().optional(),
  skills: z.array(z.string()).optional(),
  minExperienceYears: z.number().optional(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).default(0),
});

export type SemanticSearchQuery = z.infer<typeof SemanticSearchQuerySchema>;

// Workstream G: Interview Intelligence
export const InterviewBriefingRequestSchema = z.object({
  interviewId: z.string().uuid(),
});

export const InterviewBriefingResponseSchema = z.object({
  interviewId: z.string().uuid(),
  candidateName: z.string(),
  jobTitle: z.string(),
  roundName: z.string(),
  candidateSummary: z.string(),
  suggestedQuestions: z.array(z.object({
    competency: z.string(),
    question: z.string(),
    rationale: z.string(),
    lookForEvidence: z.string(),
  })),
  keyAreasToEvaluate: z.array(z.string()),
  disclaimer: z.string(),
});

export type InterviewBriefingResponse = z.infer<typeof InterviewBriefingResponseSchema>;

// Workstream H: AI Governance & Model Configuration
export const AIModelConfigSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  modelName: z.string(),
  apiKey: z.string().optional(),
  endpointUrl: z.string().optional(),
  embeddingModelName: z.string().default('text-embedding-3-small'),
  embeddingDimensions: z.number().int().default(1536),
  maxMonthlyBudgetUsd: z.number().default(100),
  isEnabled: z.boolean().default(true),
  rateLimitPerMinute: z.number().int().default(60),
});

export type AIModelConfig = z.infer<typeof AIModelConfigSchema>;
