import {
  Injectable,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import {
  withTenantContext,
  onboardingProcesses,
  onboardingTasks,
  offers,
  candidates,
  jobs,
  users,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import {
  CreateOnboardingProcessDto,
  CreateOnboardingTaskDto,
  UpdateOnboardingTaskDto,
} from '@hiravo/contracts';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

@Injectable()
export class OnboardingService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Starts an onboarding process for an accepted offer.
   */
  async startOnboardingProcess(
    tenantId: string,
    userId: string,
    dto: CreateOnboardingProcessDto
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch Offer & Candidate
      const [offer] = await tx
        .select({
          id: offers.id,
          candidateId: offers.candidateId,
          jobId: offers.jobId,
          status: offers.status,
        })
        .from(offers)
        .where(and(eq(offers.id, dto.offerId), eq(offers.tenantId, tenantId)))
        .limit(1);

      if (!offer) {
        throw new NotFoundException(`Offer ${dto.offerId} not found`);
      }

      // 2. Check if process already exists
      const [existing] = await tx
        .select()
        .from(onboardingProcesses)
        .where(
          and(
            eq(onboardingProcesses.offerId, dto.offerId),
            eq(onboardingProcesses.tenantId, tenantId)
          )
        )
        .limit(1);

      if (existing) {
        return existing;
      }

      const processId = crypto.randomUUID();
      const now = new Date();
      const startDate = new Date(dto.startDate);

      // 3. Create Onboarding Process
      const [process] = await tx
        .insert(onboardingProcesses)
        .values({
          id: processId,
          tenantId,
          offerId: offer.id,
          candidateId: offer.candidateId,
          jobId: offer.jobId,
          coordinatorUserId: dto.coordinatorUserId || userId,
          status: 'in_progress',
          startDate,
          notes: dto.notes || null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      // 4. Default Standard Checklist Tasks
      const defaultTasks = [
        {
          title: 'Submit Government-Issued Photo ID',
          description: 'Upload valid passport, national ID card, or driver license for identity verification.',
          category: 'identity' as const,
          assignedRole: 'candidate' as const,
          dueDays: 3,
        },
        {
          title: 'Complete Direct Deposit & Banking Information',
          description: 'Provide routing and account details for payroll distribution.',
          category: 'banking' as const,
          assignedRole: 'candidate' as const,
          dueDays: 5,
        },
        {
          title: 'Sign & Acknowledge Company Employee Handbook',
          description: 'Review anti-harassment, data privacy, and workplace safety policies.',
          category: 'company_policy' as const,
          assignedRole: 'candidate' as const,
          dueDays: 7,
        },
        {
          title: 'IT Hardware & Workstation Provisioning',
          description: 'Configure corporate laptop, YubiKey, and developer environment access.',
          category: 'equipment' as const,
          assignedRole: 'it' as const,
          dueDays: 10,
        },
      ];

      for (const t of defaultTasks) {
        const dueDate = new Date(now.getTime() + t.dueDays * 24 * 60 * 60 * 1000);
        await tx.insert(onboardingTasks).values({
          id: crypto.randomUUID(),
          tenantId,
          processId,
          title: t.title,
          description: t.description,
          category: t.category,
          assignedRole: t.assignedRole,
          status: 'pending',
          isRequired: true,
          dueDate,
          createdAt: now,
          updatedAt: now,
        });
      }

      // 5. Outbox Event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'onboarding.started',
          aggregateType: 'onboarding_process',
          aggregateId: processId,
          payload: {
            processId,
            offerId: offer.id,
            candidateId: offer.candidateId,
            startDate: startDate.toISOString(),
          },
        },
        tx
      );

      // 6. Audit Log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'onboarding.started',
        entityType: 'onboarding_process',
        entityId: processId,
        diff: { offerId: offer.id, startDate: startDate.toISOString() },
      });

      return process;
    });
  }

  /**
   * Retrieves an onboarding process with its full checklist tasks and progress metrics.
   */
  async getOnboardingProcessById(tenantId: string, processId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [process] = await tx
        .select({
          process: onboardingProcesses,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
          coordinatorName: users.fullName,
        })
        .from(onboardingProcesses)
        .innerJoin(candidates, and(eq(candidates.id, onboardingProcesses.candidateId), eq(candidates.tenantId, tenantId)))
        .innerJoin(jobs, and(eq(jobs.id, onboardingProcesses.jobId), eq(jobs.tenantId, tenantId)))
        .leftJoin(users, eq(users.id, onboardingProcesses.coordinatorUserId))
        .where(and(eq(onboardingProcesses.id, processId), eq(onboardingProcesses.tenantId, tenantId)))
        .limit(1);

      if (!process) {
        throw new NotFoundException(`Onboarding process ${processId} not found`);
      }

      const tasks = await tx
        .select()
        .from(onboardingTasks)
        .where(and(eq(onboardingTasks.processId, processId), eq(onboardingTasks.tenantId, tenantId)))
        .orderBy(onboardingTasks.dueDate);

      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((t) => t.status === 'completed' || t.status === 'verified').length;
      const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        ...process.process,
        candidateName: `${process.candidateFirstName} ${process.candidateLastName}`.trim(),
        candidateEmail: process.candidateEmail,
        jobTitle: process.jobTitle,
        coordinatorName: process.coordinatorName,
        tasks,
        totalTasks,
        completedTasks,
        progressPercent,
      };
    });
  }

  /**
   * Adds an onboarding checklist task.
   */
  async addTask(tenantId: string, processId: string, dto: CreateOnboardingTaskDto) {
    return await withTenantContext(tenantId, async (tx) => {
      const taskId = crypto.randomUUID();
      const now = new Date();

      const [task] = await tx
        .insert(onboardingTasks)
        .values({
          id: taskId,
          tenantId,
          processId,
          title: dto.title,
          description: dto.description || null,
          category: dto.category,
          assignedRole: dto.assignedRole,
          assignedUserId: dto.assignedUserId || null,
          status: 'pending',
          isRequired: dto.isRequired,
          dueDate: new Date(dto.dueDate),
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return task;
    });
  }

  /**
   * Updates an onboarding checklist task status (candidate completion or HR verification).
   */
  async updateTaskStatus(
    tenantId: string,
    taskId: string,
    dto: UpdateOnboardingTaskDto,
    userId?: string
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      const [task] = await tx
        .select()
        .from(onboardingTasks)
        .where(and(eq(onboardingTasks.id, taskId), eq(onboardingTasks.tenantId, tenantId)))
        .limit(1);

      if (!task) {
        throw new NotFoundException(`Task ${taskId} not found`);
      }

      const now = new Date();
      const isCompleted = dto.status === 'completed' || dto.status === 'verified';

      const [updatedTask] = await tx
        .update(onboardingTasks)
        .set({
          status: dto.status,
          attachmentId: dto.attachmentId !== undefined ? dto.attachmentId : task.attachmentId,
          completedAt: isCompleted ? now : null,
          verifiedBy: dto.verified ? userId : task.verifiedBy,
          verifiedAt: dto.verified ? now : task.verifiedAt,
          updatedAt: now,
        })
        .where(and(eq(onboardingTasks.id, taskId), eq(onboardingTasks.tenantId, tenantId)))
        .returning();

      // Check if all required tasks for the process are completed -> transition process to completed
      const remainingTasks = await tx
        .select({ isRequired: onboardingTasks.isRequired, status: onboardingTasks.status })
        .from(onboardingTasks)
        .where(and(eq(onboardingTasks.processId, task.processId), eq(onboardingTasks.tenantId, tenantId)));

      const allRequiredDone = remainingTasks
        .filter((t) => t.isRequired)
        .every((t) => t.status === 'completed' || t.status === 'verified');

      if (allRequiredDone) {
        await tx
          .update(onboardingProcesses)
          .set({ status: 'completed', completedAt: now, updatedAt: now })
          .where(and(eq(onboardingProcesses.id, task.processId), eq(onboardingProcesses.tenantId, tenantId)));
      }

      return updatedTask;
    });
  }
}
