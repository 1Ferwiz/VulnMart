import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../infrastructure/database/prisma.service';
import { parseSettingValue, SettingKey, settingKeys } from './setting-values';

@Injectable()
export class SettingsPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  async assertRegistrationEnabled(tx: Prisma.TransactionClient) {
    // Hold the policy stable until the account, wallet and cart are committed.
    const [setting] = await tx.$queryRaw<{ value: Prisma.JsonValue }[]>`
      SELECT value FROM "SiteSetting" WHERE key = ${SettingKey.Registration} FOR SHARE
    `;
    if (
      setting &&
      parseSettingValue(SettingKey.Registration, setting.value)?.enabled !==
        true
    ) {
      throw new ForbiddenException('Registration is disabled');
    }
  }

  async assertMarketplaceAvailable() {
    const setting = await this.prisma.siteSetting.findUnique({
      where: { key: SettingKey.Maintenance },
      select: { value: true },
    });
    if (
      setting &&
      parseSettingValue(SettingKey.Maintenance, setting.value)?.enabled !==
        false
    ) {
      throw new ServiceUnavailableException(
        'Marketplace maintenance is in progress',
      );
    }
  }

  async publicSettings() {
    const rows = await this.prisma.siteSetting.findMany({
      where: { key: { in: settingKeys } },
      select: { key: true, value: true },
    });
    const values = new Map(rows.map(({ key, value }) => [key, value]));
    const branding = parseSettingValue(
      SettingKey.Branding,
      values.get(SettingKey.Branding),
    );
    const currency = parseSettingValue(
      SettingKey.Currency,
      values.get(SettingKey.Currency),
    );
    const registration = parseSettingValue(
      SettingKey.Registration,
      values.get(SettingKey.Registration),
    );
    const maintenance = parseSettingValue(
      SettingKey.Maintenance,
      values.get(SettingKey.Maintenance),
    );
    return {
      branding: branding ?? {
        name: 'VulnMart',
        tagline: 'Your marketplace for everything',
      },
      currency: currency ?? { code: 'EGP', symbol: 'EGP' },
      registration: {
        enabled: registration?.enabled ?? !values.has(SettingKey.Registration),
      },
      maintenance: {
        enabled: maintenance?.enabled ?? values.has(SettingKey.Maintenance),
      },
    };
  }
}
