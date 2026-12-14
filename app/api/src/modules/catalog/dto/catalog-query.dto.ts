import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import { PaginationDto } from '../../../common/pagination';

const optional = ValidateIf((_dto, value: unknown) => value !== undefined);
const priceFilterFormat = /^\d+(?:\.\d+)?$/;
const productSort = ['createdAt', 'name', 'price', 'rating'] as const;
const sellerSort = [...productSort, 'updatedAt', 'stock'] as const;

class ProductListDto extends PaginationDto {
  @optional
  @IsString()
  @MaxLength(254)
  @Matches(/^[^\p{Cc}]*$/u)
  search?: string;

  // [VULN:E1] (T01) The UUID guard on the category filter is removed so an arbitrary
  // string reaches the concatenated SQL in ProductsService.list(). Phase 3 restores
  // `@IsUUID()` here. (Seller listings share this DTO; the public catalog is the target.)
  
  //@IsString()
 // @MaxLength(254)
  //@Matches(/^[^\p{Cc}]*$/u)
  @optional
  @IsUUID()
  categoryId?: string;

  @optional
  @IsIn(['true', 'false'])
  inStock?: 'true' | 'false';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}

export class ListProductsDto extends ProductListDto {
  @optional
  @IsUUID()
  sellerId?: string;

  @ApiPropertyOptional({ pattern: priceFilterFormat.source })
  @optional
  @Matches(priceFilterFormat)
  @MaxLength(32)
  minPrice?: string;

  @ApiPropertyOptional({ pattern: priceFilterFormat.source })
  @optional
  @Matches(priceFilterFormat)
  @MaxLength(32)
  maxPrice?: string;

  @optional
  @Matches(/^(?:[1-4](?:\.\d+)?|5(?:\.0+)?)$/)
  @MaxLength(32)
  minRating?: string;

  @ApiPropertyOptional({ enum: productSort, default: 'createdAt' })
  @IsIn(productSort)
  sortBy: (typeof productSort)[number] = 'createdAt';
}

export class ListSellerProductsDto extends ProductListDto {
  @optional
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';

  @ApiPropertyOptional({ enum: sellerSort, default: 'createdAt' })
  @IsIn(sellerSort)
  sortBy: (typeof sellerSort)[number] = 'createdAt';
}

export class ListReviewsDto extends PaginationDto {
  @optional
  @IsIn(['1', '2', '3', '4', '5'])
  rating?: string;

  @ApiPropertyOptional({ enum: ['createdAt', 'rating'], default: 'createdAt' })
  @IsIn(['createdAt', 'rating'])
  sortBy: 'createdAt' | 'rating' = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
