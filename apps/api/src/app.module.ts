import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { HealthModule } from './modules/health/health.module.js';
import { IamModule } from './modules/iam/iam.module.js';
import { TenantsModule } from './modules/tenants/tenants.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { OutboxModule } from './modules/outbox/outbox.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { CandidatesModule } from './modules/candidates/candidates.module.js';
import { PublicCareersModule } from './modules/public-careers/public-careers.module.js';
import { InterviewsModule } from './modules/interviews/interviews.module.js';
import { OffersModule } from './modules/offers/offers.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AIModule } from './modules/ai/ai.module.js';
import { IntegrationsModule } from './modules/integrations/integrations.module.js';
import { CommercialModule } from './modules/commercial/commercial.module.js';
import { Rfc9457ExceptionFilter } from './common/filters/rfc9457-exception.filter.js';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor.js';

@Module({
  imports: [
    HealthModule,
    IamModule,
    TenantsModule,
    AuditModule,
    OutboxModule,
    StorageModule,
    JobsModule,
    CandidatesModule,
    PublicCareersModule,
    InterviewsModule,
    OffersModule,
    OnboardingModule,
    AnalyticsModule,
    AIModule,
    IntegrationsModule,
    CommercialModule,
  ],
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
