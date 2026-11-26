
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
        user: {
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            avatarUrl: true,
            isBanned: true,
            deletedAt: true,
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
      user: {
        id: session.user.id,
        email: session.user.email,
        username: session.user.username,
        role: session.user.role,
        avatarUrl: session.user.avatarUrl,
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
