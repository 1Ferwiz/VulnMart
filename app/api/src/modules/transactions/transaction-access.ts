import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Role } from '@prisma/client';

import { lockActiveAccounts, lockValidSession } from '../auth/account-state';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import type { PrismaService } from '../../infrastructure/database/prisma.service';

export function transactionActor(request: AuthenticatedRequest) {
  const { user, sessionId } = request.auth!;
  return { id: user.id, sessionId, ipAddress: request.ip ?? null };
}

export type TransactionActor = ReturnType<typeof transactionActor>;

export async function lockTransactionActor(
  tx: Prisma.TransactionClient,
  actor: TransactionActor,
  role?: Role,
  otherAccountId?: string,
) {
  const accounts = await lockActiveAccounts(
    tx,
    otherAccountId ? [actor.id, otherAccountId] : [actor.id],
  );
  const account = accounts.find(({ id }) => id === actor.id);
  if (!account) throw new UnauthorizedException('Account unavailable');
  await lockValidSession(tx, actor.id, actor.sessionId);
  if (role !== undefined && account.role !== role) {
    throw new ForbiddenException('Insufficient permissions');
  }
  return accounts;
}

export async function commerceTransaction<T>(
  prisma: PrismaService,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  // PostgreSQL aborts the entire transaction on a serialization failure or deadlock.
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(write, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' ||
          (error.code === 'P2010' &&
            ['40001', '40P01'].includes(String(error.meta?.code))));
      if (!retryable) throw error;
      if (attempt === 2)
        throw new ConflictException(
          'Concurrent transaction; retry the request',
        );
    }
  }
}
