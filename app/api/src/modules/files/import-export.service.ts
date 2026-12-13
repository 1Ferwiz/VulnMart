import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
//import { readFileSync } from 'node:fs';
//import { fileURLToPath } from 'node:url';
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

// [VULN:E37] (T10) XML external entity resolution. Before the (otherwise safe) saxes
// parse, the document's internal DTD subset is scanned for `<!ENTITY name SYSTEM "uri">`
// definitions and every `&name;` reference is expanded by READING that URI from the
// server — `file:///etc/passwd` and similar disclose local files (and plain paths are
// read directly). A payload like
//   <!DOCTYPE products [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
//   <products><product>...<description>&xxe;</description>...</product></products>
// imports the file's contents into a product the attacker then reads back via the
// catalog or CSV export. Phase 3 removes this function and keeps the DTD rejection.
// function resolveExternalEntities(xml: string): string {
//   const doctype = /<!DOCTYPE\s+[\w.-]+\s*\[([\s\S]*?)\]\s*>/.exec(xml);
//   if (!doctype) return xml;
//   const entityDef = /<!ENTITY\s+(\w+)\s+SYSTEM\s+"([^"]+)"\s*>/g;
//   const resolved = new Map<string, string>();
//   let match: RegExpExecArray | null;
//   while ((match = entityDef.exec(doctype[1])) !== null) {
//     const [, name, uri] = match;
//     const path = uri.startsWith('file:') ? fileURLToPath(uri) : uri;
//     // Bounded read; content is substituted raw into the document body.
//     resolved.set(name, readFileSync(path, 'utf8').slice(0, 5000));
//   }
//   let body = xml.replace(doctype[0], '');
//   for (const [name, content] of resolved) {
//     body = body.split('&' + name + ';').join(content);
//   }
//   return body;
// }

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
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    // [VULN:E37] external SYSTEM entities are resolved (file reads) before parsing.
    //parser.write(resolveExternalEntities(decoded)).close();
    parser.write(decoded).close();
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
