import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const nonDeletedAccountsByRoleAndBan = this.prisma.user.groupBy({
      by: ['role', 'isBanned'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const [accounts, deleted, products, activeProducts, orders] =
      await this.prisma.$transaction(
        [
          nonDeletedAccountsByRoleAndBan,
          this.prisma.user.count({ where: { deletedAt: { not: null } } }),
          this.prisma.product.count(),
          this.prisma.product.count({ where: { isActive: true } }),
          this.prisma.order.count(),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    const byRole: Record<Role, number> = { CUSTOMER: 0, SELLER: 0, ADMIN: 0 };
    let banned = 0;
    let active = 0;
    for (const { role, isBanned, _count } of accounts) {
      byRole[role] += _count._all;
      if (isBanned) banned += _count._all;
      else active += _count._all;
    }

    return {
      users: {
        total: active + banned + deleted,
        active,
        banned,
        deleted,
        byRole,
      },
      products: { total: products, active: activeProducts },
      orders: { total: orders },
    };
  }
}
