import { Controller, Get, Post, Query, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SearchService } from './search.service.js';
import { ResumeParserService } from './resume-parser.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { IntelligentSearchSchema } from '@hiravo/contracts';

@ApiTags('candidate-search')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1')
export class SearchController {
  constructor(
    @Inject(SearchService)
    private readonly searchService: SearchService,
    @Inject(ResumeParserService)
    private readonly resumeParserService: ResumeParserService
  ) {}

  @Get('candidates/search')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'FTS, trigram fuzzy, and faceted candidate search' })
  async searchCandidates(
    @CurrentTenant() tenantId: string,
    @Query() query: unknown
  ) {
    const dto = IntelligentSearchSchema.parse(query);
    return await this.searchService.searchCandidates(tenantId, dto);
  }

  @Post('attachments/:id/parse')
  @RequirePermissions(PERMISSIONS.CANDIDATES_UPDATE)
  @ApiOperation({ summary: 'Parse uploaded resume and extract skills and work history' })
  async parseResume(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') attachmentId: string
  ) {
    return await this.resumeParserService.parseAttachmentResume(tenantId, user.sub, attachmentId);
  }
}
