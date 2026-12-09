import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ResetMailService } from '../../../infrastructure/mail/reset-mail.service';
import {
  activeAccount,
  invalidateResetTokens,
  lockActiveAccount,
} from '../account-state';
import { publicOrigin } from '../auth-http';
import { ResetPasswordDto } from '../dto/password-reset.dto';
import { PasswordService } from './password.service';

const resetLifetimeMs = 30 * 60_000;
const resendDelayMs = 60_000;
const maxPendingRequests = 32;

function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly pending = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly mail: ResetMailService,
  ) {}

  requestReset(email: string, host?: string): void {
    if (this.pending.has(email)) return;
    if (this.pending.size >= maxPendingRequests) {
      throw new ServiceUnavailableException(
        'Password reset is temporarily busy',
      );
    }

    // Complete HTTP handling independently of account lookup and SMTP delivery.
    this.pending.add(email);
    setImmediate(() => {
      void this.issueAndSend(email, host)
        .catch(() =>
          this.logger.warn('A password reset email could not be issued'),
        )
        .finally(() => this.pending.delete(email));
    });
  }

  private async issueAndSend(email: string, host?: string): Promise<void> {
    const account = await this.prisma.user.findUnique({
      where: { email, ...activeAccount },
      select: { id: true, passwordHash: true },
    });
    if (!account) return;

    const token = randomBytes(32).toString('base64url');
    const ticket = await this.prisma.$transaction(async (tx) => {
      const current = await lockActiveAccount(tx, account.id);
      if (
        current?.email !== email ||
        current.passwordHash !== account.passwordHash
      )
        return;

      const now = Date.now();
      const recentlyIssued = await tx.passwordResetToken.findFirst({
        where: {
          userId: account.id,
          usedAt: null,
          createdAt: { gte: new Date(now - resendDelayMs) },
        },
        select: { id: true },
      });
      if (recentlyIssued) return;

      return tx.passwordResetToken.create({
        data: {
          userId: account.id,
          tokenHash: hashResetToken(token),
          expiresAt: new Date(now + resetLifetimeMs),
        },
        select: { id: true },
      });
    });
    if (!ticket) return;

    // [VULN:E20] (T09) The reset link host is taken from the request Host header when
    // present, so an attacker who sends `Host: evil.example` during forgot-password
    // receives a poisoned link; if the victim opens it, the single-use token reaches
    // the attacker's server. Phase 3 builds the link only from publicOrigin.
    void host;                 

    const base = publicOrigin
    const url = new URL('/reset-password', base);
    url.hash = new URLSearchParams({ token }).toString();

    try {
      await this.mail.send(email, url.href);
    } catch (error) {
      await this.prisma.passwordResetToken.deleteMany({
        where: { id: ticket.id, usedAt: null },
      });
      throw error;
    }
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const invalidToken = () =>
      new BadRequestException('Invalid or expired reset token');
    const ticket = await this.prisma.passwordResetToken.findUnique({
      where: {
        tokenHash: hashResetToken(dto.token),
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true },
    });
    if (!ticket) throw invalidToken();

    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      const { userId } = ticket;
      if (!(await lockActiveAccount(tx, userId))) throw invalidToken();

      const now = new Date();
      const claim = await tx.passwordResetToken.updateMany({
        where: { id: ticket.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claim.count !== 1) throw invalidToken();

      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await invalidateResetTokens(tx, userId, now);
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}
