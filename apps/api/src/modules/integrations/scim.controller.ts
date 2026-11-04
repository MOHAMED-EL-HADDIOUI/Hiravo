import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Headers,
  Query,
  UnauthorizedException,
  HttpCode,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ScimService } from './scim.service.js';

@ApiTags('SCIM 2.0 User Provisioning')
@ApiBearerAuth()
@Controller('scim/v2')
export class ScimController {
  constructor(
    @Inject(ScimService)
    private readonly scimService: ScimService
  ) {}

  private async extractTenantId(authHeader?: string): Promise<string> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or malformed SCIM Bearer token');
    }
    const token = authHeader.replace('Bearer ', '').trim();
    return await this.scimService.validateScimToken(token);
  }

  @Get('ServiceProviderConfig')
  @ApiOperation({ summary: 'SCIM 2.0 Service Provider Configuration' })
  getServiceProviderConfig() {
    return this.scimService.getServiceProviderConfig();
  }

  @Get('Users')
  @ApiOperation({ summary: 'List SCIM Users' })
  async listUsers(
    @Headers('authorization') authHeader?: string,
    @Query('startIndex') startIndex = '1',
    @Query('count') count = '50'
  ) {
    const tenantId = await this.extractTenantId(authHeader);
    return await this.scimService.listUsers(tenantId, parseInt(startIndex, 10), parseInt(count, 10));
  }

  @Get('Users/:id')
  @ApiOperation({ summary: 'Get SCIM User by ID' })
  async getUser(
    @Param('id') userId: string,
    @Headers('authorization') authHeader?: string
  ) {
    const tenantId = await this.extractTenantId(authHeader);
    return await this.scimService.getUser(tenantId, userId);
  }

  @Post('Users')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create (Provision) SCIM User' })
  async createUser(
    @Body() body: unknown,
    @Headers('authorization') authHeader?: string
  ) {
    const tenantId = await this.extractTenantId(authHeader);
    return await this.scimService.createUser(tenantId, body);
  }

  @Patch('Users/:id')
  @ApiOperation({ summary: 'Update SCIM User' })
  async patchUser(
    @Param('id') userId: string,
    @Body() body: any,
    @Headers('authorization') authHeader?: string
  ) {
    const tenantId = await this.extractTenantId(authHeader);
    const active = body.active !== undefined ? body.active : body.Operations?.find((op: any) => op.path === 'active')?.value;
    const role = body.roles?.[0]?.value;
    return await this.scimService.updateUser(tenantId, userId, active, role);
  }

  @Delete('Users/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Deactivate SCIM User' })
  async deleteUser(
    @Param('id') userId: string,
    @Headers('authorization') authHeader?: string
  ) {
    const tenantId = await this.extractTenantId(authHeader);
    await this.scimService.deactivateUser(tenantId, userId);
  }
}
