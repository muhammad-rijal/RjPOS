import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export enum OutletStatusEnum {
  ACTIVE = 'ACTIVE',
  RENOVATION = 'RENOVATION',
  TEMPORARILY_CLOSED = 'TEMPORARILY_CLOSED',
  COMING_SOON = 'COMING_SOON',
  INACTIVE = 'INACTIVE',
}

export enum OutletTypeEnum {
  RETAIL = 'RETAIL',
  RESTAURANT = 'RESTAURANT',
}

export enum RestaurantPaymentTimingEnum {
  PAY_LATER = 'PAY_LATER',
  PAY_FIRST = 'PAY_FIRST',
}

export enum ServiceChargeScopeEnum {
  DINE_IN_ONLY = 'DINE_IN_ONLY',
  DINE_IN_AND_TAKEAWAY = 'DINE_IN_AND_TAKEAWAY',
}

export enum StockDeductTriggerEnum {
  ON_START_COOKING = 'ON_START_COOKING',
  ON_SEND_ORDER = 'ON_SEND_ORDER',
  ON_PAYMENT = 'ON_PAYMENT',
}

export enum TaxCalculationBaseEnum {
  AFTER_SERVICE_CHARGE = 'AFTER_SERVICE_CHARGE',
  BEFORE_SERVICE_CHARGE = 'BEFORE_SERVICE_CHARGE',
}

