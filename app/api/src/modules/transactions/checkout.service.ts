import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Role, WalletTransactionType } from '@prisma/client';
import type { CouponDiscountType, Prisma } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { lockCart, lockProducts, lockWallets } from './commerce-rows';
import { checkMoney, couponDiscount, emptyQuote, quoteAmount } from './money';
import { orderDetail, orderDetailFields } from './order-response';
import {
  commerceTransaction,
  lockTransactionActor,
} from './transaction-access';
import type { TransactionActor } from './transaction-access';

@Injectable()
export class CheckoutService {
  constructor(private readonly prisma: PrismaService) {}

  checkout(actor: TransactionActor, couponCode?: string) {
    return commerceTransaction(this.prisma, async (tx) => {
      await lockTransactionActor(tx, actor, Role.CUSTOMER);
      const cartId = await lockCart(tx, actor.id);
      const cartItems = await tx.cartItem.findMany({
        where: { cartId },
        select: { productId: true, quantity: true },
      });
      if (!cartItems.length) throw new ConflictException('Cart is empty');

      const { products } = await lockProducts(
        tx,
        cartItems.map(({ productId }) => productId),
      );
      const byId = new Map(products.map((product) => [product.id, product]));
      let subtotal = emptyQuote();
      const items = cartItems.map(({ productId, quantity }) => {
        const product = byId.get(productId);
        if (!product)
          throw new ConflictException('A cart product is unavailable');
        if (product.stock < quantity)
          throw new ConflictException('Insufficient stock');
        const lineTotal = quoteAmount(product.price, quantity);
        subtotal = subtotal.plus(lineTotal);
        return {
          productId,
          productName: product.name,
          quantity,
          unitPrice: product.price,
          lineTotal,
        };
      });
      checkMoney(subtotal, 'Checkout subtotal exceeds the order limit');

      const coupon =
        couponCode === undefined ? null : await this.lockCoupon(tx, couponCode);
      const discountTotal = coupon
        ? couponDiscount(subtotal, coupon.discountType, coupon.discountValue)
        : emptyQuote();
      const total = subtotal.minus(discountTotal);

      const [wallet] = await lockWallets(tx, [actor.id]);
      if (!wallet) throw new NotFoundException('Wallet not found');
      if (wallet.balance.lt(total))
        throw new ConflictException('Insufficient wallet balance');

      const { id } = await tx.order.create({
        data: {
          userId: actor.id,
          status: OrderStatus.PAID,
          paidAt: new Date(),
          subtotal,
          discountTotal,
          total,
          items: { createMany: { data: items } },
        },
        select: { id: true },
      });

      if (total.gt(0)) {
        await tx.wallet.update({
          where: { id: wallet.id },
          data: { balance: wallet.balance.minus(total) },
        });
        await tx.walletTransaction.create({
          data: {
            walletId: wallet.id,
            amount: total,
            type: WalletTransactionType.DEBIT,
            description: 'Order payment',
            referenceId: id,
          },
        });
      }
      for (const { productId, quantity } of items) {
        await tx.product.update({
          where: { id: productId },
          data: { stock: { decrement: quantity } },
        });
      }
      if (coupon) {
        await tx.coupon.update({
          where: { id: coupon.id },
          data: { usedCount: { increment: 1 } },
        });
        await tx.couponRedemption.create({
          data: { orderId: id, couponId: coupon.id, userId: actor.id },
        });
      }
      await tx.cartItem.deleteMany({ where: { cartId } });
      return orderDetail(
        await tx.order.findUniqueOrThrow({
          where: { id },
          select: orderDetailFields,
        }),
      );
    });
  }

  private async lockCoupon(tx: Prisma.TransactionClient, code: string) {
    // [VULN:E42] (T03) Race condition on single-use coupon redemption. The coupon row is
    // read WITHOUT `FOR UPDATE`, so under the ReadCommitted checkout transaction two
    // concurrent requests both observe `usedCount < maxUses`, both pass the check below,
    // and both create an order and redeem the coupon — a single-use coupon is consumed
    // more than once. Phase 3 restores `... WHERE code = ${code} FOR UPDATE` so the row
    // lock serializes concurrent redemptions.
    const [coupon] = await tx.$queryRaw<
      {
        id: string;
        isActive: boolean;
        expiresAt: Date | null;
        maxUses: number | null;
        usedCount: number;
        discountType: CouponDiscountType;
        discountValue: Prisma.Decimal;
      }[]
    >`
      SELECT id, "isActive", "expiresAt", "maxUses", "usedCount", "discountType", 
      "discountValue"
      FROM "Coupon" WHERE code = ${code}
      FOR UPDATE
      `;
    if (
      !coupon ||
      !coupon.isActive ||
      (coupon.expiresAt !== null && coupon.expiresAt <= new Date()) ||
      coupon.usedCount >= (coupon.maxUses ?? 2147483647)
    ) {
      throw new ConflictException('Coupon is unavailable');
    }
    return coupon;
  }
}
