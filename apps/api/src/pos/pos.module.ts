import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { CompanyModule } from '../company/company.module';
import { RestaurantModule } from '../restaurant/restaurant.module';
import { BomModule } from '../bom/bom.module';
import { FinanceModule } from '../finance/finance.module';
import { PosController } from './pos.controller';
import { PosSessionService } from './pos-session.service';
import { PosCartService } from './pos-cart.service';
import { SalesService } from './sales.service';
import { ReceiptService } from './receipt.service';

@Module({
  imports: [
    AuthModule,
    DatabaseModule,
    AuditModule,
    CatalogModule,
    InventoryModule,
    PromotionsModule,
    LoyaltyModule,
    CompanyModule,
    RestaurantModule,
    BomModule,
    FinanceModule,
  ],
  controllers: [PosController],
  providers: [PosSessionService, PosCartService, SalesService, ReceiptService],
  exports: [PosSessionService, PosCartService, SalesService, ReceiptService],
})
export class PosModule {}
