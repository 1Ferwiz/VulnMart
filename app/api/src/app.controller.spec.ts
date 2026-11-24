
import { Test, TestingModule } from '@nestjs/testing';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './infrastructure/database/prisma.service';

describe('AppController', () => {
  let appController: AppController;

  const mockPrismaService = {
    user: {
      count: jest.fn().mockResolvedValue(9),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    appController = module.get<AppController>(AppController);
  });

  describe('root', () => {
    it('returns API and database connection information', async () => {
      await expect(appController.getHello()).resolves.toEqual({
        message: 'VulnMart API connected to PostgreSQL',
        userCount: 9,
      });

      expect(mockPrismaService.user.count).toHaveBeenCalledTimes(1);
    });
  });
});
