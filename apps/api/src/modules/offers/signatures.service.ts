import { Injectable, BadRequestException, Inject } from '@nestjs/common';
import { withTenantContext, offerSignatures, offers, candidateActivity } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { SignOfferDto } from '@hiravo/contracts';
import { OutboxService } from '../outbox/outbox.service.js';

export interface SignatureProvider {
  createSignatureRequest(tenantId: string, offerId: string, candidate: { name: string; email: string }, documentUrl: string): Promise<{ requestId: string; signingUrl?: string }>;
  retrieveSignatureStatus(tenantId: string, requestId: string): Promise<{ status: string; signedAt?: Date }>;
  cancelSignatureRequest(tenantId: string, requestId: string): Promise<void>;
  validateWebhook(payload: any, signatureHeader: string): Promise<boolean>;
}

@Injectable()
export class SignaturesService {
  constructor(
    @Inject(OutboxService)
    private readonly outboxService: OutboxService
  ) {}

  /**
   * Records candidate signature execution (built-in functional electronic signature workflow or uploaded scan).
   */
  async recordSignature(
    tenantId: string,
    offerId: string,
    candidate: { id: string; name: string; email: string },
    dto: SignOfferDto,
    meta?: { ipAddress?: string; userAgent?: string }
  ) {
    if (!dto.declarationAccepted) {
      throw new BadRequestException('Candidate must accept the legal signature declaration');
    }

    return await withTenantContext(tenantId, async (tx) => {
      const [offer] = await tx
        .select()
        .from(offers)
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)))
        .limit(1);

      if (!offer) {
        throw new BadRequestException('Offer not found');
      }

      const signatureId = crypto.randomUUID();
      const now = new Date();

      // 1. Create offer_signatures record
      const [signature] = await tx
        .insert(offerSignatures)
        .values({
          id: signatureId,
          tenantId,
          offerId,
          signatoryName: dto.signatoryName,
          signatoryEmail: candidate.email,
          signatoryRole: 'candidate',
          signatureType: dto.signatureType,
          status: 'completed',
          signedDocumentAttachmentId: dto.signedDocumentAttachmentId || null,
          ipAddress: dto.ipAddress || meta?.ipAddress || null,
          userAgent: meta?.userAgent || null,
          signedAt: now,
        })
        .returning();

      // 2. Update offer status to 'accepted' and store signed document attachment
      await tx
        .update(offers)
        .set({
          status: 'accepted',
          acceptedAt: now,
          signedDocumentAttachmentId: dto.signedDocumentAttachmentId || offer.signedDocumentAttachmentId,
          version: offer.version + 1,
          updatedAt: now,
        })
        .where(and(eq(offers.id, offerId), eq(offers.tenantId, tenantId)));

      // 3. Record candidate activity timeline
      await tx.insert(candidateActivity).values({
        id: crypto.randomUUID(),
        tenantId,
        candidateId: candidate.id,
        applicationId: offer.applicationId,
        actorType: 'candidate',
        action: 'offer_signed',
        metadata: {
          offerId,
          signatureType: dto.signatureType,
          signatoryName: dto.signatoryName,
          signedAt: now.toISOString(),
        },
      });

      // 4. Outbox event
      await this.outboxService.emitEvent(
        {
          tenantId,
          eventName: 'offer.signed',
          aggregateType: 'offer',
          aggregateId: offerId,
          payload: {
            offerId,
            applicationId: offer.applicationId,
            candidateId: candidate.id,
            signatoryName: dto.signatoryName,
            signatureType: dto.signatureType,
          },
        },
        tx
      );

      return signature;
    });
  }
}
