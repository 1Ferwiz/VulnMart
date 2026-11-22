
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('Starting seed preservation test...');

  const user = await prisma.user.findUniqueOrThrow({
    where: { username: 'customer1' },
    include: { wallet: true },
  });

  assert.ok(user.wallet, 'Customer wallet missing');

  const product = await prisma.product.findUniqueOrThrow({
    where: {
      id: '70000000-0000-4000-8000-000000000001',
    },
  });

  const coupon = await prisma.coupon.findUniqueOrThrow({
    where: { code: 'WELCOME10' },
  });

  const setting = await prisma.siteSetting.findUniqueOrThrow({
    where: { key: 'maintenance.mode' },
  });

  const original = {
    balance: user.wallet.balance,
    stock: product.stock,
    usedCount: coupon.usedCount,
    settingValue: setting.value,
  };

  let modified = false;

  try {
    // Use changes that are distinguishable from existing values.
    const testBalance = user.wallet.balance.plus('125.50');
    const testStock = product.stock + 17;
    const testUsedCount = coupon.usedCount + 7;
    const testSetting = { enabled: true, preservationTest: true };

    await prisma.$transaction([
      prisma.wallet.update({
        where: { userId: user.id },
        data: { balance: testBalance },
      }),
      prisma.product.update({
        where: { id: product.id },
        data: { stock: testStock },
      }),
      prisma.coupon.update({
        where: { id: coupon.id },
        data: { usedCount: testUsedCount },
      }),
      prisma.siteSetting.update({
        where: { key: setting.key },
        data: { value: testSetting },
      }),
    ]);

    modified = true;

    console.log('Temporary test values applied.');
    console.log('Executing seed again...');

    execFileSync(
      'npx',
      [
        'ts-node',
        '--project',
        '/app/tsconfig.json',
        '/app/db/seed.ts',
      ],
      { stdio: 'inherit', cwd: '/app' },
    );

    const [walletAfter, productAfter, couponAfter, settingAfter] =
      await Promise.all([
        prisma.wallet.findUniqueOrThrow({
          where: { userId: user.id },
        }),
        prisma.product.findUniqueOrThrow({
          where: { id: product.id },
        }),
        prisma.coupon.findUniqueOrThrow({
          where: { id: coupon.id },
        }),
        prisma.siteSetting.findUniqueOrThrow({
          where: { key: setting.key },
        }),
      ]);

    assert.ok(walletAfter.balance.equals(testBalance));
    assert.equal(productAfter.stock, testStock);
    assert.equal(couponAfter.usedCount, testUsedCount);
    assert.deepEqual(settingAfter.value, testSetting);

    console.log('PASS: Seed preserved all four modified values.');
  } finally {
    if (modified) {
      await prisma.$transaction([
        prisma.wallet.update({
          where: { userId: user.id },
          data: { balance: original.balance },
        }),
        prisma.product.update({
          where: { id: product.id },
          data: { stock: original.stock },
        }),
        prisma.coupon.update({
          where: { id: coupon.id },
          data: { usedCount: original.usedCount },
        }),
        prisma.siteSetting.update({
          where: { key: setting.key },
          data: {
            value: original.settingValue as Prisma.InputJsonValue,
          },
        }),
      ]);

      console.log('Original values restored.');
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error('PRESERVATION TEST FAILED:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
