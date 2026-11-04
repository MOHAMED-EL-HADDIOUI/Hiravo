import { Controller, Post, Get, Patch, Body, Param, Query, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JobsService } from './jobs.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import {
  CreateJobSchema,
  UpdateJobSchema,
  JobQuerySchema,
  JobApprovalActionSchema,
} from '@hiravo/contracts';

@ApiTags('jobs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/jobs')
export class JobsController {
  constructor(
    @Inject(JobsService)
    private readonly jobsService: JobsService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.JOBS_CREATE)
  @ApiOperation({ summary: 'Create new job posting in draft' })
  async createJob(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateJobSchema.parse(body);
    return await this.jobsService.createJob(tenantId, user.sub, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List tenant jobs with filters and cursor pagination' })
  async getJobs(
    @CurrentTenant() tenantId: string,
    @Query() query: unknown
  ) {
    const dto = JobQuerySchema.parse(query);
    return await this.jobsService.getJobs(tenantId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'Get job detail with stages and screening questions' })
  async getJobById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.jobsService.getJobById(tenantId, id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.JOBS_UPDATE)
  @ApiOperation({ summary: 'Update job posting and lifecycle status' })
  async updateJob(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = UpdateJobSchema.parse(body);
    return await this.jobsService.updateJob(tenantId, user.sub, id, dto);
  }

  @Post(':id/clone')
  @RequirePermissions(PERMISSIONS.JOBS_CREATE)
  @ApiOperation({ summary: 'Clone existing job with stages and questions' })
  async cloneJob(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string
  ) {
    return await this.jobsService.cloneJob(tenantId, user.sub, id);
  }

  @Post(':id/submit-approval')
  @RequirePermissions(PERMISSIONS.JOBS_UPDATE)
  @ApiOperation({ summary: 'Submit job for approval workflow' })
  async submitForApproval(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: { approverUserIds: string[] }
  ) {
    return await this.jobsService.submitForApproval(tenantId, user.sub, id, body.approverUserIds);
  }

  @Post(':id/approve')
  @RequirePermissions(PERMISSIONS.JOBS_PUBLISH)
  @ApiOperation({ summary: 'Approve or reject job posting' })
  async decideApproval(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = JobApprovalActionSchema.parse(body);
    return await this.jobsService.decideApproval(tenantId, user.sub, id, dto);
  }
}
