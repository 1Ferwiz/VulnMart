import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { paginate } from '../../common/pagination';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AdminAccessService } from '../admin/admin-access.service';
import { AdminAuditAction, AdminAuditEntity } from '../admin/admin-audit.types';
import { AuditService } from '../audit/audit.service';
import { CatalogAccessService } from './catalog-access';
import type { CatalogActor } from './catalog-access';
import { publicProduct } from './catalog-visibility';
import type { ListReviewsDto } from './dto/catalog-query.dto';
import type { ReviewDto } from './dto/catalog-write.dto';
import { ratingSummary } from './products.service';

const reviewFields = {
  id: true,
  productId: true,
  rating: true,
  body: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { id: true, username: true, deletedAt: true } },
} satisfies Prisma.ReviewSelect;

function reviewResponse({
  user,
  ...review
}: Prisma.ReviewGetPayload<{ select: typeof reviewFields }>) {
  return {
    ...review,
    author:
      user.deletedAt === null
        ? { id: user.id, username: user.username }
        : { id: null, username: 'Deleted account' },
  };
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CatalogAccessService,
    private readonly admin: AdminAccessService,
    private readonly audit: AuditService,
  ) {}

  list(productId: string, query: ListReviewsDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const product = await tx.product.findFirst({
          where: { id: productId, ...publicProduct },
          select: { id: true },
        });
        if (!product) throw new NotFoundException('Product not found');

        const groups = await tx.review.groupBy({
          by: ['rating'],
          where: { productId },
          _count: { _all: true },
        });
        const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        let count = 0;
        let sum = 0;
        for (const group of groups) {
          distribution[group.rating as keyof typeof distribution] =
            group._count._all;
          count += group._count._all;
          sum += group.rating * group._count._all;
        }

        const rating =
          query.rating === undefined
            ? undefined
            : (Number(query.rating) as keyof typeof distribution);
        const page = await paginate(
          query,
          rating === undefined ? count : distribution[rating],
          async (skip, take) => {
            const reviews = await tx.review.findMany({
              where: { productId, rating },
              skip,
              take,
              select: reviewFields,
              orderBy: [
                { [query.sortBy]: query.sortOrder },
                { id: query.sortOrder },
              ],
            });
            return reviews.map(reviewResponse);
          },
        );
        return {
          ...page,
          summary: {
            ...ratingSummary(count === 0 ? null : sum / count, count),
            distribution,
          },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async create(
    actor: CatalogActor,
    productId: string,
    { rating, body }: ReviewDto,
  ) {
    if (rating === undefined || body === undefined)
      throw new BadRequestException('rating and body are required');
    try {
      return await this.access.mutate(actor, Role.CUSTOMER, async (tx) => {
        await this.requireAvailableProduct(tx, productId);
        const review = await tx.review.create({
          data: { productId, userId: actor.id, rating, body },
          select: reviewFields,
        });
        return reviewResponse(review);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('You have already reviewed this product');
      }
      throw error;
    }
  }

  update(actor: CatalogActor, productId: string, { rating, body }: ReviewDto) {
    if (rating === undefined && body === undefined)
      throw new BadRequestException('Provide a review field to update');

    return this.access.mutate(actor, Role.CUSTOMER, async (tx) => {
      await this.requireAvailableProduct(tx, productId);
      const [review] = await tx.$queryRaw<
        { id: string; rating: number; body: string }[]
      >`
        SELECT id, rating, body FROM "Review"
        WHERE "productId" = ${productId}::uuid AND "userId" = ${actor.id}::uuid
        FOR UPDATE
      `;
      if (!review) throw new NotFoundException('Review not found');
      const changes =
        (rating !== undefined && rating !== review.rating) ||
        (body !== undefined && body !== review.body);
      const current = changes
        ? await tx.review.update({
            where: { id: review.id },
            data: { rating, body },
            select: reviewFields,
          })
        : await tx.review.findUniqueOrThrow({
            where: { id: review.id },
            select: reviewFields,
          });
      return reviewResponse(current);
    });
  }

  async removeOwned(actor: CatalogActor, productId: string) {
    await this.access.mutate(actor, Role.CUSTOMER, async (tx) => {
      const removed = await tx.review.deleteMany({
        where: { productId, userId: actor.id },
      });
      if (removed.count === 0) throw new NotFoundException('Review not found');
    });
  }

  async moderate(actor: CatalogActor, id: string) {
    try {
      await this.admin.mutate(actor, async (tx) => {
        const review = await tx.review.delete({
          where: { id },
          select: { id: true, productId: true, userId: true, rating: true },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            ipAddress: actor.ipAddress,
            entityType: AdminAuditEntity.Review,
            entityId: review.id,
            action: AdminAuditAction.ReviewDeleted,
            details: {
              productId: review.productId,
              authorId: review.userId,
              rating: review.rating,
            },
          },
          tx,
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Review not found');
      }
      throw error;
    }
  }

  private async requireAvailableProduct(
    tx: Prisma.TransactionClient,
    id: string,
  ) {
    const product = await tx.product.findUnique({
      where: { id },
      select: { sellerId: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    // Use the same seller-before-product lock order as seller mutations.
    const [seller] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User"
      WHERE id = ${product.sellerId}::uuid AND role = ${Role.SELLER}::"Role"
        AND NOT "isBanned" AND "deletedAt" IS NULL
      FOR SHARE
    `;
    if (!seller) throw new NotFoundException('Product not found');
    const [available] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product"
      WHERE id = ${id}::uuid AND "sellerId" = ${seller.id}::uuid AND "isActive"
      FOR SHARE
    `;
    if (!available) throw new NotFoundException('Product not found');
  }
}
