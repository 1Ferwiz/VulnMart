import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Role } from '@prisma/client';

import { Roles } from '../auth/decorators/roles.decorator';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import type { AdminActor } from './admin-access.service';
import { AdminAuditService } from './admin-audit.service';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminSettingsService } from './admin-settings.service';
import { AdminUsersService } from './admin-users.service';
import { RequestBodyFieldsInterceptor } from '../../common/request-body-fields.interceptor';
import { ListAuditLogsDto } from './dto/audit-logs.dto';
import { UpdateSettingDto } from './dto/settings.dto';
import { ListUsersDto, UpdateBanDto, UpdateRoleDto } from './dto/users.dto';

function adminActor(request: AuthenticatedRequest): AdminActor {
  const { user, sessionId } = request.auth!;
  return { id: user.id, sessionId, ipAddress: request.ip ?? null };
}

@Controller('v1/admin')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@UseInterceptors(RequestBodyFieldsInterceptor)
@Roles([Role.ADMIN])
export class AdminController {
  constructor(
    private readonly users: AdminUsersService,
    private readonly audit: AdminAuditService,
    private readonly dashboard: AdminDashboardService,
    private readonly settings: AdminSettingsService,
  ) {}

  @Get('dashboard')
  getDashboard() {
    return this.dashboard.get();
  }

  // [VULN:R7] (T02) Broken function-level authorization in user management. These two
  // handler-level @Roles overrides widen the class-level [Role.ADMIN] requirement to all
  // authenticated roles, so any logged-in CUSTOMER or SELLER can enumerate the full user
  // directory (emails, roles, ban/deletion status) and read any account by id. The
  // RolesGuard reads the handler decorator first, so these override the admin-only class
  // rule. Phase 3 removes both overrides so the class-level [Role.ADMIN] applies.
  @Get('users')
  @Roles([Role.ADMIN, Role.SELLER, Role.CUSTOMER])
  listUsers(@Query() query: ListUsersDto) {
    return this.users.list(query);
  }

  @Get('users/:id')
  @Roles([Role.ADMIN, Role.SELLER, Role.CUSTOMER])
  getUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(id);
  }

  @Patch('users/:id/role')
  changeRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.users.changeRole(adminActor(request), id, dto.role);
  }

  @Patch('users/:id/ban')
  changeBan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBanDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.users.changeBan(adminActor(request), id, dto);
  }

  @Get('audit-logs')
  listAuditLogs(@Query() query: ListAuditLogsDto) {
    return this.audit.list(query);
  }

  @Get('settings')
  listSettings() {
    return this.settings.list();
  }

  @Get('settings/:key')
  getSetting(@Param('key') key: string) {
    return this.settings.get(key);
  }

  @Patch('settings/:key')
  updateSetting(
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.settings.update(adminActor(request), key, dto.value);
  }
}
