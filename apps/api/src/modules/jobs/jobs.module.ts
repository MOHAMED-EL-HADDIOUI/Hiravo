import { Module } from '@nestjs/common';
import { JobsService } from './jobs.service.js';
import { JobsController } from './jobs.controller.js';
import { DepartmentsService } from './departments.service.js';
import { DepartmentsController } from './departments.controller.js';
import { LocationsService } from './locations.service.js';
import { LocationsController } from './locations.controller.js';
import { CustomFieldsService } from './custom-fields.service.js';
import { CustomFieldsController } from './custom-fields.controller.js';
import { AuditModule } from '../audit/audit.module.js';
import { OutboxModule } from '../outbox/outbox.module.js';

@Module({
  imports: [AuditModule, OutboxModule],
  controllers: [
    JobsController,
    DepartmentsController,
    LocationsController,
    CustomFieldsController,
  ],
  providers: [
    JobsService,
    DepartmentsService,
    LocationsService,
    CustomFieldsService,
  ],
  exports: [JobsService, DepartmentsService, LocationsService, CustomFieldsService],
})
export class JobsModule {}
