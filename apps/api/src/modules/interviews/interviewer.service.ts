import { Injectable } from '@nestjs/common';
import {
  withTenantContext,
  interviewerAvailability,
  memberships,
  users,
} from '@hiravo/db';
import { eq, and, asc } from 'drizzle-orm';
import crypto from 'node:crypto';
import { InterviewerAvailabilityDto } from '@hiravo/contracts';

@Injectable()
export class InterviewerService {
  /**
   * Retrieves all users in the tenant eligible to conduct interviews.
   */
  async getTenantInterviewers(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const interviewers = await tx
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          role: memberships.role,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            eq(memberships.isActive, true)
          )
        );

      return interviewers;
    });
  }

  /**
   * Configures weekly recurring availability for an interviewer.
   */
  async setAvailability(tenantId: string, userId: string, dto: InterviewerAvailabilityDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const id = crypto.randomUUID();
      const [record] = await tx
        .insert(interviewerAvailability)
        .values({
          id,
          tenantId,
          userId,
          dayOfWeek: dto.dayOfWeek,
          startTimeMinutes: dto.startTimeMinutes,
          endTimeMinutes: dto.endTimeMinutes,
          timezone: dto.timezone || 'UTC',
          isActive: true,
        })
        .returning();

      return record;
    });
  }

  /**
   * Retrieves recurring availability slots for an interviewer.
   */
  async getAvailability(tenantId: string, userId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select()
        .from(interviewerAvailability)
        .where(
          and(
            eq(interviewerAvailability.tenantId, tenantId),
            eq(interviewerAvailability.userId, userId),
            eq(interviewerAvailability.isActive, true)
          )
        )
        .orderBy(asc(interviewerAvailability.dayOfWeek), asc(interviewerAvailability.startTimeMinutes));
    });
  }
}
