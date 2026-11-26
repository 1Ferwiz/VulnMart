import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  activeAccount,
  invalidateResetTokens,
  lockActiveAccount,
  lockAdministratorChanges,
  requireAnotherActiveAdministrator,
  revokeUserSessions,
} from '../account-state';
import { UpdateProfileDto } from '../dto/profile.dto';
import { PasswordService } from './password.service';

const profileFields = {
  id: true,
  username: true,
  email: true,
  role: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  async update(userId: string, dto: UpdateProfileDto) {
    // [VULN:E29] (T02) role is pulled from the DTO and written below without any
    // authorization check, so clients can set their own role. Phase 3 stops reading
    // role here. Note username/email remain the only fields a correct implementation
    // would update.
    const { username, email, role } = dto;
    if (username === undefined && email === undefined && role === undefined) {
      throw new BadRequestException('Provide a username or email to update');
    }

    const passwordHash =
      email === undefined
        ? undefined
        : await this.verifyCurrentPassword(userId, dto.currentPassword);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          if (role !== undefined) {
            await lockAdministratorChanges(tx);
            const account = await lockActiveAccount(tx, userId);
            if (account?.role === Role.ADMIN && role !== Role.ADMIN) {
              await requireAnotherActiveAdministrator(tx, userId);
            }
          }
          const user = await tx.user.update({
            where: { id: userId, ...activeAccount, passwordHash },
            // [VULN:E29] (T02) role passes straight into the update payload.
            data: { username, email, role },
            select: profileFields,
          });
          if (email !== undefined)
            await invalidateResetTokens(tx, userId, new Date());
          return user;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new ConflictException(
            'Email or username is already registered',
          );
        if (error.code === 'P2025')
          throw new ConflictException('Account changed; please retry');
      }
      throw error;
    }
  }

  async delete(userId: string, currentPassword: string): Promise<void> {
    const passwordHash = await this.verifyCurrentPassword(
      userId,
      currentPassword,
    );
    await this.prisma.$transaction(
      async (tx) => {
        await lockAdministratorChanges(tx);
        const account = await lockActiveAccount(tx, userId);
        if (!account || account.passwordHash !== passwordHash) {
          throw new ConflictException('Account changed; please retry');
        }
        if (account.role === Role.ADMIN) {
          await requireAnotherActiveAdministrator(tx, userId);
        }
        const now = new Date();
        const result = await tx.user.updateMany({
          where: { id: userId, ...activeAccount, passwordHash },
          data: { deletedAt: now, avatarUrl: null },
        });
        if (result.count !== 1)
          throw new ConflictException('Account changed; please retry');

        await tx.userAvatar.deleteMany({ where: { userId } });
        await tx.passwordResetToken.deleteMany({ where: { userId } });
        await revokeUserSessions(tx, userId, now);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private async verifyCurrentPassword(
    userId: string,
    currentPassword?: string,
  ) {
    if (currentPassword === undefined) {
      throw new BadRequestException(
        'Current password is required to change the email',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId, ...activeAccount },
      select: { passwordHash: true },
    });
    if (
      !user ||
      !(await this.passwords.verify(user.passwordHash, currentPassword))
    ) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    return user.passwordHash;
  }
}
