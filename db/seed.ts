import { PrismaClient, Role, CouponDiscountType } from '@prisma/client';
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



interface SeedCategory {
  name: string;
  description: string;
}

interface SeedProduct {
  name: string;
  category: string;
  seller: string;
  price: string;
  stock: number;
}

const seedCategories: readonly SeedCategory[] = [
  { name: 'Electronics', description: 'Devices and accessories' },
  { name: 'Home & Kitchen', description: 'Everyday home essentials' },
  { name: 'Fashion', description: 'Clothing and accessories' },
  { name: 'Books', description: 'Books and learning materials' },
  { name: 'Sports & Outdoors', description: 'Sports and outdoor equipment' },
];

const seedProducts: readonly SeedProduct[] = [
  { name: 'Wireless Mouse', category: 'Electronics', seller: 'seller1', price: '349.00', stock: 30 },
  { name: 'Mechanical Keyboard', category: 'Electronics', seller: 'seller1', price: '1499.00', stock: 15 },
  { name: 'USB-C Hub', category: 'Electronics', seller: 'seller2', price: '699.00', stock: 20 },
  { name: 'Bluetooth Speaker', category: 'Electronics', seller: 'seller3', price: '899.00', stock: 12 },

  { name: 'Coffee Maker', category: 'Home & Kitchen', seller: 'seller1', price: '2199.00', stock: 10 },
  { name: 'Desk Lamp', category: 'Home & Kitchen', seller: 'seller2', price: '499.00', stock: 25 },
  { name: 'Water Bottle', category: 'Home & Kitchen', seller: 'seller3', price: '199.00', stock: 50 },
  { name: 'Storage Organizer', category: 'Home & Kitchen', seller: 'seller1', price: '299.00', stock: 35 },

  { name: 'Cotton T-Shirt', category: 'Fashion', seller: 'seller2', price: '299.00', stock: 40 },
  { name: 'Denim Jacket', category: 'Fashion', seller: 'seller3', price: '1199.00', stock: 12 },
  { name: 'Canvas Backpack', category: 'Fashion', seller: 'seller1', price: '749.00', stock: 22 },
  { name: 'Baseball Cap', category: 'Fashion', seller: 'seller2', price: '249.00', stock: 30 },

  { name: 'Clean Code', category: 'Books', seller: 'seller3', price: '899.00', stock: 15 },
  { name: 'The Pragmatic Programmer', category: 'Books', seller: 'seller1', price: '949.00', stock: 12 },
  { name: 'Computer Networks', category: 'Books', seller: 'seller2', price: '1299.00', stock: 10 },
  { name: 'Introduction to Algorithms', category: 'Books', seller: 'seller3', price: '1599.00', stock: 8 },

  { name: 'Yoga Mat', category: 'Sports & Outdoors', seller: 'seller1', price: '399.00', stock: 28 },
  { name: 'Resistance Bands', category: 'Sports & Outdoors', seller: 'seller2', price: '249.00', stock: 35 },
  { name: 'Football', category: 'Sports & Outdoors', seller: 'seller3', price: '549.00', stock: 18 },
  { name: 'Camping Lantern', category: 'Sports & Outdoors', seller: 'seller2', price: '699.00', stock: 14 },
];

async function seedCatalog(): Promise<void> {
  console.log('Starting VulnMart catalog seed...');

  const categoryIds = new Map<string, string>();

  for (const fixture of seedCategories) {
    const category = await prisma.category.upsert({
      where: { name: fixture.name },
      update: {},
      create: {
        name: fixture.name,
        description: fixture.description,
      },
    });

    categoryIds.set(fixture.name, category.id);
  }

  const sellerIds = new Map<string, string>();

  for (const username of ['seller1', 'seller2', 'seller3']) {
    const seller = await prisma.user.findUniqueOrThrow({
      where: { username },
    });

    if (seller.role !== Role.SELLER) {
      throw new Error(`${username} is not a seller`);
    }

    sellerIds.set(username, seller.id);
  }

  for (const [index, fixture] of seedProducts.entries()) {
    const categoryId = categoryIds.get(fixture.category);
    const sellerId = sellerIds.get(fixture.seller);

    if (!categoryId || !sellerId) {
      throw new Error(`Invalid product fixture: ${fixture.name}`);
    }

    // Stable IDs let repeat runs identify the same synthetic products.
    const id = `70000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;

    await prisma.product.upsert({
      where: { id },
      update: {},
      create: {
        id,
        name: fixture.name,
        description: `Demo marketplace listing: ${fixture.name}`,
        price: fixture.price,
        stock: fixture.stock,
        categoryId,
        sellerId,
      },
    });
  }

  console.log(
    `Catalog seed completed: ${seedCategories.length} categories, ${seedProducts.length} products.`,
  );
}




// Step 17.4A: Reviews and coupons

async function seedReviewsAndCoupons(): Promise<void> {
  console.log('Starting reviews and coupons seed...');

  // Three synthetic coupons with different business rules.
  const coupons = [
    {
      code: 'WELCOME10',
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: '10.00',
      maxUses: 100,
    },
    {
      code: 'SAVE100',
      discountType: CouponDiscountType.FIXED_AMOUNT,
      discountValue: '100.00',
      maxUses: 50,
    },
    {
      code: 'VIP20',
      discountType: CouponDiscountType.PERCENTAGE,
      discountValue: '20.00',
      maxUses: 25,
    },
  ];

  for (const fixture of coupons) {
    await prisma.coupon.upsert({
      where: { code: fixture.code },
      update: {},
      create: fixture,
    });
  }

  // Create 15 reviews across existing customers and products.
  for (let index = 0; index < 15; index++) {
    const username = `customer${(index % 5) + 1}`;

    const user = await prisma.user.findUniqueOrThrow({
      where: { username },
    });

    const productId =
      `70000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;

    await prisma.review.upsert({
      where: {
        userId_productId: {
          userId: user.id,
          productId,
        },
      },
      update: {},
      create: {
        userId: user.id,
        productId,
        rating: (index % 5) + 1,
        body: `Demo review ${index + 1}: Product received and tested successfully.`,
      },
    });
  }

  console.log('Reviews and coupons seed completed: 15 reviews, 3 coupons.');
}


async function main(): Promise<void> {
  console.log('Starting VulnMart database seed...');

  await seedIdentity();
  await seedCatalog();
  await seedReviewsAndCoupons();

  console.log('VulnMart database seed completed successfully.');
}



main()
  .catch((error: unknown) => {
    console.error('Identity seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
