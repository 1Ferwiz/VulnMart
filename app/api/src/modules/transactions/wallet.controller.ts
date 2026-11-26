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
import { RequestBodyFieldsInterceptor } from '../../common/request-body-fields.interceptor';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { MaintenanceGuard } from '../settings/maintenance.guard';
import { WalletTransferDto } from './dto/transaction.dto';
import { transactionActor } from './transaction-access';
import { WalletService } from './wallet.service';

@Controller('v1/wallet')
@UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
@UseInterceptors(RequestBodyFieldsInterceptor)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  get(@Req() request: AuthenticatedRequest, @Query() query: PaginationDto) {
    return this.wallet.get(transactionActor(request).id, query);
  }

  @Post('transfer')
  transfer(
    @Req() request: AuthenticatedRequest,
    @Body() dto: WalletTransferDto,
  ) {
    return this.wallet.transfer(transactionActor(request), dto);
  }
}
