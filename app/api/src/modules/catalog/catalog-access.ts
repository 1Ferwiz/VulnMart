import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Prisma, Role } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { lockValidSession } from '../auth/account-state';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';

export function catalogActor(request: AuthenticatedRequest) {
  const { user, sessionId } = request.auth!;
  return { id: user.id, sessionId, ipAddress: request.ip ?? null };
}

export type CatalogActor = ReturnType<typeof catalogActor>;

@Injectable()
export class CatalogAccessService {
  constructor(private readonly prisma: PrismaService) {}

  mutate<T>(
    actor: CatalogActor,
    role: Role,
    write: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Lock the account before the session and catalog rows, as in account mutations.
      const [account] = await tx.$queryRaw<{ role: Role }[]>`
        SELECT role FROM "User"
        WHERE id = ${actor.id}::uuid AND NOT "isBanned" AND "deletedAt" IS NULL
        FOR SHARE
      `;
      if (!account) throw new UnauthorizedException('Account unavailable');
      await lockValidSession(tx, actor.id, actor.sessionId);
      if (account.role !== role)
        throw new ForbiddenException('Insufficient permissions');
      return write(tx);
    });
  }
}
