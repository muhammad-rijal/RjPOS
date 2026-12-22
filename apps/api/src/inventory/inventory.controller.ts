import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { ProcurementService } from './procurement.service';
import { LogisticsService } from './logistics.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import { OutletAccessService } from '../auth/outlet-access.guard';
import {
  ApproveRequisitionRequesterDto,
  ApproveRequisitionSenderDto,
  AssignTransfersToBatchDto,
  BulkStockAdjustmentDto,
  ClosePurchaseOrderDto,
  CompleteDeliveryBatchDto,
  CreateDeliveryBatchDto,
  CreateProductLotDto,
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  CreatePurchaseReceiptDto,
  CreatePurchaseReturnDto,
  CreateReturnTransferDto,
  CreateStockOpnameDto,
  CreateStockRequisitionDto,
  CreateStockTransferDto,
  DispatchDeliveryBatchDto,
  ImportStockOpnameDto,
  PayPurchaseInvoiceDto,
  ReceiveTransferDto,
  ReconcileStockOpnameDto,
  RecordStockMovementDto,
  RejectStockRequisitionDto,
  ReleaseReservationDto,
  ReportDeliveryFailureDto,
  ReserveStockDto,
  UpdateDeliveryBatchDto,
  UpdateStockOpnameDto,
  UpdateStockRequisitionDto,
  ValidateReturnDto,
  VoidApPaymentDto,
  VoidPurchaseInvoiceDto,
} from './inventory.dto';

