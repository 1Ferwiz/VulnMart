import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AdminAccessService } from '../admin/admin-access.service';
import { AdminAuditAction, AdminAuditEntity } from '../admin/admin-audit.types';
import { AuditService } from '../audit/audit.service';
import type { CatalogActor } from './catalog-access';
import { publicProduct } from './catalog-visibility';
import type { CategoryDto } from './dto/catalog-write.dto';

const categoryFields = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { products: { where: publicProduct } } },
} satisfies Prisma.CategorySelect;

function categoryResponse({
  _count,
  ...category
}: Prisma.CategoryGetPayload<{ select: typeof categoryFields }>) {
  return { ...category, productCount: _count.products };
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminAccessService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const categories = await this.prisma.category.findMany({
      select: categoryFields,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { data: categories.map(categoryResponse) };
  }

  async get(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: categoryFields,
    });
    if (!category) throw new NotFoundException('Category not found');
    return categoryResponse(category);
  }

  create(actor: CatalogActor, dto: CategoryDto) {
    const { name, description } = dto;
    if (name === undefined) throw new BadRequestException('name is required');
    return this.admin.mutate(actor, async (tx) => {
      await this.requireUniqueName(tx, name);
      const category = await tx.category.create({
        data: { name, description },
        select: categoryFields,
      });
      await this.record(
        tx,
        actor,
        category.id,
        AdminAuditAction.CategoryCreated,
        {
          name: category.name,
          description: category.description,
        },
      );
      return categoryResponse(category);
    });
  }

  update(actor: CatalogActor, id: string, { name, description }: CategoryDto) {
    if (name === undefined && description === undefined) {
      throw new BadRequestException('Provide a category field to update');
    }
    return this.admin.mutate(actor, async (tx) => {
      const current = await tx.category.findUnique({
        where: { id },
        select: categoryFields,
      });
      if (!current) throw new NotFoundException('Category not found');

      const previousValue = {
        name: current.name,
        description: current.description,
      };
      const newValue = {
        name: name ?? current.name,
        description:
          description === undefined ? current.description : description,
      };
      if (
        previousValue.name === newValue.name &&
        previousValue.description === newValue.description
      ) {
        return categoryResponse(current);
      }
      if (current.name !== newValue.name)
        await this.requireUniqueName(tx, newValue.name, id);
      const category = await tx.category.update({
        where: { id },
        data: newValue,
        select: categoryFields,
      });
      await this.record(
        tx,
        actor,
        category.id,
        AdminAuditAction.CategoryUpdated,
        { previousValue, newValue },
      );
      return categoryResponse(category);
    });
  }

  async remove(actor: CatalogActor, id: string) {
    try {
      await this.admin.mutate(actor, async (tx) => {
        // Product assignment takes a key-share lock on the same category.
        const [category] = await tx.$queryRaw<
          { name: string; description: string | null }[]
        >`
          SELECT name, description FROM "Category" WHERE id = ${id}::uuid FOR UPDATE
        `;
        if (!category) throw new NotFoundException('Category not found');
        if (
          await tx.product.findFirst({
            where: { categoryId: id },
            select: { id: true },
          })
        ) {
          throw new ConflictException('Category contains products');
        }
        const deleted = await tx.category.delete({
          where: { id },
          select: { id: true },
        });
        await this.record(
          tx,
          actor,
          deleted.id,
          AdminAuditAction.CategoryDeleted,
          category,
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException('Category contains products');
      }
      throw error;
    }
  }

  private async requireUniqueName(
    tx: Prisma.TransactionClient,
    name: string,
    id?: string,
  ) {
    // AdminAccessService serializes catalog category writes with one another.
    const [duplicate] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Category" WHERE lower(name) = lower(${name})
      ${id === undefined ? Prisma.empty : Prisma.sql`AND id <> ${id}::uuid`}
      LIMIT 1
    `;
    if (duplicate) throw new ConflictException('Category name already exists');
  }

  private record(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    entityId: string,
    action: AdminAuditAction,
    details: Prisma.InputJsonObject,
  ) {
    return this.audit.record(
      {
        actorId: actor.id,
        ipAddress: actor.ipAddress,
        entityType: AdminAuditEntity.Category,
        entityId,
        action,
        details,
      },
      tx,
    );
  }
}
