
import {
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

import {
  AuthenticatedRequest,
  SessionAuthGuard,
} from './session-auth.guard';
import { SessionService } from '../services/session.service';

describe('SessionAuthGuard', () => {
  const validateSession = jest.fn();

  const sessionService = {
    validateSession,
  };

  const guard = new SessionAuthGuard(
    sessionService as unknown as SessionService,
  );

  const validSession = {
    sessionId: '11111111-1111-4111-8111-111111111111',
    user: {
      id: '22222222-2222-4222-8222-222222222222',
      username: 'testuser',
      email: 'test@example.test',
      role: 'CUSTOMER',
    },
  };

  function createContext(
    cookies?: Record<string, unknown>,
  ): {
    context: ExecutionContext;
    request: AuthenticatedRequest;
  } {
    const request = {
      cookies,
    } as AuthenticatedRequest;

    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as ExecutionContext;

    return { context, request };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    validateSession.mockResolvedValue(validSession);
  });

  it('rejects requests without a session cookie', async () => {
    const { context } = createContext();

    await expect(
      guard.canActivate(context),
    ).rejects.toThrow(UnauthorizedException);

    expect(validateSession).not.toHaveBeenCalled();
  });

  it('rejects an invalid session', async () => {
    validateSession.mockResolvedValue(null);

    const { context } = createContext({
      vm_session: 'invalid-token',
    });

    await expect(
      guard.canActivate(context),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('accepts a valid session and attaches identity', async () => {
    const { context, request } = createContext({
      vm_session: 'valid-token',
    });

    await expect(
      guard.canActivate(context),
    ).resolves.toBe(true);

    expect(validateSession).toHaveBeenCalledWith('valid-token');
    expect(request.auth).toEqual(validSession);
  });

  it('rejects an expired or revoked session', async () => {
    validateSession.mockResolvedValue(null);

    const { context } = createContext({
      vm_session: 'expired-token',
    });

    await expect(
      guard.canActivate(context),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a non-string session cookie', async () => {
    const { context } = createContext({
      vm_session: ['invalid', 'tokens'],
    });

    await expect(
      guard.canActivate(context),
    ).rejects.toThrow(UnauthorizedException);

    expect(validateSession).not.toHaveBeenCalled();
  });
});
