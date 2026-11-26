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

@Controller('v1/cart')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
@Roles([Role.CUSTOMER])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@Req() request: AuthenticatedRequest) {
    return this.cart.get(transactionActor(request).id);
  }

  @Put('items/:productId')
  put(
    @Req() request: AuthenticatedRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() { quantity }: CartQuantityDto,
  ) {
    return this.cart.put(transactionActor(request), productId, quantity);
  }

  @Delete('items/:productId')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.cart.remove(transactionActor(request), productId);
  }
}
