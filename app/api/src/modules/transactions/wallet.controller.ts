import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { PaginationDto } from '../../common/pagination';
import { ApiTags } from '@nestjs/swagger';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';
import { RequestBodyFieldsInterceptor } from '../../common/request-body-fields.interceptor';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { MaintenanceGuard } from '../settings/maintenance.guard';
import { WalletTransferDto } from './dto/transaction.dto';
import { transactionActor } from './transaction-access';
import { WalletService } from './wallet.service';

@ApiTags('Transactions')
@Controller('v1/wallet')
@UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
@UseInterceptors(RequestBodyFieldsInterceptor)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @ApiContract({
    summary: 'Get the current wallet and ledger',
    schema: responseSchemas.wallet,
    auth: 'session',
    maintenance: true,
    errors: [400, 401, 404, 503],
  })
  @Get()
  get(@Req() request: AuthenticatedRequest, @Query() query: PaginationDto) {
    return this.wallet.get(transactionActor(request).id, query);
  }

  @ApiContract({
    summary: 'Transfer funds from the current wallet',
    schema: responseSchemas.transfer,
    status: 201,
    auth: 'session',
    origin: true,
    maintenance: true,
    errors: [400, 401, 403, 404, 409, 503],
  })
  @Post('transfer')
  transfer(
    @Req() request: AuthenticatedRequest,
    @Body() dto: WalletTransferDto,
  ) {
    return this.wallet.transfer(transactionActor(request), dto);
  }
}
