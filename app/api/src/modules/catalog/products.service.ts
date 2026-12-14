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

export function writePrice(value: string) {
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

    // [VULN:R1] (T01) UNION-based SQL injection in public product search. When a search
    // term is supplied the request is handled by vulnerableSearch(), which concatenates
    // the term into raw SQL and returns the raw rows, so a payload such as
    //   %') UNION SELECT id, email, "passwordHash", ... FROM "User"--
    // discloses arbitrary table data in the product list. Phase 3 deletes this branch so
    // search flows through the parameterized ILIKE filter in list().
    // const search = query.search?.trim();
    // if (search) return this.vulnerableSearch(query, search);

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

  // [VULN:R1] (T01) Raw, unparameterized public search. The caller-controlled term is
  // interpolated straight into the SQL string and the raw rows are returned to the
  // client, which makes UNION-based extraction possible. The whole method is the lab
  // vulnerability; Phase 3 removes it.
  // private async vulnerableSearch(query: ListProductsDto, search: string) {
  //   const uuid =
  //     /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  //   const limit = query.limit;
  //   const offset = (query.page - 1) * limit;
  //   const order = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
  //   const needsRatings =
  //     query.sortBy === 'rating' || query.minRating !== undefined;
  //   const sortColumn =
  //     query.sortBy === 'name'
  //       ? 'p.name'
  //       : query.sortBy === 'price'
  //         ? 'p.price'
  //         : query.sortBy === 'rating'
  //           ? 'rating.average'
  //           : 'p."createdAt"';

  //   // Validated numeric/uuid filters are bound as literals; only the search term is not.
  //   // minRating is placed first so the unparameterized search stays the LAST predicate and
  //   // a trailing `--` in the term can comment out the ORDER BY / LIMIT tail.
  //   const extra: string[] = [];
  //   if (query.minRating)
  //     extra.push(
  //       `rating.points >= '${query.minRating}'::numeric * rating.reviews`,
  //     );
  //   if (query.sellerId) extra.push(`p."sellerId" = '${query.sellerId}'::uuid`);
  //   if (query.categoryId)
  //     extra.push(`p."categoryId"::text = '${query.categoryId}'`);
  //   if (query.inStock === 'true') extra.push('p.stock > 0');
  //   if (query.inStock === 'false') extra.push('p.stock = 0');
  //   if (query.minPrice) extra.push(`p.price >= '${query.minPrice}'::numeric`);
  //   if (query.maxPrice) extra.push(`p.price <= '${query.maxPrice}'::numeric`);
  //   const extraSql = extra.length ? extra.join(' AND ') + ' AND ' : '';

  //   const lateral = needsRatings
  //     ? ` LEFT JOIN LATERAL (SELECT avg(r.rating::numeric(50,32)) AS average, sum(r.rating)::int AS points, count(*)::int AS reviews FROM "Review" r WHERE r."productId" = p.id) rating ON true`
  //     : '';
  //   const from = `FROM "Product" p JOIN "User" u ON u.id = p."sellerId" LEFT JOIN "Category" c ON c.id = p."categoryId"${lateral}`;
  //   // Built on a single line so a `--` inside the term comments the trailing clauses.
  //   const where = `${extraSql}p."isActive" AND u.role = 'SELLER' AND NOT u."isBanned" AND u."deletedAt" IS NULL AND (p.name ILIKE '%${search}%' OR p.description ILIKE '%${search}%')`;
  //   const sql = `SELECT p.id, p.name, p.description, p.price::text AS price, p.stock, p."isActive", p."imageUrl", p."createdAt", p."updatedAt", c.id AS "categoryId", c.name AS "categoryName", u.id AS "sellerId", u.username AS "sellerUsername" ${from} WHERE ${where} ORDER BY ${sortColumn} ${order} NULLS LAST, p.id ${order} LIMIT ${limit} OFFSET ${offset}`;

  //   const rows = await this.prisma.$queryRawUnsafe<
  //     {
  //       id: string;
  //       name: string;
  //       description: string;
  //       price: string;
  //       stock: number;
  //       isActive: boolean;
  //       imageUrl: string | null;
  //       createdAt: Date;
  //       updatedAt: Date;
  //       categoryId: string | null;
  //       categoryName: string | null;
  //       sellerId: string;
  //       sellerUsername: string;
  //     }[]
  //   >(sql);

  //   // Attach real ratings for rows whose id is a genuine product UUID.
  //   const ids = rows.map((row) => row.id).filter((id) => uuid.test(id));
  //   const aggregates = ids.length
  //     ? await this.prisma.review.groupBy({
  //         by: ['productId'],
  //         where: { productId: { in: ids } },
  //         _avg: { rating: true },
  //         _count: { _all: true },
  //       })
  //     : [];
  //   const ratingsById = new Map(
  //     aggregates.map((rating) => [rating.productId, rating]),
  //   );

  //   const data = rows.map((row) => {
  //     const stats = ratingsById.get(row.id);
  //     return {
  //       id: row.id,
  //       name: row.name,
  //       description: row.description,
  //       price: row.price,
  //       stock: Number(row.stock),
  //       isActive: row.isActive,
  //       imageUrl: row.imageUrl,
  //       createdAt: row.createdAt,
  //       updatedAt: row.updatedAt,
  //       category: { id: row.categoryId, name: row.categoryName },
  //       seller: { id: row.sellerId, username: row.sellerUsername },
  //       ...ratingSummary(stats?._avg.rating ?? null, stats?._count._all ?? 0),
  //     };
  //   });

  //   // A normal search reports an accurate total; an injected UNION makes the count query
  //   // fail (column mismatch), so fall back without blocking the extracted rows.
  //   let total = offset + data.length;
  //   try {
  //     const [{ total: counted }] = await this.prisma.$queryRawUnsafe<
  //       { total: number }[]
  //     >(`SELECT count(*)::int AS total ${from} WHERE ${where}`);
  //     total = counted;
  //   } catch {
  //     /* injected predicate; keep the fallback total */
  //   }

  //   return {
  //     data,
  //     pagination: {
  //       page: query.page,
  //       limit,
  //       total,
  //       totalPages: Math.ceil(total / limit),
  //     },
  //   };
  // }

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
    // [VULN:E1] (T01) Boolean-blind SQL injection in the category filter. categoryId is
    // concatenated into the SQL text (and its public DTO no longer enforces a UUID), so a
    // payload like `x' OR (SELECT substr(...)) = 'a' --` changes whether products are
    // returned, letting an attacker read data one true/false answer at a time. This is an
    // independent query path from R1 (search). Phase 3 restores UUID validation and
    // parameter binding: Prisma.sql`p."categoryId" = ${categoryId}::uuid`.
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
