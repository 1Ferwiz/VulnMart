import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AdminAuditAction } from './admin-audit.types';
import type { ListAuditLogsDto } from './dto/audit-logs.dto';
import { paginate } from '../../common/pagination';

@Injectable()
export class AdminAuditService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: ListAuditLogsDto) {
    const from = query.from === undefined ? undefined : new Date(query.from);
    const to = query.to === undefined ? undefined : new Date(query.to);
    if (
      (from && !Number.isFinite(from.getTime())) ||
      (to && !Number.isFinite(to.getTime()))
    ) {
      throw new BadRequestException('Invalid date range');
    }
    if (from && to && from > to) {
      throw new BadRequestException('from must be on or before to');
    }

    const where: Prisma.AuditLogWhereInput = {
      action: query.action ?? { in: Object.values(AdminAuditAction) },
      actorId: query.actorId,
      entityType: query.entityType,
      entityId: query.entityId,
      createdAt: { gte: from, lte: to },
    };

    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.auditLog.count({ where });
        return paginate(query, total, (skip, take) =>
          tx.auditLog.findMany({
            where,
            skip,
            take,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {
              id: true,
              actorId: true,
              actor: { select: { id: true, username: true } },
              action: true,
              entityType: true,
              entityId: true,
              details: true,
              ipAddress: true,
              createdAt: true,
            },
          }),
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
