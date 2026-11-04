import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LocationsService } from './locations.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { CreateLocationSchema } from '@hiravo/contracts';

@ApiTags('locations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/locations')
export class LocationsController {
  constructor(
    @Inject(LocationsService)
    private readonly locationsService: LocationsService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: 'Create location' })
  async create(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown
  ) {
    const dto = CreateLocationSchema.parse(body);
    return await this.locationsService.create(tenantId, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List all locations' })
  async findAll(@CurrentTenant() tenantId: string) {
    return await this.locationsService.findAll(tenantId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'Get location by id' })
  async findById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.locationsService.findById(tenantId, id);
  }
}
