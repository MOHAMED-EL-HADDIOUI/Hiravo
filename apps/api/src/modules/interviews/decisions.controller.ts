import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DecisionsService } from './decisions.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { InterviewDecisionSchema } from '@hiravo/contracts';

@ApiTags('interview-decisions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/applications/:id')
export class DecisionsController {
  constructor(
    @Inject(DecisionsService)
    private readonly decisionsService: DecisionsService
  ) {}

  @Get('interview-summary')
  @RequirePermissions(PERMISSIONS.SCORECARDS_READ_ALL)
  @ApiOperation({ summary: 'Get aggregated interview results, scorecards, and hiring recommendations' })
  async getInterviewSummary(
    @CurrentTenant() tenantId: string,
    @Param('id') applicationId: string
  ) {
    return await this.decisionsService.getInterviewSummary(tenantId, applicationId);
  }

  @Post('interview-decisions')
  @RequirePermissions(PERMISSIONS.PIPELINE_MOVE_STAGE)
  @ApiOperation({ summary: 'Submit collaborative hiring decision (approved, rejected, etc.)' })
  async submitInterviewDecision(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') applicationId: string,
    @Body() body: unknown
  ) {
    const dto = InterviewDecisionSchema.parse(body);
    return await this.decisionsService.submitInterviewDecision(tenantId, user.sub, applicationId, dto);
  }
}
