import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsBoolean,
  IsArray,
  ValidateNested,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QueryBoolean } from '../common/validation/query-transforms';

export enum PromotionType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED_AMOUNT = 'FIXED_AMOUNT',
  BUY_X_GET_Y = 'BUY_X_GET_Y',
  TIERED_DISCOUNT = 'TIERED_DISCOUNT',
  BUNDLE_PRICE = 'BUNDLE_PRICE',
}

export enum PromotionStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  EXPIRED = 'EXPIRED',
}

export enum StackingMode {
  EXCLUSIVE = 'EXCLUSIVE',
  STACKABLE = 'STACKABLE',
  BEST_BENEFIT = 'BEST_BENEFIT',
}

export enum ApplyTarget {
  ORDER_HEADER = 'ORDER_HEADER',
  LINE_ITEM = 'LINE_ITEM',
  SPECIFIC_PRODUCTS = 'SPECIFIC_PRODUCTS',
  SPECIFIC_CATEGORIES = 'SPECIFIC_CATEGORIES',
}

export enum PromotionTierType {
  QUANTITY = 'QUANTITY',
  AMOUNT = 'AMOUNT',
}

export interface ConditionRule {
  field: string; // 'category_id' | 'category_subtotal' | 'category_quantity' | 'product_id' | 'total_amount' | 'subtotal' | 'voucher_code' | 'sales_channel_type' | 'member_level_id'
  operator: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'in' | 'not_in' | 'child_of' | 'contains';
  value: any;
}

export interface ConditionRuleGroup {
  match: 'ALL' | 'ANY'; // ALL = AND, ANY = OR
  rules: (ConditionRule | ConditionRuleGroup)[];
}

export class PromotionTierDto {
  @IsNumber()
  tierNumber!: number;

  @IsNumber()
  @Min(0)
  minThreshold!: number;

  @IsNumber()
  @Min(0)
  discountValue!: number;

  @IsEnum(PromotionTierType)
  tierType!: PromotionTierType;
}

export class CreatePromotionDto {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  voucherCode?: string;

  @IsOptional()
  @IsBoolean()
  isVoucher?: boolean;

  @IsOptional()
  @IsString()
  voucherMode?: string; // 'SINGLE_CODE' | 'UNIQUE_SERIALS'

  @IsOptional()
  @IsString()
  voucherImageUrl?: string;

  @IsEnum(PromotionType)
  type!: PromotionType;

  @IsOptional()
  @IsEnum(PromotionStatus)
  status?: PromotionStatus;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsEnum(StackingMode)
  stackingMode?: StackingMode;

  @IsOptional()
  @IsString()
  stackGroup?: string;

  @IsOptional()
  @IsBoolean()
  ignoreOtherPromo?: boolean;

  @IsOptional()
  @IsBoolean()
  isMultiple?: boolean;

  @IsOptional()
  startDate?: Date | string;

  @IsOptional()
  endDate?: Date | string;

  @IsOptional()
  @IsEnum(ApplyTarget)
  applyTarget?: ApplyTarget;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDiscountAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minSpendAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minQuantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  buyQty?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  getQty?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  getDiscountPercent?: number;

  @IsOptional()
  @IsString()
  rewardType?: string; // 'SAME_OR_CATEGORY' | 'SPECIFIC_PRODUCT'

  @IsOptional()
  @IsString()
  rewardProductId?: string;

  @IsOptional()
  domainConditions?: ConditionRuleGroup;

  @IsOptional()
  @IsArray()
  targetCategoryIds?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitGlobal?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerCustomer?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerDay?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerWeek?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerMonth?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerYear?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerCustomerPerDay?: number;

  @IsOptional()
  @IsBoolean()
  isChannelExclusive?: boolean;

  @IsOptional()
  @IsBoolean()
  isOutletExclusive?: boolean;

  @IsOptional()
  @IsString()
  restaurantOrderType?: 'ALL' | 'DINE_IN' | 'TAKE_AWAY';

