import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  isEditable,
  isSettingKey,
  parseSettingValue,
  settingKeys,
} from '../settings/setting-values';
import { AdminAccessService } from './admin-access.service';
import type { AdminActor } from './admin-access.service';
import { AdminAuditAction, AdminAuditEntity } from './admin-audit.types';

const settingFields = {
  key: true,
  value: true,
  description: true,
  updatedAt: true,
} satisfies Prisma.SiteSettingSelect;
type Setting = Prisma.SiteSettingGetPayload<{ select: typeof settingFields }>;

function settingResponse({ key, value, description, updatedAt }: Setting) {
  if (!isSettingKey(key)) throw new NotFoundException('Setting not found');
  return { key, value, description, updatedAt, editable: isEditable(key) };
}

@Injectable()
export class AdminSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const settings = await this.prisma.siteSetting.findMany({
      where: { key: { in: settingKeys } },
      orderBy: { key: 'asc' },
      select: settingFields,
    });
    return { data: settings.map(settingResponse) };
  }

  async get(key: string) {
    if (!isSettingKey(key)) throw new NotFoundException('Setting not found');
    const setting = await this.prisma.siteSetting.findUnique({
      where: { key },
      select: settingFields,
    });
    if (!setting) throw new NotFoundException('Setting not found');
    return settingResponse(setting);
  }

  update(actor: AdminActor, key: string, value: unknown) {
    if (!isSettingKey(key)) throw new NotFoundException('Setting not found');

    return this.access.mutate(actor, async (tx) => {
      const [setting] = await tx.$queryRaw<Setting[]>`
        SELECT key, value, description, "updatedAt" FROM "SiteSetting" WHERE key = ${key} FOR UPDATE
      `;
      if (!setting) throw new NotFoundException('Setting not found');
      if (!isEditable(key)) throw new ConflictException('Setting is read-only');

      const newValue = parseSettingValue(key, value);
      if (newValue === undefined)
        throw new BadRequestException(`Invalid value for ${key}`);
      if (isDeepStrictEqual(setting.value, newValue))
        return settingResponse(setting);

      const updated = await tx.siteSetting.update({
        where: { key },
        data: { value: newValue },
        select: settingFields,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          ipAddress: actor.ipAddress,
          action: AdminAuditAction.SettingUpdated,
          entityType: AdminAuditEntity.SiteSetting,
          entityId: key,
          details: {
            previousValue: parseSettingValue(key, setting.value) ?? null,
            newValue,
          },
        },
        tx,
      );
      return settingResponse(updated);
    });
  }
}
