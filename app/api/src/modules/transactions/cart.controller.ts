import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';

import { RequestBodyFieldsInterceptor } from '../../common/request-body-fields.interceptor';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { MaintenanceGuard } from '../settings/maintenance.guard';
import { CartService } from './cart.service';
import { CartQuantityDto } from './dto/transaction.dto';
import { transactionActor } from './transaction-access';

@ApiTags('Transactions')
@Controller('v1/cart')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
@Roles([Role.CUSTOMER])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @ApiContract({
    summary: 'Get the current cart',
    schema: responseSchemas.cart,
    roles: [Role.CUSTOMER],
    maintenance: true,
    errors: [401, 403, 404, 503],
  })
  @Get()
  get(@Req() request: AuthenticatedRequest) {
    return this.cart.get(transactionActor(request).id);
  }

  @ApiContract({
    summary: 'Set the quantity of a cart item',
    schema: responseSchemas.cart,
    roles: [Role.CUSTOMER],
    maintenance: true,
    origin: true,
    uuidParam: 'productId',
    errors: [400, 401, 403, 404, 409, 503],
  })
  @Put('items/:productId')
  put(
    @Req() request: AuthenticatedRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() { quantity }: CartQuantityDto,
  ) {
    return this.cart.put(transactionActor(request), productId, quantity);
  }

  @ApiContract({
    summary: 'Remove a cart item',
    status: 204,
    roles: [Role.CUSTOMER],
    maintenance: true,
    origin: true,
    uuidParam: 'productId',
    errors: [400, 401, 403, 404, 503],
  })
  @Delete('items/:productId')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.cart.remove(transactionActor(request), productId);
  }
}