export enum WarehouseStatusEnum {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum RegisterStatusEnum {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

export enum ResetCycleEnum {
  DAILY = 'DAILY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
  NEVER = 'NEVER',
}

export enum AllocationPolicyEnum {
  FIFO = 'FIFO',
  FEFO = 'FEFO',
  LIFO = 'LIFO',
}

export class UpdateCompanyDto {
  @ApiPropertyOptional({ type: String, example: 'PT RjPOS Retail Indonesia' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String, example: 'IDR' })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiPropertyOptional({ type: String, example: 'Asia/Makassar' })
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional({ type: String, example: 'Jl. Jendral Sudirman No. 1' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String, example: '021-5550100' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Block POS sales when stock is 0' })
  @IsBoolean()
  @IsOptional()
  blockNegativeStock?: boolean;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, default: AllocationPolicyEnum.FIFO, description: 'Default global inventory allocation policy' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;
}

export class CreateOutletDto {
  @ApiProperty({ type: String, example: 'OUT_JKT_01', description: 'Unique outlet code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Outlet Sudirman', description: 'Outlet name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, example: 'https://cdn.rjpos.local/logos/outlet_sudirman.png', description: 'Outlet custom logo URL for receipt & display' })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional({ type: String, example: 'https://cdn.rjpos.local/promos/video_promo.mp4', description: 'Promotional Image or Video URL for Customer Display' })
  @IsString()
  @IsOptional()
  promoMediaUrl?: string;

  @ApiPropertyOptional({ type: String, example: 'IMAGE', enum: ['IMAGE', 'VIDEO'], description: 'Type of promotional media' })
  @IsString()
  @IsOptional()
  promoMediaType?: string;

  @ApiPropertyOptional({ type: String, example: '✨ Dapatkan Diskon 20% untuk semua member! ✨' })
  @IsString()
  @IsOptional()
  promoBannerText?: string;

  @ApiPropertyOptional({ type: String, example: 'Asia/Makassar' })
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional({ type: String, example: 'Jl. Sudirman Kav 45, Jakarta Pusat' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String, example: '0215551234' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: String, example: 'sudirman@tokokita.com' })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String, example: 'https://tokokita.com' })
  @IsString()
  @IsOptional()
  website?: string;

  @ApiPropertyOptional({ type: String, example: '{"instagram": "@tokokita", "tiktok": "@tokokita_official"}' })
  @IsString()
  @IsOptional()
  socialMedia?: string;

  @ApiPropertyOptional({ type: String, example: 'Cabang Jakarta Pusat' })
  @IsString()
  @IsOptional()
  receiptHeaderNotes?: string;

  @ApiPropertyOptional({ type: String, example: 'Barang yang sudah dibeli tidak dapat ditukar/dikembalikan' })
  @IsString()
  @IsOptional()
  receiptFooter?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Designate this outlet as Headquarters / Main Office (HQ)' })
  @IsBoolean()
  @IsOptional()
  isHeadquarters?: boolean;

  @ApiPropertyOptional({ enum: OutletStatusEnum, default: OutletStatusEnum.ACTIVE, description: 'Operational status of the outlet (ACTIVE, RENOVATION, TEMPORARILY_CLOSED, COMING_SOON, INACTIVE)' })
  @IsEnum(OutletStatusEnum)
  @IsOptional()
  status?: OutletStatusEnum;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, default: AllocationPolicyEnum.FIFO, description: 'Default Stock Allocation Policy for this outlet (FIFO, FEFO, LIFO)' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;

  @ApiPropertyOptional({ type: String, example: 'INHERIT', enum: ['INHERIT', 'ALLOW', 'BLOCK'], description: 'Negative stock policy override for this outlet' })
  @IsString()
  @IsOptional()
  allowNegativeStockMode?: string;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Enable customer rating prompt on customer screen' })
  @IsBoolean()
  @IsOptional()
  enableCustomerRating?: boolean;

  @ApiPropertyOptional({ type: Number, default: 10, description: 'Customer rating timeout countdown in seconds' })
  @IsInt()
  @IsOptional()
  customerRatingTimeoutSeconds?: number;

  @ApiPropertyOptional({ enum: OutletTypeEnum, default: OutletTypeEnum.RETAIL, description: 'Operational type of the outlet (RETAIL or RESTAURANT)' })
  @IsEnum(OutletTypeEnum)
  @IsOptional()
  outletType?: OutletTypeEnum;

  @ApiPropertyOptional({ enum: RestaurantPaymentTimingEnum, default: RestaurantPaymentTimingEnum.PAY_LATER, description: 'Restaurant payment timing mode (PAY_LATER / Open Bill vs PAY_FIRST / Counter Service)' })
  @IsEnum(RestaurantPaymentTimingEnum)
  @IsOptional()
  restaurantPaymentTiming?: RestaurantPaymentTimingEnum;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Enable restaurant service charge' })
  @IsBoolean()
  @IsOptional()
  enableServiceCharge?: boolean;

  @ApiPropertyOptional({ type: Number, default: 0, description: 'Service charge percentage rate (e.g. 5 or 7.5)' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  serviceChargeRate?: number;

  @ApiPropertyOptional({ enum: ServiceChargeScopeEnum, default: ServiceChargeScopeEnum.DINE_IN_ONLY, description: 'Whether service charge applies to Dine-In only or Dine-In + Takeaway' })
  @IsEnum(ServiceChargeScopeEnum)
  @IsOptional()
  serviceChargeScope?: ServiceChargeScopeEnum;

  @ApiPropertyOptional({ enum: TaxCalculationBaseEnum, default: TaxCalculationBaseEnum.AFTER_SERVICE_CHARGE, description: 'Tax calculation base: AFTER_SERVICE_CHARGE (Subtotal - Discount + SC) or BEFORE_SERVICE_CHARGE (Subtotal - Discount)' })
  @IsEnum(TaxCalculationBaseEnum)
  @IsOptional()
  taxCalculationBase?: TaxCalculationBaseEnum;

  @ApiPropertyOptional({ enum: StockDeductTriggerEnum, default: StockDeductTriggerEnum.ON_SEND_ORDER, description: 'Default stock deduction trigger for unrouted menu items' })
  @IsEnum(StockDeductTriggerEnum)
  @IsOptional()
  unroutedStockDeductTrigger?: StockDeductTriggerEnum;

  @ApiPropertyOptional({ type: String, description: 'Default warehouse for unrouted restaurant stock deduction' })
  @IsString()
  @IsOptional()
  unroutedStockWarehouseId?: string;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Auto-print Table Runner Slip upon sending order' })
  @IsBoolean()
  @IsOptional()
  printTableRunnerSlip?: boolean;

  @ApiPropertyOptional({ type: String, default: 'CASHIER_ACTIVE', description: 'Table runner printer interface (CASHIER_ACTIVE, NETWORK_WIFI, WEB_BLUETOOTH, WEB_USB, WEB_SERIAL, SYSTEM_DIALOG)' })
  @IsString()
  @IsOptional()
  tableRunnerPrinterInterface?: string;

  @ApiPropertyOptional({ type: String, description: 'Table runner printer device name if bluetooth/usb/serial' })
  @IsString()
  @IsOptional()
  tableRunnerPrinterDeviceName?: string;

  @ApiPropertyOptional({ type: String, description: 'Table runner printer IP address if network/wifi' })
  @IsString()
  @IsOptional()
  tableRunnerPrinterIp?: string;

  @ApiPropertyOptional({ type: Number, default: 9100, description: 'Table runner printer port' })
  @IsInt()
  @IsOptional()
  tableRunnerPrinterPort?: number;

  @ApiPropertyOptional({ type: Number, default: 80, description: 'Table runner paper width in mm (58 or 80)' })
  @IsInt()
  @IsOptional()
  tableRunnerPaperWidth?: number;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Auto cut paper for table runner slip' })
  @IsBoolean()
  @IsOptional()
  tableRunnerAutoCut?: boolean;

  @ApiPropertyOptional({ type: Number, default: 3, description: 'Feed lines for table runner slip' })
  @IsInt()
  @IsOptional()
  tableRunnerFeedLines?: number;
}

export class UpdateOutletDto {
  @ApiPropertyOptional({ type: String, example: 'OUT-001' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ type: String, example: 'Outlet Sudirman Center' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: OutletStatusEnum, description: 'Operational status of the outlet' })
  @IsEnum(OutletStatusEnum)
  @IsOptional()
  status?: OutletStatusEnum;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  promoMediaUrl?: string;

  @ApiPropertyOptional({ type: String, enum: ['IMAGE', 'VIDEO'] })
  @IsString()
  @IsOptional()
  promoMediaType?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  promoBannerText?: string;

  @ApiPropertyOptional({ type: String, example: 'Asia/Makassar' })
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  website?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  socialMedia?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  receiptHeaderNotes?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  receiptFooter?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: Boolean, description: 'Designate this outlet as Headquarters / Main Office (HQ)' })
  @IsBoolean()
  @IsOptional()
  isHeadquarters?: boolean;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, description: 'Stock Allocation Policy override for this outlet' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;

  @ApiPropertyOptional({ type: String, example: 'INHERIT', enum: ['INHERIT', 'ALLOW', 'BLOCK'], description: 'Negative stock policy override for this outlet' })
  @IsString()
  @IsOptional()
  allowNegativeStockMode?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'Enable customer rating prompt on customer screen' })
  @IsBoolean()
  @IsOptional()
  enableCustomerRating?: boolean;

