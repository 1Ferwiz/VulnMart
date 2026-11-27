import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SaxesParser } from 'saxes';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CatalogAccessService, CatalogActor } from '../catalog/catalog-access';
import { ProductDto } from '../catalog/dto/catalog-write.dto';
import { writePrice } from '../catalog/products.service';
import { invoiceCell } from '../transactions/orders.service';
import { containsMarkup } from './file-validation';

export const xmlLimit = 1024 * 1024;
const columns = [
  'name',
  'description',
  'price',
  'stock',
  'categoryId',
] as const;
type Column = (typeof columns)[number];
type Row = Record<Column, string>;

function invalidXml(): never {
  throw new BadRequestException(
    'Expected 1–100 products with the documented XML fields',
  );
}

export function readProducts(bytes: Buffer) {
  if (bytes.length > xmlLimit)
    throw new PayloadTooLargeException('XML exceeds the 1 MiB limit');
  const rows: Row[] = [];
  const stack: string[] = [];
  const parser = new SaxesParser({
    defaultXMLVersion: '1.0',
    forceXMLVersion: true,
  });
  let current: Partial<Row> = {};
  let value = '';
  parser.on('doctype', invalidXml);
  parser.on('processinginstruction', invalidXml);
  parser.on('error', invalidXml);
  parser.on('opentag', ({ name, attributes }) => {
    if (Object.keys(attributes).length) invalidXml();
    if (stack.length === 0 && name !== 'products') invalidXml();
    if (stack.length === 1) {
      if (name !== 'product' || rows.length === 100) invalidXml();
      current = {};
    }
    if (stack.length === 2) {
      if (!columns.includes(name as Column) || Object.hasOwn(current, name))
        invalidXml();
      value = '';
    }
    if (stack.length >= 3) invalidXml();
    stack.push(name);
  });
  const text = (chunk: string) => {
    if (stack.length !== 3) {
      if (chunk.trim()) invalidXml();
      return;
    }
    value += chunk;
    if (value.length > 6000) invalidXml();
  };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', ({ name }) => {
    if (stack.length === 3) current[name as Column] = value;
    if (stack.length === 2) {
      if (!columns.every((field) => Object.hasOwn(current, field)))
        invalidXml();
      rows.push(current as Row);
    }
    stack.pop();
  });
  try {
    parser
      .write(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      .close();
  } catch {
    invalidXml();
  }
  if (
    !rows.length ||
    (parser.xmlDecl.encoding && !/^utf-8$/i.test(parser.xmlDecl.encoding))
  )
    invalidXml();
  return rows.map((row, index) => {
    const dto = plainToInstance(ProductDto, {
      ...row,
      price: row.price.trim(),
      categoryId: row.categoryId.trim().toLowerCase(),
      stock: /^\d+$/.test(row.stock.trim()) ? Number(row.stock.trim()) : NaN,
    });
    if (
      validateSync(dto).length ||
      containsMarkup(row.name) ||
      containsMarkup(row.description)
    )
      throw new BadRequestException(`Invalid product at row ${index + 1}`);
    return {
      name: dto.name!,
      description: dto.description!,
      price: writePrice(dto.price!),
      stock: dto.stock!,
      categoryId: dto.categoryId!,
    };
  });
}

@Injectable()
export class ImportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CatalogAccessService,
  ) {}

  importProducts(actor: CatalogActor, bytes: Buffer) {
    const rows = readProducts(bytes);
    const ids = [...new Set(rows.map(({ categoryId }) => categoryId))];
    return this.access.mutate(actor, Role.SELLER, async (tx) => {
      const categories = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Category"
        WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        ORDER BY id FOR KEY SHARE
      `;
      if (categories.length !== ids.length)
        throw new NotFoundException('Category not found');
      const { count } = await tx.product.createMany({
        data: rows.map((row) => ({ ...row, sellerId: actor.id })),
      });
      return { imported: count };
    });
  }

  async exportProducts(sellerId: string) {
    const products = await this.prisma.product.findMany({
      where: { sellerId },
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        stock: true,
        categoryId: true,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return (
      [
        ['id', ...columns].map(invoiceCell).join(','),
        ...products.map(({ id, name, description, price, stock, categoryId }) =>
          [id, name, description, price.toFixed(2), stock, categoryId ?? '']
            .map(invoiceCell)
            .join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  }
}
