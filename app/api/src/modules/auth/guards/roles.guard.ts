import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { activeAccount } from '../account-state';
import { Roles } from '../decorators/roles.decorator';
import type { AuthenticatedRequest } from './session-auth.guard';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles) return true;

    const { auth } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!auth) throw new UnauthorizedException('Authentication required');
    // Check the role and the session together in one database statement.
    const account = await this.prisma.user.findFirst({
      where: {
        id: auth.user.id,
        ...activeAccount,
        sessions: {
          some: {
            id: auth.sessionId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
        },
      },
      select: { role: true },
    });
    if (!account) throw new UnauthorizedException('Invalid or expired session');
    if (!roles.includes(account.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
