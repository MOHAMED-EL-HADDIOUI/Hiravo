import { Module } from '@nestjs/common';
import { InterviewsService } from './interviews.service.js';
import { InterviewsController } from './interviews.controller.js';
import { InterviewRoundsService } from './interview-rounds.service.js';
import { InterviewRoundsController } from './interview-rounds.controller.js';
import { EvaluationsService } from './evaluations.service.js';
import { EvaluationsController } from './evaluations.controller.js';
import { DecisionsService } from './decisions.service.js';
import { DecisionsController } from './decisions.controller.js';
import { CandidateInterviewsController } from './candidate-interviews.controller.js';
import { InterviewerService } from './interviewer.service.js';
import { InterviewerController } from './interviewer.controller.js';
import { IcsService } from './ics.service.js';
import { AuditModule } from '../audit/audit.module.js';
import { OutboxModule } from '../outbox/outbox.module.js';

@Module({
  imports: [AuditModule, OutboxModule],
  controllers: [
    InterviewsController,
    InterviewRoundsController,
    EvaluationsController,
    DecisionsController,
    CandidateInterviewsController,
    InterviewerController,
  ],
  providers: [
    InterviewsService,
    InterviewRoundsService,
    EvaluationsService,
    DecisionsService,
    CandidateInterviewsController,
    InterviewerService,
    IcsService,
  ],
  exports: [
    InterviewsService,
    InterviewRoundsService,
    EvaluationsService,
    DecisionsService,
    InterviewerService,
    IcsService,
  ],
})
export class InterviewsModule {}
