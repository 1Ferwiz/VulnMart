import { Controller, Get, Header } from '@nestjs/common';

import { SettingsPolicyService } from './settings-policy.service';

@Controller('v1/settings')
export class SettingsController {
  constructor(private readonly policy: SettingsPolicyService) {}

  @Get('public')
  @Header('Cache-Control', 'no-store')
  getPublicSettings() {
    return this.policy.publicSettings();
  }
}
