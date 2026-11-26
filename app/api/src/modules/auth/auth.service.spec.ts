
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { PasswordService } from './services/password.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import type { SettingsPolicyService } from '../settings/settings-policy.service';

describe('AuthService - Registration', () => {
  const createdAt = new Date('2026-11-24T12:00:00Z');

  const registeredUser = {
    id: '9bccc574-b230-4721-be30-b32bd7bc6984',
    email: 'test@example.test',
    username: 'testuser',
    role: Role.CUSTOMER,
    createdAt,
  };

  const userCreate = jest.fn();
  const userFindFirst = jest.fn();
  const userFindUnique = jest.fn();
  const userUpdateMany = jest.fn();
  const sessionUpdateMany = jest.fn();

  const mockPrisma = {
    $transaction: jest.fn(async (callback) =>
      callback({
        user: {
          create: userCreate,
          updateMany: userUpdateMany,
        },
        session: {
          updateMany: sessionUpdateMany,
        },
        passwordResetToken: {
          updateMany: jest.fn(),
        },
      }),
    ),
    user: {
      findFirst: userFindFirst,
      findUnique: userFindUnique,
    },
  };



  const mockPasswordService = {
    hash: jest.fn().mockResolvedValue('$argon2id$mockhash'),
    verify: jest.fn(),
  };

  const settingsPolicy = { assertRegistrationEnabled: jest.fn() };

  const service = new AuthService(
    mockPrisma as unknown as PrismaService,
    mockPasswordService as unknown as PasswordService,
    settingsPolicy as unknown as SettingsPolicyService,
  );

  const dto: RegisterDto = {
    username: 'testuser',
    email: 'test@example.test',
    password: 'StrongPassword123!',
  };

  beforeEach(() => {
    jest.clearAllMocks();

    userCreate.mockReset();
    mockPasswordService.hash.mockReset();
    mockPasswordService.verify.mockReset();

    userCreate.mockResolvedValue(registeredUser);
    mockPasswordService.hash.mockResolvedValue(
      '$argon2id$mockhash',
    );
  });

  it('does not create an account when registration is disabled', async () => {
    settingsPolicy.assertRegistrationEnabled.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.register(dto)).rejects.toBeInstanceOf(ForbiddenException);
    expect(userCreate).not.toHaveBeenCalled();
  });

  it('creates a CUSTOMER with a wallet and cart', async () => {
    const result = await service.register(dto);

    expect(result).toEqual(registeredUser);

    expect(mockPasswordService.hash).toHaveBeenCalledWith(
      dto.password,
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    expect(userCreate).toHaveBeenCalledWith({
      data: {
        email: dto.email,
        username: dto.username,
        passwordHash: '$argon2id$mockhash',
        role: Role.CUSTOMER,
        wallet: {
          create: { balance: 0 },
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
  });

  it('normalizes the email and trims the username', async () => {
    await service.register({
      ...dto,
      email: '  TEST@EXAMPLE.TEST  ',
      username: '  testuser  ',
    });

    expect(userCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'test@example.test',
          username: 'testuser',
        }),
      }),
    );
  });

  it('maps a duplicate constraint error to HTTP 409', async () => {
    userCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
        },
      ),
    );

    await expect(service.register(dto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('does not expose the password hash in its response', async () => {
    const result = await service.register(dto);

    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('password');
  });

  it('propagates unexpected database errors', async () => {
    userCreate.mockRejectedValue(
      new Error('Simulated database failure'),
    );

    await expect(service.register(dto)).rejects.toThrow(
      'Simulated database failure',
    );
  });


  describe('Credential Verification', () => {
    const loginUser = {
      id: '11111111-1111-4111-8111-111111111111',
      username: 'testuser',
      email: 'test@example.test',
      passwordHash: '$argon2id$mockhash',
      role: Role.CUSTOMER,
      isBanned: false,
      deletedAt: null,
    };

    beforeEach(() => {
      userFindFirst.mockReset();
      mockPasswordService.verify.mockReset();

      userFindFirst.mockResolvedValue(loginUser);
      mockPasswordService.verify.mockResolvedValue(true);
    });

    it('accepts correct username and password', async () => {
      const result = await service.validateCredentials({
        identifier: 'testuser',
        password: 'StrongPassword123!',
      });

      expect(result).toEqual({
        user: {
          id: loginUser.id,
          username: loginUser.username,
          email: loginUser.email,
          role: Role.CUSTOMER,
        },
        passwordHash: loginUser.passwordHash,
      });

      expect(userFindFirst).toHaveBeenCalledWith({
        where: {
          OR: [
            { email: 'testuser' },
            { username: 'testuser' },
          ],
        },
      });

      expect(mockPasswordService.verify).toHaveBeenCalledWith(
        loginUser.passwordHash,
        'StrongPassword123!',
      );
    });

    it('accepts email login regardless of email case', async () => {
      await service.validateCredentials({
        identifier: 'TEST@EXAMPLE.TEST',
        password: 'StrongPassword123!',
      });

      expect(userFindFirst).toHaveBeenCalledWith({
        where: {
          OR: [
            { email: 'test@example.test' },
            { username: 'TEST@EXAMPLE.TEST' },
          ],
        },
      });
    });

    it('rejects an incorrect password', async () => {
      mockPasswordService.verify.mockResolvedValue(false);

      await expect(
        service.validateCredentials({
          identifier: 'testuser',
          password: 'wrong-password',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    // [VULN:E16] (T09) The v1-vulnerable build short-circuits on an unknown account and
    // skips the dummy-hash verification, so verify is NOT called. Phase 3 restores the
    // constant-time path and this should assert verify was called exactly once.
    it('rejects a nonexistent account', async () => {
      userFindFirst.mockResolvedValue(null);

      await expect(
        service.validateCredentials({
          identifier: 'missing_user',
          password: 'StrongPassword123!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockPasswordService.verify).toHaveBeenCalledTimes(0);
    });

    it('rejects a banned account', async () => {
      userFindFirst.mockResolvedValue({
        ...loginUser,
        isBanned: true,
      });

      await expect(
        service.validateCredentials({
          identifier: 'testuser',
          password: 'StrongPassword123!',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects a soft-deleted account', async () => {
      userFindFirst.mockResolvedValue({
        ...loginUser,
        deletedAt: new Date(),
      });

      await expect(
        service.validateCredentials({
          identifier: 'testuser',
          password: 'StrongPassword123!',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Change Password', () => {
    const changePasswordUser = {
      id: '11111111-1111-4111-8111-111111111111',
      passwordHash: '$argon2id$oldhash',
      isBanned: false,
      deletedAt: null,
    };

    const changePasswordDto: ChangePasswordDto = {
      currentPassword: 'OldPassword123!',
      newPassword: 'NewPassword456!',
    };

    const newPasswordHash = '$argon2id$newhash';

    beforeEach(() => {
      userFindUnique.mockReset();
      userUpdateMany.mockReset();
      sessionUpdateMany.mockReset();
      mockPasswordService.verify.mockReset();
      mockPasswordService.hash.mockReset();

      userFindUnique.mockResolvedValue(changePasswordUser);
      userUpdateMany.mockResolvedValue({ count: 1 });
      sessionUpdateMany.mockResolvedValue({ count: 2 });

      mockPasswordService.hash.mockResolvedValue(newPasswordHash);
    });

    it('should change the password and revoke all active sessions', async () => {
      mockPasswordService.verify
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      await expect(
        service.changePassword(
          changePasswordUser.id,
          changePasswordDto,
        ),
      ).resolves.toBeUndefined();

      expect(userFindUnique).toHaveBeenCalledWith({
        where: { id: changePasswordUser.id },
      });

      expect(mockPasswordService.verify).toHaveBeenCalledTimes(2);

      expect(mockPasswordService.verify).toHaveBeenNthCalledWith(
        1,
        changePasswordUser.passwordHash,
        changePasswordDto.currentPassword,
      );

      expect(mockPasswordService.verify).toHaveBeenNthCalledWith(
        2,
        changePasswordUser.passwordHash,
        changePasswordDto.newPassword,
      );

      expect(mockPasswordService.hash).toHaveBeenCalledTimes(1);

      expect(mockPasswordService.hash).toHaveBeenCalledWith(
        changePasswordDto.newPassword,
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

      expect(userUpdateMany).toHaveBeenCalledWith({
        where: {
          id: changePasswordUser.id,
          passwordHash: changePasswordUser.passwordHash,
          isBanned: false,
          deletedAt: null,
        },
        data: {
          passwordHash: newPasswordHash,
        },
      });

      expect(sessionUpdateMany).toHaveBeenCalledWith({
        where: {
          userId: changePasswordUser.id,
          revokedAt: null,
        },
        data: {
          revokedAt: expect.any(Date),
        },
      });
    });

    it('should reject password change when the current password is incorrect', async () => {
      mockPasswordService.verify.mockResolvedValueOnce(false);

      await expect(
        service.changePassword(
          changePasswordUser.id,
          changePasswordDto,
        ),
      ).rejects.toThrow(UnauthorizedException);

      expect(userFindUnique).toHaveBeenCalledWith({
        where: { id: changePasswordUser.id },
      });

      expect(mockPasswordService.verify).toHaveBeenCalledTimes(1);

      expect(mockPasswordService.verify).toHaveBeenCalledWith(
        changePasswordUser.passwordHash,
        changePasswordDto.currentPassword,
      );

      expect(mockPasswordService.hash).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();

      expect(userUpdateMany).not.toHaveBeenCalled();

      expect(sessionUpdateMany).not.toHaveBeenCalled();
    });
    it('should reject password change when the new password equals the current password', async () => {
      const samePasswordDto: ChangePasswordDto = {
        currentPassword: changePasswordDto.currentPassword,
        newPassword: changePasswordDto.currentPassword,
      };

      mockPasswordService.verify
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(true);

      await expect(
        service.changePassword(
          changePasswordUser.id,
          samePasswordDto,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockPasswordService.verify).toHaveBeenCalledTimes(2);

      expect(mockPasswordService.verify).toHaveBeenNthCalledWith(
        1,
        changePasswordUser.passwordHash,
        samePasswordDto.currentPassword,
      );

      expect(mockPasswordService.verify).toHaveBeenNthCalledWith(
        2,
        changePasswordUser.passwordHash,
        samePasswordDto.newPassword,
      );

      expect(mockPasswordService.hash).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();

      expect(userUpdateMany).not.toHaveBeenCalled();

      expect(sessionUpdateMany).not.toHaveBeenCalled();
    });
    it.each([
      {
        scenario: 'account does not exist',
        user: null,
      },
      {
        scenario: 'account is banned',
        user: {
          ...changePasswordUser,
          isBanned: true,
        },
      },
      {
        scenario: 'account is soft-deleted',
        user: {
          ...changePasswordUser,
          deletedAt: new Date('2026-11-25T12:00:00Z'),
        },
      },
    ])('should reject password change when $scenario', async ({ user }) => {
      userFindUnique.mockResolvedValue(user);

      await expect(
        service.changePassword(
          changePasswordUser.id,
          changePasswordDto,
        ),
      ).rejects.toThrow(UnauthorizedException);

      expect(userFindUnique).toHaveBeenCalledWith({
        where: { id: changePasswordUser.id },
      });

      expect(mockPasswordService.verify).not.toHaveBeenCalled();

      expect(mockPasswordService.hash).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();

      expect(userUpdateMany).not.toHaveBeenCalled();

      expect(sessionUpdateMany).not.toHaveBeenCalled();
    });

    it('should reject password change when the account changes during the update', async () => {
      mockPasswordService.verify
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      userUpdateMany.mockResolvedValueOnce({ count: 0 });

      await expect(
        service.changePassword(
          changePasswordUser.id,
          changePasswordDto,
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockPasswordService.verify).toHaveBeenCalledTimes(2);

      expect(mockPasswordService.hash).toHaveBeenCalledTimes(1);

      expect(mockPasswordService.hash).toHaveBeenCalledWith(
        changePasswordDto.newPassword,
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

      expect(userUpdateMany).toHaveBeenCalledTimes(1);

      expect(userUpdateMany).toHaveBeenCalledWith({
        where: {
          id: changePasswordUser.id,
          passwordHash: changePasswordUser.passwordHash,
          isBanned: false,
          deletedAt: null,
        },
        data: {
          passwordHash: newPasswordHash,
        },
      });

      expect(sessionUpdateMany).not.toHaveBeenCalled();
    });
    it('should propagate the error when session revocation fails', async () => {
      mockPasswordService.verify
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      const databaseError = new Error('Session revocation failed');

      sessionUpdateMany.mockRejectedValueOnce(databaseError);

      await expect(
        service.changePassword(
          changePasswordUser.id,
          changePasswordDto,
        ),
      ).rejects.toBe(databaseError);

      expect(mockPasswordService.hash).toHaveBeenCalledWith(
        changePasswordDto.newPassword,
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

      expect(userUpdateMany).toHaveBeenCalledTimes(1);

      expect(sessionUpdateMany).toHaveBeenCalledTimes(1);

      expect(sessionUpdateMany).toHaveBeenCalledWith({
        where: {
          userId: changePasswordUser.id,
          revokedAt: null,
        },
        data: {
          revokedAt: expect.any(Date),
        },
      });

      expect(
        userUpdateMany.mock.invocationCallOrder[0],
      ).toBeLessThan(
        sessionUpdateMany.mock.invocationCallOrder[0],
      );
    });
  });

});
