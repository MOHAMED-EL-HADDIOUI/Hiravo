import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InterviewerService } from './interviewer.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { InterviewerAvailabilitySchema } from '@hiravo/contracts';

@ApiTags('interviewers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/interviewers')
export class InterviewerController {
  constructor(
    @Inject(InterviewerService)
    private readonly interviewerService: InterviewerService
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'List eligible interviewers for tenant' })
  async getTenantInterviewers(@CurrentTenant() tenantId: string) {
    return await this.interviewerService.getTenantInterviewers(tenantId);
  }

  @Post('availability')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'Set recurring availability slots for current interviewer' })
  async setAvailability(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = InterviewerAvailabilitySchema.parse(body);
    return await this.interviewerService.setAvailability(tenantId, user.sub, dto);
  }

  @Get(':userId/availability')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'Get recurring availability slots for an interviewer' })
  async getAvailability(
    @CurrentTenant() tenantId: string,
    @Param('userId') userId: string
  ) {
    return await this.interviewerService.getAvailability(tenantId, userId);
  }
}
