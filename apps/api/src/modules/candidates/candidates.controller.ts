import { Controller, Post, Get, Patch, Body, Param, Query, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CandidatesService } from './candidates.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import {
  CreateCandidateSchema,
  UpdateCandidateSchema,
  CandidateQuerySchema,
  TransitionStageSchema,
} from '@hiravo/contracts';

@ApiTags('candidates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1')
export class CandidatesController {
  constructor(
    @Inject(CandidatesService)
    private readonly candidatesService: CandidatesService
  ) {}

  @Get('candidates')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'List candidates with filtering and pagination' })
  async getCandidates(
    @CurrentTenant() tenantId: string,
    @Query() query: unknown
  ) {
    const dto = CandidateQuerySchema.parse(query);
    return await this.candidatesService.getCandidates(tenantId, dto);
  }

  @Get('candidates/:id')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Get candidate profile, applications, and GDPR consents' })
  async getCandidateById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.candidatesService.getCandidateById(tenantId, id);
  }

  @Post('candidates')
  @RequirePermissions(PERMISSIONS.CANDIDATES_CREATE)
  @ApiOperation({ summary: 'Manually add candidate to talent pool' })
  async createCandidate(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateCandidateSchema.parse(body);
    return await this.candidatesService.createCandidate(tenantId, user.sub, dto);
  }

  @Patch('candidates/:id')
  @RequirePermissions(PERMISSIONS.CANDIDATES_UPDATE)
  @ApiOperation({ summary: 'Update candidate profile' })
  async updateCandidate(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = UpdateCandidateSchema.parse(body);
    return await this.candidatesService.updateCandidate(tenantId, user.sub, id, dto);
  }

  @Get('applications/:id')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Get application detail, candidate profile, and attachments' })
  async getApplicationById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.candidatesService.getApplicationById(tenantId, id);
  }

  @Post('applications/:id/transition-stage')
  @RequirePermissions(PERMISSIONS.PIPELINE_MOVE_STAGE)
  @ApiOperation({ summary: 'Transition application to another pipeline stage' })
  async transitionStage(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = TransitionStageSchema.parse(body);
    return await this.candidatesService.transitionApplicationStage(tenantId, user.sub, id, dto);
  }
}
