
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
//import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { SessionService } from '../services/session.service';

export interface AuthenticatedRequest extends Request {
  auth?: {
    sessionId: string;
    user: {
      id: string;
      email: string;
      username: string;
      role: string;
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

    const token = request.cookies?.vm_session;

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
