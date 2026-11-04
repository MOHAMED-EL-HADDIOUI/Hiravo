import {
  Controller,
  Get,
  Query,
  UseGuards,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { TenantsService } from './tenants.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';

@Controller('api/v1/tenants')
export class TenantsController {
  constructor(@Inject(TenantsService) private readonly tenantsService: TenantsService) {}

  @Get('resolve')
  async resolve(@Query('identifier') identifier: string) {
    if (!identifier) {
      throw new BadRequestException("Query parameter 'identifier' (subdomain or domain) is required");
    }
    return await this.tenantsService.resolveTenantBySlugOrDomain(identifier);
  }

  @Get('current')
  @UseGuards(JwtAuthGuard)
  async getCurrent(@CurrentTenant() tenantId: string) {
    return await this.tenantsService.getTenantById(tenantId);
  }

  @Get('members')
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermissions(PERMISSIONS.USERS_READ)
  async getMembers(@CurrentTenant() tenantId: string) {
    return await this.tenantsService.getMembers(tenantId);
  }
}
