import { Injectable } from '@nestjs/common';
import type { CanActivate } from '@nestjs/common';

import { SettingsPolicyService } from './settings-policy.service';

@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(private readonly policy: SettingsPolicyService) {}

  async canActivate(): Promise<boolean> {
    await this.policy.assertMarketplaceAvailable();
    return true;
  }
}
