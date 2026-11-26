import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { paginate } from '../../common/pagination';
import { CatalogAccessService } from './catalog-access';
import type { CatalogActor } from './catalog-access';
import { publicProduct } from './catalog-visibility';
import type {
  ListProductsDto,
  ListSellerProductsDto,
} from './dto/catalog-query.dto';
import type { ProductDto } from './dto/catalog-write.dto';

const productFields = {
  id: true,
  name: true,
  description: true,
  price: true,
  stock: true,
  isActive: true,
  imageUrl: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
  seller: { select: { id: true, username: true } },
} satisfies Prisma.ProductSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productFields }>;
const sortColumns = {
  createdAt: Prisma.sql`"createdAt"`,
  updatedAt: Prisma.sql`"updatedAt"`,
  name: Prisma.sql`name`,
  price: Prisma.sql`price`,
  stock: Prisma.sql`stock`,
  rating: Prisma.sql`average`,
};

export function ratingSummary(average: number | null, count: number) {
  return {
    averageRating:
      average === null
        ? null
        : new Prisma.Decimal(average).toDecimalPlaces(2).toNumber(),
    reviewCount: count,
  };
}

function productResponse(
  product: ProductRow,
  owned: boolean,
  average: number | null,
  count: number,
) {
  const { seller, price, ...fields } = product;
  return {
    ...fields,
    price: price.toFixed(2),
    ...(owned
      ? { sellerId: seller.id, categoryId: product.category.id }
      : { seller }),
    ...ratingSummary(average, count),
  };
}

