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
  Query,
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
import {
  ListProductsDto,
  ListSellerProductsDto,
} from './dto/catalog-query.dto';
import { ProductDto } from './dto/catalog-write.dto';
import { ProductsService } from './products.service';

@Controller('v1/products')
@UseGuards(MaintenanceGuard)
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(@Query() query: ListProductsDto) {
    return this.products.listPublic(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.products.getPublic(id);
  }
}

@Controller('v1/seller/products')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
@Roles([Role.SELLER])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class SellerProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListSellerProductsDto,
  ) {
    return this.products.listOwned(catalogActor(request).id, query);
  }

  @Get(':id')
  get(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.getOwned(catalogActor(request).id, id);
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: ProductDto) {
    return this.products.create(catalogActor(request), dto);
  }

  @Patch(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductDto,
  ) {
    return this.products.update(catalogActor(request), id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.remove(catalogActor(request), id);
  }
}
