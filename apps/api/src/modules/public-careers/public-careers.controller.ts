import { Controller, Get, Post, Param, Query, Body, Req, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PublicCareersService } from './public-careers.service.js';
import {
  PublicJobQuerySchema,
  PublicApplicationSubmitSchema,
} from '@hiravo/contracts';

@ApiTags('public-careers')
@Controller('api/v1/public')
export class PublicCareersController {
  constructor(
    @Inject(PublicCareersService)
    private readonly publicCareersService: PublicCareersService
  ) {}

  @Get(':slugOrDomain')
  @ApiOperation({ summary: 'Get public tenant careers branding info' })
  async getTenantBranding(@Param('slugOrDomain') slugOrDomain: string) {
    return await this.publicCareersService.resolveTenant(slugOrDomain);
  }

  @Get(':slugOrDomain/jobs')
  @ApiOperation({ summary: 'List public published jobs for tenant' })
  async getPublicJobs(
    @Param('slugOrDomain') slugOrDomain: string,
    @Query() query: unknown
  ) {
    const dto = PublicJobQuerySchema.parse(query);
    return await this.publicCareersService.getPublicJobs(slugOrDomain, dto);
  }

  @Get(':slugOrDomain/jobs/:jobSlug')
  @ApiOperation({ summary: 'Get public published job detail with screening questions' })
  async getPublicJobBySlug(
    @Param('slugOrDomain') slugOrDomain: string,
    @Param('jobSlug') jobSlug: string
  ) {
    return await this.publicCareersService.getPublicJobBySlug(slugOrDomain, jobSlug);
  }

  @Post(':slugOrDomain/jobs/:jobSlug/apply')
  @ApiOperation({ summary: 'Public candidate application submission with resume and screening questions' })
  async applyToJob(
    @Param('slugOrDomain') slugOrDomain: string,
    @Param('jobSlug') jobSlug: string,
    @Body() body: unknown,
    @Req() req: any
  ) {
    const dto = PublicApplicationSubmitSchema.parse(body);
    const ipAddress = req.ip || req.headers['x-forwarded-for'] || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'unknown';

    return await this.publicCareersService.applyToJob(
      slugOrDomain,
      jobSlug,
      dto,
      Array.isArray(ipAddress) ? ipAddress[0] : ipAddress,
      userAgent
    );
  }
}
