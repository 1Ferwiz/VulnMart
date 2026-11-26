import type { Prisma } from '@prisma/client';

export const activeAccount = { isBanned: false, deletedAt: null };

export async function lockActiveAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  // Use the user row as the lock before writing dependent credential or avatar rows.
  const [user] = await tx.$queryRaw<{ email: string; passwordHash: string }[]>`
    SELECT email, "passwordHash" FROM "User"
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
