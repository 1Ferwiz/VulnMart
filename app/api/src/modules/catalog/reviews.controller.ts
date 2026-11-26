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
import { ListReviewsDto } from './dto/catalog-query.dto';
import { ReviewDto } from './dto/catalog-write.dto';
import { ReviewsService } from './reviews.service';

@Controller('v1/products/:id/reviews')
@UseInterceptors(RequestBodyFieldsInterceptor)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @UseGuards(MaintenanceGuard)
  list(@Param('id', ParseUUIDPipe) id: string, @Query() query: ListReviewsDto) {
    return this.reviews.list(id, query);
  }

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

@Controller('v1/admin/reviews')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@Roles([Role.ADMIN])
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reviews.moderate(catalogActor(request), id);
  }
}
