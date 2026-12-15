import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  BadRequestException,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PosSessionService } from './pos-session.service';
import { PosCartService } from './pos-cart.service';
import { SalesService } from './sales.service';
import { ReceiptService } from './receipt.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { OutletAccessService } from '../auth/outlet-access.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import {
  sendEscPosToNetworkPrinter,
  pingNetworkPrinter,
  buildTestSlipEscPos,
} from '../common/network-printer.util';
import {
  AddCartItemDto,
  ApplyManualDiscountDto,
  ApplyVoucherDto,
  AssignCartCustomerDto,
  AssignCartSalesChannelDto,
  CheckoutPosCartDto,
  ClosePosSessionDto,
  CreateBackOfficeInvoiceDto,
  CreateInvoiceFromOrdersDto,
  CreateSalesOrderDto,
  HoldCartDto,
  OpenPosSessionDto,
  OpenTableCartDto,
  PaySalesInvoiceDto,
  PosCashInOutDto,
  PosNetworkPrintDto,
  PromotionActionDto,
  RedeemCartPointsDto,
  ReprintReceiptDto,
  ReturnSaleDto,
  SwitchSessionWarehouseDto,
  UpdateCartLineDto,
  SplitCartLineDto,
  UpdateCartRestaurantContextDto,
  VoidInvoiceDto,
  VoidPaymentDto,
  VoidSaleDto,
} from './pos.dto';

