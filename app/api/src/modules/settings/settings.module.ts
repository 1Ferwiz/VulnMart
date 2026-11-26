import { Module } from '@nestjs/common';

import { MaintenanceGuard } from './maintenance.guard';
import { SettingsController } from './settings.controller';
import { SettingsPolicyService } from './settings-policy.service';

@Module({
  controllers: [SettingsController],
  providers: [SettingsPolicyService, MaintenanceGuard],
  exports: [SettingsPolicyService, MaintenanceGuard],
})
export class SettingsModule {}
