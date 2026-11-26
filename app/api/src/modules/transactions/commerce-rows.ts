import { NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { lockActiveAccounts } from '../auth/account-state';
import { publicProduct } from '../catalog/catalog-visibility';

export const cartProductFields = {
  id: true,
  name: true,
  imageUrl: true,
  price: true,
  stock: true,
  isActive: true,
  seller: { select: { isBanned: true, deletedAt: true, role: true } },
} satisfies Prisma.ProductSelect;

export type CartProduct = Prisma.ProductGetPayload<{
  select: typeof cartProductFields;
}>;

export function isPublicProduct(product: CartProduct) {
  return (
    product.isActive === publicProduct.isActive &&
    product.seller.role === publicProduct.seller.role &&
    product.seller.isBanned === publicProduct.seller.isBanned &&
    product.seller.deletedAt === publicProduct.seller.deletedAt
  );
}

function uuidList(ids: string[]) {
  return Prisma.join([...new Set(ids)].map((id) => Prisma.sql`${id}::uuid`));
}

export async function lockCart(tx: Prisma.TransactionClient, userId: string) {
  const [cart] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Cart" WHERE "userId" = ${userId}::uuid FOR UPDATE
  `;
  if (!cart) throw new NotFoundException('Cart not found');
  return cart.id;
}

export async function lockProducts(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  const preview = await tx.product.findMany({
    where: { id: { in: ids } },
    select: { sellerId: true },
  });
  // Seller identity is stable. Lock account state before inventory, as Module C does.
  const sellers = await lockActiveAccounts(
    tx,
    preview.map(({ sellerId }) => sellerId),
  );
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${uuidList(ids)}) ORDER BY id FOR UPDATE`;
  const products = await tx.product.findMany({
    where: {
      id: { in: ids },
      sellerId: {
        in: sellers
          .filter(({ role }) => role === Role.SELLER)
          .map(({ id }) => id),
      },
      ...publicProduct,
    },
    select: cartProductFields,
  });
  return { products, found: preview.length };
}

export async function lockWallets(
  tx: Prisma.TransactionClient,
  userIds: string[],
) {
  return tx.$queryRaw<
    { id: string; userId: string; balance: Prisma.Decimal }[]
  >`
    SELECT id, "userId", balance FROM "Wallet"
    WHERE "userId" IN (${uuidList(userIds)})
    ORDER BY id FOR UPDATE
  `;
}
