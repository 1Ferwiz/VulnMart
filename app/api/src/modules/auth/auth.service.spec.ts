
import { ConflictException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { PasswordService } from './services/password.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';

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

  const mockPrisma = {
    $transaction: jest.fn(async (callback) => {
      return callback({
        user: { create: userCreate },
      });
    }),
  };

  const mockPasswordService = {
    hash: jest.fn().mockResolvedValue('$argon2id$mockhash'),
  };

  const service = new AuthService(
    mockPrisma as unknown as PrismaService,
    mockPasswordService as unknown as PasswordService,
  );

  const dto: RegisterDto = {
    username: 'testuser',
    email: 'test@example.test',
    password: 'StrongPassword123!',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    userCreate.mockResolvedValue(registeredUser);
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
});
