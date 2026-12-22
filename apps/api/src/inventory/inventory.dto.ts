import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum StockMovementTypeEnum {
  IN = 'IN',
  OUT = 'OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_OUT = 'TRANSFER_OUT',
  ADJUSTMENT_IN = 'ADJUSTMENT_IN',
  ADJUSTMENT_OUT = 'ADJUSTMENT_OUT',
  OPNAME_ADJUSTMENT = 'OPNAME_ADJUSTMENT',
  PO_RECEIPT = 'PO_RECEIPT',
  POS_SALE = 'POS_SALE',
  POS_RETURN = 'POS_RETURN',
  MANUFACTURE_OUT = 'MANUFACTURE_OUT',
  MANUFACTURE_IN = 'MANUFACTURE_IN',
  KITCHEN_CONSUME = 'KITCHEN_CONSUME',
  FOOD_WASTE = 'FOOD_WASTE',
}

export enum PurchaseOrderStatusEnum {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum PurchaseReceiptStatusEnum {
  DRAFT = 'DRAFT',
  POSTED = 'POSTED',
  CANCELLED = 'CANCELLED',
}

export enum PurchaseInvoiceStatusEnum {
  DRAFT = 'DRAFT',
  UNPAID = 'UNPAID',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}

export enum AdjustmentStatusEnum {
  DRAFT = 'DRAFT',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  POSTED = 'POSTED',
}

export enum OpnameStatusEnum {
  DRAFT = 'DRAFT',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum TransferStatusEnum {
  DRAFT = 'DRAFT',
  WAITING_APPROVAL = 'WAITING_APPROVAL',
  READY_TO_DISPATCH = 'READY_TO_DISPATCH',
  IN_TRANSIT = 'IN_TRANSIT',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

// ----- Product Lot -----
export class CreateProductLotDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiProperty({ type: String, example: 'LOT-2026-001', description: 'Unique lot number' })
  @IsString()
  @IsNotEmpty()
  lotNumber!: string;

  @ApiPropertyOptional({ type: String, example: '2026-01-01', description: 'Manufacture date (ISO string)' })
  @IsString()
  @IsOptional()
  manufactureDate?: string;

  @ApiPropertyOptional({ type: String, example: '2027-12-31', description: 'Expiry date (ISO string)' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Supplier ID' })
  @IsString()
  @IsOptional()
  supplierId?: string;
}

// ----- Stock Movement Ledger -----
export class RecordStockMovementDto {
  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot ID for lot-tracked products' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, description: 'New Lot Number if creating a new lot during adjustment' })
  @IsString()
  @IsOptional()
  lotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Expiry date for new lot (ISO string YYYY-MM-DD)' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiProperty({ enum: StockMovementTypeEnum, description: 'Movement type' })
  @IsEnum(StockMovementTypeEnum)
  movementType!: StockMovementTypeEnum;

  @ApiPropertyOptional({ type: String, description: 'UOM ID used in transaction (converted to base UOM for stock ledger)' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiProperty({ type: Number, example: 10, description: 'Quantity (positive for IN, negative for OUT)' })
  @IsNumber()
  quantity!: number;

  @ApiPropertyOptional({ type: Number, example: 2500, default: 0, description: 'Unit cost' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  unitCost?: number;

  @ApiProperty({ type: String, example: 'PO_RECEIPT', description: 'Reference type (e.g. PO_RECEIPT, POS_SALE, ADJUSTMENT)' })
  @IsString()
  @IsNotEmpty()
  referenceType!: string;

  @ApiPropertyOptional({ type: String, description: 'Reference Document ID' })
  @IsString()
  @IsOptional()
  referenceId?: string;

  @ApiPropertyOptional({ type: String, description: 'Optional notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor User ID who authorized this movement/adjustment' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor PIN for authorization' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;
}

// ----- Stock Reservation (Multi-Cashier Cart) -----
export class ReserveStockDto {
  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiProperty({ type: String, example: 'CART_POS_123', description: 'POS Cart / Session ID' })
  @IsString()
  @IsNotEmpty()
  cartId!: string;

  @ApiProperty({ type: Number, example: 2, description: 'Quantity to reserve' })
  @IsNumber()
  @Min(0.0001)
  qtyReserved!: number;

  @ApiPropertyOptional({ type: Number, example: 15, default: 15, description: 'Reservation TTL in minutes' })
  @IsInt()
  @Min(1)
  @IsOptional()
  ttlMinutes?: number;
}

export class ReleaseReservationDto {
  @ApiProperty({ type: String, example: 'CART_POS_123', description: 'Cart ID' })
  @IsString()
  @IsNotEmpty()
  cartId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product ID (optional: if omitted, releases all items in cart)' })
  @IsString()
  @IsOptional()
  productId?: string;
}

// ----- Purchase Order -----
export class PurchaseOrderLineDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiPropertyOptional({ type: Number, example: 100, description: 'Quantity ordered' })
  @IsOptional()
  qtyOrdered?: number;

  @ApiPropertyOptional({ type: Number, description: 'Quantity ordered (alias)' })
  @IsOptional()
  qty?: number;

  @ApiPropertyOptional({ type: Number, example: 2500, description: 'Unit purchase price' })
  @IsOptional()
  unitPrice?: number;

  @ApiPropertyOptional({ type: Number, example: 11, default: 0, description: 'Tax rate percentage' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;

  @ApiPropertyOptional({ type: [String], description: 'Selected Tax IDs applied to line' })
  @IsArray()
  @IsOptional()
  taxIds?: string[];
}

export class CreatePurchaseOrderDto {
  @ApiPropertyOptional({ type: String, example: 'PO-202610-0001', description: 'Auto-generated or custom PO Number' })
  @IsString()
  @IsOptional()
  poNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Target Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String, description: 'Target Warehouse ID' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiProperty({ type: String, description: 'Supplier ID' })
  @IsString()
  @IsNotEmpty()
  supplierId!: string;

  @ApiPropertyOptional({ type: String, example: '2026-02-01', description: 'Expected delivery date (ISO string)' })
  @IsString()
  @IsOptional()
  expectedDeliveryDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [PurchaseOrderLineDto], description: 'Order line items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineDto)
  lines!: PurchaseOrderLineDto[];
}

// ----- Purchase Receipt -----
export class PurchaseReceiptLineDto {
  @ApiPropertyOptional({ type: String, description: 'PO Line ID' })
  @IsString()
  @IsOptional()
  poLineId?: string;

  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, example: 'LOT-2026-001', description: 'Lot Number for lot-tracked items' })
  @IsString()
  @IsOptional()
  lotNumber?: string;

  @ApiPropertyOptional({ type: String, example: '2027-12-31', description: 'Expiry date if lot created' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiProperty({ type: String, description: 'UOM ID' })
  @IsString()
  @IsNotEmpty()
  uomId!: string;

  @ApiProperty({ type: Number, example: 50, description: 'Quantity received' })
  @IsNumber()
  @Min(0.0001)
  qtyReceived!: number;

  @ApiProperty({ type: Number, example: 2500, description: 'Unit cost' })
  @IsNumber()
  @Min(0)
  unitCost!: number;
}

export class CreatePurchaseReceiptDto {
  @ApiPropertyOptional({ type: String, description: 'Linked PO ID' })
  @IsString()
  @IsOptional()
  purchaseOrderId?: string;

  @ApiProperty({ type: String, description: 'Supplier ID' })
  @IsString()
  @IsNotEmpty()
  supplierId!: string;

  @ApiProperty({ type: String, description: 'Target Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [PurchaseReceiptLineDto], description: 'Receipt line items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseReceiptLineDto)
  lines!: PurchaseReceiptLineDto[];
}

// ----- Purchase Invoice -----
// ----- Close PO -----
export class ClosePurchaseOrderDto {
  @ApiPropertyOptional({ type: String, description: 'Reason/Notes for closing the purchase order' })
  @IsString()
  @IsOptional()
  notes?: string;
}

// ----- Purchase Returns -----
export class PurchaseReturnLineDto {
  @ApiPropertyOptional({ type: String, description: 'Purchase receipt (GRN) line ID being returned' })
  @IsString()
  @IsOptional()
  receiptLineId?: string;

  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, description: 'UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiProperty({ type: Number, example: 5, description: 'Quantity to return' })
  @IsNumber()
  @Min(0.0001)
  qty!: number;

  @ApiPropertyOptional({ type: Number, example: 2500, description: 'Unit cost' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  unitCost?: number;

  @ApiPropertyOptional({ type: String, description: 'Reason for return' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class CreatePurchaseReturnDto {
  @ApiProperty({ type: String, description: 'Supplier ID' })
  @IsString()
  @IsNotEmpty()
  supplierId!: string;

  @ApiProperty({ type: String, description: 'Source Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Linked Purchase Order ID' })
  @IsString()
  @IsOptional()
  purchaseOrderId?: string;

  @ApiPropertyOptional({ type: String, description: 'Linked Purchase Receipt (GRN) ID' })
  @IsString()
  @IsOptional()
  purchaseReceiptId?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor PIN for authorized returns' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor User ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiProperty({ type: [PurchaseReturnLineDto], description: 'Return line items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseReturnLineDto)
  lines!: PurchaseReturnLineDto[];
}

// ----- Purchase Invoice (Vendor Bill) -----
export class PurchaseInvoiceLineItemDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product Variant ID (wajib untuk produk bervarian)' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiProperty({ type: Number, example: 10, description: 'Quantity' })
  @IsNumber()
  @Min(0.0001)
  qty!: number;

  @ApiProperty({ type: Number, example: 50000, description: 'Unit Price' })
  @IsNumber()
  @Min(0)
  unitPrice!: number;
}

export class CreatePurchaseInvoiceDto {
  @ApiPropertyOptional({ type: String, description: 'Target Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiProperty({ type: String, description: 'Supplier ID' })
  @IsString()
  @IsNotEmpty()
  supplierId!: string;

  @ApiPropertyOptional({ type: String, description: 'Linked Purchase Order ID' })
  @IsString()
  @IsOptional()
  purchaseOrderId?: string;

  @ApiPropertyOptional({ type: String, description: 'Linked Purchase Receipt ID' })
  @IsString()
  @IsOptional()
  purchaseReceiptId?: string;

  @ApiPropertyOptional({ type: String, example: '2026-03-01', description: 'Due date (ISO string)' })
  @IsString()
  @IsOptional()
  dueDate?: string;

  @ApiPropertyOptional({ type: Number, example: 0, description: 'Tax amount' })
  @IsNumber()
  @IsOptional()
  taxAmount?: number;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: [PurchaseInvoiceLineItemDto], description: 'Custom bill line items if manual' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseInvoiceLineItemDto)
  @IsOptional()
  lines?: PurchaseInvoiceLineItemDto[];
}

// ----- Pay Purchase Invoice (Vendor Bill Payment) -----
export class PayPurchaseInvoiceDto {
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

export class VoidApPaymentDto {
  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor user ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  // ANM-48: opsional di DTO; kewajiban PIN ditentukan kebijakan poBillVoid di service.
  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN (wajib bila kebijakan poBillVoid aktif)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiProperty({ type: String, example: 'Salah input nominal / double bayar vendor', description: 'Reason for voiding payment' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class VoidPurchaseInvoiceDto {
  @ApiPropertyOptional({ type: String, example: 'user_supervisor_01', description: 'Supervisor user ID' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  // ANM-48: opsional di DTO; kewajiban PIN ditentukan kebijakan poBillVoid di service.
  @ApiPropertyOptional({ type: String, example: '123456', description: 'Supervisor PIN (wajib bila kebijakan poBillVoid aktif)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiProperty({ type: String, example: 'Pembatalan tagihan / salah input PO vendor', description: 'Reason for voiding vendor bill' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}


// ----- Stock Adjustment -----
export class StockAdjustmentLineDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID if product has variants' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, description: 'New Lot / Batch number' })
  @IsString()
  @IsOptional()
  newLotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Current expiry date (ISO date)' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiPropertyOptional({ type: String, description: 'New / updated expiry date (ISO date)' })
  @IsString()
  @IsOptional()
  newExpiryDate?: string;

  @ApiProperty({ type: Number, example: 5, description: 'Quantity adjustment (positive to add, negative to reduce)' })
  @IsNumber()
  qtyAdjustment!: number;

  @ApiPropertyOptional({ type: Number, example: 2500, description: 'Unit cost snapshot' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  unitCost?: number;
}

export class CreateStockAdjustmentDto {
  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiProperty({ type: String, example: 'Damage in storage', description: 'Adjustment reason' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiProperty({ type: [StockAdjustmentLineDto], description: 'Adjustment lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockAdjustmentLineDto)
  lines!: StockAdjustmentLineDto[];
}

export class BulkStockAdjustmentItemDto {
  @ApiPropertyOptional({ type: String, description: 'Warehouse ID (optional if warehouseCode provided)' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Warehouse Code' })
  @IsString()
  @IsOptional()
  warehouseCode?: string;

  @ApiPropertyOptional({ type: String, description: 'Product ID (optional if sku or barcode provided)' })
  @IsString()
  @IsOptional()
  productId?: string;

  @ApiPropertyOptional({ type: String, description: 'Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Product SKU' })
  @IsString()
  @IsOptional()
  sku?: string;

  @ApiPropertyOptional({ type: String, description: 'Product Barcode' })
  @IsString()
  @IsOptional()
  barcode?: string;

  @ApiProperty({ enum: StockMovementTypeEnum, description: 'Movement type: ADJUSTMENT_IN or ADJUSTMENT_OUT' })
  @IsEnum(StockMovementTypeEnum)
  movementType!: StockMovementTypeEnum;

  @ApiProperty({ type: Number, example: 5, description: 'Quantity (must be positive)' })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiPropertyOptional({ type: Number, example: 25000, description: 'Unit cost' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  unitCost?: number;

  @ApiPropertyOptional({ type: String, description: 'Lot ID (if existing lot selected)' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot Number' })
  @IsString()
  @IsOptional()
  lotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot Expiry Date (YYYY-MM-DD)' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Reference ID / Document No' })
  @IsString()
  @IsOptional()
  referenceId?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes / Reason for adjustment' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class BulkStockAdjustmentDto {
  @ApiProperty({ type: [BulkStockAdjustmentItemDto], description: 'Adjustment items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BulkStockAdjustmentItemDto)
  items!: BulkStockAdjustmentItemDto[];

  @ApiPropertyOptional({ type: String, description: 'Supervisor User ID for authorization' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor PIN for authorization' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;
}

// ----- Stock Opname -----
export class StockOpnameLineDto {
  @ApiPropertyOptional({ type: String, description: 'Line ID' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot Number' })
  @IsString()
  @IsOptional()
  lotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'New Lot Number if creating a new lot during count' })
  @IsString()
  @IsOptional()
  newLotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Current Expiry Date' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiPropertyOptional({ type: String, description: 'New / Corrected Expiry Date' })
  @IsString()
  @IsOptional()
  newExpiryDate?: string;

  @ApiPropertyOptional({ type: Number, description: 'Expected stock in system' })
  @IsNumber()
  @IsOptional()
  expectedQty?: number;

  @ApiProperty({ type: Number, example: 48, description: 'Actual counted quantity' })
  @IsNumber()
  @Min(0)
  actualQty!: number;

  @ApiPropertyOptional({ type: Number, description: 'Unit cost' })
  @IsNumber()
  @IsOptional()
  unitCost?: number;

  @ApiPropertyOptional({ type: String, description: 'Line notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateStockOpnameDto {
  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ enum: OpnameStatusEnum, default: OpnameStatusEnum.DRAFT })
  @IsEnum(OpnameStatusEnum)
  @IsOptional()
  status?: OpnameStatusEnum;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  asReconciled?: boolean;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiProperty({ type: [StockOpnameLineDto], description: 'Opname counted lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockOpnameLineDto)
  lines!: StockOpnameLineDto[];
}

export class UpdateStockOpnameDto {
  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ enum: OpnameStatusEnum })
  @IsEnum(OpnameStatusEnum)
  @IsOptional()
  status?: OpnameStatusEnum;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  asReconciled?: boolean;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: [StockOpnameLineDto], description: 'Updated opname counted lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockOpnameLineDto)
  @IsOptional()
  lines?: StockOpnameLineDto[];
}

export class ReconcileStockOpnameDto {
  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor PIN for authorization (required when discrepancy exists)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: [StockOpnameLineDto], description: 'Optional updated opname counted lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockOpnameLineDto)
  @IsOptional()
  lines?: StockOpnameLineDto[];
}

export class ImportStockOpnameItemDto {
  @ApiProperty({ type: String, description: 'Product SKU or Barcode' })
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiPropertyOptional({ type: String, description: 'Product Barcode' })
  @IsString()
  @IsOptional()
  barcode?: string;

  @ApiPropertyOptional({ type: String, description: 'Product Name' })
  @IsString()
  @IsOptional()
  productName?: string;

  @ApiPropertyOptional({ type: String, description: 'Warehouse Code or ID override' })
  @IsString()
  @IsOptional()
  warehouse?: string;

  @ApiProperty({ type: Number, description: 'Counted actual quantity or adjustment quantity' })
  @IsNumber()
  quantity!: number;

  @ApiPropertyOptional({ type: String, description: 'Count mode: ACTUAL_QTY or ADJUSTMENT_QTY' })
  @IsString()
  @IsOptional()
  countMode?: 'ACTUAL_QTY' | 'ADJUSTMENT_QTY';

  @ApiPropertyOptional({ type: String, description: 'Adjustment type if ADJUSTMENT_QTY: ADJUSTMENT_IN or ADJUSTMENT_OUT' })
  @IsString()
  @IsOptional()
  adjustmentType?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot / Batch Number' })
  @IsString()
  @IsOptional()
  lotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'Expiry Date (YYYY-MM-DD)' })
  @IsString()
  @IsOptional()
  expiryDate?: string;

  @ApiPropertyOptional({ type: Number, description: 'Unit cost override' })
  @IsNumber()
  @IsOptional()
  unitCost?: number;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ImportStockOpnameDto {
  @ApiProperty({ type: String, description: 'Target Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Opname Session Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [ImportStockOpnameItemDto], description: 'Imported items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportStockOpnameItemDto)
  items!: ImportStockOpnameItemDto[];
}

// ----- Stock Transfer -----
export class StockTransferLineDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'Lot ID' })
  @IsString()
  @IsOptional()
  lotId?: string;

  @ApiPropertyOptional({ type: String, description: 'New Lot Number if creating on the fly' })
  @IsString()
  @IsOptional()
  newLotNumber?: string;

  @ApiPropertyOptional({ type: String, description: 'New Lot Expiry Date (YYYY-MM-DD)' })
  @IsString()
  @IsOptional()
  newLotExpiryDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Unit of Measure ID (Base or Conversion UoM)' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiProperty({ type: Number, example: 20, description: 'Quantity to transfer' })
  @IsNumber()
  @Min(0.0001)
  qtySent!: number;
}

export class CreateStockTransferDto {
  @ApiProperty({ type: String, description: 'Source Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  fromWarehouseId!: string;

  @ApiProperty({ type: String, description: 'Target Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  toWarehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [StockTransferLineDto], description: 'Transfer lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockTransferLineDto)
  lines!: StockTransferLineDto[];
}

// =========================================================================
// MILESTONE M11: STORE-TO-DC REQUISITION, DUAL DOCUMENT, LOGISTICS & BATCH
// =========================================================================

export enum RequisitionStatusEnum {
  DRAFT = 'DRAFT',
  WAITING_REQUESTER_APPROVAL = 'WAITING_REQUESTER_APPROVAL',
  WAITING_SENDER_APPROVAL = 'WAITING_SENDER_APPROVAL',
  APPROVED = 'APPROVED',
  PARTIALLY_FULFILLED = 'PARTIALLY_FULFILLED',
  FULFILLED = 'FULFILLED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum DeliveryBatchStatusEnum {
  DRAFT = 'DRAFT',
  READY_TO_DISPATCH = 'READY_TO_DISPATCH',
  IN_TRANSIT = 'IN_TRANSIT',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum TransferDirectionEnum {
  OUT = 'OUT',
  IN = 'IN',
}


// ----- Stock Requisition DTOs -----

export class StockRequisitionLineDto {
  @ApiPropertyOptional({ type: String, description: 'Line ID' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string;

  @ApiPropertyOptional({ type: String, description: 'UOM ID (defaults to Product base UOM)' })
  @IsString()
  @IsOptional()
  uomId?: string;

  @ApiProperty({ type: Number, example: 50, description: 'Quantity requested by store' })
  @IsNumber()
  @Min(0.0001)
  qtyRequested!: number;

  @ApiPropertyOptional({ type: Number, example: 50, description: 'Quantity approved by DC sender' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  qtyApproved?: number;

  @ApiPropertyOptional({ type: String, description: 'Notes per line' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateStockRequisitionDto {
  @ApiProperty({ type: String, description: 'Source DC / Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  fromWarehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Target Store Warehouse ID (defaults to active user default warehouse)' })
  @IsString()
  @IsOptional()
  toWarehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Target Outlet ID (defaults to active outlet)' })
  @IsString()
  @IsOptional()
  toOutletId?: string;

  @ApiPropertyOptional({ type: String, description: 'Needed / Expected Date (ISO date string)' })
  @IsString()
  @IsOptional()
  neededDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Requisition notes / remarks' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'If true, stays in DRAFT. If false, submits to WAITING_REQUESTER_APPROVAL' })
  @IsBoolean()
  @IsOptional()
  isDraft?: boolean;

  @ApiProperty({ type: [StockRequisitionLineDto], description: 'Requested items' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockRequisitionLineDto)
  lines!: StockRequisitionLineDto[];
}

export class UpdateStockRequisitionDto {
  @ApiPropertyOptional({ type: String, description: 'Source DC / Warehouse ID' })
  @IsString()
  @IsOptional()
  fromWarehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Needed / Expected Date' })
  @IsString()
  @IsOptional()
  neededDate?: string;

  @ApiPropertyOptional({ type: String, description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'Submit to supervisor approval' })
  @IsBoolean()
  @IsOptional()
  submitForApproval?: boolean;

  @ApiPropertyOptional({ type: [StockRequisitionLineDto], description: 'Requisition lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockRequisitionLineDto)
  @IsOptional()
  lines?: StockRequisitionLineDto[];
}

export class ApproveRequisitionRequesterDto {
  @ApiPropertyOptional({ type: String, description: 'Requester supervisor approval notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor PIN if authorization required' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor User ID if known' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class ApproveRequisitionSenderLineDto {
  @ApiProperty({ type: String, description: 'Requisition Line ID' })
  @IsString()
  @IsNotEmpty()
  lineId!: string;

  @ApiProperty({ type: Number, example: 50, description: 'Quantity approved by DC' })
  @IsNumber()
  @Min(0)
  qtyApproved!: number;
}

export class ApproveRequisitionSenderDto {
  @ApiPropertyOptional({ type: String, description: 'DC sender approval notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: [ApproveRequisitionSenderLineDto], description: 'Optional customized approved quantities per line' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ApproveRequisitionSenderLineDto)
  @IsOptional()
  lines?: ApproveRequisitionSenderLineDto[];
}

export class RejectStockRequisitionDto {
  @ApiProperty({ type: String, example: 'Stok di Distribution Center habis / rute dialihkan', description: 'Mandatory rejection reason' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

// ----- Delivery Failure & Return DTOs -----

export class ReportDeliveryFailureLineDto {
  @ApiProperty({ type: String, description: 'Transfer Line ID' })
  @IsString()
  @IsNotEmpty()
  lineId!: string;

  @ApiProperty({ type: Number, example: 5, description: 'Quantity failed in delivery' })
  @IsNumber()
  @Min(0.0001)
  qtyFailed!: number;

  @ApiPropertyOptional({ type: String, example: 'Karton basah terkena hujan / barang pecah', description: 'Specific line failure reason' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class ReportDeliveryFailureDto {
  @ApiPropertyOptional({ type: Boolean, default: false, description: 'True if entire shipment failed' })
  @IsBoolean()
  @IsOptional()
  isFullFailure?: boolean;

  @ApiProperty({ type: String, example: 'Kendala armada di jalan / kecelakaan / outlet tutup', description: 'Mandatory failure explanation' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ type: [ReportDeliveryFailureLineDto], description: 'Specific line failure breakdown if partial' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReportDeliveryFailureLineDto)
  @IsOptional()
  lines?: ReportDeliveryFailureLineDto[];
}

export class ReceiveTransferLineDto {
  @ApiProperty({ type: String, description: 'Line ID in Transfer IN' })
  @IsString()
  @IsNotEmpty()
  lineId!: string;

  @ApiProperty({ type: Number, description: 'Quantity actually received' })
  @IsNumber()
  @Min(0)
  qtyReceived!: number;

  @ApiPropertyOptional({ type: Number, description: 'Quantity failed or damaged' })
  @IsNumber()
  @IsOptional()
  @Min(0)
  qtyFailed?: number;

  @ApiPropertyOptional({ type: String, description: 'Reason for failure/shortage' })
  @IsString()
  @IsOptional()
  failureReason?: string;
}

export class ReceiveTransferDto {
  @ApiPropertyOptional({ type: String, description: 'Receiving notes / condition of goods' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: [ReceiveTransferLineDto], description: 'Detailed received/failed quantities per line' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferLineDto)
  @IsOptional()
  lines?: ReceiveTransferLineDto[];
}

export class CreateReturnTransferDto {
  @ApiProperty({ type: String, description: 'Returning Warehouse ID (Store)' })
  @IsString()
  @IsNotEmpty()
  fromWarehouseId!: string;

  @ApiProperty({ type: String, description: 'Destination Warehouse ID (DC)' })
  @IsString()
  @IsNotEmpty()
  toWarehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Return reason / notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [StockTransferLineDto], description: 'Items to return' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockTransferLineDto)
  lines!: StockTransferLineDto[];
}

export class ValidateReturnDto {
  @ApiPropertyOptional({ type: String, description: 'Validation notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: String, description: 'Supervisor PIN if authorization required' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: [ReceiveTransferLineDto], description: 'Detailed received/failed quantities per line for return' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferLineDto)
  @IsOptional()
  lines?: ReceiveTransferLineDto[];
}

// ----- Delivery Batch DTOs -----

export class CreateDeliveryBatchDto {
  @ApiProperty({ type: String, description: 'Source DC Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  sourceWarehouseId!: string;

  @ApiProperty({ type: String, example: 'Truk Box CDE', description: 'Vehicle type' })
  @IsString()
  @IsNotEmpty()
  vehicleType!: string;

  @ApiProperty({ type: String, example: 'B 9481 PXZ', description: 'License plate / Vehicle registration number' })
  @IsString()
  @IsNotEmpty()
  vehicleNumber!: string;

  @ApiProperty({ type: String, example: 'Bambang Sutrisno', description: 'Driver full name' })
  @IsString()
  @IsNotEmpty()
  driverName!: string;

  @ApiPropertyOptional({ type: String, example: '081298765432', description: 'Driver contact phone number' })
  @IsString()
  @IsOptional()
  driverPhone?: string;

  @ApiPropertyOptional({ type: String, example: 'Agus (Kernet)', description: 'Helper / assistant name' })
  @IsString()
  @IsOptional()
  helperName?: string;

  @ApiPropertyOptional({ type: String, description: 'Estimated arrival time (ISO string)' })
  @IsString()
  @IsOptional()
  estimatedArrival?: string;

  @ApiPropertyOptional({ type: String, description: 'Trip notes / route description' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: [String], description: 'Initial Transfer OUT IDs to assign to this batch' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  transferIds?: string[];
}

export class UpdateDeliveryBatchDto {
  @ApiPropertyOptional({ type: String, example: 'Truk Box CDE' })
  @IsString()
  @IsOptional()
  vehicleType?: string;

  @ApiPropertyOptional({ type: String, example: 'B 9481 PXZ' })
  @IsString()
  @IsOptional()
  vehicleNumber?: string;

  @ApiPropertyOptional({ type: String, example: 'Bambang Sutrisno' })
  @IsString()
  @IsOptional()
  driverName?: string;

  @ApiPropertyOptional({ type: String, example: '081298765432' })
  @IsString()
  @IsOptional()
  driverPhone?: string;

  @ApiPropertyOptional({ type: String, example: 'Agus (Kernet)' })
  @IsString()
  @IsOptional()
  helperName?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  estimatedArrival?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class AssignTransfersToBatchDto {
  @ApiProperty({ type: [String], description: 'Transfer OUT IDs to assign' })
  @IsArray()
  @IsString({ each: true })
  transferIds!: string[];
}

export class DispatchDeliveryBatchDto {
  @ApiPropertyOptional({ type: String, description: 'Actual departure time (defaults to now)' })
  @IsString()
  @IsOptional()
  departureTime?: string;

  @ApiPropertyOptional({ type: String, description: 'Dispatch notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class CompleteDeliveryBatchDto {
  @ApiPropertyOptional({ type: String, description: 'Trip completion time (defaults to now)' })
  @IsString()
  @IsOptional()
  completedTime?: string;

  @ApiPropertyOptional({ type: String, description: 'Completion notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

