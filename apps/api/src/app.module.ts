import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { HealthModule } from './modules/health/health.module.js';
import { IamModule } from './modules/iam/iam.module.js';
import { TenantsModule } from './modules/tenants/tenants.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { OutboxModule } from './modules/outbox/outbox.module.js';
import { Rfc9457ExceptionFilter } from './common/filters/rfc9457-exception.filter.js';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor.js';

@Module({
  imports: [HealthModule, IamModule, TenantsModule, AuditModule, OutboxModule],
  providers: [
    {
      provide: APP_FILTER,
      useClass: Rfc9457ExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantContextInterceptor,
    },
  ],
})
export class AppModule {}