  @ApiPropertyOptional({ type: Number, description: 'Customer rating timeout countdown in seconds' })
  @IsInt()
  @IsOptional()
  customerRatingTimeoutSeconds?: number;

  @ApiPropertyOptional({ enum: OutletTypeEnum, description: 'Operational type of the outlet (RETAIL or RESTAURANT)' })
  @IsEnum(OutletTypeEnum)
  @IsOptional()
  outletType?: OutletTypeEnum;

  @ApiPropertyOptional({ enum: RestaurantPaymentTimingEnum, description: 'Restaurant payment timing mode (PAY_LATER vs PAY_FIRST)' })
  @IsEnum(RestaurantPaymentTimingEnum)
  @IsOptional()
  restaurantPaymentTiming?: RestaurantPaymentTimingEnum;

  @ApiPropertyOptional({ type: Boolean, description: 'Enable restaurant service charge' })
  @IsBoolean()
  @IsOptional()
  enableServiceCharge?: boolean;

  @ApiPropertyOptional({ type: Number, description: 'Service charge percentage rate (e.g. 5 or 7.5)' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  serviceChargeRate?: number;

  @ApiPropertyOptional({ enum: ServiceChargeScopeEnum, description: 'Whether service charge applies to Dine-In only or Dine-In + Takeaway' })
  @IsEnum(ServiceChargeScopeEnum)
  @IsOptional()
  serviceChargeScope?: ServiceChargeScopeEnum;

  @ApiPropertyOptional({ enum: TaxCalculationBaseEnum, description: 'Tax calculation base: AFTER_SERVICE_CHARGE or BEFORE_SERVICE_CHARGE' })
  @IsEnum(TaxCalculationBaseEnum)
  @IsOptional()
  taxCalculationBase?: TaxCalculationBaseEnum;

  @ApiPropertyOptional({ enum: StockDeductTriggerEnum, description: 'Default stock deduction trigger for unrouted menu items' })
  @IsEnum(StockDeductTriggerEnum)
  @IsOptional()
  unroutedStockDeductTrigger?: StockDeductTriggerEnum;

  @ApiPropertyOptional({ type: String, description: 'Default warehouse for unrouted restaurant stock deduction' })
  @IsString()
  @IsOptional()
  unroutedStockWarehouseId?: string;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Auto-print Table Runner Slip upon sending order' })
  @IsBoolean()
  @IsOptional()
  printTableRunnerSlip?: boolean;

  @ApiPropertyOptional({ type: String, default: 'CASHIER_ACTIVE', description: 'Table runner printer interface (CASHIER_ACTIVE, NETWORK_WIFI, WEB_BLUETOOTH, WEB_USB, WEB_SERIAL, SYSTEM_DIALOG)' })
  @IsString()
  @IsOptional()
  tableRunnerPrinterInterface?: string;

  @ApiPropertyOptional({ type: String, description: 'Table runner printer device name if bluetooth/usb/serial' })
  @IsString()
  @IsOptional()
  tableRunnerPrinterDeviceName?: string;

  @ApiPropertyOptional({ type: String, description: 'Table runner printer IP address if network/wifi' })
  @IsString()
  @IsOptional()
  tableRunnerPrinterIp?: string;

  @ApiPropertyOptional({ type: Number, default: 9100, description: 'Table runner printer port' })
  @IsInt()
  @IsOptional()
  tableRunnerPrinterPort?: number;

  @ApiPropertyOptional({ type: Number, default: 80, description: 'Table runner paper width in mm (58 or 80)' })
  @IsInt()
  @IsOptional()
  tableRunnerPaperWidth?: number;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Auto cut paper for table runner slip' })
  @IsBoolean()
  @IsOptional()
  tableRunnerAutoCut?: boolean;

  @ApiPropertyOptional({ type: Number, default: 3, description: 'Feed lines for table runner slip' })
  @IsInt()
  @IsOptional()
  tableRunnerFeedLines?: number;
}

export class CreateWarehouseDto {
  @ApiProperty({ type: String, example: 'WH_MAIN', description: 'Unique warehouse code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Gudang Utama Pusat', description: 'Warehouse name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, description: 'Optional linked Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String, description: 'Warehouse custom logo URL for receipt & display' })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional({ type: String, example: 'Jl. Industri Raya Blok C-12' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String, example: '0218889999' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: String, example: 'warehouse@tokokita.com' })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String, example: 'https://tokokita.com' })
  @IsString()
  @IsOptional()
  website?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  socialMedia?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  receiptHeaderNotes?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  receiptFooter?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsBoolean()
  @IsOptional()
  isSalesWarehouse?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Designate this warehouse as Distribution Center (DC / Central Warehouse)' })
  @IsBoolean()
  @IsOptional()
  isDistributionCenter?: boolean;

