import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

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
}
