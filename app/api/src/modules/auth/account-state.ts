import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

export const activeAccount = { isBanned: false, deletedAt: null };

export function lockActiveAccounts(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  if (ids.length === 0) return Promise.resolve([]);
  const accounts = Prisma.join(
    [...new Set(ids)].map((id) => Prisma.sql`${id}::uuid`),
  );
  return tx.$queryRaw<{ id: string; username: string; role: Role }[]>`
    SELECT id, username, role FROM "User"
    WHERE id IN (${accounts}) AND NOT "isBanned" AND "deletedAt" IS NULL
    ORDER BY id FOR SHARE
  `;
}

export async function lockValidSession(
  tx: Prisma.TransactionClient,
  userId: string,
  sessionId: string,
) {
  const [session] = await tx.$queryRaw<{ expiresAt: Date }[]>`
    SELECT "expiresAt" FROM "Session"
    WHERE id = ${sessionId}::uuid AND "userId" = ${userId}::uuid
      AND "revokedAt" IS NULL
    FOR SHARE
  `;
  if (!session || session.expiresAt <= new Date()) {
    throw new UnauthorizedException('Invalid or expired session');
  }
}

export async function lockAdministratorChanges(tx: Prisma.TransactionClient) {
  // Acquire before locking account rows and checking the active-admin count.
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(6842561, 1)`;
}

export async function requireAnotherActiveAdministrator(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const remaining = await tx.user.count({
    where: { ...activeAccount, role: Role.ADMIN, id: { not: userId } },
  });
  if (remaining === 0) {
    throw new ConflictException(
      'The final active administrator must be retained',
    );
  }
}

export async function revokeUserSessions(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  await tx.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now },
  });
}

export async function lockActiveAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  // Use the user row as the lock before writing dependent credential or avatar rows.
  const [user] = await tx.$queryRaw<
    { email: string; passwordHash: string; role: Role }[]
  >`
    SELECT email, "passwordHash", role FROM "User"
    WHERE id = ${userId}::uuid AND "isBanned" = false AND "deletedAt" IS NULL
    FOR UPDATE
  `;
  return user;
}

export async function invalidateResetTokens(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  await tx.passwordResetToken.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: now },
  });
}
