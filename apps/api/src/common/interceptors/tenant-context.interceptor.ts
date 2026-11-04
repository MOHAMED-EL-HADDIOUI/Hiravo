import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { Request } from 'express';
import { runWithTenantContext, TenantContext } from '@hiravo/db';

@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();

    const tenantId =
      request.tenantId ||
      request.user?.tenant_id ||
      (request.headers['x-tenant-id'] as string);

    const tenantContext: TenantContext = {
      tenantId: tenantId || '',
      userId: request.user?.sub,
      role: request.user?.role,
      isSuperAdmin: request.user?.is_platform_super_admin === true,
    };

    return new Observable((subscriber) => {
      runWithTenantContext(tenantContext, async () => {
        next.handle().subscribe(subscriber);
      }).catch((err) => subscriber.error(err));
    });
  }
}
