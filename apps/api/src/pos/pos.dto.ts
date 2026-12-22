import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';

export class OpenPosSessionDto {
  @ApiProperty({ type: String, example: 'cuid_outlet_01', description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, example: 'cuid_wh_01', description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiProperty({ type: String, example: 'cuid_reg_01', description: 'Cash Register ID' })
  @IsString()
  @IsNotEmpty()
  registerId!: string;

  @ApiProperty({ type: Number, example: 500000, description: 'Opening cash float in drawer' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  openingCashFloat?: number;

  @ApiPropertyOptional({ type: Number, example: 500000, description: 'Opening balance (alias for openingCashFloat)' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  openingBalance?: number;

  @ApiPropertyOptional({ type: String, example: '1234', description: 'Supervisor PIN if authorization is required' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor user ID for authorization' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class SwitchSessionWarehouseDto {
  @ApiProperty({ type: String, description: 'Target Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;
}

export class PaymentMethodCountDto {
  @ApiProperty({ type: String, example: 'cuid_pm_cash', description: 'Payment Method ID' })
  @IsString()
  @IsNotEmpty()
  paymentMethodId!: string;

  @ApiProperty({ type: Number, example: 1500000, description: 'Actual counted amount' })
  @IsNumber()
  @Min(0)
  actualAmount!: number;

  @ApiPropertyOptional({ type: String, example: 'EDC batch closed #1023' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ClosePosSessionDto {
  @ApiPropertyOptional({ type: Number, example: 1250000, description: 'Actual cash in drawer counted' })
  @IsNumber()
  @IsOptional()
  @Min(0)
  closingCashActual?: number;

  @ApiPropertyOptional({ type: Number, example: 1250000, description: 'Alias for actual cash in drawer counted' })
  @IsNumber()
  @IsOptional()
  @Min(0)
  actualEndingBalance?: number;

  @ApiPropertyOptional({ type: String, example: 'Cash shift end count' })
  @IsString()
  @IsOptional()
  closingNotes?: string;

  @ApiPropertyOptional({
    type: [PaymentMethodCountDto],
    description: 'Breakdown of counted amounts per payment method',
  })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => PaymentMethodCountDto)
  paymentSummaries?: PaymentMethodCountDto[];

  @ApiPropertyOptional({
    type: String,
    description: 'Supervisor PIN for authorization (required if closing the only active session in warehouse - BR-009)',
  })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Supervisor user ID for authorization override',
  })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class PosCashInOutDto {
  @ApiProperty({ enum: ['CASH_IN', 'CASH_OUT'], example: 'CASH_OUT', description: 'Cash In or Out' })
  @IsIn(['CASH_IN', 'CASH_OUT'])
  type!: 'CASH_IN' | 'CASH_OUT';

  @ApiProperty({ type: Number, example: 50000, description: 'Cash adjustment amount' })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ type: String, example: 'Petty cash for cleaning supplies', description: 'Reason for cash movement' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ type: String, example: '123456', description: 'PIN approver bila kebijakan Kas Masuk/Keluar mewajibkan otorisasi' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, description: 'ID approver (opsional, hanya mempersempit pencocokan PIN)' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class SupervisorOverrideDto {
  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor User ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiProperty({ type: String, example: 'Void transaction / closing single cashier override', description: 'Reason' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

// ---------------------------------------------------------------------------
// POS CART DTOs (M3-003, M3-004, BR-008)
// ---------------------------------------------------------------------------

export class CreatePosCartDto {
  @ApiProperty({ type: String, example: 'cuid_session_01', description: 'POS Session ID' })
  @IsString()
  @IsNotEmpty()
  posSessionId!: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_cust_01', description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_channel_01', description: 'Sales Channel ID' })
  @IsString()
  @IsOptional()
  salesChannelId?: string;

  @ApiPropertyOptional({ type: String, example: 'Table 4 / Takeaway' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class AddCartItemDto {
  @ApiPropertyOptional({ type: String, example: 'cuid_prod_01', description: 'Product ID' })
  @IsString()
  @IsOptional()
  productId?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_variant_01', description: 'Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, example: '8999999123456', description: 'Barcode for fast scan' })
  @IsString()
  @IsOptional()
  barcode?: string;

  @ApiPropertyOptional({ type: String, example: 'SKU_INDOMIE_01', description: 'SKU for fast lookup' })
  @IsString()
  @IsOptional()
  sku?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_lot_01', description: 'Product Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_uom_pcs', description: 'UOM ID (defaults to base UOM)' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiProperty({ type: Number, example: 2, description: 'Item quantity to add' })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiPropertyOptional({ type: Number, example: 1000, description: 'Discount amount per unit or line' })
  @IsNumber()
  @IsOptional()
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ type: String, example: 'Extra sambal / note' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_parent_line_01', description: 'Parent Cart Line ID for Add-on / Modifier items' })
  @IsString()
  @IsOptional()
  parentLineId?: string;

  @ApiPropertyOptional({ type: String, example: 'Pedas level 3, kuah pisah', description: 'Kitchen special instructions' })
  @IsString()
  @IsOptional()
  kitchenNotes?: string;

  @ApiPropertyOptional({ type: Boolean, example: false, description: 'True if this line item is to be wrapped / take-away' })
  @IsBoolean()
  @IsOptional()
  isTakeAway?: boolean;
}

export class UpdateCartLineDto {
  @ApiPropertyOptional({ type: Number, example: 3, description: 'Updated quantity' })
  @IsNumber()
  @IsOptional()
  @Min(0.0001)
  quantity?: number;

  @ApiPropertyOptional({ type: String, example: 'cuid_lot_01', description: 'Updated Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_uom_box', description: 'Updated UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiPropertyOptional({ type: Number, example: 2000, description: 'Updated discount amount' })
  @IsNumber()
  @IsOptional()
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ type: String, example: 'Updated notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_parent_line_01', description: 'Updated parent line ID' })
  @IsString()
  @IsOptional()
  parentLineId?: string | null;

  @ApiPropertyOptional({ type: String, example: 'Tidak pakai bawang goreng', description: 'Updated kitchen notes' })
  @IsString()
  @IsOptional()
  kitchenNotes?: string;

  @ApiPropertyOptional({ type: Boolean, example: false, description: 'True if this line item is to be wrapped / take-away' })
  @IsBoolean()
  @IsOptional()
  isTakeAway?: boolean;
}

export class SplitCartLineDto {
  @ApiProperty({ type: Number, example: 1, description: 'Quantity to split into Take-Away' })
  @IsNumber()
  @Min(0.0001)
  takeAwayQty!: number;
}

export class UpdateCartRestaurantContextDto {
  @ApiPropertyOptional({ enum: ['DINE_IN', 'TAKE_AWAY', 'DELIVERY'], example: 'DINE_IN' })
  @IsIn(['DINE_IN', 'TAKE_AWAY', 'DELIVERY'])
  @IsOptional()
  diningType?: 'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY';

  @ApiPropertyOptional({ type: String, example: 'cuid_table_01', description: 'Restaurant Table ID or null' })
  @IsString()
  @IsOptional()
  tableId?: string | null;

  @ApiPropertyOptional({ type: Number, example: 5, description: 'Daily queue number for Take-away / Delivery' })
  @IsNumber()
  @IsOptional()
  queueNumber?: number | null;

  @ApiPropertyOptional({ type: Number, example: 4, description: 'Number of guests (Pax)' })
  @IsNumber()
  @IsOptional()
  @Min(1)
  guestCount?: number;

  @ApiPropertyOptional({ type: String, example: 'Bpk. Budi / Antrean #12', description: 'Walk-in guest or queue name' })
  @IsString()
  @IsOptional()
  customerName?: string | null;

  @ApiPropertyOptional({ type: String, example: 'cuid_waiter_01', description: 'Waiter User ID' })
  @IsString()
  @IsOptional()
  waiterUserId?: string | null;

  @ApiPropertyOptional({ type: String, example: 'VIP Guest' })
  @IsString()
  @IsOptional()
  notes?: string | null;
}

export class OpenTableCartDto {
  @ApiPropertyOptional({ type: String, example: 'cuid_session_01', description: 'POS Session ID (optional if waiter uses active outlet session)' })
  @IsString()
  @IsOptional()
  posSessionId?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_outlet_01', description: 'Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiProperty({ type: String, example: 'cuid_table_01', description: 'Restaurant Table ID to open or resume' })
  @IsString()
  @IsNotEmpty()
  tableId!: string;

  @ApiPropertyOptional({ type: Number, example: 2, description: 'Guest count (Pax)' })
  @IsNumber()
  @IsOptional()
  @Min(1)
  guestCount?: number;

  @ApiPropertyOptional({ type: String, example: 'Ibu Sari', description: 'Customer / Guest Name' })
  @IsString()
  @IsOptional()
  customerName?: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_channel_01', description: 'Sales Channel ID' })
  @IsString()
  @IsOptional()
  salesChannelId?: string;
}


export class HoldCartDto {
  @ApiPropertyOptional({ type: String, example: 'Customer fetching wallet / waiting', description: 'Hold reason/notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class AssignCartCustomerDto {
  @ApiPropertyOptional({ type: String, example: 'cuid_cust_01', description: 'Customer ID or null to unassign' })
  @IsString()
  @IsOptional()
  customerId?: string | null;

  @ApiPropertyOptional({ type: String, example: 'Pak Budi', description: 'Customer Name free text for Walk-in or Guest' })
  @IsString()
  @IsOptional()
  customerName?: string | null;
}

export class AssignCartSalesChannelDto {
  @ApiPropertyOptional({ type: String, example: 'cuid_channel_01', description: 'Sales Channel ID or null' })
  @IsString()
  @IsOptional()
  salesChannelId?: string | null;
}

export class ApplyManualDiscountDto {
  @ApiProperty({ type: Number, example: 15000, description: 'Manual discount amount in currency' })
  @IsNumber()
  @Min(0)
  discountAmount!: number;

  @ApiPropertyOptional({ type: String, example: 'Diskon Manajer / Kemasan Penyok', description: 'Reason for discount' })
  @IsString()
  @IsOptional()
  reason?: string;
}

// ---------------------------------------------------------------------------
// POS CHECKOUT & PAYMENT DTOs (M3-005, M3-006, M3-007)
// ---------------------------------------------------------------------------

export class CheckoutPaymentDto {
  @ApiProperty({ type: String, example: 'cuid_pm_cash', description: 'Payment Method ID' })
  @IsString()
  @IsNotEmpty()
  paymentMethodId!: string;

  @ApiProperty({ type: Number, example: 100000, description: 'Payment amount received' })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ type: String, example: 'AUTH_EDC_9921', description: 'Reference / trace number' })
  @IsString()
  @IsOptional()
  referenceNumber?: string;
}

export class CheckoutPosCartDto {
  @ApiProperty({ type: String, example: 'cuid_cart_01', description: 'Cart ID to checkout' })
  @IsString()
  @IsNotEmpty()
  cartId!: string;

  @ApiProperty({ type: [CheckoutPaymentDto], description: 'Multi-payment method tender list' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CheckoutPaymentDto)
  payments!: CheckoutPaymentDto[];

  @ApiPropertyOptional({ type: Number, example: 100, description: 'Rounding precision in currency (e.g. 100)' })
  @IsNumber()
  @IsOptional()
  @Min(1)
  roundingPrecision?: number;

  @ApiPropertyOptional({ enum: ['NEAREST', 'UP', 'DOWN'], example: 'NEAREST', description: 'Rounding mode' })
  @IsIn(['NEAREST', 'UP', 'DOWN'])
  @IsOptional()
  roundingMode?: 'NEAREST' | 'UP' | 'DOWN';

  @ApiPropertyOptional({ type: String, example: 'Dine in' })
  @IsString()
  @IsOptional()
  notes?: string;
}

// ---------------------------------------------------------------------------
// VOID, RETURN & REPRINT DTOs (M3-010, M3-011, M3-018)
// ---------------------------------------------------------------------------

export class VoidSaleDto {
  @ApiProperty({ type: String, example: 'cuid_order_01', description: 'Sales Order ID to void' })
  @IsString()
  @IsNotEmpty()
  salesOrderId!: string;

  @ApiProperty({ type: String, example: 'Wrong product input / customer cancellation', description: 'Void reason' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN for authorization' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor user ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class ReturnSaleLineItemDto {
  @ApiProperty({ type: String, example: 'cuid_order_line_01', description: 'Sales Order Line ID' })
  @IsString()
  @IsNotEmpty()
  salesOrderLineId!: string;

  @ApiProperty({ type: Number, example: 1, description: 'Quantity to return' })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiPropertyOptional({ type: String, example: 'Defective seal / expired' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ReturnSaleDto {
  @ApiProperty({ type: String, example: 'cuid_order_01', description: 'Sales Order ID' })
  @IsString()
  @IsNotEmpty()
  salesOrderId!: string;

  @ApiPropertyOptional({ type: String, example: 'cuid_pm_cash', description: 'Payment Method ID used for refund' })
  @IsString()
  @IsOptional()
  refundPaymentMethodId?: string;

  @ApiProperty({ type: [ReturnSaleLineItemDto], description: 'Items to return' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnSaleLineItemDto)
  lines!: ReturnSaleLineItemDto[];

  @ApiProperty({ type: String, example: 'Customer returned defective item', description: 'Return reason' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN for authorization' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor user ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: Boolean, example: false, description: 'Whether to issue refund as a Credit Note (store credit)' })
  @IsBoolean()
  @IsOptional()
  refundAsCreditNote?: boolean;
}

export class CreateBackOfficeInvoiceLineDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiPropertyOptional({ type: String, description: 'Product Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiProperty({ type: Number, example: 1, description: 'Quantity' })
  @IsNumber()
  @Min(0.001)
  quantity!: number;

  @ApiProperty({ type: Number, example: 15000, description: 'Unit price' })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ type: Number, example: 0, description: 'Discount amount' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountAmount?: number;

  @ApiPropertyOptional({ type: Number, example: 0, description: 'Tax rate percentage' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;

  @ApiPropertyOptional({ type: String, description: 'Item notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateBackOfficeInvoiceDto {
  @ApiProperty({ type: String, description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ type: String, description: 'Terms of Payment (COD, NET_7, NET_14, NET_30, MONTHLY_RECAP)' })
  @IsString()
  @IsOptional()
  termsOfPayment?: string;

  @ApiPropertyOptional({ type: String, description: 'Due Date string (ISO)' })
  @IsString()
  @IsOptional()
  dueDate?: string;

  @ApiProperty({ type: [CreateBackOfficeInvoiceLineDto], description: 'Invoice line items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateBackOfficeInvoiceLineDto)
  lines!: CreateBackOfficeInvoiceLineDto[];

  @ApiPropertyOptional({ type: String, description: 'Payment Method ID if paid immediately (COD / Cash / Transfer)' })
  @IsString()
  @IsOptional()
  paymentMethodId?: string;

  @ApiPropertyOptional({ type: Number, example: 0, description: 'Paid amount' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  paidAmount?: number;

  @ApiPropertyOptional({ type: String, description: 'Customer OTP if TOP/Credit' })
  @IsString()
  @IsOptional()
  otpCode?: string;

  @ApiPropertyOptional({ type: String, description: 'PIN approver TOP bila faktur belum lunas (kebijakan topTransaction / override limit kredit, ANM-42)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, description: 'User approver TOP (opsional, mempersempit pencocokan PIN)' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ReprintReceiptDto {
  @ApiProperty({ type: String, example: 'cuid_order_01', description: 'Sales Order ID' })
  @IsString()
  @IsNotEmpty()
  salesOrderId!: string;

  @ApiPropertyOptional({ type: String, example: 'Customer requested duplicate copy', description: 'Reprint reason' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class ApplyVoucherDto {
  @ApiProperty({ type: String, example: 'DISKONMAKAN200K', description: 'Voucher / coupon code' })
  @IsString()
  @IsNotEmpty()
  voucherCode!: string;
}

export class RedeemCartPointsDto {
  @ApiProperty({ type: Number, example: 50, description: 'Points to redeem for discount' })
  @IsNumber()
  @Min(0.01)
  points!: number;
}

export class PromotionActionDto {
  @ApiProperty({ type: String, example: 'cuid_promo_01', description: 'Promotion ID' })
  @IsString()
  @IsNotEmpty()
  promotionId!: string;
}

export class CreateSalesOrderLineDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiPropertyOptional({ type: String, description: 'Product Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiProperty({ type: Number, example: 1, description: 'Quantity' })
  @IsNumber()
  @Min(0.001)
  quantity!: number;

  @ApiProperty({ type: Number, example: 15000, description: 'Unit price' })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ type: Number, example: 0, description: 'Discount amount' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountAmount?: number;

  @ApiPropertyOptional({ type: Number, example: 0, description: 'Tax rate percentage' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;

  @ApiPropertyOptional({ type: String, description: 'Item notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateSalesOrderDto {
  @ApiProperty({ type: String, description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ type: String, description: 'Sales Channel ID' })
  @IsString()
  @IsOptional()
  salesChannelId?: string;

  @ApiPropertyOptional({ type: String, description: 'Terms of Payment (COD, NET_7, NET_14, NET_30, MONTHLY_RECAP)' })
  @IsString()
  @IsOptional()
  termsOfPayment?: string;

  @ApiProperty({ type: [CreateSalesOrderLineDto], description: 'Order line items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSalesOrderLineDto)
  lines!: CreateSalesOrderLineDto[];

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, description: 'PIN approver TOP (kebijakan topTransaction / override limit kredit)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, description: 'User approver TOP (opsional, mempersempit pencocokan PIN)' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class CreateInvoiceFromOrdersDto {
  @ApiProperty({ type: String, description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ type: [String], description: 'List of Sales Order IDs to consolidate' })
  @IsArray()
  @IsString({ each: true })
  salesOrderIds!: string[];

  @ApiPropertyOptional({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Terms of Payment (COD, NET_7, NET_14, NET_30, MONTHLY_RECAP)' })
  @IsString()
  @IsOptional()
  termsOfPayment?: string;

  @ApiPropertyOptional({ type: String, description: 'Due Date string (ISO)' })
  @IsString()
  @IsOptional()
  dueDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class VoidPaymentDto {
  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor user ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  // ANM-43: opsional di DTO; kewajiban PIN ditentukan kebijakan topInvoiceVoid di service.
  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN (wajib bila kebijakan topInvoiceVoid aktif)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiProperty({ type: String, example: 'Salah input nominal pembayaran / double payment', description: 'Reason for voiding payment' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class VoidInvoiceDto {
  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor user ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  // ANM-43: opsional di DTO; kewajiban PIN ditentukan kebijakan topInvoiceVoid di service.
  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN (wajib bila kebijakan topInvoiceVoid aktif)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiProperty({ type: String, example: 'Pembatalan transaksi oleh pelanggan', description: 'Reason for voiding invoice' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class PaySalesInvoiceDto {
  @ApiProperty({ type: Number, example: 500000, description: 'Payment amount' })
  @IsNumber()
  @Min(1)
  amount!: number;

  @ApiProperty({ type: String, description: 'Payment Method ID' })
  @IsString()
  @IsNotEmpty()
  paymentMethodId!: string;

  @ApiPropertyOptional({ type: String, description: 'Payment Reference Number / Bank Transfer Ref' })
  @IsString()
  @IsOptional()
  referenceNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Payment Date (ISO string)' })
  @IsString()
  @IsOptional()
  paymentDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class PosNetworkPrintDto {
  @ApiProperty({ type: String, example: '192.168.1.200' })
  @IsString()
  @IsNotEmpty()
  printerIp!: string;

  @ApiPropertyOptional({ type: Number, example: 9100, default: 9100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerPort?: number;

  @ApiPropertyOptional({ type: String, description: 'Base64 encoded ESC/POS byte sequence' })
  @IsOptional()
  @IsString()
  dataBase64?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @IsBoolean()
  isTestPrint?: boolean;

  @ApiPropertyOptional({ type: Number, default: 80 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  paperWidth?: number;
}



