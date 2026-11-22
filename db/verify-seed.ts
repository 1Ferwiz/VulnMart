
import assert from 'node:assert/strict';
import { PrismaClient, Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'VulnMartDemo123!';

async function verifyIdentity(): Promise<void> {
  const users = await prisma.user.findMany({
    include: {
      wallet: true,
      cart: true,
    },
  });

  assert.equal(users.length, 9, 'Expected 9 users');

  const expectedRoles = {
    [Role.ADMIN]: 1,
    [Role.SELLER]: 3,
    [Role.CUSTOMER]: 5,
  };

  for (const [role, count] of Object.entries(expectedRoles)) {
    assert.equal(
      users.filter((user) => user.role === role).length,
      count,
      `Incorrect ${role} count`,
    );
  }

  for (const user of users) {
    assert.ok(user.wallet, `Missing wallet: ${user.username}`);
    assert.ok(user.cart, `Missing cart: ${user.username}`);

    assert.ok(
      user.passwordHash.startsWith('$argon2id$'),
      `Invalid hash format: ${user.username}`,
    );

    assert.equal(
      await argon2.verify(user.passwordHash, DEMO_PASSWORD),
      true,
      `Password verification failed: ${user.username}`,
    );
  }

  console.log('PASS: 9 users, roles, wallets, carts and Argon2id');
}

async function verifyCatalog(): Promise<void> {
  const categories = await prisma.category.findMany({
    include: {
      products: true,
    },
  });

  assert.equal(categories.length, 5, 'Expected 5 categories');

  for (const category of categories) {
    assert.equal(
      category.products.length,
      4,
      `Incorrect product count: ${category.name}`,
    );

    for (const product of category.products) {
      assert.ok(
        product.price.greaterThanOrEqualTo(0),
        `Negative price: ${product.name}`,
      );

      assert.ok(product.stock >= 0, `Negative stock: ${product.name}`);
    }
  }

  console.log('PASS: 5 categories and 20 valid products');
}

async function verifyReviewsAndCoupons(): Promise<void> {
  const reviews = await prisma.review.findMany();
  const coupons = await prisma.coupon.findMany();

  assert.equal(reviews.length, 15);
  assert.equal(coupons.length, 3);

  for (const review of reviews) {
    assert.ok(
      review.rating >= 1 && review.rating <= 5,
      `Invalid review rating: ${review.id}`,
    );
  }

  console.log('PASS: 15 reviews and 3 coupons');
}

async function verifyOrders(): Promise<void> {
  const orders = await prisma.order.findMany({
    include: {
      items: true,
    },
  });

  assert.equal(orders.length, 5, 'Expected 5 orders');

  let itemCount = 0;

  for (const order of orders) {
    assert.equal(order.items.length, 2);

    const calculatedSubtotal = order.items.reduce(
      (sum, item) => {
        const expectedLineTotal = item.unitPrice.mul(item.quantity);

        assert.ok(
          item.lineTotal.equals(expectedLineTotal),
          `Incorrect line total: ${item.id}`,
        );

        return sum.plus(item.lineTotal);
      },
      new Prisma.Decimal('0.00'),
    );

    assert.ok(
      order.subtotal.equals(calculatedSubtotal),
      `Incorrect subtotal: ${order.id}`,
    );

    assert.ok(
      order.total.equals(order.subtotal.minus(order.discountTotal)),
      `Incorrect order total: ${order.id}`,
    );

    itemCount += order.items.length;
  }

  assert.equal(itemCount, 10);

  console.log('PASS: 5 orders, 10 items and monetary integrity');
}

async function verifySettings(): Promise<void> {
  const settings = await prisma.siteSetting.findMany();

  const expectedKeys = [
    'marketplace.branding',
    'registration.policy',
    'commerce.currency',
    'maintenance.mode',
  ];

  assert.equal(settings.length, 4);

  for (const key of expectedKeys) {
    assert.ok(
      settings.some((setting) => setting.key === key),
      `Missing setting: ${key}`,
    );
  }

  console.log('PASS: 4 site settings');
}

async function main(): Promise<void> {
  console.log('Starting VulnMart seed verification...');

  await verifyIdentity();
  await verifyCatalog();
  await verifyReviewsAndCoupons();
  await verifyOrders();
  await verifySettings();

  console.log('ALL SEED VERIFICATION TESTS PASSED');
}

main()
  .catch((error: unknown) => {
    console.error('SEED VERIFICATION FAILED:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
