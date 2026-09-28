import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { CompanyModule } from '../company/company.module';
import { CustomerCreditService } from './customer-credit.service';
import { ArApService } from './ar-ap.service';
import { BillingService } from './billing.service';
import { StatementAgingService } from './statement-aging.service';
import { ReportingService } from './reporting.service';
import { MarketingInsightsService } from './marketing-insights.service';
import { FinanceController } from './finance.controller';

@Module({
  imports: [AuthModule, DatabaseModule, AuditModule, CompanyModule],
  controllers: [FinanceController],
  providers: [
    CustomerCreditService,
    ArApService,
    BillingService,
    StatementAgingService,
    ReportingService,
    MarketingInsightsService,
  ],
  exports: [
    CustomerCreditService,
    ArApService,
    BillingService,
    StatementAgingService,
    ReportingService,
    MarketingInsightsService,
  ],
})
export class FinanceModule {}
