import { Role } from '@prisma/client';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import { PaginationDto } from '../../../common/pagination';

export const accountStatuses = ['ACTIVE', 'BANNED', 'DELETED'] as const;
const sortFields = ['createdAt', 'username', 'email'] as const;
const sortOrders = ['asc', 'desc'] as const;

export const plainText = /^[^<>\p{Cc}]+$/u;

export class ListUsersDto extends PaginationDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(254)
  @Matches(/^[^\p{Cc}]*$/u)
  search?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsEnum(Role)
  role?: Role;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsIn(accountStatuses)
  status?: (typeof accountStatuses)[number];

  @ApiPropertyOptional({ enum: sortFields, default: 'createdAt' })
  @IsIn(sortFields)
  sortBy: (typeof sortFields)[number] = 'createdAt';

  @ApiPropertyOptional({ enum: sortOrders, default: 'desc' })
  @IsIn(sortOrders)
  sortOrder: (typeof sortOrders)[number] = 'desc';
}

export class UpdateRoleDto {
  @IsEnum(Role)
  role!: Role;
}

export class UpdateBanDto {
  @IsBoolean()
  isBanned!: boolean;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 500)
  @Matches(plainText)
  reason?: string;
}
