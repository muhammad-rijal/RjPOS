import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { PricingService } from './pricing.service';
import { CatalogController } from './catalog.controller';
import { DatabaseModule } from '../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, DatabaseModule, AuditModule],
  controllers: [CatalogController],
  providers: [CatalogService, PricingService],
  exports: [CatalogService, PricingService],
})
export class CatalogModule {}
