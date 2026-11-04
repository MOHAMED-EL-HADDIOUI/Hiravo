import { Controller, Post, Body, HttpCode, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { TenantProvisioningService } from './tenant-provisioning.service.js';
import { TenantProvisionRequestSchema } from '@hiravo/contracts';

@ApiTags('Tenant Provisioning & Public Signup')
@Controller('api/v1/auth')
export class ProvisioningController {
  constructor(
    @Inject(TenantProvisioningService)
    private readonly provisioningService: TenantProvisioningService
  ) {}

  @Post('register-company')
  @HttpCode(201)
  @ApiOperation({ summary: 'Automated self-service tenant registration & onboarding' })
  async registerCompany(@Body() body: unknown) {
    const dto = TenantProvisionRequestSchema.parse(body);
    return await this.provisioningService.provisionTenant(dto);
  }
}
