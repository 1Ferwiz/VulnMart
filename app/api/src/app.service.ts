
import { Injectable } from '@nestjs/common';
import { PrismaService } from './infrastructure/database/prisma.service';

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  async getHello(): Promise<{ message: string; userCount: number }> {
    const userCount = await this.prisma.user.count();

    return {
      message: 'VulnMart API connected to PostgreSQL',
      userCount,
    };
  }
}
