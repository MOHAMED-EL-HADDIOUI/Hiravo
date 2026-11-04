import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DuplicateDetectionService } from './duplicates.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { MergeCandidatesSchema } from '@hiravo/contracts';

@ApiTags('candidate-duplicates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/candidates')
export class DuplicatesController {
  constructor(
    @Inject(DuplicateDetectionService)
    private readonly duplicatesService: DuplicateDetectionService
  ) {}

  @Get(':id/duplicates')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Find exact and fuzzy duplicate candidates for a specific candidate' })
  async findDuplicatesForCandidate(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.duplicatesService.findDuplicatesForCandidate(tenantId, id);
  }

  @Get('duplicates/pending')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'List pending duplicate candidate matches for review' })
  async getPendingDuplicates(
    @CurrentTenant() tenantId: string
  ) {
    return await this.duplicatesService.getPendingDuplicates(tenantId);
  }

  @Post('duplicates/scan')
  @RequirePermissions(PERMISSIONS.CANDIDATES_UPDATE)
  @ApiOperation({ summary: 'Trigger tenant-wide duplicate candidate scan' })
  async scanTenantDuplicates(
    @CurrentTenant() tenantId: string
  ) {
    return await this.duplicatesService.scanTenantDuplicates(tenantId);
  }

  @Post('merge')
  @RequirePermissions(PERMISSIONS.CANDIDATES_UPDATE)
  @ApiOperation({ summary: 'Safely merge a duplicate candidate into a primary surviving candidate' })
  async mergeCandidates(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = MergeCandidatesSchema.parse(body);
    return await this.duplicatesService.mergeCandidates(tenantId, user.sub, dto);
  }

  @Post('duplicates/:matchId/dismiss')
  @RequirePermissions(PERMISSIONS.CANDIDATES_UPDATE)
  @ApiOperation({ summary: 'Dismiss a candidate duplicate match as false positive' })
  async dismissDuplicateMatch(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('matchId') matchId: string
  ) {
    return await this.duplicatesService.dismissDuplicateMatch(tenantId, user.sub, matchId);
  }
}
