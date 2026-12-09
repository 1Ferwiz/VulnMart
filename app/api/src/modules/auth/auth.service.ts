

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';


import { Prisma, Role } from '@prisma/client';

import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { SettingsPolicyService } from '../settings/settings-policy.service';
import { RegisterDto } from './dto/register.dto';
import { PasswordService } from './services/password.service';
import { invalidateResetTokens } from './account-state';

// A valid Argon2id digest with the same parameters as PasswordService.hash.
const unknownAccountHash =
  '$argon2id$v=19$m=65536,t=3,p=4$ej4rU7I7fTK/y4w8H/zj7Q$zWq3Ik7hUzCOvOTbY7gvkJHOjWlMkq06UrRkaY1zwGk';

export interface RegisteredUser {
  id: string;
  email: string;
  username: string;
  role: Role;
  createdAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly settingsPolicy: SettingsPolicyService,
  ) { }

  async register(dto: RegisterDto): Promise<RegisteredUser> {
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim();

    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.settingsPolicy.assertRegistrationEnabled(tx);
        const user = await tx.user.create({
          data: {
            email,
            username,
            passwordHash,
            role: Role.CUSTOMER,
            wallet: {
              create: {
                balance: 0,
              },
            },
            cart: {
              create: {},
            },
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            createdAt: true,
          },
        });

        return user;
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Email or username is already registered',
        );
      }

      throw error;
    }
  }

  async validateCredentials(dto: LoginDto) {
    const identifier = dto.identifier.trim();

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier.toLowerCase() },
          { username: identifier },
        ],
      },
    });

    // [VULN:E16] (T09) Username/email enumeration. A missing account and a wrong
    // password now return distinct messages, and the dummy-hash verification for the
    // unknown-account case is skipped, so response content (and timing) reveals whether
    // an identifier exists. Phase 3 restores the single constant-time 'Invalid
    // credentials' path using unknownAccountHash.
    if (!user) {
    await this.passwordService.verify(unknownAccountHash, dto.password);  // constant-time dummy

    throw new UnauthorizedException('Invalid credentials');
    }
    const passwordValid = await this.passwordService.verify(user.passwordHash, 
    dto.password);
    if (!passwordValid) {
    throw new UnauthorizedException('Invalid credentials');
    }

    if (user.isBanned || user.deletedAt !== null) {
      throw new ForbiddenException('Account unavailable');
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
      },
      passwordHash: user.passwordHash,
    };
  }



  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.isBanned || user.deletedAt !== null) {
      throw new UnauthorizedException('Account unavailable');
    }

    const currentPasswordValid = await this.passwordService.verify(
      user.passwordHash,
      dto.currentPassword,
    );

    if (!currentPasswordValid) {
      throw new UnauthorizedException(
        'Current password is incorrect',
      );
    }

    const samePassword = await this.passwordService.verify(
      user.passwordHash,
      dto.newPassword,
    );

    if (samePassword) {
      throw new BadRequestException(
        'New password must be different from current password',
      );
    }

    const newPasswordHash = await this.passwordService.hash(
      dto.newPassword,
    );

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: {
          id: userId,
          passwordHash: user.passwordHash,
          isBanned: false,
          deletedAt: null,
        },
        data: {
          passwordHash: newPasswordHash,
        },
      });

      if (result.count !== 1) {
        throw new ConflictException(
          'Account changed during password update; please retry',
        );
      }

      const now = new Date();
      await invalidateResetTokens(tx, userId, now);
      await tx.session.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });
    });
  }


}
