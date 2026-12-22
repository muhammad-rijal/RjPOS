import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import { SensitiveDataInterceptor } from '../common/security/sensitive-data.interceptor';
import { OutletAccessService } from '../auth/outlet-access.guard';
import { CustomerCreditService } from './customer-credit.service';
import { ArApService } from './ar-ap.service';
import { BillingService } from './billing.service';
import { StatementAgingService } from './statement-aging.service';
import { ReportingService } from './reporting.service';
import { MarketingInsightsService } from './marketing-insights.service';
import {
  AgingQueryDto,
  AllocatePaymentDto,
  ApplyCreditNoteDto,
  ArQueryDto,
  CheckCreditLimitDto,
  CreateConsolidatedBillingDto,
  CreateCreditNoteDto,
  ReportFilterDto,
  StatementQueryDto,
} from './finance.dto';

@ApiTags('Finance')
@ApiBearerAuth('bearer')
@Controller('finance')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UseInterceptors(SensitiveDataInterceptor)
export class FinanceController {
  constructor(
    @Inject(CustomerCreditService) private readonly credit: CustomerCreditService,
    @Inject(ArApService) private readonly arAp: ArApService,
    @Inject(BillingService) private readonly billing: BillingService,
    @Inject(StatementAgingService) private readonly statementAging: StatementAgingService,
    @Inject(ReportingService) private readonly reporting: ReportingService,
    @Inject(MarketingInsightsService) private readonly marketingInsights: MarketingInsightsService,
    @Inject(OutletAccessService) private readonly outletAccess: OutletAccessService,
  ) {}

  // =========================================================================
  // CUSTOMER CREDIT & TOP (M4-001, M4-002)
  // =========================================================================

  @Post('credit-check')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Evaluate customer credit limit, TOP eligibility, and due date' })
  checkCredit(@Req() req: AuthenticatedRequest, @Body() dto: CheckCreditLimitDto) {
    return this.credit.evaluateCreditEligibility(req.user.organizationId, dto, req.user.sub);
  }

  @Post('credit-otp/request')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Request an OTP sent to customer for Terms of Payment (TOP) credit authorization' })
  requestCreditOtp(@Req() req: AuthenticatedRequest, @Body() body: { customerId: string }) {
    return this.credit.requestCreditOtp(req.user.organizationId, body.customerId);
  }

  @Post('credit-otp/verify')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Verify OTP for Terms of Payment (TOP) credit authorization' })
  verifyCreditOtp(
    @Req() req: AuthenticatedRequest,
    @Body() body: { customerId: string; otpCode: string },
  ) {
    return this.credit.verifyCreditOtp(req.user.organizationId, body.customerId, body.otpCode);
  }


  // =========================================================================
  // ACCOUNTS RECEIVABLE & PAYMENT ALLOCATION (M4-003, M4-004)
  // =========================================================================

