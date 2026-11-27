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
import {
  ApiBody,
  ApiExtraModels,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';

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

@ApiTags('Catalog')
@Controller('v1/categories')
@UseGuards(MaintenanceGuard)
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @ApiContract({
    summary: 'List public categories',
    schema: responseSchemas.categories,
    maintenance: true,
    errors: [503],
  })
  @Get()
  list() {
    return this.categories.list();
  }

  @ApiContract({
    summary: 'Get a public category',
    schema: responseSchemas.category,
    maintenance: true,
    uuidParam: 'id',
    errors: [400, 404, 503],
  })
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.categories.get(id);
  }
}

@ApiTags('Administration')
@Controller('v1/admin/categories')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@Roles([Role.ADMIN])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @ApiContract({
    summary: 'Create a category',
    schema: responseSchemas.category,
    status: 201,
    roles: [Role.ADMIN],
    origin: true,
    errors: [400, 401, 403, 409],
  })
  @ApiExtraModels(CategoryDto)
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(CategoryDto) },
        { type: 'object', required: ['name'] },
      ],
    },
  })
  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CategoryDto) {
    return this.categories.create(catalogActor(request), dto);
  }

  @ApiContract({
    summary: 'Update a category',
    schema: responseSchemas.category,
    roles: [Role.ADMIN],
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 409],
  })
  @ApiExtraModels(CategoryDto)
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(CategoryDto) },
        { type: 'object', minProperties: 1 },
      ],
    },
  })
  @Patch(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CategoryDto,
  ) {
    return this.categories.update(catalogActor(request), id, dto);
  }

  @ApiContract({
    summary: 'Delete an unused category',
    status: 204,
    roles: [Role.ADMIN],
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 409],
  })
  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categories.remove(catalogActor(request), id);
  }
}
