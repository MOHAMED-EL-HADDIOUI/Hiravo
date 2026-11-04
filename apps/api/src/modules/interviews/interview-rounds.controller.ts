import { Controller, Post, Get, Body, Param, Query, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InterviewRoundsService } from './interview-rounds.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { CreateInterviewRoundSchema, CreateInterviewKitSchema } from '@hiravo/contracts';

@ApiTags('interview-rounds-and-kits')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1')
export class InterviewRoundsController {
  constructor(
    @Inject(InterviewRoundsService)
    private readonly roundsService: InterviewRoundsService
  ) {}

  @Post('interview-rounds')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_SCHEDULE)
  @ApiOperation({ summary: 'Create interview round' })
  async createRound(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateInterviewRoundSchema.parse(body);
    return await this.roundsService.createRound(tenantId, user.sub, dto);
  }

  @Get('interview-rounds')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'List interview rounds' })
  async getRounds(
    @CurrentTenant() tenantId: string,
    @Query('jobId') jobId?: string
  ) {
    return await this.roundsService.getRounds(tenantId, jobId);
  }

  @Get('interview-rounds/:id')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'Get interview round by ID' })
  async getRoundById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.roundsService.getRoundById(tenantId, id);
  }

  @Post('interview-kits')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_SCHEDULE)
  @ApiOperation({ summary: 'Create reusable interview kit and template' })
  async createKit(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateInterviewKitSchema.parse(body);
    return await this.roundsService.createKit(tenantId, user.sub, dto);
  }

  @Get('interview-kits')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'List interview kits' })
  async getKits(@CurrentTenant() tenantId: string) {
    return await this.roundsService.getKits(tenantId);
  }

  @Get('interview-kits/:id')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'Get interview kit details and questions' })
  async getKitById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.roundsService.getKitById(tenantId, id);
  }
}
