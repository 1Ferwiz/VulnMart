import type { Prisma } from '@prisma/client';

export enum SettingKey {
  Branding = 'marketplace.branding',
  Registration = 'registration.policy',
  Currency = 'commerce.currency',
  Maintenance = 'maintenance.mode',
}

export interface SettingValues {
  [SettingKey.Branding]: { name: string; tagline: string };
  [SettingKey.Registration]: { enabled: boolean };
  [SettingKey.Currency]: { code: string; symbol: string };
  [SettingKey.Maintenance]: { enabled: boolean };
}

export const settingKeys = Object.values(SettingKey);
const supportedSettings: ReadonlySet<string> = new Set(settingKeys);

export function isSettingKey(key: string): key is SettingKey {
  return supportedSettings.has(key);
}

export function isEditable(key: SettingKey): boolean {
  return key !== SettingKey.Currency;
}

export function validPlainText(
  value: unknown,
  maxLength: number,
): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    Array.from(value).length <= maxLength &&
    !/[<>\p{Cc}]/u.test(value)
  );
}

export function parseSettingValue<K extends SettingKey>(
  key: K,
  value: unknown,
): SettingValues[K] | undefined;
export function parseSettingValue(
  key: SettingKey,
  value: unknown,
): Prisma.InputJsonObject | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return;
  const fields = Object.keys(value);
  const { name, tagline, code, symbol, enabled } = value as Record<
    string,
    unknown
  >;

  switch (key) {
    case SettingKey.Branding:
      if (
        fields.length === 2 &&
        validPlainText(name, 100) &&
        validPlainText(tagline, 250)
      ) {
        return { name, tagline };
      }
      break;
    case SettingKey.Currency:
      if (fields.length === 2 && code === 'EGP' && validPlainText(symbol, 12)) {
        return { code, symbol };
      }
      break;
    case SettingKey.Registration:
    case SettingKey.Maintenance:
      if (fields.length === 1 && typeof enabled === 'boolean')
        return { enabled };
      break;
  }
}