  @IsOptional()
  @IsBoolean()
  applicableForDelivery?: boolean;

  @IsOptional()
  @IsBoolean()
  isDeliveryOnly?: boolean;

  @IsOptional()
  @IsArray()
  deliveryChannelIds?: string[];

  @IsOptional()
  @IsBoolean()
  isCustomerTierExclusive?: boolean;

  @IsOptional()
  @IsArray()
  allowedCustomerTierIds?: string[];

  @IsOptional()
  @IsArray()
  includedProductIds?: string[];

  @IsOptional()
  @IsArray()
  excludedProductIds?: string[];

  @IsOptional()
  @IsArray()
  includedCategoryIds?: string[];

  @IsOptional()
  @IsArray()
  excludedCategoryIds?: string[];

  @IsOptional()
  @IsArray()
  salesChannelIds?: string[];

  @IsOptional()
  @IsArray()
  outletIds?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PromotionTierDto)
  tiers?: PromotionTierDto[];
}

export class UpdatePromotionDto extends CreatePromotionDto {}

export class PromotionQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  outletId?: string;

  @IsOptional()
  @IsString()
  salesChannelId?: string;

  @IsOptional()
  @IsBoolean()
  @QueryBoolean()
  isVoucher?: boolean;
}

export class GenerateUniqueVoucherSerialsDto {
  @IsNumber()
  @Min(1)
  @Max(500)
  @Type(() => Number)
  count!: number;

  @IsOptional()
  @IsString()
  prefix?: string;
}

export class VoucherQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  page?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(200)
  @Type(() => Number)
  pageSize?: number;
}

export class UpdateVoucherTemplateDto {
  @IsString()
  voucherImageUrl!: string;
}

export class GenerateVoucherBatchDto {
  @IsString()
  prefix!: string;

  @IsOptional()
  @IsString()
  nameTemplate?: string;

  @IsNumber()
  @Min(1)
  @Max(200)
  count!: number;

  @IsEnum(PromotionType)
  type!: PromotionType;

  @IsNumber()
  @Min(0)
  discountValue!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minSpendAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDiscountAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitGlobal?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerCustomer?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  usageLimitPerDay?: number;

  @IsOptional()
  startDate?: Date | string;

  @IsOptional()
  endDate?: Date | string;
}

export class CartLineSimulationDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Nama produk (untuk label hasil simulasi)' })
  @IsOptional()
  @IsString()
  productName?: string;

  @ApiPropertyOptional({ type: String, description: 'Category ID (diambil dari produk bila kosong)' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiProperty({ type: Number, description: 'Jumlah item' })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiProperty({ type: Number, description: 'Harga satuan' })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ type: String, description: 'ID baris (opsional)' })
  @IsOptional()
  @IsString()
  lineId?: string;
}

export class SimulatePromotionDto {
  @ApiProperty({ type: String, description: 'Outlet tempat transaksi disimulasikan' })
  @IsString()
  outletId!: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  warehouseId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  salesChannelId?: string;

  @ApiPropertyOptional({ type: String, description: 'Pelanggan; level member diambil dari pelanggan ini' })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional({ type: String, description: 'Level member untuk simulasi tanpa pelanggan (walk-in)' })
  @IsOptional()
  @IsString()
  memberLevelId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  voucherCode?: string;

  @ApiPropertyOptional({ type: String, enum: ['DINE_IN', 'TAKE_AWAY', 'DELIVERY'], description: 'Tipe pesanan (hanya outlet RESTAURANT)' })
  @IsOptional()
  @IsString()
  diningType?: string;

  @ApiPropertyOptional({ type: [String], description: 'Promo yang dikecualikan kasir (✕)' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedPromotionIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Promo yang dipaksa dipakai kasir' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  forcedPromotionIds?: string[];

  @ApiProperty({ type: [CartLineSimulationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CartLineSimulationDto)
  lines!: CartLineSimulationDto[];
}
