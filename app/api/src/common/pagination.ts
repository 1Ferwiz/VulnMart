import { Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

function parsePositiveInteger({ value }: { value: unknown }): unknown {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? Number(value)
    : value;
}

export class PaginationDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    default: 1,
  })
  @Transform(parsePositiveInteger)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @Transform(parsePositiveInteger)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export async function paginate<T>(
  { page, limit }: PaginationDto,
  total: number,
  fetchPage: (skip: number, take: number) => Promise<T[]>,
) {
  const totalPages = Math.ceil(total / limit);
  const data =
    page <= totalPages ? await fetchPage((page - 1) * limit, limit) : [];
  return { data, pagination: { page, limit, total, totalPages } };
}
