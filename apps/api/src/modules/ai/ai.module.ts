import { Module } from '@nestjs/common';
import { AIController } from './ai.controller.js';
import { AIProviderFactory } from './providers/ai-provider.factory.js';
import { ResumeIntelligenceService } from './resume-intelligence.service.js';
import { CandidateJobMatchingService } from './candidate-job-matching.service.js';
import { RAGKnowledgeService } from './rag-knowledge.service.js';
import { RecruiterCopilotService } from './recruiter-copilot.service.js';
import { InterviewIntelligenceService } from './interview-intelligence.service.js';
import { SemanticSearchService } from './semantic-search.service.js';
import { AIGovernanceService } from './ai-governance.service.js';
import { OutboxModule } from '../outbox/outbox.module.js';

@Module({
  imports: [OutboxModule],
  controllers: [AIController],
  providers: [
    AIProviderFactory,
    ResumeIntelligenceService,
    CandidateJobMatchingService,
    RAGKnowledgeService,
    RecruiterCopilotService,
    InterviewIntelligenceService,
    SemanticSearchService,
    AIGovernanceService,
  ],
  exports: [
    AIProviderFactory,
    ResumeIntelligenceService,
    CandidateJobMatchingService,
    RAGKnowledgeService,
    RecruiterCopilotService,
    InterviewIntelligenceService,
    SemanticSearchService,
    AIGovernanceService,
  ],
})
export class AIModule {}
