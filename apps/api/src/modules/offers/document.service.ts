import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { withTenantContext, offerTemplates, offerDocuments, tenants, offers, candidates, jobs } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { StorageService } from '../storage/storage.service.js';

@Injectable()
export class DocumentService {
  constructor(
    @Inject(StorageService)
    private readonly storageService: StorageService
  ) {}

  /**
   * Generates a formatted HTML/PDF agreement document by interpolating offer placeholders into a template.
   */
  async generateOfferDocument(
    tenantId: string,
    offerId: string,
    userId?: string,
    externalTx?: any
  ): Promise<{ documentId: string; attachmentId: string; html: string }> {
    const generate = async (tx: any) => {
      // 1. Fetch Offer, Candidate, Job, Tenant
      const [offer] = await tx
        .select({
          id: offers.id,
          tenantId: offers.tenantId,
          version: offers.version,
          templateId: offers.templateId,
          positionTitle: offers.positionTitle,
          employmentType: offers.employmentType,
          startDate: offers.startDate,
          baseSalary: offers.baseSalary,
          currency: offers.currency,
          payFrequency: offers.payFrequency,
          bonusTarget: offers.bonusTarget,
          bonusDescription: offers.bonusDescription,
          benefitsSummary: offers.benefitsSummary,
          probationPeriodMonths: offers.probationPeriodMonths,
          workingHoursPerWeek: offers.workingHoursPerWeek,
          vacationDaysPerYear: offers.vacationDaysPerYear,
          specialConditions: offers.specialConditions,
          candidateFirstName: candidates.firstName,
          candidateLastName: candidates.lastName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
          tenantName: tenants.name,
        })
        .from(offers)
        .innerJoin(candidates, eq(candidates.id, offers.candidateId))
        .innerJoin(jobs, eq(jobs.id, offers.jobId))
        .innerJoin(tenants, eq(tenants.id, offers.tenantId))
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)))
        .limit(1);

      if (!offer) {
        throw new NotFoundException(`Offer ${offerId} not found`);
      }

      // 2. Fetch Template
      let templateHtml = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 800px; margin: 0 auto; padding: 20px;">
          <h2>Employment Offer Letter</h2>
          <p>Dear {{candidate_name}},</p>
          <p>We are delighted to extend an offer of employment for the position of <strong>{{position_title}}</strong> at <strong>{{company_name}}</strong>.</p>
          <h3>Terms of Employment:</h3>
          <ul>
            <li><strong>Position:</strong> {{position_title}}</li>
            <li><strong>Base Compensation:</strong> {{salary}} {{currency}} ({{pay_frequency}})</li>
            <li><strong>Anticipated Start Date:</strong> {{start_date}}</li>
            <li><strong>Employment Type:</strong> {{employment_type}}</li>
            {{#if bonus}}<li><strong>Target Bonus:</strong> {{bonus}}</li>{{/if}}
            {{#if vacation}}<li><strong>Vacation Entitlement:</strong> {{vacation}} days per year</li>{{/if}}
          </ul>
          <p>We look forward to welcoming you to the {{company_name}} team.</p>
        </div>
      `;

      if (offer.templateId) {
        const [tpl] = await tx
          .select()
          .from(offerTemplates)
          .where(and(eq(offerTemplates.id, offer.templateId), eq(offerTemplates.tenantId, tenantId)))
          .limit(1);
        if (tpl && tpl.bodyHtml) {
          templateHtml = tpl.bodyHtml;
        }
      }

      // 3. Interpolate Placeholders
      const candidateName = `${offer.candidateFirstName} ${offer.candidateLastName}`.trim();
      const formattedStartDate = new Date(offer.startDate).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const formattedSalary = Number(offer.baseSalary).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

      const replacements: Record<string, string> = {
        '{{candidate_name}}': candidateName,
        '{{position_title}}': offer.positionTitle,
        '{{company_name}}': offer.tenantName,
        '{{salary}}': formattedSalary,
        '{{currency}}': offer.currency,
        '{{pay_frequency}}': offer.payFrequency,
        '{{start_date}}': formattedStartDate,
        '{{employment_type}}': offer.employmentType.replace('_', ' '),
        '{{special_conditions}}': offer.specialConditions || 'None',
      };

      let renderedHtml = templateHtml;
      for (const [key, value] of Object.entries(replacements)) {
        renderedHtml = renderedHtml.replaceAll(key, value);
      }

      // 4. Store rendered HTML Document buffer in MinIO storage
      const buffer = Buffer.from(renderedHtml, 'utf-8');
      const fileName = `offer-${offer.id}-v${offer.version}.html`;
      const documentHash = crypto.createHash('sha256').update(buffer).digest('hex');

      const attachment = await this.storageService.uploadDocument(
        tenantId,
        fileName,
        'text/html',
        buffer,
        'offer',
        offer.id,
        userId,
        tx
      );

      // 5. Record in offer_documents
      const documentId = crypto.randomUUID();
      await tx.insert(offerDocuments).values({
        id: documentId,
        tenantId,
        offerId: offer.id,
        versionNumber: offer.version,
        attachmentId: attachment.id,
        documentType: 'sent',
        documentHash,
      });

      return {
        documentId,
        attachmentId: attachment.id,
        html: renderedHtml,
      };
    };

    if (externalTx) {
      return await generate(externalTx);
    }
    return await withTenantContext(tenantId, generate);
  }
}
