import { BadRequestException, ConflictException } from '@nestjs/common';
import { CouponDiscountType, Prisma } from '@prisma/client';

export const currency = 'EGP';
export const moneyFormat = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const maxMoney = new Prisma.Decimal('9999999999.99');
// A cart quote can exceed the storage precision after a price or stock change.
const QuoteDecimal = Prisma.Decimal.clone({ precision: 40 });

export function quoteAmount(price: Prisma.Decimal, quantity: number) {
  return new QuoteDecimal(price).times(quantity);
}

export function emptyQuote() {
  return new QuoteDecimal(0);
}

export function checkMoney(value: Prisma.Decimal, message: string) {
  if (value.isNegative() || value.gt(maxMoney))
    throw new ConflictException(message);
}

export function positiveMoney(value: string) {
  const amount = new Prisma.Decimal(value);
  if (!amount.gt(0))
    throw new BadRequestException('Amount must be greater than zero');
  return amount;
}

export function couponDiscount(
  subtotal: Prisma.Decimal,
  discountType: CouponDiscountType,
  value: Prisma.Decimal,
) {
  if (
    !value.gt(0) ||
    (discountType === CouponDiscountType.PERCENTAGE && value.gt(100))
  ) {
    throw new ConflictException('Coupon is unavailable');
  }
  const discount =
    discountType === CouponDiscountType.PERCENTAGE
      ? subtotal
          .times(value)
          .div(100)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : value;
  return Prisma.Decimal.min(subtotal, discount);
}
