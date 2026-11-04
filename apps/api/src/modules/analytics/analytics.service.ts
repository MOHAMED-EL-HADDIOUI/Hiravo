import { Injectable } from '@nestjs/common';
import {
  withTenantContext,
  offers,
  onboardingProcesses,
  onboardingTasks,
} from '@hiravo/db';
import { eq } from 'drizzle-orm';
import { AnalyticsQueryDto } from '@hiravo/contracts';
import { Role, hasPermission, PERMISSIONS } from '@hiravo/permissions';

@Injectable()
export class AnalyticsService {
  /**
   * Aggregates real tenant-scoped offer conversion, lifecycle, and compensation analytics.
   */
  async getOfferAnalytics(tenantId: string, userRole: Role | string, _query: AnalyticsQueryDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const allOffers = await tx
        .select({
          id: offers.id,
          status: offers.status,
          baseSalary: offers.baseSalary,
          currency: offers.currency,
          employmentType: offers.employmentType,
          createdAt: offers.createdAt,
          sentAt: offers.sentAt,
          acceptedAt: offers.acceptedAt,
          declinedAt: offers.declinedAt,
        })
        .from(offers)
        .where(eq(offers.tenantId, tenantId));

      const totalCreated = allOffers.length;
      const pendingApproval = allOffers.filter((o) => o.status === 'approval_pending').length;
      const sent = allOffers.filter((o) => ['sent', 'viewed', 'negotiation', 'accepted', 'declined'].includes(o.status)).length;
      const accepted = allOffers.filter((o) => o.status === 'accepted').length;
      const declined = allOffers.filter((o) => o.status === 'declined').length;
      const inNegotiation = allOffers.filter((o) => o.status === 'negotiation').length;

      const acceptanceRate = sent > 0 ? Number(((accepted / sent) * 100).toFixed(1)) : 0;
      const declineRate = sent > 0 ? Number(((declined / sent) * 100).toFixed(1)) : 0;
      const negotiationRate = sent > 0 ? Number(((inNegotiation / sent) * 100).toFixed(1)) : 0;

      const canViewComp = hasPermission(userRole, PERMISSIONS.OFFERS_COMPENSATION_READ);

      let averageSalary: number | null = null;
      if (canViewComp && allOffers.length > 0) {
        const sum = allOffers.reduce((acc, o) => acc + Number(o.baseSalary || 0), 0);
        averageSalary = Math.round(sum / allOffers.length);
      }

      return {
        totalOffers: totalCreated,
        pendingApproval,
        sentOffers: sent,
        acceptedOffers: accepted,
        declinedOffers: declined,
        negotiationCount: inNegotiation,
        acceptanceRate,
        declineRate,
        negotiationRate,
        averageSalary: canViewComp ? averageSalary : '*** MASKED ***',
      };
    });
  }

  /**
   * Aggregates real tenant-scoped employee onboarding pipeline analytics.
   */
  async getOnboardingAnalytics(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const processes = await tx
        .select()
        .from(onboardingProcesses)
        .where(eq(onboardingProcesses.tenantId, tenantId));

      const tasks = await tx
        .select()
        .from(onboardingTasks)
        .where(eq(onboardingTasks.tenantId, tenantId));

      const activeProcesses = processes.filter((p) => p.status === 'in_progress').length;
      const completedProcesses = processes.filter((p) => p.status === 'completed').length;

      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((t) => t.status === 'completed' || t.status === 'verified').length;
      const now = new Date();
      const overdueTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'verified' && new Date(t.dueDate) < now).length;

      const taskCompletionRate = totalTasks > 0 ? Number(((completedTasks / totalTasks) * 100).toFixed(1)) : 0;

      return {
        totalProcesses: processes.length,
        activeProcesses,
        completedProcesses,
        totalTasks,
        completedTasks,
        overdueTasks,
        taskCompletionRate,
      };
    });
  }
}
