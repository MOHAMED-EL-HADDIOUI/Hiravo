import { Controller, Get, Put, Post, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PipelineService } from './pipeline.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { TransitionStageSchema } from '@hiravo/contracts';

@ApiTags('pipeline')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1')
export class PipelineController {
  constructor(
    @Inject(PipelineService)
    private readonly pipelineService: PipelineService
  ) {}

  @Get('jobs/:id/pipeline')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Get full Kanban pipeline board for a job' })
  async getJobPipeline(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.pipelineService.getJobPipeline(tenantId, id);
  }

  @Put('applications/:id/stage')
  @RequirePermissions(PERMISSIONS.PIPELINE_MOVE_STAGE)
  @ApiOperation({ summary: 'Move candidate application to a stage with optimistic concurrency control' })
  async moveStage(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = TransitionStageSchema.parse(body);
    return await this.pipelineService.transitionStage(tenantId, user.sub, id, dto);
  }

  @Post('applications/:id/transition-stage')
  @RequirePermissions(PERMISSIONS.PIPELINE_MOVE_STAGE)
  @ApiOperation({ summary: 'Transition application stage (compatibility alias)' })
  async transitionStageAlias(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = TransitionStageSchema.parse(body);
    return await this.pipelineService.transitionStage(tenantId, user.sub, id, dto);
  }
}
