import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';

export interface AuditEvent {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: Prisma.InputJsonObject;
  ipAddress: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(event: AuditEvent, tx: Prisma.TransactionClient = this.prisma) {
    await tx.auditLog.create({ data: event, select: { id: true } });
  }
}
