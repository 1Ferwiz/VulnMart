const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

const fixtureUsernames = ['customer1', 'customer2'];
const description = 'Development demo wallet grant';
const localDevelopmentUrl =
  /^postgresql:\/\/vulnmart:vulnmart_dev_only@127\.0\.0\.1:([1-9]\d{0,4})\/vulnmart$/;

function developmentDatabaseUrl() {
  if (
    process.env.VULNMART_FUND_DEMO_WALLETS !== '1' ||
    process.env.NODE_ENV === 'production'
  ) {
    throw new Error(
      'Demo funding requires explicit opt-in on a synthetic development database',
    );
  }

  const url = process.env.VULNMART_DEMO_DATABASE_URL;
  const match = url && localDevelopmentUrl.exec(url);
  if (!match || Number(match[1]) > 65535) {
    throw new Error(
      'VULNMART_DEMO_DATABASE_URL must identify the VulnMart development database at 127.0.0.1 with an explicit port',
    );
  }
  return url;
}

async function grantWallet(tx, username, amount) {
  const email = `${username}@vulnmart.test`;
  const [user] = await tx.$queryRaw`
    SELECT id FROM "User"
    WHERE username = ${username} AND email = ${email} AND role = 'CUSTOMER'
      AND "isBanned" = false AND "deletedAt" IS NULL
    FOR SHARE
  `;
  if (!user) return 'skipped (fixture is missing or inactive)';

  const [wallet] = await tx.$queryRaw`
    SELECT id, balance FROM "Wallet" WHERE "userId" = ${user.id}::uuid FOR UPDATE
  `;
  if (!wallet) return 'skipped (wallet is missing)';
  if (!wallet.balance.isZero()) return 'skipped (balance is nonzero)';

  const previousEntry = await tx.walletTransaction.findFirst({
    where: { walletId: wallet.id },
    select: { id: true },
  });
  if (previousEntry) return 'skipped (ledger already has activity)';

  await tx.wallet.update({
    where: { id: wallet.id },
    data: { balance: { increment: amount } },
  });
  await tx.walletTransaction.create({
    data: {
      walletId: wallet.id,
      type: 'CREDIT',
      amount,
      description,
      referenceId: randomUUID(),
    },
  });
  return `credited EGP ${amount.toFixed(2)}`;
}

async function main() {
  const datasourceUrl = developmentDatabaseUrl();
  const requireApi = createRequire(
    resolve(__dirname, '../app/api/package.json'),
  );
  const { PrismaClient, Prisma } = requireApi('@prisma/client');
  const prisma = new PrismaClient({ datasourceUrl });
  const amount = new Prisma.Decimal('1000.00');

  try {
    for (const username of fixtureUsernames) {
      const result = await prisma.$transaction(
        (tx) => grantWallet(tx, username, amount),
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      console.log(`${username}: ${result}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  if (typeof error.code === 'string' && /^P\d{4}$/.test(error.code)) {
    console.error(`Demo wallet funding failed (Prisma ${error.code})`);
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
});
