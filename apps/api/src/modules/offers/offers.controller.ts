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
import { OffersService } from './offers.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { CreateOfferSchema, SendOfferSchema } from '@hiravo/contracts';

@ApiTags('offers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/offers')
export class OffersController {
  constructor(
    @Inject(OffersService)
    private readonly offersService: OffersService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.OFFERS_CREATE)
  @ApiOperation({ summary: 'Create a new candidate employment offer' })
  async createOffer(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateOfferSchema.parse(body);
    return await this.offersService.createOffer(tenantId, user.sub, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.OFFERS_READ)
  @ApiOperation({ summary: 'Get offer details, approval status, and document preview' })
  async getOfferById(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') id: string
  ) {
    return await this.offersService.getOfferById(tenantId, user.role, id);
  }

  @Post(':id/send')
  @RequirePermissions(PERMISSIONS.OFFERS_SEND)
  @ApiOperation({ summary: 'Send approved offer to candidate with secure invitation token' })
  async sendOffer(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = SendOfferSchema.parse(body || {});
    return await this.offersService.sendOffer(tenantId, user.sub, id, dto);
  }

  @Post(':id/withdraw')
  @RequirePermissions(PERMISSIONS.OFFERS_CREATE)
  @ApiOperation({ summary: 'Withdraw pending or sent employment offer' })
  async withdrawOffer(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: any
  ) {
    return await this.offersService.withdrawOffer(tenantId, user.sub, id, body?.reason);
  }
}
