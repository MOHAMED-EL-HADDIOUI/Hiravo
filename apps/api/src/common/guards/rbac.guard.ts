import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { Permission, hasAllPermissions } from '@hiravo/permissions';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator.js';

@Injectable()
export class RbacGuard implements CanActivate {
  private readonly reflector: Reflector;

  constructor(@Optional() @Inject(Reflector) reflector?: Reflector) {
    this.reflector = reflector || new Reflector();
  }

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()]
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User authentication required for permission check');
    }

    if (user.is_platform_super_admin) {
      return true;
    }

    if (!user.role) {
      throw new ForbiddenException('User does not have an active tenant role assigned');
    }

    const hasAccess = hasAllPermissions(user.role, requiredPermissions);
    if (!hasAccess) {
      throw new ForbiddenException(
        `Permission denied: Requires [${requiredPermissions.join(', ')}]`
      );
    }

    return true;
  }
}
