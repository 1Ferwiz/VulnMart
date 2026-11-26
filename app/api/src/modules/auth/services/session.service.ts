
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { lockActiveAccount } from '../account-state';

export const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async createSession(userId: string, verifiedPasswordHash: string): Promise<{
    token: string;
    expiresAt: Date;
  }> {
    const token = randomBytes(32).toString('base64url');

    const tokenHash = this.hashToken(token);

    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await this.prisma.$transaction(async (tx) => {
      const user = await lockActiveAccount(tx, userId);
      if (!user || user.passwordHash !== verifiedPasswordHash) {
        throw new UnauthorizedException('Invalid credentials');
      }
      await tx.session.create({ data: { userId, tokenHash, expiresAt } });
    });

    return {
      token,
      expiresAt,
    };
  }

  async validateSession(token: string) {
    const tokenHash = this.hashToken(token);

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        revokedAt: true,
        expiresAt: true,
        // [VULN:R8] (T11) Over-selecting the user row: passwordHash, createdAt and
        // updatedAt are pulled in and later surfaced through GET /api/v1/auth/me.
        // Phase 3 trims this select back to the public profile fields only.
        user: {
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            avatarUrl: true,
            isBanned: true,
            deletedAt: true,
            passwordHash: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!session) {
      return null;
    }

    if (session.revokedAt !== null) {
      return null;
    }

    if (session.expiresAt <= new Date()) {
      return null;
    }

    if (session.user.isBanned || session.user.deletedAt !== null) {
      return null;
    }

    return {
      sessionId: session.id,
      // [VULN:R8] (T11) The full user record (including passwordHash) is attached to
      // the request and returned by GET /me. Phase 3 returns only id/email/username/
      // role/avatarUrl.
      user: {
        id: session.user.id,
        email: session.user.email,
        username: session.user.username,
        role: session.user.role,
        avatarUrl: session.user.avatarUrl,
        passwordHash: session.user.passwordHash,
        isBanned: session.user.isBanned,
        deletedAt: session.user.deletedAt,
        createdAt: session.user.createdAt,
        updatedAt: session.user.updatedAt,
      },
    };
  }

  async revokeSession(token: string): Promise<void> {
    const tokenHash = this.hashToken(token);

    await this.prisma.session.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }
}
