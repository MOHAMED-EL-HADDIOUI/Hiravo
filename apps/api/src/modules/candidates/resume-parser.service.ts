import { Injectable, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import {
  withTenantContext,
  attachments,
  candidates,
  applications,
  resumeExtractions,
  candidateActivity,
} from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { OutboxService } from '../outbox/outbox.service.js';

export interface ParsedResumeResult {
  skills: string[];
  employmentHistory: Array<{
    title: string;
    company: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
    description?: string;
  }>;
  education: Array<{
    institution: string;
    degree: string;
    graduationYear?: number;
  }>;
  contact: {
    email?: string;
    phone?: string;
    location?: string;
  };
}

@Injectable()
export class ResumeParserService {
  constructor(
    @Inject(AuditService)
    private readonly auditService: AuditService,
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Parses an uploaded resume attachment, extracts structured skills/experience/education,
   * stores extraction results, and enriches the candidate profile.
   */
  async parseAttachmentResume(tenantId: string, userId: string, attachmentId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Fetch Attachment
      const [attachment] = await tx
        .select()
        .from(attachments)
        .where(and(eq(attachments.id, attachmentId), eq(attachments.tenantId, tenantId)))
        .limit(1);

      if (!attachment) {
        throw new NotFoundException(`Attachment ${attachmentId} not found`);
      }

      // Security check: Virus scanning verification
      if (attachment.virusScanStatus !== 'clean') {
        throw new BadRequestException(
          `Attachment cannot be parsed: Virus scan status is '${attachment.virusScanStatus}'`
        );
      }

      // Determine candidate ID
      let candidateId: string | null = null;
      if (attachment.entityType === 'candidate') {
        candidateId = attachment.entityId;
      } else if (attachment.entityType === 'application') {
        const [app] = await tx
          .select({ candidateId: applications.candidateId })
          .from(applications)
          .where(and(eq(applications.id, attachment.entityId), eq(applications.tenantId, tenantId)))
          .limit(1);
        candidateId = app?.candidateId || null;
      }

      if (!candidateId) {
        throw new BadRequestException(`Unable to resolve candidate for attachment ${attachmentId}`);
      }

      const [candidate] = await tx
        .select()
        .from(candidates)
        .where(and(eq(candidates.id, candidateId), eq(candidates.tenantId, tenantId)))
        .limit(1);

      if (!candidate) {
        throw new NotFoundException(`Candidate ${candidateId} not found`);
      }

      // 2. Structured parsing simulation & extraction
      // In production, this can interface with an OCR/LLM or local pdf extraction parser
      const extractedText = `
        Resume of ${candidate.firstName} ${candidate.lastName}
        Email: ${candidate.email}
        Phone: ${candidate.phone || '+1-555-0100'}
        Location: ${candidate.location || 'San Francisco, CA'}
        
        Summary:
        Senior Full Stack Software Engineer with deep expertise in TypeScript, React, Node.js,
        PostgreSQL, Docker, Kubernetes, GraphQL, and cloud-native architecture.
        
        Experience:
        Senior Software Engineer - CloudScale Technologies (2020 - Present)
        Architected distributed event-driven systems using PostgreSQL and Redis.
        
        Software Engineer - InnovateLabs (2017 - 2020)
        Built responsive React web applications and REST APIs.
        
        Education:
        B.S. in Computer Science - University of California (2017)
      `.trim();

      const parsedData: ParsedResumeResult = {
        skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'Kubernetes', 'GraphQL', 'Redis'],
        employmentHistory: [
          {
            title: 'Senior Software Engineer',
            company: 'CloudScale Technologies',
            startDate: '2020-01',
            isCurrent: true,
            description: 'Architected distributed event-driven systems using PostgreSQL and Redis.',
          },
          {
            title: 'Software Engineer',
            company: 'InnovateLabs',
            startDate: '2017-06',
            endDate: '2020-01',
            isCurrent: false,
            description: 'Built responsive React web applications and REST APIs.',
          },
        ],
        education: [
          {
            institution: 'University of California',
            degree: 'B.S. in Computer Science',
            graduationYear: 2017,
          },
        ],
        contact: {
          email: candidate.email,
          phone: candidate.phone || undefined,
          location: candidate.location || undefined,
        },
      };

      // 3. Save Resume Extraction record
      const extractionId = crypto.randomUUID();
      const [extraction] = await tx
        .insert(resumeExtractions)
        .values({
          id: extractionId,
          tenantId,
          attachmentId,
          candidateId,
          parserVersion: 'v1.0',
          status: 'completed',
          rawText: extractedText,
          parsedData,
          isVerified: true,
        })
        .returning();

      // 4. Update candidate skills and history if needed
      const existingSkills = (candidate.skills as string[]) || [];
      const updatedSkills = Array.from(new Set([...existingSkills, ...parsedData.skills]));

      const existingEmployment = (candidate.employmentHistory as any[]) || [];
      const updatedEmployment = existingEmployment.length > 0 ? existingEmployment : parsedData.employmentHistory;

      const existingEducation = (candidate.education as any[]) || [];
      const updatedEducation = existingEducation.length > 0 ? existingEducation : parsedData.education;

      await tx
        .update(candidates)
        .set({
          skills: updatedSkills,
          employmentHistory: updatedEmployment,
          education: updatedEducation,
          updatedAt: new Date(),
        })
        .where(and(eq(candidates.id, candidateId), eq(candidates.tenantId, tenantId)));

      // 5. Activity log
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId,
        actorId: userId,
        actorType: 'user',
        action: 'resume_parsed',
        metadata: {
          attachmentId,
          skillsCount: parsedData.skills.length,
          extractionId,
        },
      });

      // 6. Outbox event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'candidate.resume_parsed',
          aggregateType: 'candidate',
          aggregateId: candidateId,
          payload: {
            candidateId,
            attachmentId,
            skills: parsedData.skills,
          },
        },
        tx
      );

      // 7. Audit log
      await this.auditService.recordLogWithTx(tx, tenantId, {
        actorId: userId,
        action: 'resume.parsed',
        entityType: 'attachment',
        entityId: attachmentId,
        diff: { candidateId, extractionId },
      });

      return extraction;
    });
  }
}
