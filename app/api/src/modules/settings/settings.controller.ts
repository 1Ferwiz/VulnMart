import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';

import { SettingsPolicyService } from './settings-policy.service';

@ApiTags('Settings')
@Controller('v1/settings')
export class SettingsController {
  constructor(private readonly policy: SettingsPolicyService) {}

  @ApiContract({
    summary: 'Get public marketplace settings',
    schema: responseSchemas.publicSettings,
  })
  @Get('public')
  @Header('Cache-Control', 'no-store')
  getPublicSettings() {
    return this.policy.publicSettings();
  }
}
