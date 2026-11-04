import { Module } from '@nestjs/common';
import { CandidatesService } from './candidates.service.js';
import { CandidatesController } from './candidates.controller.js';
import { PipelineService } from './pipeline.service.js';
import { PipelineController } from './pipeline.controller.js';
import { BulkOperationsService } from './bulk.service.js';
import { BulkOperationsController } from './bulk.controller.js';
import { DuplicateDetectionService } from './duplicates.service.js';
import { DuplicatesController } from './duplicates.controller.js';
import { SearchService } from './search.service.js';
import { SearchController } from './search.controller.js';
import { ResumeParserService } from './resume-parser.service.js';
import { AuditModule } from '../audit/audit.module.js';
import { OutboxModule } from '../outbox/outbox.module.js';

@Module({
  imports: [AuditModule, OutboxModule],
  controllers: [
    CandidatesController,
    PipelineController,
    BulkOperationsController,
    DuplicatesController,
    SearchController,
  ],
  providers: [
    CandidatesService,
    PipelineService,
    BulkOperationsService,
    DuplicateDetectionService,
    SearchService,
    ResumeParserService,
  ],
  exports: [
    CandidatesService,
    PipelineService,
    BulkOperationsService,
    DuplicateDetectionService,
    SearchService,
    ResumeParserService,
  ],
})
export class CandidatesModule {}
