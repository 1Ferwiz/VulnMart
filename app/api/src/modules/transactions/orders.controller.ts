import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Role } from '@prisma/client';

import { PaginationDto } from '../../common/pagination';
import { RequestBodyFieldsInterceptor } from '../../common/request-body-fields.interceptor';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { MaintenanceGuard } from '../settings/maintenance.guard';
import { CheckoutService } from './checkout.service';
import { CheckoutDto, OrderStatusDto } from './dto/transaction.dto';
import { OrdersService } from './orders.service';
import { transactionActor } from './transaction-access';

@Controller('v1/checkout')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
@Roles([Role.CUSTOMER])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @Post()
  checkout(@Req() request: AuthenticatedRequest, @Body() dto: CheckoutDto) {
    const body: unknown = request.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Send a JSON object for checkout');
    }
    return this.checkoutService.checkout(
      transactionActor(request),
      dto.couponCode,
    );
  }
}

@Controller('v1/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
  @Roles([Role.CUSTOMER])
  list(@Req() request: AuthenticatedRequest, @Query() query: PaginationDto) {
    return this.orders.list(transactionActor(request).id, query);
  }

  @Get(':id')
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  get(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.get(transactionActor(request).id, id);
  }

  @Get(':id/invoice')
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  async invoice(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const invoice = await this.orders.invoice(transactionActor(request).id, id);
    return new StreamableFile(Buffer.from(invoice.csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="invoice-' + invoice.id + '.csv"',
    });
  }
}

@Controller('v1/admin/orders')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@Roles([Role.ADMIN])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Patch(':id/status')
  updateStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderStatusDto,
  ) {
    return this.orders.updateStatus(transactionActor(request), id, dto.status);
  }
}