@ApiTags('POS')
@ApiBearerAuth('bearer')
@Controller('pos')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PosController {
  constructor(
    @Inject(PosSessionService) private readonly sessionService: PosSessionService,
    @Inject(PosCartService) private readonly cartService: PosCartService,
    @Inject(SalesService) private readonly salesService: SalesService,
    @Inject(ReceiptService) private readonly receiptService: ReceiptService,
    @Inject(OutletAccessService) private readonly outletAccess: OutletAccessService,
  ) {}

  // =========================================================================
  // POS SESSIONS (M3-001, M3-002, M3-008, M3-009, M3-014, M3-015, M3-016)
  // =========================================================================

  @Post('sessions')
  @RequirePermissions('pos.session.open')
  @ApiOperation({ summary: 'Open a new cashier POS shift session with opening float' })
  @ApiBody({ type: OpenPosSessionDto })
  openSession(@Req() req: AuthenticatedRequest, @Body() dto: OpenPosSessionDto) {
    const targetOutletId = (dto.outletId || req.user.activeOutletId || '').trim();
    if (!req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(targetOutletId)) {
      throw new ForbiddenException(`You do not have access to open a session in outlet ${targetOutletId}`);
    }
    return this.sessionService.openSession(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: targetOutletId,
    });
  }

  @Post('sessions/open')
  @RequirePermissions('pos.session.open')
  @ApiOperation({ summary: 'Alias to open a new cashier POS shift session' })
  @ApiBody({ type: OpenPosSessionDto })
  openSessionAlias(@Req() req: AuthenticatedRequest, @Body() dto: OpenPosSessionDto) {
    const targetOutletId = (dto.outletId || req.user.activeOutletId || '').trim();
    if (!req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(targetOutletId)) {
      throw new ForbiddenException(`You do not have access to open a session in outlet ${targetOutletId}`);
    }
    return this.sessionService.openSession(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: targetOutletId,
    });
  }

  @Get('sessions')
  @RequirePermissions('pos.session.view')
  @ApiOperation({ summary: 'List POS sessions with filter (OPEN, CLOSED, ALL)' })
  listSessions(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: 'OPEN' | 'CLOSED' | 'ALL',
    @Query('warehouseId') warehouseId?: string,
    @Query('outletId') outletId?: string,
    @Query('cashierUserId') cashierUserId?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    // ANM-24: list data mengikuti outlet tercentang di Header (X-Selected-Outlet-Ids), selalu dibatasi akses outlet user
    const effectiveScope = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.sessionService.listSessions(req.user.organizationId, {
      status,
      warehouseId,
      outletId: outletId === 'ALL' ? undefined : (outletId || undefined),
      allowedOutletIds: effectiveScope,
      cashierUserId,
    });
  }

  @Get('sessions/active')
  @RequirePermissions('pos.session.view')
  @ApiOperation({ summary: 'List all currently active / open cashier sessions' })
  getActiveSessions(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('outletId') outletId?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    // ANM-24: list data mengikuti outlet tercentang di Header (X-Selected-Outlet-Ids), selalu dibatasi akses outlet user
    const effectiveScope = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.sessionService.getActiveSessions(
      req.user.organizationId,
      warehouseId,
      effectiveScope,
      outletId === 'ALL' ? undefined : (outletId || undefined),
    );
  }

  @Get('sessions/current')
  @RequirePermissions('pos.session.view')
  @ApiOperation({ summary: 'Get current active POS session for logged in cashier' })
  getCurrentCashierSession(@Req() req: AuthenticatedRequest) {
    return this.sessionService.getCurrentCashierSession(
      req.user.organizationId,
      req.user.sub,
    );
  }

  @Get('sessions/:id')
  @RequirePermissions('pos.session.view')
  @ApiOperation({ summary: 'Get details of a specific POS session' })
  getSessionById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.sessionService.getSessionById(req.user.organizationId, id);
  }

  @Put('sessions/:id/warehouse')
  @RequirePermissions('pos.session.open')
  @ApiOperation({ summary: 'Switch active warehouse for a POS session & its cart' })
  switchSessionWarehouse(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: SwitchSessionWarehouseDto,
  ) {
    return this.sessionService.switchSessionWarehouse(
      req.user.organizationId,
      req.user.sub,
      id,
      dto.warehouseId,
    );
  }

  @Get('sessions/:id/summary')
  @RequirePermissions('pos.session.view')
  @ApiOperation({ summary: 'Get real-time X-Report / session summary breakdown' })
  getSessionSummary(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.sessionService.getSessionSummary(req.user.organizationId, id);
  }

  @Post('sessions/:id/close')
  @RequirePermissions('pos.session.close')
  @ApiOperation({
    summary: 'Close POS session (Z-Report) with multi-cashier closing guard (BR-009) & cash reconciliation',
  })
  @ApiBody({ type: ClosePosSessionDto })
  closeSession(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: ClosePosSessionDto,
  ) {
    return this.sessionService.closeSession(req.user.organizationId, req.user.sub, id, dto);
  }

  @Post('sessions/:id/cash-adjust')
  @RequirePermissions('pos.cash.adjust')
  @ApiOperation({ summary: 'Record Cash In or Cash Out during shift' })
  @ApiBody({ type: PosCashInOutDto })
  recordCashAdjustment(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: PosCashInOutDto,
  ) {
    return this.sessionService.recordCashAdjustment(req.user.organizationId, req.user.sub, id, dto);
  }

  // =========================================================================
  // CUSTOMER DISPLAY LIVE STREAM / STATE (M3-012)
  // =========================================================================

  @Get('customer-display/:registerId')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'Get live dual-screen customer display cart state (M3-012)' })
  getCustomerDisplayState(
    @Req() req: AuthenticatedRequest,
    @Param('registerId') registerId: string,
  ) {
    return this.cartService.getCustomerDisplayState(req.user.organizationId, registerId);
  }

  // =========================================================================
  // PRODUCT SEARCH FOR POS (M3-003)
  // =========================================================================

  @Get('products/search')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Fast search products with barcode, SKU, price, and available stock for POS' })
  searchProducts(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId: string,
    @Query('query') query?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.cartService.searchProductsForPos(req.user.organizationId, warehouseId, query, categoryId);
  }

  // =========================================================================
  // POS CART & STOCK RESERVATION (M3-003, M3-004, BR-008)
  // =========================================================================

  @Get('carts/active')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Get or initialize active POS cart for the current session' })
  getActiveCart(
    @Req() req: AuthenticatedRequest,
    @Query('posSessionId') posSessionId: string,
    @Query('customerId') customerId?: string,
    @Query('salesChannelId') salesChannelId?: string,
  ) {
    return this.cartService.getOrCreateActiveCart(
      req.user.organizationId,
      req.user.sub,
      posSessionId,
      customerId,
      salesChannelId,
    );
  }

  @Get('carts/held')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'List all currently held carts for this POS session' })
  listHeldCarts(@Req() req: AuthenticatedRequest, @Query('posSessionId') posSessionId: string) {
    return this.cartService.listHeldCarts(req.user.organizationId, posSessionId);
  }

  @Get('carts/:id')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Get POS cart details by ID' })
  getCartById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.cartService.getCartById(req.user.organizationId, id);
  }

  @Post('carts/:id/items')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Add item to cart and reserve stock in real-time (BR-008)' })
  @ApiBody({ type: AddCartItemDto })
  addItemToCart(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: AddCartItemDto,
  ) {
    return this.cartService.addItemToCart(req.user.organizationId, req.user.sub, cartId, dto);
  }

  @Put('carts/:id/items/:lineId')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Update cart line item quantity / discount and adjust stock reservation' })
  @ApiBody({ type: UpdateCartLineDto })
  updateCartLine(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Param('lineId') lineId: string,
    @Body() dto: UpdateCartLineDto,
  ) {
    return this.cartService.updateCartLine(req.user.organizationId, req.user.sub, cartId, lineId, dto);
  }

  @Post('carts/:id/items/:lineId/split-takeaway')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Split a cart line into a separate take-away line item' })
  @ApiBody({ type: SplitCartLineDto })
  splitLineForTakeaway(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Param('lineId') lineId: string,
    @Body() dto: SplitCartLineDto,
  ) {
    return this.cartService.splitLineForTakeaway(req.user.organizationId, req.user.sub, cartId, lineId, dto.takeAwayQty);
  }

  @Delete('carts/:id/items/:lineId')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Remove line item from cart and release stock reservation' })
  removeCartLine(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Param('lineId') lineId: string,
  ) {
    return this.cartService.removeCartLine(req.user.organizationId, req.user.sub, cartId, lineId);
  }

  @Delete('carts/:id/items')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Clear all items from cart and release all stock reservations' })
  clearCart(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.clearCart(req.user.organizationId, req.user.sub, cartId);
  }

  @Post('carts/:id/hold')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Hold current cart (suspend transaction) while retaining reservation' })
  @ApiBody({ type: HoldCartDto })
  holdCart(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: HoldCartDto,
  ) {
    return this.cartService.holdCart(req.user.organizationId, req.user.sub, cartId, dto);
  }

  @Post('carts/:id/restore')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Restore a previously held cart to active status' })
  restoreCart(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.restoreCart(req.user.organizationId, req.user.sub, cartId);
  }

  @Put('carts/:id/customer')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Assign or change customer for the cart' })
  @ApiBody({ type: AssignCartCustomerDto })
  assignCustomer(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: AssignCartCustomerDto,
  ) {
    return this.cartService.assignCustomer(req.user.organizationId, req.user.sub, cartId, dto);
  }

  @Put('carts/:id/sales-channel')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Assign or change sales channel for the cart' })
  @ApiBody({ type: AssignCartSalesChannelDto })
  assignSalesChannel(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: AssignCartSalesChannelDto,
  ) {
    return this.cartService.assignSalesChannel(req.user.organizationId, req.user.sub, cartId, dto);
  }

  @Put('carts/:id/voucher')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Apply voucher coupon code to cart (M5-001)' })
  @ApiBody({ type: ApplyVoucherDto })
  applyVoucher(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: ApplyVoucherDto,
  ) {
    return this.cartService.applyVoucher(req.user.organizationId, req.user.sub, cartId, dto.voucherCode);
  }

  @Delete('carts/:id/voucher')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Remove voucher coupon code from cart' })
  removeVoucher(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.removeVoucher(req.user.organizationId, req.user.sub, cartId);
  }

  @Get('carts/:id/promotions')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Get all applicable promotions and vouchers for the current cart state' })
  getCartPromotions(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.getAvailablePromotions(req.user.organizationId, cartId);
  }

  @Post('carts/:id/promotions/exclude')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Exclude/remove an auto-applied promotion from the cart' })
  @ApiBody({ type: PromotionActionDto })
  excludePromotion(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: PromotionActionDto,
  ) {
    return this.cartService.excludePromotion(req.user.organizationId, req.user.sub, cartId, dto.promotionId);
  }

  @Delete('carts/:id/promotions/exclude/:promotionId')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Restore a previously excluded promotion to the cart' })
  restorePromotion(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Param('promotionId') promotionId: string,
  ) {
    return this.cartService.restorePromotion(req.user.organizationId, req.user.sub, cartId, promotionId);
  }

  @Post('carts/:id/promotions/override')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Force apply / override a promotion on the cart lines' })
  @ApiBody({ type: PromotionActionDto })
  applyPromotionOverride(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: PromotionActionDto,
  ) {
    return this.cartService.applyPromotionOverride(req.user.organizationId, req.user.sub, cartId, dto.promotionId);
  }

  @Post('carts/:id/promotions/reset')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Reset all custom promotion overrides and exclusions to default auto-apply' })
  resetPromotions(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.resetPromotions(req.user.organizationId, req.user.sub, cartId);
  }

  @Put('carts/:id/redeem-points')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Redeem customer loyalty points on cart (M5-007)' })
  @ApiBody({ type: RedeemCartPointsDto })
  redeemPoints(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: RedeemCartPointsDto,
  ) {
    return this.cartService.applyLoyaltyRedemption(req.user.organizationId, req.user.sub, cartId, dto.points);
  }

  @Delete('carts/:id/redeem-points')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Remove loyalty points redemption from cart' })
  removeLoyaltyRedemption(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.removeLoyaltyRedemption(req.user.organizationId, req.user.sub, cartId);
  }

  @Put('carts/:id/manual-discount')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Apply manual cart discount (nominal or percentage evaluated)' })
  @ApiBody({ type: ApplyManualDiscountDto })
  applyManualDiscount(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: ApplyManualDiscountDto,
  ) {
    return this.cartService.applyManualDiscount(
      req.user.organizationId,
      req.user.sub,
      cartId,
      dto.discountAmount,
      dto.reason,
    );
  }

  @Delete('carts/:id/manual-discount')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Remove manual cart discount' })
  removeManualDiscount(@Req() req: AuthenticatedRequest, @Param('id') cartId: string) {
    return this.cartService.removeManualDiscount(req.user.organizationId, req.user.sub, cartId);
  }

  // =========================================================================
  // RESTAURANT POS: FLOOR PLAN TABLES, OPEN BILL, SEND TO KITCHEN & GUEST CHECK (M12-012 .. M12-015)
  // =========================================================================

  @Get('restaurant-tables')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'List restaurant sections and tables with live active cart & order summaries for POS' })
  listRestaurantTablesForPos(
    @Req() req: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
  ) {
    const targetOutletId = (outletId || req.user.activeOutletId || '').trim();
    return this.cartService.listRestaurantTablesForPos(req.user.organizationId, targetOutletId);
  }

  @Post('carts/open-table')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Open or resume an active POS cart for a restaurant table (Waiter / Cashier)' })
  @ApiBody({ type: OpenTableCartDto })
  openOrSwitchTableCart(
    @Req() req: AuthenticatedRequest,
    @Body() dto: OpenTableCartDto,
  ) {
    return this.cartService.openOrSwitchTableCart(req.user.organizationId, req.user.sub, dto);
  }

  @Put('carts/:id/restaurant-context')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Update restaurant context on cart (diningType, tableId, guestCount, customerName)' })
  @ApiBody({ type: UpdateCartRestaurantContextDto })
  updateRestaurantContext(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
    @Body() dto: UpdateCartRestaurantContextDto,
  ) {
    return this.cartService.updateRestaurantContext(req.user.organizationId, req.user.sub, cartId, dto);
  }

  @Post('carts/:id/send-to-kitchen')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Send unsent cart items to kitchen stations (creates/updates Open Bill & KitchenTickets per station)' })
  sendCartToKitchen(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
  ) {
    return this.cartService.sendCartToKitchen(req.user.organizationId, req.user.sub, cartId);
  }

  @Get('carts/:id/guest-check')
  @RequirePermissions('pos.cart.manage')
  @ApiOperation({ summary: 'Generate Guest Check Bill (Tagihan Sementara) for open restaurant cart/table' })
  getGuestCheckBill(
    @Req() req: AuthenticatedRequest,
    @Param('id') cartId: string,
  ) {
    return this.cartService.getGuestCheckBill(req.user.organizationId, cartId);
  }

  // =========================================================================
  // ATOMIC CHECKOUT & SALES ORDERS (M3-005, M3-006, M3-007)
  // =========================================================================

  @Post('checkout')
  @RequirePermissions('pos.checkout')
  @ApiOperation({
    summary: 'Perform atomic checkout: generate SalesOrder, SalesInvoice, SalesPayment, and deduce stock (M3-006)',
  })
  @ApiBody({ type: CheckoutPosCartDto })
  checkout(@Req() req: AuthenticatedRequest, @Body() dto: CheckoutPosCartDto) {
    return this.salesService.checkout(req.user.organizationId, req.user.sub, dto);
  }

  @Get('orders')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'List POS sales orders' })
  listOrders(
    @Req() req: AuthenticatedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('outletId') outletId?: string,
    @Query('posSessionId') posSessionId?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('uninvoicedOnly') uninvoicedOnly?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    // ANM-24: list data mengikuti outlet tercentang di Header (X-Selected-Outlet-Ids), selalu dibatasi akses outlet user
    const effectiveScope = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.salesService.listOrders(req.user.organizationId, {
      warehouseId,
      posSessionId,
      status,
      customerId,
      uninvoicedOnly,
      outletId: outletId === 'ALL' ? undefined : (outletId || undefined),
      allowedOutletIds: effectiveScope,
    });
  }

  @Post('orders/create')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Create a Sales Order TOP for a customer (uninvoiced order)' })
  @ApiBody({ type: CreateSalesOrderDto })
  createSalesOrder(@Req() req: AuthenticatedRequest, @Body() dto: CreateSalesOrderDto) {
    const targetOutletId = (dto.outletId || req.user.activeOutletId || '').trim();
    if (!req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(targetOutletId)) {
      throw new ForbiddenException(`You do not have access to create orders in outlet ${targetOutletId}`);
    }
    return this.salesService.createSalesOrder(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: targetOutletId,
    });
  }

  @Get('orders/:id')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'Get POS sales order details' })
  getOrderById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.salesService.getOrderById(req.user.organizationId, id);
  }

  @Get('orders/:id/receipt')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'Generate formatted English receipt payload (M3-018)' })
  getReceipt(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.receiptService.generateReceipt(req.user.organizationId, id, false);
  }

  @Post('orders/reprint')
  @RequirePermissions('pos.reprint')
  @ApiOperation({ summary: 'Reprint receipt with COPY 1/COPY 2 counter and audit log (M3-011, M3-018)' })
  @ApiBody({ type: ReprintReceiptDto })
  reprintReceipt(@Req() req: AuthenticatedRequest, @Body() dto: ReprintReceiptDto) {
    return this.salesService.reprintReceipt(req.user.organizationId, req.user.sub, dto);
  }

  @Post('orders/void')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Supervisor-authorized void sale with inventory reversal (M3-010)' })
  @ApiBody({ type: VoidSaleDto })
  voidSale(@Req() req: AuthenticatedRequest, @Body() dto: VoidSaleDto) {
    const activeOutletId = req.user.activeOutletId;
    return this.salesService.voidSale(req.user.organizationId, req.user.sub, dto, activeOutletId);
  }

  @Post('orders/return')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Supervisor-authorized sales return / refund with inventory restock (M3-010)' })
  @ApiBody({ type: ReturnSaleDto })
  processReturn(@Req() req: AuthenticatedRequest, @Body() dto: ReturnSaleDto) {
    const activeOutletId = req.user.activeOutletId;
    return this.salesService.processReturn(req.user.organizationId, req.user.sub, dto, activeOutletId);
  }

  // =========================================================================
  // BACK-OFFICE SALES INVOICES & PAYMENTS (M7.3)
  // =========================================================================

  @Get('invoices')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'List back-office Sales Invoices with status filter' })
  listInvoices(
    @Req() req: AuthenticatedRequest,
    @Query('customerId') customerId?: string,
    @Query('status') status?: string,
    @Query('outletId') outletId?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    // ANM-24: list data mengikuti outlet tercentang di Header (X-Selected-Outlet-Ids), selalu dibatasi akses outlet user
    const effectiveScope = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.salesService.listInvoices(req.user.organizationId, {
      customerId,
      status,
      outletId: outletId === 'ALL' ? undefined : (outletId || undefined),
      allowedOutletIds: effectiveScope,
    });
  }

  @Get('invoices/:id')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'Get Sales Invoice details' })
  getInvoiceById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.salesService.getInvoiceById(req.user.organizationId, id);
  }

  @Post('invoices')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Create back-office Sales Invoice with Terms of Payment (COD/TOP/Rekap Bulanan)' })
  @ApiBody({ type: CreateBackOfficeInvoiceDto })
  createInvoice(@Req() req: AuthenticatedRequest, @Body() dto: CreateBackOfficeInvoiceDto) {
    const targetOutletId = (dto.outletId || req.user.activeOutletId || '').trim();
    if (!req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(targetOutletId)) {
      throw new ForbiddenException(`You do not have access to create invoices in outlet ${targetOutletId}`);
    }
    return this.salesService.createBackOfficeInvoice(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: targetOutletId,
    });
  }

  @Post('invoices/from-orders')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Create 1 consolidated Sales Invoice from multiple customer Sales Orders' })
  @ApiBody({ type: CreateInvoiceFromOrdersDto })
  createInvoiceFromOrders(@Req() req: AuthenticatedRequest, @Body() dto: CreateInvoiceFromOrdersDto) {
    const targetOutletId = (dto.outletId || req.user.activeOutletId || '').trim();
    if (!req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(targetOutletId)) {
      throw new ForbiddenException(`You do not have access to create invoices in outlet ${targetOutletId}`);
    }
    return this.salesService.createInvoiceFromOrders(req.user.organizationId, req.user.sub, {
      ...dto,
      outletId: targetOutletId,
    });
  }

  @Post('invoices/:id/void')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Supervisor-authorized void Sales Invoice (guarded: requires 0 active payments)' })
  @ApiBody({ type: VoidInvoiceDto })
  voidInvoice(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: VoidInvoiceDto,
  ) {
    return this.salesService.voidSalesInvoice(req.user.organizationId, req.user.sub, id, dto);
  }

  @Post('invoices/:id/pay')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Record payment for a Sales Invoice (AR Collection)' })
  @ApiBody({ type: PaySalesInvoiceDto })
  paySalesInvoice(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: PaySalesInvoiceDto,
  ) {
    const activeOutletId = (req.user.activeOutletId || '').trim();
    return this.salesService.paySalesInvoice(
      req.user.organizationId,
      req.user.sub,
      id,
      dto,
      activeOutletId,
    );
  }

  @Get('returns')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'List all Sales Returns & Refunds' })
  listReturns(
    @Req() req: AuthenticatedRequest,
    @Query('salesOrderId') salesOrderId?: string,
    @Query('status') status?: string,
    @Query('outletId') outletId?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    // ANM-24: list data mengikuti outlet tercentang di Header (X-Selected-Outlet-Ids), selalu dibatasi akses outlet user
    const effectiveScope = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.salesService.listReturns(req.user.organizationId, {
      salesOrderId,
      status,
      outletId: outletId === 'ALL' ? undefined : (outletId || undefined),
      allowedOutletIds: effectiveScope,
    });
  }

  @Get('payments')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'List all Sales Payment receipts' })
  listPayments(
    @Req() req: AuthenticatedRequest,
    @Query('salesOrderId') salesOrderId?: string,
    @Query('salesInvoiceId') salesInvoiceId?: string,
    @Query('outletId') outletId?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    // ANM-24: list data mengikuti outlet tercentang di Header (X-Selected-Outlet-Ids), selalu dibatasi akses outlet user
    const effectiveScope = this.outletAccess.resolveEffectiveOutletIds(req.user, outletId);
    return this.salesService.listPayments(req.user.organizationId, {
      salesOrderId,
      salesInvoiceId,
      outletId: outletId === 'ALL' ? undefined : (outletId || undefined),
      allowedOutletIds: effectiveScope,
    });
  }

  @Post('payments/:id/void')
  @RequirePermissions('pos.checkout')
  @ApiOperation({ summary: 'Supervisor-authorized void Sales Payment (Batal Bayar) and restore invoice/debt balance' })
  @ApiBody({ type: VoidPaymentDto })
  voidPayment(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: VoidPaymentDto,
  ) {
    return this.salesService.voidSalesPayment(req.user.organizationId, req.user.sub, id, dto);
  }


  @Post('transactions/:orderId/rating')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'Submit customer satisfaction rating for a completed sales order' })
  submitCustomerRating(
    @Param('orderId') orderId: string,
    @Body() dto: { ratingScore: number; ratingFeedback?: string; ratingTags?: string },
  ) {
    return this.cartService.submitCustomerRating(orderId, dto);
  }

  @Get('reports/customer-ratings')
  @RequirePermissions('pos.view')
  @ApiOperation({ summary: 'Get Customer Ratings CSAT Report & Feedback log' })
  getCustomerRatingsReport(
    @Req() req: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('minScore') minScore?: string,
    @Query('maxScore') maxScore?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (outletId && outletId !== 'ALL' && !req.user.isSuperAdmin && !req.user.allowedOutletIds.includes(outletId)) {
      throw new ForbiddenException(`Access denied to outlet ${outletId}`);
    }
    return this.cartService.getCustomerRatingsReport(req.user.organizationId, {
      outletId: outletId === 'ALL' ? undefined : (outletId || undefined),
      startDate,
      endDate,
      minScore: minScore ? parseInt(minScore, 10) : undefined,
      maxScore: maxScore ? parseInt(maxScore, 10) : undefined,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Post('hardware/network-ping')
  @ApiOperation({ summary: 'Probe TCP connection to a WiFi/LAN thermal printer without printing' })
  @ApiBody({ type: PosNetworkPrintDto })
  async networkPing(@Req() _req: AuthenticatedRequest, @Body() dto: PosNetworkPrintDto) {
    if (!dto.printerIp) {
      throw new BadRequestException('Alamat IP printer harus diisi.');
    }
    const result = await pingNetworkPrinter({
      ip: dto.printerIp,
      port: dto.printerPort || 9100,
      timeoutMs: 2500,
    });
    if (!result.success) {
      throw new BadRequestException(
        result.error || `Printer offline atau tidak dapat dihubungi di ${dto.printerIp}:${dto.printerPort || 9100}`,
      );
    }
    return {
      success: true,
      message: `Printer ${dto.printerIp}:${dto.printerPort || 9100} terhubung normal (${result.durationMs}ms)`,
      durationMs: result.durationMs,
    };
  }

  @Post('hardware/network-print')
  @ApiOperation({ summary: 'Relay ESC/POS binary data or test slip to a WiFi/LAN thermal printer via TCP socket' })
  @ApiBody({ type: PosNetworkPrintDto })
  async networkPrint(@Req() req: AuthenticatedRequest, @Body() dto: PosNetworkPrintDto) {
    let buffer: Buffer;

    if (dto.isTestPrint || !dto.dataBase64) {
      buffer = buildTestSlipEscPos({
        title: 'UJI CETAK POS KASIR',
        sourceLabel: `Kasir POS (User: ${req.user.email || req.user.sub})`,
        ip: dto.printerIp,
        port: dto.printerPort || 9100,
        paperWidth: dto.paperWidth || 80,
        autoCut: true,
        beep: true,
        feedLines: 3,
      });
    } else {
      buffer = Buffer.from(dto.dataBase64, 'base64');
    }

    const result = await sendEscPosToNetworkPrinter(
      { ip: dto.printerIp, port: dto.printerPort || 9100, timeoutMs: 3500 },
      buffer,
    );

    if (!result.success) {
      throw new BadRequestException(result.error || 'Gagal mengirim cetakan ke printer WiFi/LAN.');
    }

    return {
      success: true,
      message: `Struk berhasil dikirim ke printer network ${dto.printerIp}:${dto.printerPort || 9100}`,
      bytesWritten: result.bytesWritten,
      durationMs: result.durationMs,
    };
  }
}

