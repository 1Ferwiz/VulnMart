
import { PrismaClient, Role } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

interface SeedUser {
  username: string;
  email: string;
  role: Role;
}

const DEMO_PASSWORD = 'VulnMartDemo123!';

const seedUsers: readonly SeedUser[] = [
  {
    username: 'admin',
    email: 'admin@vulnmart.test',
    role: Role.ADMIN,
  },
  ...Array.from({ length: 3 }, (_, index) => ({
    username: `seller${index + 1}`,
    email: `seller${index + 1}@vulnmart.test`,
    role: Role.SELLER,
  })),
  ...Array.from({ length: 5 }, (_, index) => ({
    username: `customer${index + 1}`,
    email: `customer${index + 1}@vulnmart.test`,
    role: Role.CUSTOMER,
  })),
];

async function seedIdentity(): Promise<void> {
  const passwordHash = await argon2.hash(DEMO_PASSWORD, {
    type: argon2.argon2id,
  });

  for (const fixture of seedUsers) {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { username: fixture.username },
        update: {},
        create: {
          username: fixture.username,
          email: fixture.email,
          role: fixture.role,
          passwordHash,
        },
      });

      await tx.wallet.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          balance: '0.00',
        },
      });

      await tx.cart.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
        },
      });
    });

    console.log(`Seeded ${fixture.role}: ${fixture.username}`);
  }
}

async function main(): Promise<void> {
  console.log('Starting VulnMart identity seed...');

  await seedIdentity();

  console.log('Identity seed completed successfully.');
}

main()
  .catch((error: unknown) => {
    console.error('Identity seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
