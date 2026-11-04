import { Controller, Get, Post, Body, Param, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  withTenantContext,
  interviews,
  candidates,
  jobs,
  candidateActivity,
} from '@hiravo/db';
import { eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { CandidateConfirmInterviewSchema } from '@hiravo/contracts';
import { OutboxService } from '../outbox/outbox.service.js';

@ApiTags('public-interviews')
@Controller('api/v1/public/interviews')
export class CandidateInterviewsController {
  constructor(
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  @Get(':token')
  @ApiOperation({ summary: 'View candidate interview invitation by secure token' })
  async getInterviewByToken(@Param('token') token: string) {
    if (!token || token.trim().length === 0) {
      throw new BadRequestException('Token is required');
    }

    // Unscoped query to resolve interview by unique token
    const [interview] = await withTenantContext(null, async (tx) => {
      return await tx
        .select({
          id: interviews.id,
          tenantId: interviews.tenantId,
          title: interviews.title,
          interviewType: interviews.interviewType,
          status: interviews.status,
          startTime: interviews.startTime,
          endTime: interviews.endTime,
          timezone: interviews.timezone,
          location: interviews.location,
          tokenExpiresAt: interviews.tokenExpiresAt,
          candidateConfirmedAt: interviews.candidateConfirmedAt,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          jobTitle: jobs.title,
        })
        .from(interviews)
        .innerJoin(candidates, eq(candidates.id, interviews.candidateId))
        .innerJoin(jobs, eq(jobs.id, interviews.jobId))
        .where(eq(interviews.invitationToken, token))
        .limit(1);
    }, { isSuperAdmin: true });

    if (!interview) {
      throw new NotFoundException('Interview invitation not found or invalid token');
    }

    if (interview.tokenExpiresAt && new Date() > new Date(interview.tokenExpiresAt)) {
      throw new BadRequestException('Interview invitation link has expired');
    }

    // Strictly return only public-safe candidate data: never return scorecards, private notes, or internal details
    return {
      id: interview.id,
      title: interview.title,
      jobTitle: interview.jobTitle,
      candidateName: `${interview.candidateFirstName} ${interview.candidateLastName}`,
      interviewType: interview.interviewType,
      status: interview.status,
      startTime: interview.startTime,
      endTime: interview.endTime,
      timezone: interview.timezone,
      location: interview.location,
      confirmed: !!interview.candidateConfirmedAt,
    };
  }

  @Post(':token/confirm')
  @ApiOperation({ summary: 'Candidate confirms attendance via secure token' })
  async confirmInterview(
    @Param('token') token: string,
    @Body() body: any
  ) {
    return await this.respondToInterview(token, { action: 'confirm', ...body });
  }

  @Post(':token/reschedule-request')
  @ApiOperation({ summary: 'Candidate requests rescheduling via secure token' })
  async rescheduleRequestInterview(
    @Param('token') token: string,
    @Body() body: any
  ) {
    return await this.respondToInterview(token, {
      action: 'request_reschedule',
      rescheduleReason: body?.reason || body?.rescheduleReason,
      ...body,
    });
  }

  @Post(':token/respond')
  @ApiOperation({ summary: 'Candidate confirms attendance or requests rescheduling' })
  async respondToInterview(
    @Param('token') token: string,
    @Body() body: unknown
  ) {
    const dto = CandidateConfirmInterviewSchema.parse({ ...((body as any) || {}), token });

    return await withTenantContext(null, async (tx) => {
      const [interview] = await tx
        .select()
        .from(interviews)
        .where(eq(interviews.invitationToken, token))
        .limit(1);

      if (!interview) {
        throw new NotFoundException('Interview invitation not found');
      }

      const now = new Date();
      if (interview.tokenExpiresAt && now > new Date(interview.tokenExpiresAt)) {
        throw new BadRequestException('Invitation link has expired');
      }

      if (dto.action === 'confirm') {
        await tx
          .update(interviews)
          .set({
            status: 'confirmed',
            candidateConfirmedAt: now,
            updatedAt: now,
            version: interview.version + 1,
          })
          .where(eq(interviews.id, interview.id));

        await tx.insert(candidateActivity).values({
          id: crypto.randomUUID(),
          tenantId: interview.tenantId,
          candidateId: interview.candidateId,
          applicationId: interview.applicationId,
          actorType: 'candidate',
          action: 'interview_confirmed',
          metadata: { interviewId: interview.id },
        });

        await this.outboxService.emitEvent(
          {
            tenantId: interview.tenantId,
            eventName: 'interview.candidate_confirmed',
            aggregateType: 'interview',
            aggregateId: interview.id,
            payload: { interviewId: interview.id },
          },
          tx
        );

        return { status: 'confirmed', confirmedAt: now };
      } else {
        await tx
          .update(interviews)
          .set({
            candidateRescheduleRequestedAt: now,
            candidateRescheduleReason: dto.rescheduleReason || 'Candidate requested reschedule',
            updatedAt: now,
            version: interview.version + 1,
          })
          .where(eq(interviews.id, interview.id));

        await tx.insert(candidateActivity).values({
          id: crypto.randomUUID(),
          tenantId: interview.tenantId,
          candidateId: interview.candidateId,
          applicationId: interview.applicationId,
          actorType: 'candidate',
          action: 'interview_reschedule_requested',
          metadata: {
            interviewId: interview.id,
            reason: dto.rescheduleReason,
          },
        });

        await this.outboxService.emitEvent(
          {
            tenantId: interview.tenantId,
            eventName: 'interview.reschedule_requested',
            aggregateType: 'interview',
            aggregateId: interview.id,
            payload: {
              interviewId: interview.id,
              reason: dto.rescheduleReason,
            },
          },
          tx
        );

        return { status: 'reschedule_requested', requestedAt: now };
      }
    }, { isSuperAdmin: true });
  }
}
