
import { createHash } from 'node:crypto';
import { Role } from '@prisma/client';

import {
  SessionService,
  SESSION_DURATION_MS,
} from './session.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

describe('SessionService', () => {
  const sessionCreate = jest.fn();
  const sessionFindUnique = jest.fn();
  const sessionUpdateMany = jest.fn();
  const passwordHash = '$argon2id$mockhash';

  const mockPrisma = {
    $transaction: jest.fn(async (callback) =>
      callback({
        $queryRaw: jest.fn().mockResolvedValue([{ passwordHash }]),
        session: { create: sessionCreate },
      }),
    ),
    session: {
      create: sessionCreate,
      findUnique: sessionFindUnique,
      updateMany: sessionUpdateMany,
    },
  };

  const service = new SessionService(
    mockPrisma as unknown as PrismaService,
  );

  const activeSession = {
    id: '11111111-1111-4111-8111-111111111111',
    userId: '22222222-2222-4222-8222-222222222222',
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'test@example.test',
      username: 'testuser',
      role: Role.CUSTOMER,
      avatarUrl: null,
      isBanned: false,
      deletedAt: null,
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    sessionCreate.mockResolvedValue({});
    sessionFindUnique.mockResolvedValue(activeSession);
    sessionUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('creates a random session token and stores only its hash', async () => {
    const userId = activeSession.userId;

    const before = Date.now();
    const result = await service.createSession(userId, passwordHash);
    const after = Date.now();

    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const expectedHash = createHash('sha256')
      .update(result.token)
      .digest('hex');

    expect(sessionCreate).toHaveBeenCalledWith({
      data: {
        userId,
        tokenHash: expectedHash,
        expiresAt: result.expiresAt,
      },
    });

    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + SESSION_DURATION_MS,
    );

    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(
      after + SESSION_DURATION_MS,
    );
  });

  it('generates unique tokens for different sessions', async () => {
    const first = await service.createSession(activeSession.userId, passwordHash);
    const second = await service.createSession(activeSession.userId, passwordHash);

    expect(first.token).not.toBe(second.token);
  });

  it('validates an active session', async () => {
    const result = await service.validateSession('test-token');

    // [VULN:R8] (T11) The v1-vulnerable session projection over-selects and returns
    // sensitive fields (passwordHash/createdAt/updatedAt plus isBanned/deletedAt).
    // Phase 3 trims this back to id/email/username/role/avatarUrl.
    expect(result).toEqual({
      sessionId: activeSession.id,
      user: {
        id: activeSession.user.id,
        email: activeSession.user.email,
        username: activeSession.user.username,
        role: Role.CUSTOMER,
        avatarUrl: null,
        isBanned: false,
        deletedAt: null,
      },
    });

    expect(sessionFindUnique).toHaveBeenCalledWith({
      where: {
        tokenHash: createHash('sha256')
          .update('test-token')
          .digest('hex'),
      },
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
            passwordHash: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });
  });

  it('rejects an unknown session', async () => {
    sessionFindUnique.mockResolvedValue(null);

    await expect(
      service.validateSession('unknown-token'),
    ).resolves.toBeNull();
  });

  it('rejects a revoked session', async () => {
    sessionFindUnique.mockResolvedValue({
      ...activeSession,
      revokedAt: new Date(),
    });

    await expect(
      service.validateSession('revoked-token'),
    ).resolves.toBeNull();
  });

  it('rejects an expired session', async () => {
    sessionFindUnique.mockResolvedValue({
      ...activeSession,
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(
      service.validateSession('expired-token'),
    ).resolves.toBeNull();
  });

  it('rejects a session belonging to a banned user', async () => {
    sessionFindUnique.mockResolvedValue({
      ...activeSession,
      user: {
        ...activeSession.user,
        isBanned: true,
      },
    });

    await expect(
      service.validateSession('banned-user-token'),
    ).resolves.toBeNull();
  });

  it('rejects a session belonging to a deleted user', async () => {
    sessionFindUnique.mockResolvedValue({
      ...activeSession,
      user: {
        ...activeSession.user,
        deletedAt: new Date(),
      },
    });

    await expect(
      service.validateSession('deleted-user-token'),
    ).resolves.toBeNull();
  });

  it('revokes a session by its hashed token', async () => {
    await service.revokeSession('session-token');

    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: {
        tokenHash: createHash('sha256')
          .update('session-token')
          .digest('hex'),
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });
  });

  it('revokes all sessions for a user', async () => {
    await service.revokeAllSessions(activeSession.userId);

    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: activeSession.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });
  });
});
