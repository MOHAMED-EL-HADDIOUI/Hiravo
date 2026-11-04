import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  interviews,
  interviewParticipants,
  applications,
  candidates,
  jobs,
  interviewRounds,
  interviewKits,
  interviewQuestions,
  users,
  candidateActivity,
} from '@hiravo/db';
import { eq, and, sql, inArray, desc, notInArray, ne } from 'drizzle-orm';
import crypto from 'node:crypto';
import {
  CreateInterviewDto,
  RescheduleInterviewDto,
  CancelInterviewDto,
  InterviewQueryDto,
} from '@hiravo/contracts';
import { ROLES, Role } from '@hiravo/permissions';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { IcsService } from './ics.service.js';

@Injectable()
export class InterviewsService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService,
    @Inject(IcsService)
    private readonly icsService: IcsService
  ) {}

  /**
   * Schedules a new interview with conflict detection across interviewers and rooms.
   */
  async createInterview(tenantId: string, userId: string, dto: CreateInterviewDto) {
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);

    if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
      throw new BadRequestException('Invalid start or end time format');
    }

    if (startTime >= endTime) {
      throw new BadRequestException('Start time must be strictly before end time');
    }

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch application, candidate and job
      const [app] = await tx
        .select({
          id: applications.id,
          candidateId: applications.candidateId,
          jobId: applications.jobId,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
        })
        .from(applications)
        .innerJoin(candidates, and(eq(candidates.id, applications.candidateId), eq(candidates.tenantId, tenantId)))
        .innerJoin(jobs, and(eq(jobs.id, applications.jobId), eq(jobs.tenantId, tenantId)))
        .where(and(eq(applications.id, dto.applicationId), eq(applications.tenantId, tenantId)))
        .limit(1);

      if (!app) {
        throw new NotFoundException(`Application ${dto.applicationId} not found`);
      }

      // 2. Validate all assigned interviewers exist in tenant
      const participantUsers = await tx
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(inArray(users.id, dto.participantUserIds));

      if (participantUsers.length !== dto.participantUserIds.length) {
        throw new BadRequestException('One or more participant users could not be found');
      }

      // 3. Interviewer Overlap Conflict Detection
      // Normalize intervals: event A overlaps event B iff (A.start < B.end AND A.end > B.start)
      const conflictingAssignments = await tx
        .select({
          interviewId: interviews.id,
          title: interviews.title,
          startTime: interviews.startTime,
          endTime: interviews.endTime,
          userId: interviewParticipants.userId,
          userFullName: users.fullName,
        })
        .from(interviews)
        .innerJoin(
          interviewParticipants,
          and(
            eq(interviewParticipants.interviewId, interviews.id),
            eq(interviewParticipants.tenantId, tenantId)
          )
        )
        .innerJoin(users, eq(users.id, interviewParticipants.userId))
        .where(
          and(
            eq(interviews.tenantId, tenantId),
            notInArray(interviews.status, ['cancelled', 'rescheduled']),
            inArray(interviewParticipants.userId, dto.participantUserIds),
            sql`${interviews.startTime} < ${endTime.toISOString()}::timestamptz`,
            sql`${interviews.endTime} > ${startTime.toISOString()}::timestamptz`
          )
        )
        .limit(1);

      if (conflictingAssignments.length > 0) {
        const conflict = conflictingAssignments[0];
        throw new ConflictException(
          `Scheduling conflict: Interviewer ${conflict.userFullName} already has interview "${conflict.title}" between ${conflict.startTime.toISOString()} and ${conflict.endTime.toISOString()}`
        );
      }

      // 4. Room/Resource Conflict Detection (for onsite interviews with specified location)
      if (dto.interviewType === 'onsite' && dto.location && dto.location.trim().length > 0) {
        const roomConflicts = await tx
          .select({
            id: interviews.id,
            title: interviews.title,
            location: interviews.location,
            startTime: interviews.startTime,
            endTime: interviews.endTime,
          })
          .from(interviews)
          .where(
            and(
              eq(interviews.tenantId, tenantId),
              eq(interviews.interviewType, 'onsite'),
              eq(interviews.location, dto.location.trim()),
              notInArray(interviews.status, ['cancelled', 'rescheduled']),
              sql`${interviews.startTime} < ${endTime.toISOString()}::timestamptz`,
              sql`${interviews.endTime} > ${startTime.toISOString()}::timestamptz`
            )
          )
          .limit(1);

        if (roomConflicts.length > 0) {
          const conflict = roomConflicts[0];
          throw new ConflictException(
            `Room conflict: Location "${dto.location}" is already reserved for "${conflict.title}" during this interval`
          );
        }
      }

      // 5. Generate secure, revocable invitation token for candidate portal
      const invitationToken = crypto.randomBytes(32).toString('hex');
      const tokenExpiresAt = new Date(endTime.getTime() + 14 * 24 * 60 * 60 * 1000); // 14 days post-interview
      const interviewId = crypto.randomUUID();

      // 6. Insert Interview
      const [newInterview] = await tx
        .insert(interviews)
        .values({
          id: interviewId,
          tenantId,
          applicationId: app.id,
          candidateId: app.candidateId,
          jobId: app.jobId,
          roundId: dto.roundId || null,
          kitId: dto.kitId || null,
          title: dto.title,
          interviewType: dto.interviewType || 'remote',
          status: 'scheduled',
          startTime,
          endTime,
          timezone: dto.timezone || 'UTC',
          location: dto.location || null,
          meetingDetails: dto.meetingDetails || {},
          invitationToken,
          tokenExpiresAt,
          version: 1,
          createdBy: userId,
        })
        .returning();

      // 7. Insert Participants
      const participantRows = dto.participantUserIds.map((pUserId) => ({
        id: crypto.randomUUID(),
        tenantId,
        interviewId,
        userId: pUserId,
        role: (dto.leadUserId === pUserId ? 'lead' : 'interviewer') as 'lead' | 'interviewer',
        isRequired: true,
        acceptedStatus: 'pending' as 'pending',
      }));

      await tx.insert(interviewParticipants).values(participantRows);

      // 8. Record Candidate Timeline Activity
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: app.candidateId,
        applicationId: app.id,
        actorId: userId,
        actorType: 'user',
        action: 'interview_scheduled',
        metadata: {
          interviewId,
          title: dto.title,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          interviewType: dto.interviewType,
          participantsCount: dto.participantUserIds.length,
        },
      });

      // 9. Transactional Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'interview.created',
          aggregateType: 'interview',
          aggregateId: interviewId,
          payload: {
            interviewId,
            applicationId: app.id,
            candidateId: app.candidateId,
            jobId: app.jobId,
            title: dto.title,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            participantUserIds: dto.participantUserIds,
          },
        },
        tx
      );

      // 10. Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'interview.scheduled',
        entityType: 'interview',
        entityId: interviewId,
        diff: { after: newInterview },
      });

      return {
        ...newInterview,
        participants: participantUsers,
      };
    });
  }

  /**
   * Retrieves interviews filtered by user role, date range, job, candidate, and status.
   * If user is an interviewer without broad view permissions, strictly restricts to assigned interviews.
   */
  async getInterviews(tenantId: string, userId: string, userRole: Role | string, query: InterviewQueryDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const conditions = [eq(interviews.tenantId, tenantId)];

      // Scoped permissions: Interviewers can only view interviews they are assigned to
      if (userRole === ROLES.INTERVIEWER) {
        const userInterviewIds = await tx
          .select({ interviewId: interviewParticipants.interviewId })
          .from(interviewParticipants)
          .where(
            and(
              eq(interviewParticipants.tenantId, tenantId),
              eq(interviewParticipants.userId, userId)
            )
          );

        const ids = userInterviewIds.map((u) => u.interviewId);
        if (ids.length === 0) {
          return { items: [], total: 0 };
        }
        conditions.push(inArray(interviews.id, ids));
      }

      if (query.jobId) conditions.push(eq(interviews.jobId, query.jobId));
      if (query.candidateId) conditions.push(eq(interviews.candidateId, query.candidateId));
      if (query.applicationId) conditions.push(eq(interviews.applicationId, query.applicationId));
      if (query.status) conditions.push(eq(interviews.status, query.status));

      if (query.from) {
        conditions.push(sql`${interviews.startTime} >= ${new Date(query.from).toISOString()}::timestamptz`);
      }
      if (query.to) {
        conditions.push(sql`${interviews.endTime} <= ${new Date(query.to).toISOString()}::timestamptz`);
      }

      const rows = await tx
        .select({
          interview: interviews,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
          roundName: interviewRounds.name,
        })
        .from(interviews)
        .innerJoin(candidates, and(eq(candidates.id, interviews.candidateId), eq(candidates.tenantId, tenantId)))
        .innerJoin(jobs, and(eq(jobs.id, interviews.jobId), eq(jobs.tenantId, tenantId)))
        .leftJoin(interviewRounds, and(eq(interviewRounds.id, interviews.roundId), eq(interviewRounds.tenantId, tenantId)))
        .where(and(...conditions))
        .orderBy(desc(interviews.startTime))
        .limit(query.limit || 20);

      return {
        total: rows.length,
        items: rows.map((r) => ({
          ...r.interview,
          candidate: {
            id: r.interview.candidateId,
            fullName: `${r.candidateFirstName} ${r.candidateLastName}`,
            email: r.candidateEmail,
          },
          jobTitle: r.jobTitle,
          roundName: r.roundName,
        })),
      };
    });
  }

  /**
   * Retrieves single interview details, verifying interviewer scope where necessary.
   */
  async getInterviewById(tenantId: string, userId: string, userRole: Role | string, id: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [interview] = await tx
        .select()
        .from(interviews)
        .where(and(eq(interviews.id, id), eq(interviews.tenantId, tenantId)))
        .limit(1);

      if (!interview) {
        throw new NotFoundException(`Interview ${id} not found`);
      }

      // Check participants
      const participants = await tx
        .select({
          participantId: interviewParticipants.id,
          userId: interviewParticipants.userId,
          role: interviewParticipants.role,
          acceptedStatus: interviewParticipants.acceptedStatus,
          fullName: users.fullName,
          email: users.email,
        })
        .from(interviewParticipants)
        .innerJoin(users, eq(users.id, interviewParticipants.userId))
        .where(
          and(
            eq(interviewParticipants.interviewId, id),
            eq(interviewParticipants.tenantId, tenantId)
          )
        );

      // Access control: If user is interviewer, verify they are an assigned participant
      if (userRole === ROLES.INTERVIEWER && !participants.some((p) => p.userId === userId)) {
        throw new ForbiddenException('Access denied: You are not assigned to this interview');
      }

      // Candidate info
      const [candidate] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, interview.candidateId), eq(candidates.tenantId, tenantId)));

      // Job info
      const [job] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, interview.jobId), eq(jobs.tenantId, tenantId)));

      // Round info
      let round = null;
      if (interview.roundId) {
        const [foundRound] = await tx
          .select()
          .from(interviewRounds)
          .where(and(eq(interviewRounds.id, interview.roundId), eq(interviewRounds.tenantId, tenantId)));
        round = foundRound || null;
      }

      // Kit & Questions
      let kit = null;
      if (interview.kitId) {
        const [foundKit] = await tx
          .select()
          .from(interviewKits)
          .where(and(eq(interviewKits.id, interview.kitId), eq(interviewKits.tenantId, tenantId)));

        if (foundKit) {
          const questions = await tx
            .select()
            .from(interviewQuestions)
            .where(and(eq(interviewQuestions.kitId, interview.kitId), eq(interviewQuestions.tenantId, tenantId)));
          kit = { ...foundKit, questions };
        }
      }

      return {
        ...interview,
        candidate,
        job,
        round,
        kit,
        participants,
      };
    });
  }

  /**
   * Reschedules an interview with optimistic locking and conflict checking.
   */
  async rescheduleInterview(tenantId: string, userId: string, id: string, dto: RescheduleInterviewDto) {
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);

    if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
      throw new BadRequestException('Invalid start or end time format');
    }

    if (startTime >= endTime) {
      throw new BadRequestException('Start time must be strictly before end time');
    }

    return await withTenantContext(tenantId, async (tx) => {
      const [current] = await tx
        .select()
        .from(interviews)
        .where(and(eq(interviews.id, id), eq(interviews.tenantId, tenantId)))
        .limit(1);

      if (!current) {
        throw new NotFoundException(`Interview ${id} not found`);
      }

      // OCC check
      if (dto.expectedVersion !== undefined && current.version !== dto.expectedVersion) {
        throw new ConflictException(
          `Conflict: Interview was modified by another user (expected version ${dto.expectedVersion}, actual ${current.version}). Please refresh.`
        );
      }

      // Fetch participants to check conflict
      const participants = await tx
        .select({ userId: interviewParticipants.userId })
        .from(interviewParticipants)
        .where(and(eq(interviewParticipants.interviewId, id), eq(interviewParticipants.tenantId, tenantId)));

      const participantUserIds = participants.map((p) => p.userId);

      // Conflict detection excluding current interview
      const conflicts = await tx
        .select({
          interviewId: interviews.id,
          title: interviews.title,
          userFullName: users.fullName,
        })
        .from(interviews)
        .innerJoin(
          interviewParticipants,
          and(
            eq(interviewParticipants.interviewId, interviews.id),
            eq(interviewParticipants.tenantId, tenantId)
          )
        )
        .innerJoin(users, eq(users.id, interviewParticipants.userId))
        .where(
          and(
            eq(interviews.tenantId, tenantId),
            ne(interviews.id, id),
            notInArray(interviews.status, ['cancelled', 'rescheduled']),
            inArray(interviewParticipants.userId, participantUserIds),
            sql`${interviews.startTime} < ${endTime.toISOString()}::timestamptz`,
            sql`${interviews.endTime} > ${startTime.toISOString()}::timestamptz`
          )
        )
        .limit(1);

      if (conflicts.length > 0) {
        throw new ConflictException(
          `Scheduling conflict: Interviewer ${conflicts[0].userFullName} is already booked for "${conflicts[0].title}" during this time window`
        );
      }

      const [updated] = await tx
        .update(interviews)
        .set({
          startTime,
          endTime,
          timezone: dto.timezone || current.timezone,
          status: 'rescheduled',
          version: current.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(interviews.id, id), eq(interviews.tenantId, tenantId)))
        .returning();

      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: current.candidateId,
        applicationId: current.applicationId,
        actorId: userId,
        actorType: 'user',
        action: 'interview_rescheduled',
        metadata: {
          interviewId: id,
          previousStartTime: current.startTime.toISOString(),
          newStartTime: startTime.toISOString(),
          reason: dto.reason || null,
        },
      });

      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'interview.rescheduled',
          aggregateType: 'interview',
          aggregateId: id,
          payload: {
            interviewId: id,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            reason: dto.reason || null,
            participantUserIds,
          },
        },
        tx
      );

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'interview.rescheduled',
        entityType: 'interview',
        entityId: id,
        diff: { before: current, after: updated },
      });

      return updated;
    });
  }

  /**
   * Cancels an interview with cancellation reason.
   */
  async cancelInterview(tenantId: string, userId: string, id: string, dto: CancelInterviewDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const [current] = await tx
        .select()
        .from(interviews)
        .where(and(eq(interviews.id, id), eq(interviews.tenantId, tenantId)))
        .limit(1);

      if (!current) {
        throw new NotFoundException(`Interview ${id} not found`);
      }

      if (dto.expectedVersion !== undefined && current.version !== dto.expectedVersion) {
        throw new ConflictException(
          `Conflict: Interview was modified by another user (expected version ${dto.expectedVersion}, actual ${current.version}).`
        );
      }

      const [cancelled] = await tx
        .update(interviews)
        .set({
          status: 'cancelled',
          cancellationReason: dto.reason,
          version: current.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(interviews.id, id), eq(interviews.tenantId, tenantId)))
        .returning();

      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: current.candidateId,
        applicationId: current.applicationId,
        actorId: userId,
        actorType: 'user',
        action: 'interview_cancelled',
        metadata: {
          interviewId: id,
          reason: dto.reason,
        },
      });

      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'interview.cancelled',
          aggregateType: 'interview',
          aggregateId: id,
          payload: {
            interviewId: id,
            reason: dto.reason,
          },
        },
        tx
      );

      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'interview.cancelled',
        entityType: 'interview',
        entityId: id,
        diff: { cancellationReason: dto.reason },
      });

      return cancelled;
    });
  }

  /**
   * Generates downloadable ICS calendar invitation for the interview.
   */
  async getIcsCalendar(tenantId: string, userId: string, userRole: Role | string, id: string): Promise<string> {
    const interviewData = await this.getInterviewById(tenantId, userId, userRole, id);

    return this.icsService.generateIcs({
      uid: interviewData.id,
      title: interviewData.title,
      description: `Interview for ${interviewData.job?.title || 'position'} with candidate ${interviewData.candidate?.firstName} ${interviewData.candidate?.lastName}`,
      location: interviewData.location || undefined,
      startTime: new Date(interviewData.startTime),
      endTime: new Date(interviewData.endTime),
      status: interviewData.status,
      attendees: interviewData.participants.map((p: any) => ({
        name: p.fullName,
        email: p.email,
      })),
    });
  }
}
