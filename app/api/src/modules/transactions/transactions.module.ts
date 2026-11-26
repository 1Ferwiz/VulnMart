import { Module } from '@nestjs/common';

import { AdminModule } from '../admin/admin.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import {
  AdminOrdersController,
  CheckoutController,
  OrdersController,
} from './orders.controller';
import { OrdersService } from './orders.service';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({
  imports: [AuthModule, SettingsModule, AdminModule, AuditModule],
  controllers: [
    CartController,
    WalletController,
    CheckoutController,
    OrdersController,
    AdminOrdersController,
  ],
  providers: [CartService, WalletService, CheckoutService, OrdersService],
})
export class TransactionsModule {}
