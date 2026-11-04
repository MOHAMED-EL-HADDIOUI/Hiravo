import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { OnboardingService } from './onboarding.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import {
  CreateOnboardingProcessSchema,
  CreateOnboardingTaskSchema,
  UpdateOnboardingTaskSchema,
} from '@hiravo/contracts';

@ApiTags('onboarding')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/onboarding')
export class OnboardingController {
  constructor(
    @Inject(OnboardingService)
    private readonly onboardingService: OnboardingService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.ONBOARDING_MANAGE)
  @ApiOperation({ summary: 'Initiate employee onboarding process for an accepted offer' })
  async startOnboarding(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateOnboardingProcessSchema.parse(body);
    return await this.onboardingService.startOnboardingProcess(tenantId, user.sub, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ONBOARDING_READ)
  @ApiOperation({ summary: 'Get onboarding process details, checklist tasks, and progress' })
  async getOnboardingProcess(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.onboardingService.getOnboardingProcessById(tenantId, id);
  }

  @Post(':id/tasks')
  @RequirePermissions(PERMISSIONS.ONBOARDING_MANAGE)
  @ApiOperation({ summary: 'Add a new checklist task to an onboarding process' })
  async addTask(
    @CurrentTenant() tenantId: string,
    @Param('id') processId: string,
    @Body() body: unknown
  ) {
    const dto = CreateOnboardingTaskSchema.parse(body);
    return await this.onboardingService.addTask(tenantId, processId, dto);
  }

  @Patch('tasks/:taskId')
  @RequirePermissions(PERMISSIONS.ONBOARDING_MANAGE)
  @ApiOperation({ summary: 'Update or verify onboarding checklist task' })
  async updateTask(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('taskId') taskId: string,
    @Body() body: unknown
  ) {
    const dto = UpdateOnboardingTaskSchema.parse(body);
    return await this.onboardingService.updateTaskStatus(tenantId, taskId, dto, user.sub);
  }
}
