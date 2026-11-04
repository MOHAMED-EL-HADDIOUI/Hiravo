import { Module } from '@nestjs/common';
import { OffersController } from './offers.controller.js';
import { ApprovalsController } from './approvals.controller.js';
import { CandidateOffersController } from './candidate-offers.controller.js';
import { OffersService } from './offers.service.js';
import { ApprovalsService } from './approvals.service.js';
import { DocumentService } from './document.service.js';
import { SignaturesService } from './signatures.service.js';
import { AuditModule } from '../audit/audit.module.js';
import { OutboxModule } from '../outbox/outbox.module.js';
import { StorageModule } from '../storage/storage.module.js';

@Module({
  imports: [AuditModule, OutboxModule, StorageModule],
  controllers: [OffersController, ApprovalsController, CandidateOffersController],
  providers: [OffersService, ApprovalsService, DocumentService, SignaturesService],
  exports: [OffersService, ApprovalsService, DocumentService, SignaturesService],
})
export class OffersModule {}
