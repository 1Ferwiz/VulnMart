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
import { ListReviewsDto } from './dto/catalog-query.dto';
import { ReviewDto } from './dto/catalog-write.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('Catalog')
@Controller('v1/products/:id/reviews')
@UseInterceptors(RequestBodyFieldsInterceptor)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @ApiContract({
    summary: 'List public product reviews',
    schema: responseSchemas.reviews,
    uuidParam: 'id',
    maintenance: true,
    errors: [400, 404, 503],
  })
  @Get()
  @UseGuards(MaintenanceGuard)
  list(@Param('id', ParseUUIDPipe) id: string, @Query() query: ListReviewsDto) {
    return this.reviews.list(id, query);
  }

  @ApiContract({
    summary: 'Create a review for the current customer',
    schema: responseSchemas.review,
    status: 201,
    roles: [Role.CUSTOMER],
    maintenance: true,
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 409, 503],
  })
  @ApiExtraModels(ReviewDto)
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(ReviewDto) },
        { type: 'object', required: ['rating', 'body'] },
      ],
    },
  })
  @Post()
  @UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
  @Roles([Role.CUSTOMER])
  create(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewDto,
  ) {
    return this.reviews.create(catalogActor(request), id, dto);
  }

  @ApiContract({
    summary: 'Update the current review',
    schema: responseSchemas.review,
    roles: [Role.CUSTOMER],
    maintenance: true,
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 503],
  })
  @ApiExtraModels(ReviewDto)
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(ReviewDto) },
        { type: 'object', minProperties: 1 },
      ],
    },
  })
  @Patch('me')
  @UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
  @Roles([Role.CUSTOMER])
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewDto,
  ) {
    return this.reviews.update(catalogActor(request), id, dto);
  }

  @ApiContract({
    summary: 'Delete the current review',
    status: 204,
    roles: [Role.CUSTOMER],
    maintenance: true,
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 503],
  })
  @Delete('me')
  @HttpCode(204)
  @UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
  @Roles([Role.CUSTOMER])
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reviews.removeOwned(catalogActor(request), id);
  }
}

@ApiTags('Administration')
@Controller('v1/admin/reviews')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@Roles([Role.ADMIN])
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @ApiContract({
    summary: 'Remove a review as an administrator',
    status: 204,
    roles: [Role.ADMIN],
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404],
  })
  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reviews.moderate(catalogActor(request), id);
  }
}
