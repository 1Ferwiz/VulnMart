import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  activeAccount,
  invalidateResetTokens,
  requireAnotherActiveAdministrator,
  revokeUserSessions,
} from '../auth/account-state';
import { AdminAccessService } from './admin-access.service';
import type { AdminActor } from './admin-access.service';
import { AdminAuditAction, AdminAuditEntity } from './admin-audit.types';
import { paginate } from '../../common/pagination';
import type { ListUsersDto, UpdateBanDto } from './dto/users.dto';

const userFields = {
  id: true,
  username: true,
  email: true,
  role: true,
  isBanned: true,
  deletedAt: true,
  avatarUrl: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

type AdminUser = Prisma.UserGetPayload<{ select: typeof userFields }>;

function userResponse(user: AdminUser): AdminUser {
  const {
    id,
    username,
    email,
    role,
    isBanned,
    deletedAt,
    avatarUrl,
    createdAt,
    updatedAt,
  } = user;
  return {
    id,
    username,
    email,
    role,
    isBanned,
    deletedAt,
    avatarUrl,
    createdAt,
    updatedAt,
  };
}

const statusFilters = {
  ACTIVE: activeAccount,
  BANNED: { isBanned: true, deletedAt: null },
  DELETED: { deletedAt: { not: null } },
} satisfies Record<NonNullable<ListUsersDto['status']>, Prisma.UserWhereInput>;

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
    private readonly audit: AuditService,
  ) {}

  list(query: ListUsersDto) {
    const search = query.search?.trim().replace(/[\\%_]/g, '\\$&');
    const where: Prisma.UserWhereInput = {
      role: query.role,
      ...(query.status && statusFilters[query.status]),
      ...(search && {
        OR: [
          { username: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.user.count({ where });
        return paginate(query, total, async (skip, take) => {
          const users = await tx.user.findMany({
            where,
            skip,
            take,
            orderBy: [
              { [query.sortBy]: query.sortOrder },
              { id: query.sortOrder },
            ],
            select: userFields,
          });
          return users.map(userResponse);
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: userFields,
    });
    if (!user) throw new NotFoundException('User not found');
    return userResponse(user);
  }

  changeRole(actor: AdminActor, id: string, role: Role) {
    return this.access.mutate(actor, async (tx) => {
      const user = await this.lockTarget(tx, actor, id);
      if (user.role === role) return userResponse(user);
      if (user.role === Role.ADMIN && !user.isBanned) {
        await requireAnotherActiveAdministrator(tx, user.id);
      }

      const updated = await tx.user.update({
        where: { id },
        data: { role },
        select: userFields,
      });
      await revokeUserSessions(tx, id, new Date());
      await this.audit.record(
        {
          actorId: actor.id,
          ipAddress: actor.ipAddress,
          action: AdminAuditAction.UserRoleChanged,
          entityType: AdminAuditEntity.User,
          entityId: user.id,
          details: { previousRole: user.role, newRole: role },
        },
        tx,
      );
      return userResponse(updated);
    });
  }

  changeBan(actor: AdminActor, id: string, { isBanned, reason }: UpdateBanDto) {
    return this.access.mutate(actor, async (tx) => {
      const user = await this.lockTarget(tx, actor, id);
      if (user.isBanned === isBanned) return userResponse(user);
      if (isBanned && user.role === Role.ADMIN) {
        await requireAnotherActiveAdministrator(tx, user.id);
      }

      const updated = await tx.user.update({
        where: { id },
        data: { isBanned },
        select: userFields,
      });
      if (isBanned) {
        const now = new Date();
        await revokeUserSessions(tx, id, now);
        await invalidateResetTokens(tx, id, now);
      }
      await this.audit.record(
        {
          actorId: actor.id,
          ipAddress: actor.ipAddress,
          action: isBanned
            ? AdminAuditAction.UserBanned
            : AdminAuditAction.UserUnbanned,
          entityType: AdminAuditEntity.User,
          entityId: user.id,
          details: {
            previousIsBanned: user.isBanned,
            newIsBanned: isBanned,
            ...(reason && { reason }),
          },
        },
        tx,
      );
      return userResponse(updated);
    });
  }

  private async lockTarget(
    tx: Prisma.TransactionClient,
    actor: AdminActor,
    id: string,
  ) {
    const [target] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!target) throw new NotFoundException('User not found');
    const user = await tx.user.findUniqueOrThrow({
      where: { id: target.id },
      select: userFields,
    });
    if (user.deletedAt)
      throw new ConflictException('Deleted accounts cannot be modified');
    if (user.id === actor.id)
      throw new ConflictException(
        'Administrators cannot modify their own account here',
      );
    return user;
  }
}
