import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { EvaluationsService } from './evaluations.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { SubmitEvaluationSchema, SaveDraftEvaluationSchema } from '@hiravo/contracts';

@ApiTags('interview-evaluations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/interviews/:id/evaluations')
export class EvaluationsController {
  constructor(
    @Inject(EvaluationsService)
    private readonly evaluationsService: EvaluationsService
  ) {}

  @Post('draft')
  @RequirePermissions(PERMISSIONS.SCORECARDS_SUBMIT)
  @ApiOperation({ summary: 'Save or update draft scorecard' })
  async saveDraftEvaluation(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') interviewId: string,
    @Body() body: unknown
  ) {
    const dto = SaveDraftEvaluationSchema.parse(body);
    return await this.evaluationsService.saveDraftEvaluation(
      tenantId,
      user.sub,
      user.role,
      interviewId,
      dto
    );
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SCORECARDS_SUBMIT)
  @ApiOperation({ summary: 'Submit completed interview scorecard with recommendation' })
  async submitEvaluation(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') interviewId: string,
    @Body() body: unknown
  ) {
    const dto = SubmitEvaluationSchema.parse(body);
    return await this.evaluationsService.submitEvaluation(
      tenantId,
      user.sub,
      user.role,
      interviewId,
      dto
    );
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SCORECARDS_READ_ASSIGNED)
  @ApiOperation({ summary: 'Get evaluations for an interview (blind review enforced)' })
  async getEvaluationsForInterview(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') interviewId: string
  ) {
    return await this.evaluationsService.getEvaluationsForInterview(
      tenantId,
      user.sub,
      user.role,
      interviewId
    );
  }
}
