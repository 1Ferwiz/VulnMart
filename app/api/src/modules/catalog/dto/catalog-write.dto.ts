import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const supplied = ValidateIf((_dto, value: unknown) => value !== undefined);
const suppliedString = ValidateIf(
  (_dto, value: unknown) => value !== undefined && value !== null,
);
const priceFormat = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
// Descriptions and reviews may contain tabs and newlines as plain text.
const textFormat = /^(?:[^\p{Cc}]|[\t\r\n])*$/u;
// Store only local image references. Dot segments, URL encoding and query strings are excluded.
const imageFormat =
  /^\/(?:assets|api\/v1\/files)\/(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/;

function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ProductDto {
  @supplied
  @Transform(trimText)
  @IsString()
  @Length(1, 150)
  @Matches(/^[^\p{Cc}]+$/u)
  name?: string;

  @supplied
  @Transform(trimText)
  @IsString()
  @Length(1, 5000)
  @Matches(textFormat)
  description?: string;

  @ApiPropertyOptional({
    pattern: priceFormat.source,
    description: 'Positive decimal price in EGP.',
  })
  @supplied
  @Matches(priceFormat)
  price?: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @supplied
  @IsInt()
  @Min(0)
  @Max(2147483647)
  stock?: number;

  @supplied
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    pattern: imageFormat.source,
  })
  @suppliedString
  @IsString()
  @MaxLength(2048)
  @Matches(imageFormat)
  imageUrl?: string | null;

  @supplied
  @IsBoolean()
  isActive?: boolean;
}

export class CategoryDto {
  @supplied
  @Transform(trimText)
  @IsString()
  @Length(1, 100)
  @Matches(/^[^\p{Cc}]+$/u)
  name?: string;

  @suppliedString
  @Transform(trimText)
  @IsString()
  @MaxLength(1000)
  @Matches(textFormat)
  description?: string | null;
}

export class ReviewDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 5 })
  @supplied
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @supplied
  @Transform(trimText)
  @IsString()
  @Length(1, 2000)
  @Matches(textFormat)
  body?: string;
}
