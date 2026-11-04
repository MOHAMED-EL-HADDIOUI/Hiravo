import { Module } from '@nestjs/common';
import { PublicCareersService } from './public-careers.service.js';
import { PublicCareersController } from './public-careers.controller.js';
import { AuditModule } from '../audit/audit.module.js';
import { OutboxModule } from '../outbox/outbox.module.js';

@Module({
  imports: [AuditModule, OutboxModule],
  controllers: [PublicCareersController],
  providers: [PublicCareersService],
  exports: [PublicCareersService],
})
export class PublicCareersModule {}