  @ApiPropertyOptional({ enum: WarehouseStatusEnum, default: WarehouseStatusEnum.ACTIVE })
  @IsEnum(WarehouseStatusEnum)
  @IsOptional()
  status?: WarehouseStatusEnum;
}

export class UpdateWarehouseDto {
  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isSalesWarehouse?: boolean;

  @ApiPropertyOptional({ type: Boolean, description: 'Designate this warehouse as Distribution Center (DC / Central Warehouse)' })
  @IsBoolean()
  @IsOptional()
  isDistributionCenter?: boolean;

  @ApiPropertyOptional({ type: String, example: 'Gudang Logistik Utama' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  website?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  socialMedia?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  receiptHeaderNotes?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  receiptFooter?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ enum: WarehouseStatusEnum })
  @IsEnum(WarehouseStatusEnum)
  @IsOptional()
  status?: WarehouseStatusEnum;
}

export class CreateRegisterDto {
  @ApiProperty({ type: String, description: 'Outlet ID where register is located' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, example: 'POS_01', description: 'Register code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Kasir Depan #1', description: 'Register name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ enum: RegisterStatusEnum, default: RegisterStatusEnum.ACTIVE })
  @IsEnum(RegisterStatusEnum)
  @IsOptional()
  status?: RegisterStatusEnum;
}

export class UpdateRegisterDto {
  @ApiPropertyOptional({ type: String, example: 'Kasir Utama #1' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: RegisterStatusEnum })
  @IsEnum(RegisterStatusEnum)
  @IsOptional()
  status?: RegisterStatusEnum;
}

export class UpdateSequenceDto {
  @ApiPropertyOptional({ type: String, example: 'INV/{outlet}/{YYYY}{MM}/' })
  @IsString()
  @IsOptional()
  prefix?: string;

  @ApiPropertyOptional({ type: String, example: '' })
  @IsString()
  @IsOptional()
  suffix?: string;

  @ApiPropertyOptional({ type: Number, example: 1 })
  @IsInt()
  @Min(0)
  @IsOptional()
  currentSeq?: number;

  @ApiPropertyOptional({ type: Number, example: 5 })
  @IsInt()
  @Min(1)
  @IsOptional()
  seqLength?: number;

  @ApiPropertyOptional({ enum: ResetCycleEnum, default: ResetCycleEnum.MONTHLY })
  @IsEnum(ResetCycleEnum)
  @IsOptional()
  resetCycle?: ResetCycleEnum;
}

export class GenerateNumberDto {
  @ApiProperty({ type: String, example: 'SALES_INVOICE', description: 'Document type (e.g. SALES_INVOICE, PURCHASE_ORDER)' })
  @IsString()
  @IsNotEmpty()
  docType!: string;

  @ApiPropertyOptional({ type: String, description: 'Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String, example: 'OUT_JKT_01', description: 'Outlet Code' })
  @IsString()
  @IsOptional()
  outletCode?: string;
}

export enum TwoFactorModeEnum {
  DISABLED = 'DISABLED',
  OPTIONAL = 'OPTIONAL',
  ENFORCED_ADMIN = 'ENFORCED_ADMIN',
  ENFORCED_ALL = 'ENFORCED_ALL',
}

export class UpsertSmtpConfigDto {
  @ApiProperty({ type: String, example: 'smtp.gmail.com' })
  @IsString()
  @IsNotEmpty()
  host!: string;

  @ApiProperty({ type: Number, example: 587 })
  @IsInt()
  @Min(1)
  port!: number;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  secure?: boolean;

  @ApiPropertyOptional({ type: String, example: 'user@gmail.com' })
  @IsString()
  @IsOptional()
  username?: string;

  @ApiPropertyOptional({ type: String, example: 'app-password-secret' })
  @IsString()
  @IsOptional()
  password?: string;

  @ApiPropertyOptional({ type: String, example: 'RjPOS Official' })
  @IsString()
  @IsOptional()
  fromName?: string;

  @ApiProperty({ type: String, example: 'noreply@rjpos.local' })
  @IsString()
  @IsNotEmpty()
  fromEmail!: string;

  @ApiPropertyOptional({ enum: TwoFactorModeEnum, default: TwoFactorModeEnum.DISABLED })
  @IsEnum(TwoFactorModeEnum)
  @IsOptional()
  twoFactorMode?: TwoFactorModeEnum;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Enable OTP authorization for TOP / credit transactions' })
  @IsBoolean()
  @IsOptional()
  topOtpEnabled?: boolean;

  @ApiPropertyOptional({ type: Number, default: 5, example: 5 })
  @IsInt()
  @Min(1)
  @IsOptional()
  otpExpiryMinutes?: number;

  @ApiPropertyOptional({ type: Number, default: 30, example: 30 })
  @IsInt()
  @Min(1)
  @IsOptional()
  trustedDeviceDays?: number;
}

export class TestSmtpDto {
  @ApiProperty({ type: String, example: 'admin@rjpos.com' })
  @IsString()
  @IsNotEmpty()
  testRecipientEmail!: string;
}

// ---------------------------------------------------------------------------
// ANM-31: Kebijakan otorisasi & tier approval (sebelumnya @Body() any tanpa validasi)
// ---------------------------------------------------------------------------

export const APPROVAL_MODES = ['ROLE', 'PIN_ROLE', 'PIN', 'NONE'] as const;

export class ApprovalRuleDto {
  @ApiPropertyOptional({ type: Boolean, description: 'Aturan otorisasi aktif' })
  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @ApiPropertyOptional({ type: String, enum: APPROVAL_MODES, description: 'ROLE = cek peran pengguna; PIN_ROLE = PIN pemberi persetujuan ber-peran' })
  @IsOptional()
  @IsIn([...APPROVAL_MODES])
  mode?: (typeof APPROVAL_MODES)[number];

  @ApiPropertyOptional({ type: Boolean, description: 'Wajib PIN (khusus aturan yang mendukung)' })
  @IsOptional()
  @IsBoolean()
  requirePin?: boolean;

  @ApiPropertyOptional({ type: [String], description: 'Kode peran yang berhak menyetujui (harus kode peran yang ada di organisasi)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  allowedRoleCodes?: string[];

  @ApiPropertyOptional({ type: Number, description: 'Ambang nominal (khusus approval PO)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  thresholdAmount?: number;
}

export class PosAuthPolicyDto {
  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  voidRefund?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  openSession?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  closeSession?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  discrepancyOnly?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto, description: 'Otorisasi kas masuk/keluar pada sesi POS' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  cashAdjust?: ApprovalRuleDto;
}

export class StockRequisitionPolicyDto {
  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  requesterApproval?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  senderApproval?: ApprovalRuleDto;
}

export class InterBranchReturnPolicyDto {
  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  storeValidation?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  dcValidation?: ApprovalRuleDto;
}

export class DeliveryFailurePolicyDto {
  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  reportFailure?: ApprovalRuleDto;
}

export class UpdateApprovalSettingsDto {
  @ApiPropertyOptional({ type: String, description: '"ALL" = default organisasi, selain itu ID outlet' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  outletId?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'Khusus outlet: true = pakai kebijakan sendiri, false = ikut global' })
  @IsOptional()
  @IsBoolean()
  useCustom?: boolean;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  poApproval?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  poBillVoid?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  purchaseReturn?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  stockAdjustment?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  topTransaction?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  topInvoiceVoid?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  salesReturn?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: ApprovalRuleDto, description: 'Persetujuan nota kredit pelanggan' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ApprovalRuleDto)
  creditNote?: ApprovalRuleDto;

  @ApiPropertyOptional({ type: PosAuthPolicyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PosAuthPolicyDto)
  posAuth?: PosAuthPolicyDto;

  @ApiPropertyOptional({ type: StockRequisitionPolicyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => StockRequisitionPolicyDto)
  stockRequisition?: StockRequisitionPolicyDto;

  @ApiPropertyOptional({ type: InterBranchReturnPolicyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InterBranchReturnPolicyDto)
  interBranchReturn?: InterBranchReturnPolicyDto;

  @ApiPropertyOptional({ type: DeliveryFailurePolicyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryFailurePolicyDto)
  deliveryFailure?: DeliveryFailurePolicyDto;
}
