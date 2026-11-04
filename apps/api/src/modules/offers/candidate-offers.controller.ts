import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  Res,
  NotFoundException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  withTenantContext,
  offers,
  candidates,
  jobs,
  tenants,
  offerNegotiations,
  offerDocuments,
  candidateActivity,
  applications,
} from '@hiravo/db';
import { eq, desc } from 'drizzle-orm';
import crypto from 'node:crypto';
import { CandidateRespondOfferSchema, SignOfferSchema } from '@hiravo/contracts';
import { OutboxService } from '../outbox/outbox.service.js';
import { SignaturesService } from './signatures.service.js';
import { StorageService } from '../storage/storage.service.js';

@ApiTags('public-offers')
@Controller('api/v1/public/offers')
export class CandidateOffersController {
  constructor(
    @Inject(OutboxService)
    private readonly outboxService: OutboxService,
    @Inject(SignaturesService)
    private readonly signaturesService: SignaturesService,
    @Inject(StorageService)
    private readonly storageService: StorageService
  ) {}

  /**
   * Helper to resolve offer from unauthenticated candidate token by matching SHA256 hash.
   */
  private async resolveOfferByToken(token: string) {
    if (!token || token.trim().length === 0) {
      throw new BadRequestException('Token is required');
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    return await withTenantContext(
      null,
      async (tx) => {
        const [found] = await tx
          .select({
            offer: offers,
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
          .where(eq(offers.invitationTokenHash, tokenHash))
          .limit(1);

        return found || null;
      },
      { isSuperAdmin: true }
    );
  }

  @Get(':token')
  @ApiOperation({ summary: 'View candidate employment offer by secure token' })
  async getOfferByToken(@Param('token') token: string) {
    const record = await this.resolveOfferByToken(token);
    if (!record) {
      throw new NotFoundException('Offer invitation not found or invalid link');
    }

    const { offer, candidateFirstName, candidateLastName, jobTitle, tenantName } = record;

    if (offer.tokenExpiresAt && new Date() > new Date(offer.tokenExpiresAt)) {
      throw new BadRequestException('Offer link has expired');
    }

    // Record first view timestamp under tenant context
    if (!offer.viewedAt) {
      await withTenantContext(offer.tenantId, async (tx) => {
        await tx
          .update(offers)
          .set({ viewedAt: new Date(), updatedAt: new Date() })
          .where(eq(offers.id, offer.id));

        await this.outboxService.emitEvent(
          {
            tenantId: offer.tenantId,
            eventName: 'offer.viewed',
            aggregateType: 'offer',
            aggregateId: offer.id,
            payload: { offerId: offer.id },
          },
          tx
        );
      });
    }

    return {
      id: offer.id,
      companyName: tenantName,
      jobTitle,
      candidateName: `${candidateFirstName} ${candidateLastName}`,
      positionTitle: offer.positionTitle,
      employmentType: offer.employmentType,
      startDate: offer.startDate,
      baseSalary: offer.baseSalary,
      currency: offer.currency,
      payFrequency: offer.payFrequency,
      bonusTarget: offer.bonusTarget,
      bonusDescription: offer.bonusDescription,
      benefitsSummary: offer.benefitsSummary,
      vacationDaysPerYear: offer.vacationDaysPerYear,
      specialConditions: offer.specialConditions,
      status: offer.status,
      expiresAt: offer.expiresAt,
    };
  }

  @Post(':token/respond')
  @ApiOperation({ summary: 'Candidate accepts, declines, or requests negotiation on offer' })
  async respondToOffer(
    @Param('token') token: string,
    @Body() body: unknown
  ) {
    const dto = CandidateRespondOfferSchema.parse(body);
    const record = await this.resolveOfferByToken(token);
    if (!record) {
      throw new NotFoundException('Offer not found or invalid link');
    }

    const { offer, candidateFirstName, candidateLastName } = record;
    const now = new Date();

    if (offer.tokenExpiresAt && now > new Date(offer.tokenExpiresAt)) {
      throw new BadRequestException('Offer has expired and can no longer be accepted');
    }

    if (['accepted', 'declined', 'withdrawn', 'superseded'].includes(offer.status)) {
      throw new BadRequestException(`Offer is already ${offer.status}`);
    }

    return await withTenantContext(offer.tenantId, async (tx) => {
      if (dto.action === 'accept') {
        // Accept offer
        await tx
          .update(offers)
          .set({
            status: 'accepted',
            acceptedAt: now,
            updatedAt: now,
            version: offer.version + 1,
          })
          .where(eq(offers.id, offer.id));

        // Advance application to hired status
        await tx
          .update(applications)
          .set({
            status: 'hired',
            updatedAt: now,
          })
          .where(eq(applications.id, offer.applicationId));

        await tx.insert(candidateActivity).values({
          id: crypto.randomUUID(),
          tenantId: offer.tenantId,
          candidateId: offer.candidateId,
          applicationId: offer.applicationId,
          actorType: 'candidate',
          action: 'offer_accepted',
          metadata: { offerId: offer.id },
        });

        await this.outboxService.emitEvent(
          {
            tenantId: offer.tenantId,
            eventName: 'offer.accepted',
            aggregateType: 'offer',
            aggregateId: offer.id,
            payload: {
              offerId: offer.id,
              applicationId: offer.applicationId,
              candidateId: offer.candidateId,
            },
          },
          tx
        );

        return { status: 'accepted', acceptedAt: now };
      } else if (dto.action === 'decline') {
        // Decline offer
        await tx
          .update(offers)
          .set({
            status: 'declined',
            declinedAt: now,
            declineReason: dto.declineReason || 'Declined by candidate',
            updatedAt: now,
            version: offer.version + 1,
          })
          .where(eq(offers.id, offer.id));

        await tx.insert(candidateActivity).values({
          id: crypto.randomUUID(),
          tenantId: offer.tenantId,
          candidateId: offer.candidateId,
          applicationId: offer.applicationId,
          actorType: 'candidate',
          action: 'offer_declined',
          metadata: {
            offerId: offer.id,
            declineReason: dto.declineReason,
          },
        });

        await this.outboxService.emitEvent(
          {
            tenantId: offer.tenantId,
            eventName: 'offer.declined',
            aggregateType: 'offer',
            aggregateId: offer.id,
            payload: {
              offerId: offer.id,
              applicationId: offer.applicationId,
              declineReason: dto.declineReason,
            },
          },
          tx
        );

        return { status: 'declined', declinedAt: now };
      } else {
        // Negotiation workflow
        const notes = dto.negotiationNotes || 'Candidate submitted counter-offer';
        await tx.insert(offerNegotiations).values({
          id: crypto.randomUUID(),
          tenantId: offer.tenantId,
          offerId: offer.id,
          candidateId: offer.candidateId,
          notes,
          counterSalary: dto.counterSalary ? String(dto.counterSalary) : null,
          counterStartDate: dto.counterStartDate ? new Date(dto.counterStartDate) : null,
        });

        await tx
          .update(offers)
          .set({
            status: 'negotiation',
            updatedAt: now,
            version: offer.version + 1,
          })
          .where(eq(offers.id, offer.id));

        await tx.insert(candidateActivity).values({
          id: crypto.randomUUID(),
          tenantId: offer.tenantId,
          candidateId: offer.candidateId,
          applicationId: offer.applicationId,
          actorType: 'candidate',
          action: 'offer_negotiation_requested',
          metadata: {
            offerId: offer.id,
            notes,
            counterSalary: dto.counterSalary,
          },
        });

        await this.outboxService.emitEvent(
          {
            tenantId: offer.tenantId,
            eventName: 'offer.negotiation_requested',
            aggregateType: 'offer',
            aggregateId: offer.id,
            payload: {
              offerId: offer.id,
              applicationId: offer.applicationId,
              candidateName: `${candidateFirstName} ${candidateLastName}`,
              notes,
              counterSalary: dto.counterSalary,
            },
          },
          tx
        );

        return { status: 'negotiation', requestedAt: now };
      }
    });
  }

  @Post(':token/sign')
  @ApiOperation({ summary: 'Candidate executes electronic signature or confirms signed scan' })
  async signOffer(
    @Param('token') token: string,
    @Body() body: unknown,
    @Req() req: Request
  ) {
    const dto = SignOfferSchema.parse(body);
    const record = await this.resolveOfferByToken(token);
    if (!record) {
      throw new NotFoundException('Offer not found or invalid link');
    }

    const { offer, candidateFirstName, candidateLastName, candidateEmail } = record;

    return await this.signaturesService.recordSignature(
      offer.tenantId,
      offer.id,
      {
        id: offer.candidateId,
        name: `${candidateFirstName} ${candidateLastName}`,
        email: candidateEmail,
      },
      dto,
      {
        ipAddress: req.ip || req.socket.remoteAddress,
        userAgent: req.headers['user-agent'],
      }
    );
  }

  @Get(':token/document')
  @ApiOperation({ summary: 'Candidate downloads offer document' })
  async downloadDocument(@Param('token') token: string, @Res() res: Response) {
    const record = await this.resolveOfferByToken(token);
    if (!record) {
      throw new NotFoundException('Offer not found');
    }

    const { offer } = record;

    // Fetch latest offer document attachment
    const [doc] = await withTenantContext(
      offer.tenantId,
      async (tx) => {
        return await tx
          .select({ attachmentId: offerDocuments.attachmentId })
          .from(offerDocuments)
          .where(eq(offerDocuments.offerId, offer.id))
          .orderBy(desc(offerDocuments.createdAt))
          .limit(1);
      }
    );

    if (!doc) {
      throw new NotFoundException('Offer document has not been generated yet');
    }

    const { downloadUrl } = await this.storageService.getPresignedDownloadUrl(
      offer.tenantId,
      doc.attachmentId
    );

    res.redirect(downloadUrl);
  }
}