function writePrice(value: string) {
  const price = new Prisma.Decimal(value);
  if (!price.gt(0))
    throw new BadRequestException('price must be greater than zero');
  return price;
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CatalogAccessService,
  ) {}

  listPublic(query: ListProductsDto) {
    const { minPrice, maxPrice, minRating, sellerId } = query;
    if (
      minPrice !== undefined &&
      maxPrice !== undefined &&
      new Prisma.Decimal(minPrice).gt(maxPrice)
    ) {
      throw new BadRequestException(
        'minPrice must be less than or equal to maxPrice',
      );
    }

    const filters = [
      Prisma.sql`p."isActive" AND u.role = ${Role.SELLER}::"Role" AND NOT u."isBanned" AND u."deletedAt" IS NULL`,
    ];
    if (sellerId !== undefined)
      filters.push(Prisma.sql`p."sellerId" = ${sellerId}::uuid`);
    if (minPrice !== undefined)
      filters.push(Prisma.sql`p.price >= ${minPrice}::numeric`);
    if (maxPrice !== undefined)
      filters.push(Prisma.sql`p.price <= ${maxPrice}::numeric`);
    return this.list(query, filters, false, minRating);
  }

  listOwned(sellerId: string, query: ListSellerProductsDto) {
    const filters = [Prisma.sql`p."sellerId" = ${sellerId}::uuid`];
    if (query.status !== undefined)
      filters.push(Prisma.sql`p."isActive" = ${query.status === 'ACTIVE'}`);
    return this.list(query, filters, true);
  }

  private list(
    query: ListProductsDto | ListSellerProductsDto,
    filters: Prisma.Sql[],
    owned: boolean,
    minimumRating?: string,
  ) {
    const { categoryId, inStock } = query;
    const search = query.search?.trim();
    if (categoryId !== undefined)
      filters.push(Prisma.sql`p."categoryId" = ${categoryId}::uuid`);
    if (inStock !== undefined)
      filters.push(
        inStock === 'true' ? Prisma.sql`p.stock > 0` : Prisma.sql`p.stock = 0`,
      );
    if (search) {
      const term = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
      filters.push(
        Prisma.sql`(p.name ILIKE ${term} OR p.description ILIKE ${term})`,
      );
    }

    const order =
      query.sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const column = sortColumns[query.sortBy];
    const needsRatings =
      query.sortBy === 'rating' || minimumRating !== undefined;
    const ratings = needsRatings
      ? Prisma.sql`
      LEFT JOIN LATERAL (
        SELECT avg(r.rating::numeric(50, 32)) AS average,
               sum(r.rating) AS points, count(*) AS reviews
        FROM "Review" r WHERE r."productId" = p.id
      ) rating ON true
    `
      : Prisma.empty;
    if (minimumRating !== undefined) {
      // Compare the fraction exactly. The displayed average is rounded separately.
      filters.push(
        Prisma.sql`rating.points >= ${minimumRating}::numeric * rating.reviews`,
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        // Count and order the entire filtered set in PostgreSQL, then project only the requested IDs.
        const offset = BigInt(query.page - 1) * BigInt(query.limit);
        const [{ total, ids }] = await tx.$queryRaw<
          { total: number; ids: string[] }[]
        >`
        WITH matching AS (
          SELECT p.id, p.name, p.price, p.stock, p."createdAt", p."updatedAt"
            ${needsRatings ? Prisma.sql`, rating.average` : Prisma.empty}
          FROM "Product" p JOIN "User" u ON u.id = p."sellerId"
          ${ratings}
          WHERE ${Prisma.join(filters, ' AND ')}
        )
        SELECT (SELECT count(*)::int FROM matching) AS total,
          ARRAY(SELECT id FROM matching ORDER BY ${column} ${order} NULLS LAST, id ${order}
                OFFSET ${offset}::bigint LIMIT ${query.limit}) AS ids
      `;
        return paginate(query, total, async () => {
          const products = await tx.product.findMany({
            where: { id: { in: ids } },
            select: productFields,
          });
          const aggregates = await tx.review.groupBy({
            by: ['productId'],
            where: { productId: { in: ids } },
            _avg: { rating: true },
            _count: { _all: true },
          });
          const productsById = new Map(
            products.map((product) => [product.id, product]),
          );
          const ratingsById = new Map(
            aggregates.map((rating) => [rating.productId, rating]),
          );
          return ids.map((id) => {
            const stats = ratingsById.get(id);
            return productResponse(
              productsById.get(id)!,
              owned,
              stats?._avg.rating ?? null,
              stats?._count._all ?? 0,
            );
          });
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  getPublic(id: string) {
    return this.get({ id, ...publicProduct }, false);
  }

  getOwned(sellerId: string, id: string) {
    return this.get({ id, sellerId }, true);
  }

  private get(where: Prisma.ProductWhereInput, owned: boolean) {
    return this.prisma.$transaction(
      async (tx) => {
        const product = await tx.product.findFirst({
          where,
          select: productFields,
        });
        if (!product) throw new NotFoundException('Product not found');
        return this.withRatings(tx, product, owned);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  create(
    actor: CatalogActor,
    {
      name,
      description,
      price,
      stock,
      categoryId,
      imageUrl,
      isActive,
    }: ProductDto,
  ) {
    if (
      name === undefined ||
      description === undefined ||
      price === undefined ||
      categoryId === undefined
    ) {
      throw new BadRequestException(
        'name, description, price and categoryId are required',
      );
    }
    const amount = writePrice(price);
    return this.access.mutate(actor, Role.SELLER, async (tx) => {
      await this.requireCategory(tx, categoryId);
      const product = await tx.product.create({
        data: {
          name,
          description,
          price: amount,
          stock,
          categoryId,
          sellerId: actor.id,
          imageUrl,
          isActive,
        },
        select: productFields,
      });
      return productResponse(product, true, null, 0);
    });
  }

  update(actor: CatalogActor, id: string, dto: ProductDto) {
    const { name, description, price, stock, categoryId, imageUrl, isActive } =
      dto;
    const data = {
      name,
      description,
      price: price === undefined ? undefined : writePrice(price),
      stock,
      categoryId,
      imageUrl,
      isActive,
    };
    if (Object.values(data).every((value) => value === undefined)) {
      throw new BadRequestException('Provide a product field to update');
    }
    return this.access.mutate(actor, Role.SELLER, async (tx) => {
      const product = await this.lockOwned(tx, actor.id, id);
      if (categoryId !== undefined) await this.requireCategory(tx, categoryId);
      const updated = await tx.product.update({
        where: { id: product.id },
        data,
        select: productFields,
      });
      return this.withRatings(tx, updated, true);
    });
  }

  async remove(actor: CatalogActor, id: string) {
    await this.access.mutate(actor, Role.SELLER, async (tx) => {
      const product = await this.lockOwned(tx, actor.id, id);
      if (product.isActive)
        await tx.product.update({
          where: { id: product.id },
          data: { isActive: false },
        });
    });
  }

  private async lockOwned(
    tx: Prisma.TransactionClient,
    sellerId: string,
    id: string,
  ) {
    const [product] = await tx.$queryRaw<{ id: string; isActive: boolean }[]>`
      SELECT id, "isActive" FROM "Product"
      WHERE id = ${id}::uuid AND "sellerId" = ${sellerId}::uuid FOR UPDATE
    `;
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  private async requireCategory(tx: Prisma.TransactionClient, id: string) {
    const [category] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Category" WHERE id = ${id}::uuid FOR KEY SHARE
    `;
    if (!category) throw new NotFoundException('Category not found');
  }

  private async withRatings(
    tx: Prisma.TransactionClient,
    product: ProductRow,
    owned: boolean,
  ) {
    const { _avg, _count } = await tx.review.aggregate({
      where: { productId: product.id },
      _avg: { rating: true },
      _count: { _all: true },
    });
    return productResponse(product, owned, _avg.rating, _count._all);
  }
}
