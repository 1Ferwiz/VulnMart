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
import { ApiTags } from '@nestjs/swagger';
import {
  ApiContract,
  csvResponse,
  responseSchemas,
} from '../../openapi/response-schemas';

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

@ApiTags('Transactions')
@Controller('v1/checkout')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
@Roles([Role.CUSTOMER])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  @ApiContract({
    summary: 'Check out the current cart',
    schema: responseSchemas.orderDetail,
    status: 201,
    roles: [Role.CUSTOMER],
    maintenance: true,
    origin: true,
    description: 'Send an empty JSON object if no coupon is used.',
    errors: [400, 401, 403, 404, 409, 503],
  })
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

@ApiTags('Transactions')
@Controller('v1/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @ApiContract({
    summary: 'List orders for the current customer',
    schema: responseSchemas.orders,
    roles: [Role.CUSTOMER],
    maintenance: true,
    errors: [400, 401, 403, 503],
  })
  @Get()
  @UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
  @Roles([Role.CUSTOMER])
  list(@Req() request: AuthenticatedRequest, @Query() query: PaginationDto) {
    return this.orders.list(transactionActor(request).id, query);
  }

  @ApiContract({
    summary: 'Get order details by ID',
    schema: responseSchemas.orderDetail,
    auth: 'session',
    uuidParam: 'id',
    maintenance: true,
    errors: [400, 401, 404, 503],
  })
  @Get(':id')
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  get(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.get(transactionActor(request).id, id);
  }

  @ApiContract({
    summary: 'Download an order invoice as CSV',
    response: csvResponse,
    auth: 'session',
    uuidParam: 'id',
    maintenance: true,
    errors: [400, 401, 404, 503],
  })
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

@ApiTags('Administration')
@Controller('v1/admin/orders')
@UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard)
@Roles([Role.ADMIN])
@UseInterceptors(RequestBodyFieldsInterceptor)
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @ApiContract({
    summary: 'Update order fulfillment status',
    schema: responseSchemas.order,
    roles: [Role.ADMIN],
    origin: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 409],
  })
  @Patch(':id/status')
  updateStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderStatusDto,
  ) {
    return this.orders.updateStatus(transactionActor(request), id, dto.status);
  }
}
