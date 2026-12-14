import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Role } from '@prisma/client';

export class DeleteAccountDto {
  @IsString()
  @Length(1, 128)
  currentPassword!: string;
}

export class UpdateProfileDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-zA-Z0-9_]+$/)
  username?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @Length(1, 128)
  currentPassword?: string;

  // [VULN:E29] (T02) Privileged-field mass assignment. The profile DTO now accepts a
  // caller-supplied role, which ProfileService writes straight to the user row, letting
  // a CUSTOMER self-promote to SELLER/ADMIN via PATCH /me. This is a distinct root
  // cause from the R7/E31 authorization gaps. Phase 3 removes role from this DTO.
  // @ValidateIf((_dto, value: unknown) => value !== undefined)
  // @IsEnum(Role)
  // role?: Role;
}
