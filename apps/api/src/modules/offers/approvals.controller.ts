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
import { ApprovalsService } from './approvals.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { SubmitApprovalStepSchema } from '@hiravo/contracts';

@ApiTags('offer-approvals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/offer-approvals')
export class ApprovalsController {
  constructor(
    @Inject(ApprovalsService)
    private readonly approvalsService: ApprovalsService
  ) {}

  @Get('pending')
  @RequirePermissions(PERMISSIONS.OFFERS_APPROVE)
  @ApiOperation({ summary: 'List pending offer approval requests assigned to current user' })
  async getPendingApprovals(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string }
  ) {
    return await this.approvalsService.getPendingApprovalsForUser(tenantId, user.sub);
  }

  @Post(':stepId/decision')
  @RequirePermissions(PERMISSIONS.OFFERS_APPROVE)
  @ApiOperation({ summary: 'Submit approval or rejection decision on an offer step' })
  async submitStepDecision(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('stepId') stepId: string,
    @Body() body: unknown
  ) {
    const dto = SubmitApprovalStepSchema.parse(body);
    return await this.approvalsService.submitStepDecision(tenantId, user.sub, stepId, dto);
  }
}
