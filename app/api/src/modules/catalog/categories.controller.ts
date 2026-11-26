import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Role } from '@prisma/client';

import { RequestBodyFieldsInterceptor } from '../../common/request-body-fields.interceptor';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { MaintenanceGuard } from '../settings/maintenance.guard';
import { catalogActor } from './catalog-access';
import { CategoriesService } from './categories.service';
import { CategoryDto } from './dto/catalog-write.dto';

@Controller('v1/categories')
@UseGuards(MaintenanceGuard)
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  list() {
    return this.categories.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.categories.get(id);
  }
}

@Controller('v1/admin/categories')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@Roles([Role.ADMIN])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CategoryDto) {
    return this.categories.create(catalogActor(request), dto);
  }

  @Patch(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CategoryDto,
  ) {
    return this.categories.update(catalogActor(request), id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categories.remove(catalogActor(request), id);
  }
}
