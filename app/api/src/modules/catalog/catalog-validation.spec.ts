import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { ListProductsDto } from './dto/catalog-query.dto';
import { ProductDto, ReviewDto } from './dto/catalog-write.dto';
import { ratingSummary } from './products.service';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: false },
});

describe('Catalog input and rating contracts', () => {
  it('preserves an explicit false stock filter and parses decimal pagination', async () => {
    await expect(
      pipe.transform(
        { inStock: 'false', page: '2', minRating: '4.125' },
        { type: 'query', metatype: ListProductsDto },
      ),
    ).resolves.toMatchObject({
      inStock: 'false',
      page: 2,
      limit: 20,
      minRating: '4.125',
      sortBy: 'createdAt',
    });
  });

  it('preserves explicit image clearing and rejects ownership fields', async () => {
    await expect(
      pipe.transform(
        { imageUrl: null, isActive: false },
        { type: 'body', metatype: ProductDto },
      ),
    ).resolves.toMatchObject({ imageUrl: null, isActive: false });
    await expect(
      pipe.transform(
        { sellerId: 'client-provided' },
        { type: 'body', metatype: ProductDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('distinguishes omitted review fields, nulls, and formatted plain text', async () => {
    await expect(
      pipe.transform(
        { body: '  First line\nSecond line  ' },
        { type: 'body', metatype: ReviewDto },
      ),
    ).resolves.toMatchObject({ body: 'First line\nSecond line' });
    await expect(
      pipe.transform({ rating: null }, { type: 'body', metatype: ReviewDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rounds decimal averages for display and preserves an unrated summary', () => {
    expect(ratingSummary(4.005, 200)).toEqual({
      averageRating: 4.01,
      reviewCount: 200,
    });
    expect(ratingSummary(null, 0)).toEqual({
      averageRating: null,
      reviewCount: 0,
    });
  });
});
