import { CouponDiscountType, Prisma } from '@prisma/client';

import {
  checkMoney,
  couponDiscount,
  positiveMoney,
  quoteAmount,
} from './money';
import { invoiceCell } from './orders.service';

const decimal = (value: string) => new Prisma.Decimal(value);

describe('transaction money and invoice contracts', () => {
  it('rounds percentage discount half-up and caps fixed discounts at the subtotal', () => {
    expect(
      couponDiscount(
        decimal('0.05'),
        CouponDiscountType.PERCENTAGE,
        decimal('10'),
      ).toFixed(2),
    ).toBe('0.01');
    expect(
      couponDiscount(
        decimal('3.10'),
        CouponDiscountType.FIXED_AMOUNT,
        decimal('100'),
      ).toFixed(2),
    ).toBe('3.10');
    expect(() =>
      couponDiscount(
        decimal('50'),
        CouponDiscountType.PERCENTAGE,
        decimal('101'),
      ),
    ).toThrow('Coupon is unavailable');
  });

  it('preserves large cart quotes and rejects values beyond checkout storage precision', () => {
    const exact = quoteAmount(decimal('9999999999.99'), 2147483647);
    expect(exact.toFixed(2)).toBe('21474836469978525163.53');
    expect(() => checkMoney(exact, 'Limit exceeded')).toThrow('Limit exceeded');
    expect(positiveMoney('0.01').toFixed(2)).toBe('0.01');
    expect(() => positiveMoney('0.00')).toThrow('greater than zero');
  });

  it('quotes CSV delimiters and neutralizes formula-like text', () => {
    expect(invoiceCell('Demo "item", edition')).toBe(
      '"Demo ""item"", edition"',
    );
    expect(invoiceCell('  =Demo text')).toBe('"\'  =Demo text"');
    expect(invoiceCell('20.00')).toBe('"20.00"');
  });
});
