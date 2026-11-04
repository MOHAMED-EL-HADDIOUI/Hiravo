import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import {
  CopilotChatRequestSchema,
  SemanticSearchQuerySchema,
  AIModelConfigSchema,
} from '@hiravo/contracts';
import { ResumeIntelligenceService } from './resume-intelligence.service.js';
import { CandidateJobMatchingService } from './candidate-job-matching.service.js';
import { RecruiterCopilotService } from './recruiter-copilot.service.js';
import { InterviewIntelligenceService } from './interview-intelligence.service.js';
import { SemanticSearchService } from './semantic-search.service.js';
import { AIGovernanceService } from './ai-governance.service.js';

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/ai')
export class AIController {
  constructor(
    @Inject(ResumeIntelligenceService)
    private readonly resumeService: ResumeIntelligenceService,
    @Inject(CandidateJobMatchingService)
    private readonly matchingService: CandidateJobMatchingService,
    @Inject(RecruiterCopilotService)
    private readonly copilotService: RecruiterCopilotService,
    @Inject(InterviewIntelligenceService)
    private readonly interviewService: InterviewIntelligenceService,
    @Inject(SemanticSearchService)
    private readonly searchService: SemanticSearchService,
    @Inject(AIGovernanceService)
    private readonly governanceService: AIGovernanceService
  ) {}

  @Post('resumes/:attachmentId/parse')
  @RequirePermissions(PERMISSIONS.AI_USE)
  @ApiOperation({ summary: 'Run multilingual resume intelligence parsing pipeline on an attachment' })
  async parseResume(
    @CurrentTenant() tenantId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() body: { candidateId: string }
  ) {
    return await this.resumeService.processResumeAttachment(tenantId, body.candidateId, attachmentId);
  }

  @Post('matching/candidates/:candidateId/jobs/:jobId')
  @RequirePermissions(PERMISSIONS.AI_USE)
  @ApiOperation({ summary: 'Compute explainable candidate-job compatibility match' })
  async matchCandidate(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('candidateId') candidateId: string,
    @Param('jobId') jobId: string
  ) {
    return await this.matchingService.matchCandidateToJob(tenantId, candidateId, jobId, user.sub);
  }

  @Post('copilot/chat')
  @RequirePermissions(PERMISSIONS.AI_USE)
  @ApiOperation({ summary: 'Recruiter Copilot multi-turn conversational intelligence' })
  async copilotChat(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Body() body: unknown
  ) {
    const dto = CopilotChatRequestSchema.parse(body);
    return await this.copilotService.chat(tenantId, user.sub, user.role, dto);
  }

  @Get('interviews/:interviewId/briefing')
  @RequirePermissions(PERMISSIONS.AI_USE)
  @ApiOperation({ summary: 'Prepare structured interview briefing and competency questions' })
  async getInterviewBriefing(
    @CurrentTenant() tenantId: string,
    @Param('interviewId') interviewId: string
  ) {
    return await this.interviewService.prepareInterviewBriefing(tenantId, interviewId);
  }

  @Get('interviews/:interviewId/evaluations/summary')
  @RequirePermissions(PERMISSIONS.AI_USE)
  @ApiOperation({ summary: 'Summarize submitted interview evaluations and conflict detection' })
  async getEvaluationsSummary(
    @CurrentTenant() tenantId: string,
    @Param('interviewId') interviewId: string
  ) {
    return await this.interviewService.summarizeSubmittedEvaluations(tenantId, interviewId);
  }

  @Post('search/semantic')
  @RequirePermissions(PERMISSIONS.AI_USE)
  @ApiOperation({ summary: 'Hybrid semantic and keyword candidate search' })
  async semanticSearch(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown
  ) {
    const dto = SemanticSearchQuerySchema.parse(body);
    return await this.searchService.searchCandidates(tenantId, dto);
  }

  @Get('governance/config')
  @RequirePermissions(PERMISSIONS.AI_ADMIN)
  @ApiOperation({ summary: 'Get tenant AI model configurations and limits' })
  async getConfig(@CurrentTenant() tenantId: string) {
    return await this.governanceService.getConfig(tenantId);
  }

  @Post('governance/config')
  @RequirePermissions(PERMISSIONS.AI_ADMIN)
  @ApiOperation({ summary: 'Update tenant AI model provider, model, and budget configurations' })
  async updateConfig(@CurrentTenant() tenantId: string, @Body() body: unknown) {
    const dto = AIModelConfigSchema.parse(body);
    return await this.governanceService.updateConfig(tenantId, dto);
  }

  @Get('governance/usage')
  @RequirePermissions(PERMISSIONS.AI_ADMIN)
  @ApiOperation({ summary: 'Get AI request volume, token usage, and cost metrics' })
  async getUsageMetrics(@CurrentTenant() tenantId: string) {
    return await this.governanceService.getUsageMetrics(tenantId);
  }
}
