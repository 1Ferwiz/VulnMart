
import {
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import type { AuthenticatedRequest } from './guards/session-auth.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionService, SESSION_DURATION_MS } from './services/session.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { sessionCookieOptions } from './auth-http';

describe('AuthController - Login', () => {
  const loginDto = {
    identifier: 'testuser',
    password: 'StrongPassword123!',
  };

  const publicUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'test@example.test',
    username: 'testuser',
    role: Role.CUSTOMER,
  };

  const expiresAt = new Date('2026-11-26T12:00:00Z');
  const passwordHash = '$argon2id$mockhash';

  const mockAuthService = {
    validateCredentials: jest.fn(),
    changePassword: jest.fn(),
  };

  const mockSessionService = {
    createSession: jest.fn(),
    revokeSession: jest.fn(),
    revokeAllSessions: jest.fn(),
  };
  const mockResponse = {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  };


  const controller = new AuthController(
    mockAuthService as unknown as AuthService,
    mockSessionService as unknown as SessionService,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    mockAuthService.validateCredentials.mockResolvedValue({
      user: publicUser,
      passwordHash,
    });

    mockAuthService.changePassword.mockResolvedValue(undefined);

    mockSessionService.createSession.mockResolvedValue({
      token: 'synthetic-session-token',
      expiresAt,
    });
  });

  it('creates a session after successful authentication', async () => {
    const result = await controller.login(
      loginDto,
      mockResponse as unknown as Response,
    );

    expect(mockAuthService.validateCredentials)
      .toHaveBeenCalledWith(loginDto);

    expect(mockSessionService.createSession)
      .toHaveBeenCalledWith(publicUser.id, passwordHash);

    expect(result).toEqual({
      user: publicUser,
      expiresAt,
    });
  });

  it('sets an HttpOnly session cookie', async () => {
    await controller.login(
      loginDto,
      mockResponse as unknown as Response,
    );

    expect(mockResponse.cookie).toHaveBeenCalledWith(
      'vm_session',
      'synthetic-session-token',
      {
        httpOnly: true,
        secure: sessionCookieOptions.secure,
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_DURATION_MS,
      },
    );
  });

  it('does not return the session token in JSON', async () => {
    const result = await controller.login(
      loginDto,
      mockResponse as unknown as Response,
    );

    expect(result).not.toHaveProperty('token');
    expect(result).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(result))
      .not.toContain('synthetic-session-token');
  });

  it('does not create a session for invalid credentials', async () => {
    mockAuthService.validateCredentials.mockRejectedValue(
      new UnauthorizedException('Invalid credentials'),
    );

    await expect(
      controller.login(
        loginDto,
        mockResponse as unknown as Response,
      ),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockSessionService.createSession)
      .not.toHaveBeenCalled();

    expect(mockResponse.cookie).not.toHaveBeenCalled();
  });

  it('does not create a session for a banned account', async () => {
    mockAuthService.validateCredentials.mockRejectedValue(
      new ForbiddenException('Account unavailable'),
    );

    await expect(
      controller.login(
        loginDto,
        mockResponse as unknown as Response,
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(mockSessionService.createSession)
      .not.toHaveBeenCalled();

    expect(mockResponse.cookie).not.toHaveBeenCalled();
  });


  describe('Current authenticated user', () => {
    it('returns the authenticated user from the request', () => {
      const request = {
        auth: {
          sessionId: '33333333-3333-4333-8333-333333333333',
          user: publicUser,
        },
      } as AuthenticatedRequest;

      const result = controller.getMe(request);

      expect(result).toEqual({
        user: publicUser,
      });
    });

    it('does not expose the session ID or password hash', () => {
      const request = {
        auth: {
          sessionId: '33333333-3333-4333-8333-333333333333',
          user: publicUser,
        },
      } as AuthenticatedRequest;

      const result = controller.getMe(request);

      expect(result).not.toHaveProperty('sessionId');
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain(
        '33333333-3333-4333-8333-333333333333',
      );
    });
  });



  describe('Logout', () => {
    const testToken = 'synthetic-logout-token';

    const authenticatedRequest = {
      cookies: {
        vm_session: testToken,
      },
      auth: {
        sessionId: '33333333-3333-4333-8333-333333333333',
        user: publicUser,
      },
    } as AuthenticatedRequest;

    it('revokes the current session', async () => {
      await controller.logout(
        authenticatedRequest,
        mockResponse as unknown as Response,
      );

      expect(mockSessionService.revokeSession)
        .toHaveBeenCalledWith(testToken);
    });

    it('clears the session cookie', async () => {
      await controller.logout(
        authenticatedRequest,
        mockResponse as unknown as Response,
      );

      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        'vm_session',
        {
          path: '/',
          httpOnly: true,
          secure: sessionCookieOptions.secure,
          sameSite: 'lax',
        },
      );
    });

    it('does not clear the cookie if revocation fails', async () => {
      mockSessionService.revokeSession.mockRejectedValue(
        new Error('Database unavailable'),
      );

      await expect(
        controller.logout(
          authenticatedRequest,
          mockResponse as unknown as Response,
        ),
      ).rejects.toThrow('Database unavailable');

      expect(mockResponse.clearCookie).not.toHaveBeenCalled();
    });
  });


  describe('Logout All Sessions', () => {
    const authenticatedRequest = {
      cookies: {
        vm_session: 'synthetic-session-token',
      },
      auth: {
        sessionId: '33333333-3333-4333-8333-333333333333',
        user: publicUser,
      },
    } as AuthenticatedRequest;

    it('revokes all sessions belonging to the authenticated user', async () => {
      await controller.logoutAll(
        authenticatedRequest,
        mockResponse as unknown as Response,
      );

      expect(mockSessionService.revokeAllSessions)
        .toHaveBeenCalledWith(publicUser.id);

      expect(mockSessionService.revokeAllSessions)
        .toHaveBeenCalledTimes(1);
    });

    it('clears the current browser session cookie', async () => {
      await controller.logoutAll(
        authenticatedRequest,
        mockResponse as unknown as Response,
      );

      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        'vm_session',
        {
          path: '/',
          httpOnly: true,
          secure: sessionCookieOptions.secure,
          sameSite: 'lax',
        },
      );
    });

    it('does not clear the cookie when database revocation fails', async () => {
      mockSessionService.revokeAllSessions.mockRejectedValue(
        new Error('Database unavailable'),
      );

      await expect(
        controller.logoutAll(
          authenticatedRequest,
          mockResponse as unknown as Response,
        ),
      ).rejects.toThrow('Database unavailable');

      expect(mockResponse.clearCookie).not.toHaveBeenCalled();
    });
  });

  describe('Change Password', () => {
    const changePasswordDto: ChangePasswordDto = {
      currentPassword: 'OldPassword123!',
      newPassword: 'NewPassword456!',
    };

    const authenticatedRequest = {
      cookies: {
        vm_session: 'synthetic-session-token',
      },
      auth: {
        sessionId: '33333333-3333-4333-8333-333333333333',
        user: publicUser,
      },
    } as AuthenticatedRequest;

    it('changes the password of the authenticated user and clears the session cookie', async () => {
      await expect(
        controller.changePassword(
          authenticatedRequest,
          changePasswordDto,
          mockResponse as unknown as Response,
        ),
      ).resolves.toBeUndefined();

      expect(mockAuthService.changePassword)
        .toHaveBeenCalledTimes(1);

      expect(mockAuthService.changePassword)
        .toHaveBeenCalledWith(
          publicUser.id,
          changePasswordDto,
        );

      expect(mockResponse.clearCookie)
        .toHaveBeenCalledTimes(1);

      expect(mockResponse.clearCookie).toHaveBeenCalledWith(
        'vm_session',
        {
          path: '/',
          httpOnly: true,
          secure: sessionCookieOptions.secure,
          sameSite: 'lax',
        },
      );

      expect(
        mockAuthService.changePassword.mock.invocationCallOrder[0],
      ).toBeLessThan(
        mockResponse.clearCookie.mock.invocationCallOrder[0],
      );

      expect(mockSessionService.revokeSession)
        .not.toHaveBeenCalled();

      expect(mockSessionService.revokeAllSessions)
        .not.toHaveBeenCalled();

      expect(mockSessionService.createSession)
        .not.toHaveBeenCalled();

      expect(mockResponse.cookie)
        .not.toHaveBeenCalled();
    });
    it('does not clear the session cookie when the current password is incorrect', async () => {
      const unauthorizedError = new UnauthorizedException(
        'Current password is incorrect',
      );

      mockAuthService.changePassword.mockRejectedValueOnce(
        unauthorizedError,
      );

      await expect(
        controller.changePassword(
          authenticatedRequest,
          changePasswordDto,
          mockResponse as unknown as Response,
        ),
      ).rejects.toBe(unauthorizedError);

      expect(mockAuthService.changePassword)
        .toHaveBeenCalledTimes(1);

      expect(mockAuthService.changePassword)
        .toHaveBeenCalledWith(
          publicUser.id,
          changePasswordDto,
        );

      expect(mockResponse.clearCookie)
        .not.toHaveBeenCalled();

      expect(mockSessionService.revokeSession)
        .not.toHaveBeenCalled();

      expect(mockSessionService.revokeAllSessions)
        .not.toHaveBeenCalled();

      expect(mockSessionService.createSession)
        .not.toHaveBeenCalled();

      expect(mockResponse.cookie)
        .not.toHaveBeenCalled();
    });

    it('does not clear the session cookie when password change fails unexpectedly', async () => {
      const serviceError = new Error('Database unavailable');

      mockAuthService.changePassword.mockRejectedValueOnce(
        serviceError,
      );

      await expect(
        controller.changePassword(
          authenticatedRequest,
          changePasswordDto,
          mockResponse as unknown as Response,
        ),
      ).rejects.toBe(serviceError);

      expect(mockAuthService.changePassword)
        .toHaveBeenCalledTimes(1);

      expect(mockAuthService.changePassword)
        .toHaveBeenCalledWith(
          publicUser.id,
          changePasswordDto,
        );

      expect(mockResponse.clearCookie)
        .not.toHaveBeenCalled();

      expect(mockSessionService.revokeSession)
        .not.toHaveBeenCalled();

      expect(mockSessionService.revokeAllSessions)
        .not.toHaveBeenCalled();

      expect(mockSessionService.createSession)
        .not.toHaveBeenCalled();

      expect(mockResponse.cookie)
        .not.toHaveBeenCalled();
    });

  });
});
