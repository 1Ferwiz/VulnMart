import { OrderStatus } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { moneyFormat } from '../money';

export class CartQuantityDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity!: number;
}

export class WalletTransferDto {
  @IsString()
 @ Matches(moneyFormat)
  recipientUsername!: string;

  // [VULN:E43] (T03) The amount format now allows an optional leading '-', so a negative
  // transfer passes validation and reaches WalletService.transfer. Phase 3 restores
  // `@Matches(moneyFormat)` (non-negative only).
  @IsString()
  @Matches(/^-?(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
  amount!: string;
}

export class CheckoutDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^[A-Z0-9_-]{1,64}$/)
  couponCode?: string;
}

export class OrderStatusDto {
  @IsEnum(OrderStatus)
  status!: OrderStatus;
}
