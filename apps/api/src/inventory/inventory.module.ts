import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { CompanyModule } from '../company/company.module';
import { InventoryService } from './inventory.service';
import { ProcurementService } from './procurement.service';
import { InventoryController } from './inventory.controller';

@Module({
  imports: [AuthModule, DatabaseModule, AuditModule, CompanyModule],
  controllers: [InventoryController],
  providers: [InventoryService, ProcurementService],
  exports: [InventoryService, ProcurementService],
})
export class InventoryModule {}
