import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  Inject,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InterviewsService } from './interviews.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import {
  CreateInterviewSchema,
  RescheduleInterviewSchema,
  CancelInterviewSchema,
  InterviewQuerySchema,
} from '@hiravo/contracts';

@ApiTags('interviews')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/interviews')
export class InterviewsController {
  constructor(
    @Inject(InterviewsService)
    private readonly interviewsService: InterviewsService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.INTERVIEWS_SCHEDULE)
  @ApiOperation({ summary: 'Schedule a new candidate interview' })
  async createInterview(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = CreateInterviewSchema.parse(body);
    return await this.interviewsService.createInterview(tenantId, user.sub, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'List interviews with status, date, candidate and interviewer filters' })
  async getInterviews(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Query() query: unknown
  ) {
    const dto = InterviewQuerySchema.parse(query);
    return await this.interviewsService.getInterviews(tenantId, user.sub, user.role, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'Get interview details, participants, kit, and evaluations' })
  async getInterviewById(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') id: string
  ) {
    return await this.interviewsService.getInterviewById(tenantId, user.sub, user.role, id);
  }

  @Post(':id/reschedule')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_RESCHEDULE)
  @ApiOperation({ summary: 'Reschedule an interview with conflict checking and OCC' })
  async rescheduleInterview(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = RescheduleInterviewSchema.parse(body);
    return await this.interviewsService.rescheduleInterview(tenantId, user.sub, id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_CANCEL)
  @ApiOperation({ summary: 'Cancel an interview with reason' })
  async cancelInterview(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const dto = CancelInterviewSchema.parse(body);
    return await this.interviewsService.cancelInterview(tenantId, user.sub, id, dto);
  }

  @Get(':id/ics')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  @ApiOperation({ summary: 'Generate and download RFC 5545 iCalendar (.ics) invite' })
  async getIcsCalendar(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') id: string,
    @Res() res: Response
  ) {
    const icsContent = await this.interviewsService.getIcsCalendar(tenantId, user.sub, user.role, id);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="interview-${id}.ics"`);
    res.send(icsContent);
  }

  @Get(':id/calendar.ics')
  @RequirePermissions(PERMISSIONS.INTERVIEWS_READ)
  async getCalendarIcs(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Param('id') id: string,
    @Res() res: Response
  ) {
    return await this.getIcsCalendar(tenantId, user, id, res);
  }
}
