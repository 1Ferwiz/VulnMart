import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import {
  cartProductFields,
  isPublicProduct,
  lockCart,
  lockProducts,
} from './commerce-rows';
import { emptyQuote, quoteAmount } from './money';
import {
  commerceTransaction,
  lockTransactionActor,
} from './transaction-access';
import type { TransactionActor } from './transaction-access';

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  get(userId: string) {
    return this.prisma.$transaction((tx) => this.cart(tx, userId), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  put(actor: TransactionActor, productId: string, quantity: number) {
    return commerceTransaction(this.prisma, async (tx) => {
      await lockTransactionActor(tx, actor, Role.CUSTOMER);
      const cartId = await lockCart(tx, actor.id);
      const {
        products: [product],
        found,
      } = await lockProducts(tx, [productId]);
      if (!found) throw new NotFoundException('Product not found');
      if (!product) throw new ConflictException('Product is unavailable');
      if (product.stock < quantity)
        throw new ConflictException('Insufficient stock');
      await tx.cartItem.upsert({
        where: { cartId_productId: { cartId, productId } },
        create: { cartId, productId, quantity },
        update: { quantity },
      });
      return this.cart(tx, actor.id);
    });
  }

  async remove(actor: TransactionActor, productId: string) {
    await commerceTransaction(this.prisma, async (tx) => {
      await lockTransactionActor(tx, actor, Role.CUSTOMER);
      const cartId = await lockCart(tx, actor.id);
      await tx.cartItem.deleteMany({ where: { cartId, productId } });
    });
  }

  private async cart(tx: Prisma.TransactionClient, userId: string) {
    const cart = await tx.cart.findUnique({
      where: { userId },
      select: {
        id: true,
        items: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { quantity: true, product: { select: cartProductFields } },
        },
      },
    });
    if (!cart) throw new NotFoundException('Cart not found');

    let subtotal = emptyQuote();
    const items = cart.items.map(({ product, quantity }) => {
      const lineSubtotal = quoteAmount(product.price, quantity);
      subtotal = subtotal.plus(lineSubtotal);
      return {
        productId: product.id,
        name: product.name,
        imageUrl: product.imageUrl,
        unitPrice: product.price.toFixed(2),
        quantity,
        stock: product.stock,
        available: isPublicProduct(product) && product.stock >= quantity,
        lineSubtotal: lineSubtotal.toFixed(2),
      };
    });
    return { id: cart.id, items, subtotal: subtotal.toFixed(2) };
  }
}
