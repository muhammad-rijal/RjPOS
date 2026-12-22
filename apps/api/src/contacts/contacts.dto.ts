import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QueryBoolean } from '../common/validation/query-transforms';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  IsIn,
} from 'class-validator';

// ----- Member Level -----
export class CreateMemberLevelDto {
  @ApiProperty({ type: String, example: 'GOLD', description: 'Member level code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Gold Member', description: 'Member level name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: Number, example: 1000, default: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  minPoint?: number;

  @ApiPropertyOptional({ type: Number, example: 5, default: 0, description: 'Discount percentage (e.g. 5%)' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountPercent?: number;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Mark as default member level for new customers' })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: Number, default: 0, description: 'Tier hierarchy order (0=lowest)' })
  @IsInt()
  @IsOptional()
  tierOrder?: number;

  @ApiPropertyOptional({ type: Number, default: 0, description: 'Minimum points in period for automatic upgrade' })
  @IsInt()
  @Min(0)
  @IsOptional()
  upgradeMinPoints?: number;

  @ApiPropertyOptional({ type: Number, default: 0, description: 'Minimum points in period to maintain tier' })
  @IsInt()
  @Min(0)
  @IsOptional()
  maintainMinPoints?: number;

  @ApiPropertyOptional({ type: Number, default: 1.0, description: 'Point multiplier (e.g. 1.5x)' })
  @IsNumber()
  @Min(0.1)
  @IsOptional()
  pointMultiplier?: number;

  @ApiPropertyOptional({ type: String, description: 'Reward description or tier perks' })
  @IsString()
  @IsOptional()
  rewardDescription?: string;
}

export class UpdateMemberLevelDto {
  @ApiPropertyOptional({ type: String, example: 'Gold VIP Member' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: Number, example: 1500 })
  @IsInt()
  @Min(0)
  @IsOptional()
  minPoint?: number;

  @ApiPropertyOptional({ type: Number, example: 7.5 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountPercent?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: Number })
  @IsInt()
  @IsOptional()
  tierOrder?: number;

  @ApiPropertyOptional({ type: Number, description: 'Minimum points in period for automatic upgrade' })
  @IsInt()
  @Min(0)
  @IsOptional()
  upgradeMinPoints?: number;

  @ApiPropertyOptional({ type: Number, description: 'Minimum points in period to maintain tier' })
  @IsInt()
  @Min(0)
  @IsOptional()
  maintainMinPoints?: number;

  @ApiPropertyOptional({ type: Number, description: 'Point multiplier (e.g. 1.5x)' })
  @IsNumber()
  @Min(0.1)
  @IsOptional()
  pointMultiplier?: number;

  @ApiPropertyOptional({ type: String, description: 'Reward description or tier perks' })
  @IsString()
  @IsOptional()
  rewardDescription?: string;
}

// ----- Customer -----
export class CreateCustomerDto {
  @ApiProperty({ type: String, example: 'CUST_001', description: 'Customer code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Bambang Trihatmodjo', description: 'Customer name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, example: '08123456789' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: String, example: 'bambang@test.local' })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String, example: 'Jl. Melati No. 12' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String, description: 'Member Level ID (auto-assigns default level if omitted)' })
  @IsString()
  @IsOptional()
  memberLevelId?: string;

  @ApiPropertyOptional({ type: String, description: 'Payment Term ID (for credit / TOP terms)' })
  @IsString()
  @IsOptional()
  paymentTermId?: string;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Allow customer to purchase on credit (Terms of Payment / TOP)' })
  @IsBoolean()
  @IsOptional()
  allowTop?: boolean;

  @ApiPropertyOptional({ type: Number, example: 5000000, default: 0, description: 'Maximum credit limit in IDR' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  creditLimit?: number;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'BLOCKED'], default: 'ACTIVE' })
  @IsIn(['ACTIVE', 'INACTIVE', 'BLOCKED'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
}

export class UpdateCustomerDto {
  @ApiPropertyOptional({ type: String, example: 'Bambang Trihatmodjo SE' })
  @IsString()
  @IsOptional()
  name?: string;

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
  address?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  memberLevelId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  paymentTermId?: string | null;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  allowTop?: boolean;

  @ApiPropertyOptional({ type: Number, example: 10000000 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  creditLimit?: number;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'BLOCKED'] })
  @IsIn(['ACTIVE', 'INACTIVE', 'BLOCKED'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';

  @ApiPropertyOptional({ type: String, description: 'Alasan atau catatan pemblokiran/perubahan status' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class CustomerQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Search term for name, code, phone, or email' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'BLOCKED'] })
  @IsIn(['ACTIVE', 'INACTIVE', 'BLOCKED'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';

  @ApiPropertyOptional({ type: String, description: 'Filter by Member Level ID' })
  @IsString()
  @IsOptional()
  memberLevelId?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1' || value === 1)
  includeArchived?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Only show archived records' })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1' || value === 1)
  archivedOnly?: boolean;

  @ApiPropertyOptional({ type: Boolean, description: 'Filter by TOP/Credit allowed flag' })
  @IsOptional()
  @QueryBoolean()
  allowTop?: boolean;

  @ApiPropertyOptional({ type: Number, example: 1, default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ type: Number, example: 50, default: 50 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}

export class AdjustLoyaltyDto {
  @ApiProperty({ type: Number, example: 500, description: 'Points to add (positive) or deduct (negative)' })
  @IsInt()
  delta!: number;

  @ApiPropertyOptional({ type: String, example: 'Bonus campaign promo' })
  @IsString()
  @IsOptional()
  reason?: string;
}

// ----- Supplier -----
export class CreateSupplierDto {
  @ApiProperty({ type: String, example: 'SUPP_001', description: 'Supplier code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'PT Mitra Utama Logistik', description: 'Supplier name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, example: 'Budi Santoso', description: 'Contact Person / PIC' })
  @IsString()
  @IsOptional()
  contactPerson?: string;

  @ApiPropertyOptional({ type: String, example: '02112345678' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ type: String, example: 'mitra@supplier.local' })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String, example: 'Kawasan Industri Pulogadung' })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional({ type: String, example: '12.345.678.9-000.000', description: 'NPWP Tax ID' })
  @IsString()
  @IsOptional()
  taxId?: string;

  @ApiPropertyOptional({ type: String, description: 'Payment Term ID (e.g. NET30)' })
  @IsString()
  @IsOptional()
  paymentTermId?: string;

  @ApiPropertyOptional({ type: String, example: 'BCA', description: 'Bank Name' })
  @IsString()
  @IsOptional()
  bankName?: string;

  @ApiPropertyOptional({ type: String, example: '882019281', description: 'Bank Account Number' })
  @IsString()
  @IsOptional()
  bankAccountNumber?: string;

  @ApiPropertyOptional({ type: String, example: 'PT Sumber Pangan Sejahtera', description: 'Bank Account Holder Name' })
  @IsString()
  @IsOptional()
  bankAccountName?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' })
  @IsIn(['ACTIVE', 'INACTIVE'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE';
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ type: String, example: 'PT Mitra Utama Logistik Tbk' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  contactPerson?: string;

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
  address?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  taxId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  paymentTermId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  bankName?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  bankAccountNumber?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  bankAccountName?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsIn(['ACTIVE', 'INACTIVE'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE';
}

export class SupplierQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Search term' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsIn(['ACTIVE', 'INACTIVE'])
  @IsOptional()
  status?: 'ACTIVE' | 'INACTIVE';

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1' || value === 1)
  includeArchived?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Only show archived records' })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1' || value === 1)
  archivedOnly?: boolean;

  @ApiPropertyOptional({ type: Number, example: 1, default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ type: Number, example: 50, default: 50 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}

// ----- Payment Method -----
export class CreatePaymentMethodDto {
  @ApiProperty({ type: String, example: 'CASH', description: 'Payment method code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Tunai / Cash', description: 'Payment method name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ enum: ['CASH', 'TRANSFER', 'CARD', 'EWALLET', 'OTHER'], default: 'CASH' })
  @IsIn(['CASH', 'TRANSFER', 'CARD', 'EWALLET', 'OTHER'])
  @IsOptional()
  type?: 'CASH' | 'TRANSFER' | 'CARD' | 'EWALLET' | 'OTHER';

  @ApiPropertyOptional({ type: Number, example: 1, default: 0 })
  @IsInt()
  @IsOptional()
  sortOrder?: number;
}

export class UpdatePaymentMethodDto {
  @ApiPropertyOptional({ type: String, example: 'Tunai POS' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: ['CASH', 'TRANSFER', 'CARD', 'EWALLET', 'OTHER'] })
  @IsIn(['CASH', 'TRANSFER', 'CARD', 'EWALLET', 'OTHER'])
  @IsOptional()
  type?: 'CASH' | 'TRANSFER' | 'CARD' | 'EWALLET' | 'OTHER';

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ type: Number })
  @IsInt()
  @IsOptional()
  sortOrder?: number;
}

// ----- Payment Term -----
export class CreatePaymentTermDto {
  @ApiProperty({ type: String, example: 'NET30', description: 'Payment term code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Net 30 Days', description: 'Payment term name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: Number, example: 30, default: 0, description: 'Due days' })
  @IsInt()
  @Min(0)
  @IsOptional()
  dueDays?: number;

  @ApiPropertyOptional({ type: Number, example: 2, default: 0, description: 'Early payment discount percent' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountPercent?: number;

  @ApiPropertyOptional({ type: Number, example: 10, default: 0, description: 'Early payment discount days' })
  @IsInt()
  @Min(0)
  @IsOptional()
  discountDays?: number;
}

export class UpdatePaymentTermDto {
  @ApiPropertyOptional({ type: String, example: 'Net 30 Hari Kerja' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: Number, example: 30 })
  @IsInt()
  @Min(0)
  @IsOptional()
  dueDays?: number;

  @ApiPropertyOptional({ type: Number, example: 2 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  discountPercent?: number;

  @ApiPropertyOptional({ type: Number, example: 10 })
  @IsInt()
  @Min(0)
  @IsOptional()
  discountDays?: number;
}

// ----- Tax -----
export class CreateTaxDto {
  @ApiProperty({ type: String, example: 'PPN_11', description: 'Tax code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'PPN 11%', description: 'Tax name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ type: Number, example: 11, description: 'Tax rate percentage' })
  @IsNumber()
  @Min(0)
  rate!: number;

  @ApiPropertyOptional({ enum: ['INCLUSIVE', 'EXCLUSIVE'], default: 'EXCLUSIVE' })
  @IsIn(['INCLUSIVE', 'EXCLUSIVE'])
  @IsOptional()
  type?: 'INCLUSIVE' | 'EXCLUSIVE';

  @ApiPropertyOptional({ enum: ['SALES', 'PURCHASE', 'BOTH'], default: 'BOTH', description: 'Tax category / scope' })
  @IsIn(['SALES', 'PURCHASE', 'BOTH'])
  @IsOptional()
  scope?: 'SALES' | 'PURCHASE' | 'BOTH';

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Set as organization default tax' })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;
}

export class UpdateTaxDto {
  @ApiPropertyOptional({ type: String, example: 'PPN 11% (Standar)' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: Number, example: 11 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  rate?: number;

  @ApiPropertyOptional({ enum: ['INCLUSIVE', 'EXCLUSIVE'] })
  @IsIn(['INCLUSIVE', 'EXCLUSIVE'])
  @IsOptional()
  type?: 'INCLUSIVE' | 'EXCLUSIVE';

  @ApiPropertyOptional({ enum: ['SALES', 'PURCHASE', 'BOTH'] })
  @IsIn(['SALES', 'PURCHASE', 'BOTH'])
  @IsOptional()
  scope?: 'SALES' | 'PURCHASE' | 'BOTH';

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

// ----- Sales Channel -----
export class CreateSalesChannelDto {
  @ApiProperty({ type: String, example: 'SHOPEE', description: 'Sales channel code (e.g. SHOPEE, TOKOPEDIA, STORE)' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Shopee Official Store', description: 'Sales channel name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ enum: ['STORE', 'MARKETPLACE', 'OTHER'], default: 'MARKETPLACE' })
  @IsIn(['STORE', 'MARKETPLACE', 'OTHER'])
  @IsOptional()
  channelType?: 'STORE' | 'MARKETPLACE' | 'OTHER';

  @ApiPropertyOptional({ enum: ['BASE_ONLY', 'BASE_PLUS_TAKEAWAY_FEE'], default: 'BASE_ONLY' })
  @IsIn(['BASE_ONLY', 'BASE_PLUS_TAKEAWAY_FEE'])
  @IsOptional()
  basePriceMode?: 'BASE_ONLY' | 'BASE_PLUS_TAKEAWAY_FEE';

  @ApiPropertyOptional({ type: Number, example: 5, default: 0, description: 'Channel markup percentage' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  markupPercent?: number;

  @ApiPropertyOptional({ type: Number, example: 1000, default: 0, description: 'Fixed channel markup amount' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  markupAmount?: number;

  @ApiPropertyOptional({ type: String, description: 'Linked Tax ID for this channel' })
  @IsString()
  @IsOptional()
  taxId?: string;

  @ApiPropertyOptional({ type: Number, example: 1, default: 0 })
  @IsInt()
  @IsOptional()
  sortOrder?: number;
}

export class UpdateSalesChannelDto {
  @ApiPropertyOptional({ type: String, example: 'Shopee Store Official' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: ['STORE', 'MARKETPLACE', 'OTHER'] })
  @IsIn(['STORE', 'MARKETPLACE', 'OTHER'])
  @IsOptional()
  channelType?: 'STORE' | 'MARKETPLACE' | 'OTHER';

  @ApiPropertyOptional({ enum: ['BASE_ONLY', 'BASE_PLUS_TAKEAWAY_FEE'] })
  @IsIn(['BASE_ONLY', 'BASE_PLUS_TAKEAWAY_FEE'])
  @IsOptional()
  basePriceMode?: 'BASE_ONLY' | 'BASE_PLUS_TAKEAWAY_FEE';

  @ApiPropertyOptional({ type: Number, example: 7 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  markupPercent?: number;

  @ApiPropertyOptional({ type: Number, example: 1500 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  markupAmount?: number;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  taxId?: string | null;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ type: Number })
  @IsInt()
  @IsOptional()
  sortOrder?: number;
}
