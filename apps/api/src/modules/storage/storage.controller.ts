import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Req, BadRequestException, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { StorageService } from './storage.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { RequestResumeUploadSchema } from '@hiravo/contracts';

@ApiTags('storage')
@Controller('api/v1/attachments')
export class StorageController {
  constructor(
    @Inject(StorageService)
    private readonly storageService: StorageService
  ) {}

  @Post('upload-resume')
  @ApiOperation({ summary: 'Upload resume with virus scanning and magic byte validation' })
  async uploadResume(
    @Req() req: any,
    @Body() body: { fileName: string; mimeType: string; contentBase64: string; tenantId?: string }
  ) {
    const tenantId = req.user?.tenantId || body.tenantId || req.headers['x-tenant-id'];
    if (!tenantId) {
      throw new BadRequestException('tenantId is required for resume upload');
    }

    RequestResumeUploadSchema.parse({
      fileName: body.fileName,
      mimeType: body.mimeType,
      fileSizeBytes: Buffer.from(body.contentBase64 || '', 'base64').length,
    });

    const buffer = Buffer.from(body.contentBase64, 'base64');
    return await this.storageService.uploadResume(
      tenantId,
      body.fileName,
      body.mimeType,
      buffer,
      req.user?.sub
    );
  }

  @Get(':id/download-url')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RbacGuard)
  @UseInterceptors(TenantContextInterceptor)
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Get presigned download URL for private attachment' })
  async getDownloadUrl(
    @CurrentTenant() tenantId: string,
    @Param('id') attachmentId: string
  ) {
    return await this.storageService.getPresignedDownloadUrl(tenantId, attachmentId);
  }
}
