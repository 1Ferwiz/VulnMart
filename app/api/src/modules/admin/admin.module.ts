import { Module } from '@nestjs/common';

import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { AdminAccessService } from './admin-access.service';
import { AdminAuditService } from './admin-audit.service';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminSettingsService } from './admin-settings.service';
import { AdminUsersService } from './admin-users.service';
import { AdminController } from './admin.controller';
import { LegacyAdminUsersController } from './legacy-admin-users.controller';

@Module({
  imports: [AuthModule, AuditModule],
  exports: [AdminAccessService],
  controllers: [AdminController, LegacyAdminUsersController],
  providers: [
    AdminAccessService,
    AdminAuditService,
    AdminDashboardService,
    AdminSettingsService,
    AdminUsersService,
  ],
})
export class AdminModule {}
