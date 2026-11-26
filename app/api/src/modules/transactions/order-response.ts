import type { Prisma } from '@prisma/client';

import { currency } from './money';

export const orderSummaryFields = {
  id: true,
  status: true,
  subtotal: true,
  discountTotal: true,
  total: true,
  createdAt: true,
  updatedAt: true,
  paidAt: true,
} satisfies Prisma.OrderSelect;

export const orderDetailFields = {
  ...orderSummaryFields,
  items: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      productId: true,
      productName: true,
      quantity: true,
      unitPrice: true,
      lineTotal: true,
    },
  },
  couponRedemption: { select: { coupon: { select: { code: true } } } },
} satisfies Prisma.OrderSelect;

export function orderSummary({
  subtotal,
  discountTotal,
  total,
  ...order
}: Prisma.OrderGetPayload<{ select: typeof orderSummaryFields }>) {
  return {
    ...order,
    subtotal: subtotal.toFixed(2),
    discountTotal: discountTotal.toFixed(2),
    total: total.toFixed(2),
    currency,
  };
}

export function orderDetail({
  items,
  couponRedemption,
  ...order
}: Prisma.OrderGetPayload<{ select: typeof orderDetailFields }>) {
  return {
    ...orderSummary(order),
    items: items.map(({ unitPrice, lineTotal, ...item }) => ({
      ...item,
      unitPrice: unitPrice.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
    })),
    coupon: couponRedemption?.coupon ?? null,
  };
}
