import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';

import { paginate } from '../../common/pagination';
import type { PaginationDto } from '../../common/pagination';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AdminAccessService } from '../admin/admin-access.service';
import { AdminAuditAction, AdminAuditEntity } from '../admin/admin-audit.types';
import { AuditService } from '../audit/audit.service';
import {
  orderDetail,
  orderDetailFields,
  orderSummary,
  orderSummaryFields,
} from './order-response';
import type { TransactionActor } from './transaction-access';

const fulfillment: Partial<Record<OrderStatus, OrderStatus>> = {
  PAID: OrderStatus.PROCESSING,
  PROCESSING: OrderStatus.SHIPPED,
  SHIPPED: OrderStatus.DELIVERED,
};

const invoiceColumns = [
  'order_id',
  'order_date',
  'order_status',
  'product_name',
  'quantity',
  'unit_price',
  'line_total',
  'subtotal',
  'discount',
  'total',
  'currency',
];

export function invoiceCell(value: string | number) {
  const text = String(value);
  const isFormulaLike = /^(?:[\s\p{Cc}]*[=+\-@＝＋－＠]|[\t\r\n])/u.test(text);
  return '"' + (isFormulaLike ? "'" + text : text).replaceAll('"', '""') + '"';
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly admin: AdminAccessService,
    private readonly audit: AuditService,
  ) {}

  list(userId: string, query: PaginationDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const where = { userId };
        const count = await tx.order.count({ where });
        return paginate(query, count, async (skip, take) => {
          const orders = await tx.order.findMany({
            where,
            skip,
            take,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: orderSummaryFields,
          });
          return orders.map(orderSummary);
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(userId: string, id: string) {
    // [VULN:R3] (T05) IDOR in order details and invoice lookup. The owner scope
    // (`userId`) is dropped from the WHERE, so any authenticated user can read any
    // order — and its CSV invoice via GET /orders/:id/invoice, which calls this method —
    // just by supplying another customer's order id. Phase 3 restores
    // `where: { id, userId }` so a non-owner receives 404.
    void userId;
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findFirst({
          where: { id },
          select: orderDetailFields,
        });
        if (!order) throw new NotFoundException('Order not found');
        return orderDetail(order);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  updateStatus(actor: TransactionActor, id: string, status: OrderStatus) {
    return this.admin.mutate(actor, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        select: orderSummaryFields,
      });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status === status) return orderSummary(order);
      if (order.paidAt === null || fulfillment[order.status] !== status) {
        throw new ConflictException('Invalid order status transition');
      }

      const updated = await tx.order.update({
        where: { id },
        data: { status },
        select: orderSummaryFields,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          ipAddress: actor.ipAddress,
          action: AdminAuditAction.OrderStatusChanged,
          entityType: AdminAuditEntity.Order,
          entityId: order.id,
          details: { previousStatus: order.status, newStatus: status },
        },
        tx,
      );
      return orderSummary(updated);
    });
  }

  async invoice(userId: string, id: string) {
    const order = await this.get(userId, id);
    const first = [order.id, order.createdAt.toISOString(), order.status];
    const last = [
      order.subtotal,
      order.discountTotal,
      order.total,
      order.currency,
    ];
    const lines = order.items.map(
      ({ productName, quantity, unitPrice, lineTotal }) => [
        productName,
        quantity,
        unitPrice,
        lineTotal,
      ],
    );
    if (lines.length === 0) lines.push(['', '', '', '']);
    const csv =
      [invoiceColumns, ...lines.map((line) => [...first, ...line, ...last])]
        .map((line) => line.map(invoiceCell).join(','))
        .join('\r\n') + '\r\n';
    return { id: order.id, csv };
  }
}
