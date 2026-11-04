import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthenticatedUserPayload {
  sub: string;
  email: string;
  tenant_id?: string;
  role?: string;
  permissions?: string[];
  is_platform_super_admin?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUserPayload;
      tenantId?: string;
    }
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const token = authHeader.substring(7);
    const secret = process.env.JWT_SECRET || 'super-secret-hiravo-development-jwt-token-key-min-32-chars-long';

    try {
      const decoded = jwt.verify(token, secret) as AuthenticatedUserPayload;
      request.user = decoded;
      if (decoded.tenant_id) {
        request.tenantId = decoded.tenant_id;
      }
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired bearer token');
    }
  }
}
