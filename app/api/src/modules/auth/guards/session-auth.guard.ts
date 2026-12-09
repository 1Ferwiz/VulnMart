
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

import { sessionCookie } from '../auth-http';
import { SessionService } from '../services/session.service';

export interface AuthenticatedRequest extends Request {
  auth?: {
    sessionId: string;
    user: {
      id: string;
      email: string;
      username: string;
      role: string;
      avatarUrl?: string | null;
      // [VULN:R8] (T11) Sensitive fields carried on the authenticated request and
      // leaked by GET /me. Phase 3 removes these from the session projection.
    //  passwordHash?: string;
      isBanned?: boolean;
      deletedAt?: Date | null;
      createdAt?: Date;
      updatedAt?: Date;
    };
  };
}

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly sessionService: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    const token = request.cookies?.[sessionCookie];

    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Authentication required');
    }

    const session = await this.sessionService.validateSession(token);

    if (!session) {
      throw new UnauthorizedException('Invalid or expired session');
    }

    request.auth = session;

    return true;
  }
}
