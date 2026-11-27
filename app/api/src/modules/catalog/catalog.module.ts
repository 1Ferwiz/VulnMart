import { Module } from '@nestjs/common';

import { AdminModule } from '../admin/admin.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { CatalogAccessService } from './catalog-access';
import {
  AdminCategoriesController,
  CategoriesController,
} from './categories.controller';
import { CategoriesService } from './categories.service';
import {
  ProductsController,
  SellerProductsController,
} from './products.controller';
import { ProductsService } from './products.service';
import {
  AdminReviewsController,
  ReviewsController,
} from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({
  imports: [AuthModule, AdminModule, AuditModule, SettingsModule],
  controllers: [
    CategoriesController,
    AdminCategoriesController,
    ProductsController,
    SellerProductsController,
    ReviewsController,
    AdminReviewsController,
  ],
  providers: [
    CatalogAccessService,
    CategoriesService,
    ProductsService,
    ReviewsService,
  ],
  exports: [CatalogAccessService],
})
export class CatalogModule {}