@ApiTags('Inventory')
@ApiBearerAuth('bearer')
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InventoryController {
  constructor(
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
    @Inject(ProcurementService) private readonly procurementService: ProcurementService,
    @Inject(LogisticsService) private readonly logisticsService: LogisticsService,
    @Inject(OutletAccessService) private readonly outletAccess: OutletAccessService,
  ) {}

  // =========================================================================
  // STOCK MOVEMENTS & BALANCES
  // =========================================================================

  @Get('inventory/balances')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List aggregated stock balances per warehouse and product' })
  listBalances(@Req() req: AuthenticatedRequest, @Query('warehouseId') warehouseId?: string) {
    return this.inventoryService.listStockBalances(
      req.user.organizationId,
      warehouseId,
      req.user.effectiveOutletIds,
    );
  }

  @Get('inventory/stock')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List aggregated stock balances per warehouse and product (alias)' })
  listStock(@Req() req: AuthenticatedRequest, @Query('warehouseId') warehouseId?: string) {
    return this.inventoryService.listStockBalances(
      req.user.organizationId,
      warehouseId,
      req.user.effectiveOutletIds,
    );
  }

  @Get('inventory/stock-summary-by-product')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get stock summary card per product for a date range (beginning, in, out, ending stock)' })
  getStockSummaryByProduct(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    return this.inventoryService.getStockSummaryByProduct(req.user.organizationId, {
      warehouseId,
      allowedOutletIds: req.user.effectiveOutletIds,
      startDate,
      endDate,
      categoryId,
      search,
    });
  }

  @Get('inventory/products/:productId/warehouses-stock')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get multi-warehouse stock breakdown for a specific product with lot details' })
  getProductWarehouseStockBreakdown(
    @Req() req: AuthenticatedRequest,
    @Param('productId') productId: string,
    @Query('variantId') variantId?: string,
  ) {
    return this.inventoryService.getProductWarehouseStockBreakdown(
      req.user.organizationId,
      productId,
      req.user.effectiveOutletIds,
      variantId,
    );
  }

  @Get('inventory/movements')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List chronological stock movements ledger' })
  listMovements(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('productId') productId?: string,
    @Query('variantId') variantId?: string,
    @Query('movementType') movementType?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.inventoryService.listStockMovements(req.user.organizationId, {
      warehouseId,
      allowedOutletIds: req.user.effectiveOutletIds,
      productId,
      variantId,
      movementType,
      startDate,
      endDate,
      page,
      limit,
    });
  }


  @Get('inventory/stock-card')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get stock card ledger statement for a product in a warehouse' })
  getStockCard(
    @Req() req: AuthenticatedRequest,
    @Query('productId') productId: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('variantId') variantId?: string,
  ) {
    return this.inventoryService.getStockCard(
      req.user.organizationId,
      productId,
      warehouseId,
      startDate,
      endDate,
      req.user.effectiveOutletIds,
      variantId,
    );
  }

  @Post('inventory/movements')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Record immutable stock movement entry in ledger' })
  @ApiBody({ type: RecordStockMovementDto })
  async recordMovement(@Req() req: AuthenticatedRequest, @Body() dto: RecordStockMovementDto) {
    // ANM-49: gudang wajib dalam akses user; entri manual hanya tipe penyesuaian & tunduk kebijakan stockAdjustment.
    await this.outletAccess.assertWarehouseAccess(req.user, [dto.warehouseId]);
    return this.inventoryService.recordMovement(req.user.organizationId, req.user.sub, dto, undefined, { manualEntry: true });
  }

  @Post('inventory/movements/import')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Bulk import stock adjustments to ledger' })
  @ApiBody({ type: BulkStockAdjustmentDto })
  importMovements(@Req() req: AuthenticatedRequest, @Body() dto: BulkStockAdjustmentDto) {
    return this.inventoryService.bulkAdjustMovements(req.user.organizationId, req.user.sub, dto, (wh) =>
      this.outletAccess.canAccessWarehouse(req.user, wh),
    );
  }

  @Post('inventory/recalculate')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Recalculate stock balance from immutable ledger' })
  recalculateBalance(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId: string,
    @Query('productId') productId: string,
    @Query('lotId') lotId?: string,
  ) {
    return this.inventoryService.recalculateBalance(
      req.user.organizationId,
      warehouseId,
      productId,
      lotId,
    );
  }

  @Post('inventory/recalculate-all')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Recalculate all stock balances from immutable ledger' })
  recalculateAllBalances(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.recalculateAllBalances(req.user.organizationId);
  }

  // =========================================================================
  // STOCK ALLOCATION & RESERVATIONS
  // =========================================================================

  @Post('inventory/allocate')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Evaluate stock allocation policy (FIFO, FEFO, LIFO) for product' })
  allocateStock(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId: string,
    @Query('productId') productId: string,
    @Query('qty') qty: number,
  ) {
    return this.inventoryService.allocateStock(
      req.user.organizationId,
      warehouseId,
      productId,
      Number(qty),
    );
  }

  @Post('inventory/reserve')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Reserve stock for multi-cashier active cart (Stock Available vs Stock On-Hand)' })
  @ApiBody({ type: ReserveStockDto })
  reserveStock(@Req() req: AuthenticatedRequest, @Body() dto: ReserveStockDto) {
    return this.inventoryService.reserveStock(req.user.organizationId, req.user.sub, dto);
  }

  @Get('inventory/reservations')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List active stock reservations with cart and cashier details' })
  listReservations(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('productId') productId?: string,
  ) {
    return this.inventoryService.listReservations(req.user.organizationId, {
      warehouseId,
      productId,
    });
  }

  @Post('inventory/reservations/:id/release')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Force release an active stock reservation by ID' })
  releaseReservationById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inventoryService.releaseReservationById(req.user.organizationId, id);
  }

  @Post('inventory/release-reservation')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Release stock reservation when cart is cleared or checkout completed' })
  @ApiBody({ type: ReleaseReservationDto })
  releaseReservation(@Req() req: AuthenticatedRequest, @Body() dto: ReleaseReservationDto) {
    return this.inventoryService.releaseReservation(req.user.organizationId, dto);
  }


  // =========================================================================
  // PRODUCT LOTS
  // =========================================================================

  @Get('inventory/products/:productId/lots')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List lots for a product' })
  listLots(
    @Req() req: AuthenticatedRequest,
    @Param('productId') productId: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('variantId') variantId?: string,
  ) {
    return this.inventoryService.listLots(req.user.organizationId, productId, warehouseId, variantId);
  }

  @Post('inventory/lots')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Create a new product lot' })
  @ApiBody({ type: CreateProductLotDto })
  createLot(@Req() req: AuthenticatedRequest, @Body() dto: CreateProductLotDto) {
    return this.inventoryService.createLot(req.user.organizationId, req.user.sub, dto);
  }

  // =========================================================================
  // PROCUREMENT (PURCHASE ORDERS, RECEIPTS, INVOICES)
  // =========================================================================

  @Get('procurement/purchase-orders')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'List purchase orders' })
  listPurchaseOrders(@Req() req: AuthenticatedRequest, @Query('outletId') outletId?: string) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.procurementService.listPurchaseOrders(req.user.organizationId, allowedOutletIds);
  }

  @Get('procurement/purchase-orders/:id')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Get single purchase order with full lines & receipt history' })
  getPurchaseOrder(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.getPurchaseOrder(req.user.organizationId, id);
  }

  @Post('procurement/purchase-orders')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Create a new purchase order' })
  @ApiBody({ type: CreatePurchaseOrderDto })
  createPurchaseOrder(@Req() req: AuthenticatedRequest, @Body() dto: CreatePurchaseOrderDto) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user, dto.outletId);
    return this.procurementService.createPurchaseOrder(req.user.organizationId, req.user.sub, dto, activeOutletId);
  }

  @Post('procurement/purchase-orders/:id/confirm')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Confirm purchase order (DRAFT → SUBMITTED)' })
  confirmPurchaseOrder(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.confirmPurchaseOrder(req.user.organizationId, req.user.sub, id);
  }

  @Post('procurement/purchase-orders/:id/approve')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Approve purchase order (SUBMITTED → APPROVED/CONFIRMED)' })
  approvePurchaseOrder(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.approvePurchaseOrder(req.user.organizationId, req.user.sub, id);
  }

  @Post('procurement/purchase-orders/:id/cancel')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Cancel a purchase order' })
  cancelPurchaseOrder(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.cancelPurchaseOrder(req.user.organizationId, req.user.sub, id);
  }



  @Post('procurement/purchase-orders/:id/close')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Close or force-close purchase order' })
  @ApiBody({ type: ClosePurchaseOrderDto })
  closePurchaseOrder(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: ClosePurchaseOrderDto,
  ) {
    return this.procurementService.closePurchaseOrder(
      req.user.organizationId,
      req.user.sub,
      id,
      dto?.notes,
    );
  }

  // =========================================================================
  // PURCHASE RETURNS (RETUR PEMBELIAN)
  // =========================================================================

  @Get('procurement/returns')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'List purchase returns (supplier returns)' })
  listPurchaseReturns(@Req() req: AuthenticatedRequest, @Query('outletId') outletId?: string) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.procurementService.listPurchaseReturns(
      req.user.organizationId,
      allowedOutletIds,
    );
  }

  @Post('procurement/returns')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Create purchase return to supplier (decrements stock)' })
  @ApiBody({ type: CreatePurchaseReturnDto })
  createPurchaseReturn(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreatePurchaseReturnDto,
  ) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user);
    return this.procurementService.createPurchaseReturn(
      req.user.organizationId,
      req.user.sub,
      dto,
      activeOutletId,
    );
  }

  // =========================================================================
  // PURCHASE RECEIPTS (GRN)
  // =========================================================================

  @Get('procurement/purchase-receipts')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'List purchase receipts (GRN)' })
  listPurchaseReceipts(@Req() req: AuthenticatedRequest, @Query('outletId') outletId?: string) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.procurementService.listPurchaseReceipts(
      req.user.organizationId,
      allowedOutletIds,
    );
  }

  @Get('procurement/purchase-receipts/:id/returnable')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Get returnable lines and stock availability for a GRN' })
  getReceiptReturnableInfo(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.getReceiptReturnableInfo(req.user.organizationId, id);
  }

  @Get('procurement/purchase-orders/:id/billable')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Get billable lines and invoice policy for a PO' })
  getPurchaseOrderBillableInfo(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.getPurchaseOrderBillableInfo(req.user.organizationId, id);
  }

  @Post('procurement/purchase-receipts')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Receive goods against PO (creates lots & stock movements)' })
  @ApiBody({ type: CreatePurchaseReceiptDto })
  async createPurchaseReceipt(@Req() req: AuthenticatedRequest, @Body() dto: CreatePurchaseReceiptDto) {
    // ANM-47: gudang penerimaan wajib dalam akses user.
    await this.outletAccess.assertWarehouseAccess(req.user, [dto.warehouseId], 'gudang penerimaan');
    return this.procurementService.createPurchaseReceipt(
      req.user.organizationId,
      req.user.sub,
      dto,
    );
  }


  // =========================================================================
  // PURCHASE INVOICES & AP PAYMENT (VENDOR BILLS)
  // =========================================================================

  @Get('procurement/purchase-invoices')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'List purchase invoices (AP)' })
  listPurchaseInvoices(@Req() req: AuthenticatedRequest, @Query('outletId') outletId?: string) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.procurementService.listPurchaseInvoices(req.user.organizationId, allowedOutletIds);
  }

  @Get('procurement/purchase-invoices/:id')
  @RequirePermissions('purchase.view')
  @ApiOperation({ summary: 'Get purchase invoice details with AP payment history' })
  getPurchaseInvoice(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.procurementService.getPurchaseInvoiceById(req.user.organizationId, id);
  }

  @Post('procurement/purchase-invoices')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Create purchase invoice / vendor bill' })
  @ApiBody({ type: CreatePurchaseInvoiceDto })
  createPurchaseInvoice(@Req() req: AuthenticatedRequest, @Body() dto: CreatePurchaseInvoiceDto) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user, dto.outletId);
    return this.procurementService.createPurchaseInvoice(
      req.user.organizationId,
      req.user.sub,
      dto,
      activeOutletId,
    );
  }

  @Post('procurement/purchase-invoices/:id/pay')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Pay purchase invoice / vendor bill (AP payment allocation)' })
  @ApiBody({ type: PayPurchaseInvoiceDto })
  payPurchaseInvoice(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: PayPurchaseInvoiceDto,
  ) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user);
    return this.procurementService.payPurchaseInvoice(
      req.user.organizationId,
      req.user.sub,
      id,
      dto,
      activeOutletId,
    );
  }

  @Post('procurement/purchase-invoices/payments/:allocationId/void')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Supervisor-authorized void AP Payment (Batal Bayar Vendor)' })
  @ApiBody({ type: VoidApPaymentDto })
  voidApPayment(
    @Req() req: AuthenticatedRequest,
    @Param('allocationId') allocationId: string,
    @Body() dto: VoidApPaymentDto,
  ) {
    return this.procurementService.voidApPayment(
      req.user.organizationId,
      req.user.sub,
      allocationId,
      dto,
    );
  }

  @Post('procurement/purchase-invoices/:id/void')
  @RequirePermissions('purchase.manage')
  @ApiOperation({ summary: 'Supervisor-authorized void Vendor Bill / Purchase Invoice (requires 0 active payments)' })
  @ApiBody({ type: VoidPurchaseInvoiceDto })
  voidPurchaseInvoice(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: VoidPurchaseInvoiceDto,
  ) {
    return this.procurementService.voidPurchaseInvoice(
      req.user.organizationId,
      req.user.sub,
      id,
      dto,
    );
  }

  // =========================================================================
  // STOCK OPNAME & PHYSICAL COUNT
  // =========================================================================

  @Get('inventory/opnames')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List stock opname sessions' })
  listStockOpnames(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listStockOpnames(req.user.organizationId, {
      warehouseId,
      status,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      allowedOutletIds: req.user.effectiveOutletIds,
    });
  }

  @Get('inventory/opnames/:id')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get stock opname session by ID' })
  getStockOpname(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inventoryService.getStockOpname(req.user.organizationId, id);
  }

  @Post('inventory/opnames')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Create stock opname session (Draft, In-Progress, or Reconciled)' })
  @ApiBody({ type: CreateStockOpnameDto })
  createStockOpname(@Req() req: AuthenticatedRequest, @Body() dto: CreateStockOpnameDto) {
    return this.inventoryService.createStockOpname(req.user.organizationId, req.user.sub, dto);
  }

  @Post('inventory/opnames/import')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Import stock adjustment items directly as IN_PROGRESS Stock Opname session' })
  @ApiBody({ type: ImportStockOpnameDto })
  importStockOpname(@Req() req: AuthenticatedRequest, @Body() dto: ImportStockOpnameDto) {
    return this.inventoryService.importStockOpname(req.user.organizationId, req.user.sub, dto);
  }

  @Put('inventory/opnames/:id')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Update stock opname session (update physical counts or reconcile)' })
  @ApiBody({ type: UpdateStockOpnameDto })
  updateStockOpname(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateStockOpnameDto,
  ) {
    return this.inventoryService.updateStockOpname(req.user.organizationId, req.user.sub, id, dto);
  }

  @Post('inventory/opnames/:id/reconcile')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Reconcile stock opname session with supervisor PIN authorization' })
  @ApiBody({ type: ReconcileStockOpnameDto })
  reconcileStockOpname(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: ReconcileStockOpnameDto,
  ) {
    return this.inventoryService.reconcileStockOpname(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('inventory/opnames/:id')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Delete or cancel uncompleted stock opname session' })
  deleteStockOpname(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inventoryService.deleteStockOpname(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // MILESTONE M11: STOCK REQUISITIONS (PERMINTAAN BARANG TOKO KE DC)
  // =========================================================================

  @Post('inventory/requisitions')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Create new store stock requisition to DC (SSoT Outlet Context)' })
  createRequisition(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateStockRequisitionDto,
  ) {
    const activeOutletId = this.outletAccess.resolveWriteOutlet(req.user, dto.toOutletId);
    return this.logisticsService.createRequisition(
      req.user.organizationId,
      req.user.sub,
      dto,
      activeOutletId,
    );
  }

  @Get('inventory/requisitions')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List stock requisitions with filters' })
  listRequisitions(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('outletId') outletId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('fromWarehouseId') fromWarehouseId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: number,
    @Query('page') page?: number,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.logisticsService.getRequisitions(
      req.user.organizationId,
      { status, outletId, warehouseId, fromWarehouseId, search, limit, page },
      allowedOutletIds,
    );
  }

  @Get('inventory/requisitions/:id')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get stock requisition detail by ID' })
  getRequisitionById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.logisticsService.getRequisitionById(req.user.organizationId, id);
  }

  @Patch('inventory/requisitions/:id')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Update draft stock requisition' })
  updateRequisition(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateStockRequisitionDto,
  ) {
    return this.logisticsService.updateRequisition(req.user.organizationId, id, dto);
  }

  @Post('inventory/requisitions/:id/approve-requester')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Approval Level 1: Supervisor Toko Peminta' })
  approveRequisitionRequester(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: ApproveRequisitionRequesterDto,
  ) {
    return this.logisticsService.approveRequisitionRequester(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/requisitions/:id/approve-sender')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Approval Level 2: DC Sender & Auto-Generate Dual Documents (Transfer OUT & IN)' })
  approveRequisitionSender(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: ApproveRequisitionSenderDto,
  ) {
    return this.logisticsService.approveRequisitionSender(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/requisitions/:id/reject')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Reject stock requisition with mandatory reason' })
  rejectRequisition(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: RejectStockRequisitionDto,
  ) {
    return this.logisticsService.rejectRequisition(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/requisitions/:id/cancel')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Cancel stock requisition' })
  cancelRequisition(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    return this.logisticsService.cancelRequisition(
      req.user.organizationId,
      id,
      req.user.sub,
      reason,
    );
  }

  // =========================================================================
  // MILESTONE M11: STOCK TRANSFERS & DUAL DOCUMENT LOGISTICS
  // =========================================================================

  @Post('inventory/transfers')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Create manual inter-warehouse transfer' })
  async createManualTransfer(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateStockTransferDto,
  ) {
    // ANM-50: transfer manual hanya dari gudang yang termasuk akses user.
    await this.outletAccess.assertWarehouseAccess(req.user, [dto.fromWarehouseId], 'gudang pengirim');
    return this.logisticsService.createManualTransfer(
      req.user.organizationId,
      req.user.sub,
      dto,
    );
  }

  @Get('inventory/transfers')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List inter-warehouse stock transfers' })
  listTransfers(
    @Req() req: AuthenticatedRequest,
    @Query('direction') direction?: string,
    @Query('status') status?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('requisitionId') requisitionId?: string,
    @Query('deliveryBatchId') deliveryBatchId?: string,
    @Query('isReturn') isReturn?: boolean,
    @Query('search') search?: string,
    @Query('limit') limit?: number,
    @Query('page') page?: number,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user);
    return this.logisticsService.getTransfers(
      req.user.organizationId,
      { direction, status, warehouseId, requisitionId, deliveryBatchId, isReturn, search, limit, page },
      allowedOutletIds,
    );
  }

  @Get('inventory/transfers/:id')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get transfer detail with paired transfer and lines' })
  getTransferById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.logisticsService.getTransferById(req.user.organizationId, id);
  }

  @Post('inventory/transfers/:id/dispatch')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Dispatch Transfer OUT from DC to Store (deducts stock)' })
  async dispatchTransfer(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.outletAccess.assertTransferWarehouseAccess(req.user, id, 'from'); // ANM-50
    return this.logisticsService.dispatchTransfer(req.user.organizationId, id, req.user.sub);
  }

  @Post('inventory/transfers/:id/receive')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Validate received Transfer IN at Store (adds stock)' })
  async receiveTransfer(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: ReceiveTransferDto,
  ) {
    await this.outletAccess.assertTransferWarehouseAccess(req.user, id, 'to'); // ANM-50
    return this.logisticsService.receiveTransfer(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/transfers/:id/report-failure')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Report delivery failure on Transfer OUT and restore DC inventory' })
  reportDeliveryFailure(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: ReportDeliveryFailureDto,
  ) {
    return this.logisticsService.reportDeliveryFailure(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/transfers/return')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Initiate inter-branch return from Store to DC' })
  async createReturnTransfer(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateReturnTransferDto,
  ) {
    await this.outletAccess.assertWarehouseAccess(req.user, [dto.fromWarehouseId], 'gudang asal retur'); // ANM-50
    return this.logisticsService.createReturnTransfer(
      req.user.organizationId,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/transfers/:id/validate-return-out')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Dual Validation 1: Store validates physical return outbound' })
  validateReturnOut(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: ValidateReturnDto,
  ) {
    return this.logisticsService.validateReturnOut(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/transfers/:id/validate-return-in')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Dual Validation 2: DC validates physical return inbound receipt' })
  validateReturnIn(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: ValidateReturnDto,
  ) {
    return this.logisticsService.validateReturnIn(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  // =========================================================================
  // MILESTONE M11: DELIVERY BATCH & FLEET/DRIVER MANAGEMENT
  // =========================================================================

  @Post('inventory/delivery-batches')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Create new delivery batch with fleet vehicle and driver' })
  createDeliveryBatch(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateDeliveryBatchDto,
  ) {
    return this.logisticsService.createDeliveryBatch(
      req.user.organizationId,
      req.user.sub,
      dto,
    );
  }

  @Get('inventory/delivery-batches')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'List delivery batches' })
  listDeliveryBatches(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('sourceWarehouseId') sourceWarehouseId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: number,
    @Query('page') page?: number,
  ) {
    const allowedOutletIds = this.outletAccess.resolveEffectiveOutletIds(req.user);
    return this.logisticsService.getDeliveryBatches(
      req.user.organizationId,
      {
        status,
        sourceWarehouseId,
        search,
        limit,
        page,
      },
      allowedOutletIds,
    );
  }

  @Get('inventory/delivery-batches/:id')
  @RequirePermissions('inventory.view')
  @ApiOperation({ summary: 'Get delivery batch details and manifest' })
  getDeliveryBatchById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.logisticsService.getDeliveryBatchById(req.user.organizationId, id);
  }

  @Patch('inventory/delivery-batches/:id')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Update delivery batch info' })
  updateDeliveryBatch(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateDeliveryBatchDto,
  ) {
    return this.logisticsService.updateDeliveryBatch(req.user.organizationId, id, dto);
  }

  @Post('inventory/delivery-batches/:id/assign-transfers')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Assign Transfer OUT documents to delivery batch' })
  assignTransfersToBatch(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: AssignTransfersToBatchDto,
  ) {
    return this.logisticsService.assignTransfersToBatch(req.user.organizationId, id, dto);
  }

  @Delete('inventory/delivery-batches/:id/transfers/:transferId')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Remove Transfer OUT from delivery batch' })
  removeTransferFromBatch(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('transferId') transferId: string,
  ) {
    return this.logisticsService.removeTransferFromBatch(
      req.user.organizationId,
      id,
      transferId,
    );
  }

  @Post('inventory/delivery-batches/:id/dispatch')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Dispatch delivery batch fleet (dispatches all enclosed transfers)' })
  dispatchDeliveryBatch(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: DispatchDeliveryBatchDto,
  ) {
    return this.logisticsService.dispatchDeliveryBatch(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }

  @Post('inventory/delivery-batches/:id/complete')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Complete delivery batch trip' })
  completeDeliveryBatch(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto?: CompleteDeliveryBatchDto,
  ) {
    return this.logisticsService.completeDeliveryBatch(
      req.user.organizationId,
      id,
      req.user.sub,
      dto,
    );
  }
}

