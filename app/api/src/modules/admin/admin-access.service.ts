import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import {
  lockActiveAccount,
  lockAdministratorChanges,
  lockValidSession,
} from '../auth/account-state';

export interface AdminActor {
  id: string;
  sessionId: string;
  ipAddress: string | null;
}

@Injectable()
export class AdminAccessService {
  constructor(private readonly prisma: PrismaService) {}

  mutate<T>(
    actor: AdminActor,
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockAdministratorChanges(tx);
        const account = await lockActiveAccount(tx, actor.id);
        if (!account) throw new UnauthorizedException('Account unavailable');

        // Hold the session row against revocation while committing the mutation.
        await lockValidSession(tx, actor.id, actor.sessionId);
        if (account.role !== Role.ADMIN) {
          throw new ForbiddenException('Insufficient permissions');
        }

        return operation(tx);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
