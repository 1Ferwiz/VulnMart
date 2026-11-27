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
import {
  ListProductsDto,
  ListSellerProductsDto,
} from './dto/catalog-query.dto';
import { ProductDto } from './dto/catalog-write.dto';
import { ProductsService } from './products.service';

@ApiTags('Catalog')
@Controller('v1/products')
@UseGuards(MaintenanceGuard)
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @ApiContract({
    summary: 'List public products',
    schema: responseSchemas.publicProducts,
    maintenance: true,
    errors: [400, 503],
  })
  @Get()
  list(@Query() query: ListProductsDto) {
    return this.products.listPublic(query);
  }

  @ApiContract({
    summary: 'Get a public product',
    schema: responseSchemas.publicProduct,
    maintenance: true,
    uuidParam: 'id',
    errors: [400, 404, 503],
  })
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.products.getPublic(id);
  }
}

@ApiTags('Seller catalog')
@Controller('v1/seller/products')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
@Roles([Role.SELLER])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class SellerProductsController {
  constructor(private readonly products: ProductsService) {}

  @ApiContract({
    summary: 'List products owned by the current seller',
    schema: responseSchemas.ownedProducts,
    roles: [Role.SELLER],
    maintenance: true,
    errors: [400, 401, 403, 503],
  })
  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListSellerProductsDto,
  ) {
    return this.products.listOwned(catalogActor(request).id, query);
  }

  @ApiContract({
    summary: 'Get an owned product',
    schema: responseSchemas.ownedProduct,
    roles: [Role.SELLER],
    maintenance: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 503],
  })
  @Get(':id')
  get(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.getOwned(catalogActor(request).id, id);
  }

  @ApiContract({
    summary: 'Create a product for the current seller',
    schema: responseSchemas.ownedProduct,
    status: 201,
    roles: [Role.SELLER],
    maintenance: true,
    origin: true,
    errors: [400, 401, 403, 404, 503],
  })
  @ApiExtraModels(ProductDto)
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(ProductDto) },
        {
          type: 'object',
          required: ['name', 'description', 'price', 'categoryId'],
        },
      ],
    },
  })
  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: ProductDto) {
    return this.products.create(catalogActor(request), dto);
  }

  @ApiContract({
    summary: 'Update an owned product',
    schema: responseSchemas.ownedProduct,
    roles: [Role.SELLER],
    maintenance: true,
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 503],
  })
  @ApiExtraModels(ProductDto)
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(ProductDto) },
        { type: 'object', minProperties: 1 },
      ],
    },
  })
  @Patch(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductDto,
  ) {
    return this.products.update(catalogActor(request), id, dto);
  }

  @ApiContract({
    summary: 'Deactivate an owned product',
    status: 204,
    roles: [Role.SELLER],
    maintenance: true,
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 503],
  })
  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.remove(catalogActor(request), id);
  }
}