  @Get('ar/debts')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'List customer open/overdue AR debts with filters' })
  listCustomerDebts(@Req() req: AuthenticatedRequest, @Query() query: ArQueryDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.arAp.listCustomerDebts(req.user.organizationId, query, allowedOutletIds);
  }

  @Post('ar/allocate-payment')
  @RequirePermissions('finance.manage')
  @ApiOperation({ summary: 'Allocate single customer payment across one or multiple open invoices' })
  allocateCustomerPayment(
    @Req() req: AuthenticatedRequest,
    @Body() dto: AllocatePaymentDto,
  ) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user);
    return this.arAp.allocateCustomerPayment(req.user.organizationId, req.user.sub, dto, activeOutletId);
  }

  // =========================================================================
  // CREDIT NOTES (M4-006)
  // =========================================================================

  @Post('credit-notes')
  @RequirePermissions('finance.manage')
  @ApiOperation({ summary: 'Create a new Credit Note for customer' })
  createCreditNote(@Req() req: AuthenticatedRequest, @Body() dto: CreateCreditNoteDto) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user, dto.outletId);
    return this.billing.createCreditNote(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: activeOutletId,
    });
  }

  @Get('credit-notes')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'List Credit Notes' })
  listCreditNotes(
    @Req() req: AuthenticatedRequest,
    @Query('customerId') customerId?: string,
    @Query('outletId') outletId?: string,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.billing.listCreditNotes(req.user.organizationId, customerId, allowedOutletIds);
  }

  @Post('credit-notes/:id/approve')
  @RequirePermissions('finance.manage')
  @ApiOperation({ summary: 'Approve a draft Credit Note' })
  approveCreditNote(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { supervisorPin?: string; supervisorUserId?: string },
  ) {
    return this.billing.approveCreditNote(
      req.user.organizationId,
      req.user.sub,
      id,
      body.supervisorPin,
      body.supervisorUserId,
      req.user.allowedOutletIds,
    );
  }

  @Post('credit-notes/:id/apply')
  @RequirePermissions('finance.manage')
  @ApiOperation({ summary: 'Apply Credit Note towards an open sales invoice' })
  applyCreditNote(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: ApplyCreditNoteDto,
  ) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user);
    return this.billing.applyCreditNoteToInvoice(req.user.organizationId, req.user.sub, id, dto, activeOutletId);
  }

  // =========================================================================
  // CONSOLIDATED BILLING (M4-005)
  // =========================================================================

  @Post('consolidated-billings')
  @RequirePermissions('finance.manage')
  @ApiOperation({ summary: 'Consolidate multiple sales invoices into a single bill' })
  createConsolidatedBilling(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateConsolidatedBillingDto,
  ) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user, dto.outletId);
    return this.billing.createConsolidatedBilling(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: activeOutletId,
    });
  }

  @Get('consolidated-billings')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'List consolidated billing statements' })
  listConsolidatedBillings(
    @Req() req: AuthenticatedRequest,
    @Query('customerId') customerId?: string,
    @Query('outletId') outletId?: string,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.billing.listConsolidatedBillings(req.user.organizationId, customerId, allowedOutletIds);
  }

  // =========================================================================
  // STATEMENTS & AGING (M4-007, M4-008)
  // =========================================================================

  @Get('statements/customer/:customerId')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'Customer Statement of Account (Running Balance Ledger)' })
  getCustomerStatement(
    @Req() req: AuthenticatedRequest,
    @Param('customerId') customerId: string,
    @Query() query: StatementQueryDto,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.statementAging.getCustomerStatement(req.user.organizationId, customerId, query, allowedOutletIds);
  }

  @Get('statements/supplier/:supplierId')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'Supplier Statement of Account' })
  getSupplierStatement(
    @Req() req: AuthenticatedRequest,
    @Param('supplierId') supplierId: string,
    @Query() query: StatementQueryDto,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.statementAging.getSupplierStatement(req.user.organizationId, supplierId, query, allowedOutletIds);
  }

  @Get('aging/ar')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'Accounts Receivable Aging Matrix (0-30, 31-60, 61-90, >90)' })
  getArAging(@Req() req: AuthenticatedRequest, @Query() query: AgingQueryDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.statementAging.getArAgingReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('aging/ap')
  @RequirePermissions('finance.view')
  @ApiOperation({ summary: 'Accounts Payable Aging Matrix' })
  getApAging(@Req() req: AuthenticatedRequest, @Query() query: AgingQueryDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.statementAging.getApAgingReport(req.user.organizationId, query, allowedOutletIds);
  }

  // =========================================================================
  // CORE REPORTING & EXPORT (M4-009, M4-010, M4-011)
  // =========================================================================

  @Get('reports/sales')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Multi-dimension Sales & Revenue Report' })
  getSalesReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getSalesReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/sessions')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Cashier Sessions & Cash Discrepancy Reconciliation Report' })
  getSessionReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getCashierSessionReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/inventory-valuation')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Inventory Stock Valuation & Availability Report' })
  getInventoryValuation(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getInventoryValuationReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/promotions')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Promotions, Vouchers & Discount Expenditure Report (M5-009)' })
  getPromotionReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getPromotionReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/loyalty')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Loyalty Points Activity & Reward Liability Report (M5-010)' })
  getLoyaltyReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getLoyaltyReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/profit-loss')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Gross Profit, COGS, Margin & Realized P&L Report (M5-011)' })
  getProfitAndLoss(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getProfitAndLossReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/margin-analysis')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Product & Category Margin Analysis Report (M5-011)' })
  getMarginAnalysis(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getMarginAnalysisReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/procurement')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Procurement, Supplier Fulfillment & Spend Performance Report' })
  getProcurementReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getProcurementReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/customer-cohort')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Customer Cohort, Top Spenders & Loyalty Liability Report' })
  getCustomerCohortReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getCustomerCohortReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/tax-service')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Tax, Service Charge & Packaging Fee Collection Report' })
  getTaxServiceReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getTaxServiceReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/discounts-void')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Discounts, Promotions & Void Transaction Audit Report' })
  getDiscountVoidReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getDiscountVoidReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/petty-cash')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Petty Cash & Cash Drawer Adjustments (Cash In / Out) Report' })
  getPettyCashReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getPettyCashReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/kitchen-waste')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Kitchen Food Waste & Loss Tracking Report' })
  getKitchenWasteReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getKitchenWasteReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/stock-movements')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Stock Movement Ledger, Inventory Flow & Opname Discrepancy Report' })
  getStockMovementsReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getStockMovementReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/payment-reconciliation')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Payment Reconciliation, Payment Channels & MDR Settlement Report' })
  getPaymentReconciliationReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getPaymentReconciliationReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/table-occupancy')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Table Occupancy, Turnaround & Dining Type Revenue Report (Restaurant Mode)' })
  getTableOccupancyReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getTableOccupancyReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/kitchen-speed')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Kitchen Prep Time, Station Bottleneck & Speed of Service Report (Restaurant Mode)' })
  getKitchenSpeedReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getKitchenSpeedReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('reports/manufacturing')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Manufacturing Order, Recipe Variance & Material Consumption Report' })
  getManufacturingReport(@Req() req: AuthenticatedRequest, @Query() query: ReportFilterDto) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, query.outletId);
    return this.reporting.getManufacturingReport(req.user.organizationId, query, allowedOutletIds);
  }

  @Get('marketing/insights')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Smart Marketing Intelligence, Market Basket & Strategy Recommendations' })
  getMarketingInsights(@Req() req: AuthenticatedRequest, @Query('outletId') outletId?: string) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.marketingInsights.getMarketingInsights(req.user.organizationId, outletId, allowedOutletIds);
  }
}
