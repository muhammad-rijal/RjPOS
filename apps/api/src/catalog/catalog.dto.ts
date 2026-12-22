import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QueryBoolean } from '../common/validation/query-transforms';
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
  IsIn,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export enum AllocationPolicyEnum {
  FIFO = 'FIFO',
  FEFO = 'FEFO',
  LIFO = 'LIFO',
}

export enum ProductTypeEnum {
  STORABLE = 'STORABLE',
  CONSUMABLE = 'CONSUMABLE',
  SERVICE = 'SERVICE',
  COMBO = 'COMBO',
}

export class ProductComboItemDto {
  @ApiProperty({ type: String, description: 'Component Product ID' })
  @IsString()
  @IsNotEmpty()
  componentProductId!: string;

  @ApiProperty({ type: Number, example: 1, description: 'Quantity of component product in the combo' })
  @IsNumber()
  @Min(0.0001)
  @IsNotEmpty()
  quantity!: number;
}

export class CreateCategoryDto {
  @ApiProperty({ type: String, example: 'CAT_BEV', description: 'Category code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Minuman & Bebida', description: 'Category name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, description: 'Parent Category ID for hierarchical structure' })
  @IsString()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, default: AllocationPolicyEnum.FIFO, description: 'Stock allocation policy (FIFO, FEFO, LIFO)' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ type: String, example: 'Minuman Ringan' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  parentId?: string;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, description: 'Stock allocation policy (FIFO, FEFO, LIFO)' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;
}

export class CreateBrandDto {
  @ApiProperty({ type: String, example: 'BRAND_IND', description: 'Brand code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Indofood', description: 'Brand name' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class UpdateBrandDto {
  @ApiPropertyOptional({ type: String, example: 'Indofood Sukses Makmur' })
  @IsString()
  @IsOptional()
  name?: string;
}

export class CreateUomDto {
  @ApiProperty({ type: String, example: 'PCS', description: 'UOM code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Pieces', description: 'UOM name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, example: 'pcs' })
  @IsString()
  @IsOptional()
  symbol?: string;
}

export class UpdateUomDto {
  @ApiPropertyOptional({ type: String, example: 'Pieces / Pcs' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String, example: 'pcs' })
  @IsString()
  @IsOptional()
  symbol?: string;
}

export enum InvoicePolicyEnum {
  ORDERED_QTY = 'ORDERED_QTY',
  RECEIVED_QTY = 'RECEIVED_QTY',
}

export class ProductWarehouseOverrideItemDto {
  @ApiProperty({ type: String, description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: Number, example: 2900 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  purchasePrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 3800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  sellingPrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 2800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  valuationCost?: number | null;

  @ApiPropertyOptional({ type: Number, example: 11 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number | null;

  @ApiPropertyOptional({ type: [String], description: 'Sales Tax IDs override' })
  @IsArray()
  @IsOptional()
  salesTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: [String], description: 'Purchase Tax IDs override' })
  @IsArray()
  @IsOptional()
  purchaseTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: Number, example: 10 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  minStock?: number | null;

  @ApiPropertyOptional({ type: Number, example: 500 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  maxStock?: number | null;

  @ApiPropertyOptional({ type: String, example: 'A-01-12' })
  @IsString()
  @IsOptional()
  rackLocation?: string | null;
}

export class ProductOutletPriceItemDto {
  @ApiProperty({ type: String, description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiPropertyOptional({ type: Number, example: 2900 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  purchasePrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 3800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  sellingPrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 2800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  valuationCost?: number | null;

  @ApiPropertyOptional({ type: Number, example: 11 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number | null;

  @ApiPropertyOptional({ type: [String], description: 'Sales Tax IDs for outlet' })
  @IsArray()
  @IsOptional()
  salesTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: [String], description: 'Purchase Tax IDs for outlet' })
  @IsArray()
  @IsOptional()
  purchaseTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: Number, example: 10 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  minStock?: number | null;

  @ApiPropertyOptional({ type: Number, example: 500 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  maxStock?: number | null;

  @ApiPropertyOptional({ type: Boolean, example: true, default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ type: Boolean, example: false, default: false, description: '86 / Habis status for this outlet' })
  @IsBoolean()
  @IsOptional()
  isSoldOut?: boolean;
}

export class UpsertProductOutletPriceDto {
  @ApiPropertyOptional({ type: Number, example: 2900 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  purchasePrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 3800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  sellingPrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 2800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  valuationCost?: number | null;

  @ApiPropertyOptional({ type: Number, example: 11 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number | null;

  @ApiPropertyOptional({ type: [String], description: 'Sales Tax IDs for outlet' })
  @IsArray()
  @IsOptional()
  salesTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: [String], description: 'Purchase Tax IDs for outlet' })
  @IsArray()
  @IsOptional()
  purchaseTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: Number, example: 10 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  minStock?: number | null;

  @ApiPropertyOptional({ type: Number, example: 500 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  maxStock?: number | null;

  @ApiPropertyOptional({ type: Boolean, example: true, default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ type: Boolean, example: false, default: false, description: '86 / Habis status for this outlet' })
  @IsBoolean()
  @IsOptional()
  isSoldOut?: boolean;
}

export class CopyProductOutletFieldDto {
  @ApiProperty({ type: String, description: 'Source Outlet ID whose field value will be copied' })
  @IsString()
  @IsNotEmpty()
  sourceOutletId!: string;

  @ApiProperty({
    type: String,
    enum: ['sellingPrice', 'purchasePrice', 'valuationCost', 'taxRate', 'salesTaxIds', 'purchaseTaxIds', 'minStock', 'maxStock', 'isActive', 'isSoldOut'],
    description: 'Field name to copy across all outlets'
  })
  @IsString()
  @IsNotEmpty()
  fieldName!: 'sellingPrice' | 'purchasePrice' | 'valuationCost' | 'taxRate' | 'salesTaxIds' | 'purchaseTaxIds' | 'minStock' | 'maxStock' | 'isActive' | 'isSoldOut';
}

export class AdjustValuationCostDto {
  @ApiProperty({ type: Number, example: 3000, description: 'New valuation cost / unit' })
  @IsNumber()
  @Min(0)
  @IsNotEmpty()
  valuationCost!: number;

  @ApiPropertyOptional({ type: String, example: 'Periodic price revaluation adjustment' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class ProductUomConversionItemDto {
  @ApiProperty({ type: String, description: 'Source UOM ID (e.g. BOX, PACK, DUS)' })
  @IsString()
  @IsNotEmpty()
  fromUomId!: string;

  @ApiPropertyOptional({ type: String, description: 'Target UOM ID (usually Base UOM, e.g. PCS)' })
  @IsString()
  @IsOptional()
  toUomId?: string;

  @ApiProperty({ type: Number, example: 24, description: 'Conversion ratio: 1 fromUom = ratio toUom' })
  @IsNumber()
  @Min(0.0001)
  conversionRatio!: number;
}

export enum AttributeDisplayTypeEnum {
  SELECT = 'SELECT',
  RADIO = 'RADIO',
  COLOR = 'COLOR',
  BUTTON = 'BUTTON',
}

export class CreateProductAttributeValueDto {
  @ApiPropertyOptional({ type: String, description: 'ID for existing attribute value' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiProperty({ type: String, example: 'Merah' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, example: 'RED' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ type: String, example: '#FF0000', description: 'Hex color code for COLOR display type' })
  @IsString()
  @IsOptional()
  colorHex?: string;

  @ApiPropertyOptional({ type: Number, example: 0 })
  @IsInt()
  @IsOptional()
  sortOrder?: number;
}

export class UpdateProductAttributeValueDto {
  @ApiPropertyOptional({ type: String, example: 'Merah Cabe' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String, example: '#CC0000' })
  @IsString()
  @IsOptional()
  colorHex?: string;

  @ApiPropertyOptional({ type: Number, example: 0 })
  @IsInt()
  @IsOptional()
  sortOrder?: number;
}

export class CreateProductAttributeDto {
  @ApiProperty({ type: String, example: 'Warna' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, example: 'COLOR' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ enum: AttributeDisplayTypeEnum, default: AttributeDisplayTypeEnum.SELECT })
  @IsEnum(AttributeDisplayTypeEnum)
  @IsOptional()
  displayType?: AttributeDisplayTypeEnum;

  @ApiPropertyOptional({ type: Number, default: 0 })
  @IsInt()
  @IsOptional()
  sortOrder?: number;

  @ApiPropertyOptional({ type: [CreateProductAttributeValueDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductAttributeValueDto)
  @IsOptional()
  values?: CreateProductAttributeValueDto[];
}

export class UpdateProductAttributeDto {
  @ApiPropertyOptional({ type: String, example: 'Warna Produk' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String, example: 'COLOR' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ enum: AttributeDisplayTypeEnum })
  @IsEnum(AttributeDisplayTypeEnum)
  @IsOptional()
  displayType?: AttributeDisplayTypeEnum;

  @ApiPropertyOptional({ type: Number })
  @IsInt()
  @IsOptional()
  sortOrder?: number;

  @ApiPropertyOptional({ type: [CreateProductAttributeValueDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductAttributeValueDto)
  @IsOptional()
  values?: CreateProductAttributeValueDto[];
}

export class ProductAttributeLineValueInputDto {
  @ApiProperty({ type: String, description: 'Attribute Value ID' })
  @IsString()
  @IsNotEmpty()
  attributeValueId!: string;

  @ApiPropertyOptional({ type: Number, default: 0, description: 'Price extra (+/-) for this value' })
  @IsNumber()
  @IsOptional()
  priceExtra?: number;
}

export class ProductAttributeLineInputDto {
  @ApiProperty({ type: String, description: 'Attribute ID' })
  @IsString()
  @IsNotEmpty()
  attributeId!: string;

  @ApiProperty({ type: [ProductAttributeLineValueInputDto], description: 'Selected attribute values with price extra' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeLineValueInputDto)
  values!: ProductAttributeLineValueInputDto[];
}

export class UpdateProductVariantDto {
  @ApiPropertyOptional({ type: String, example: 'SKU-MERAH-L' })
  @IsString()
  @IsOptional()
  sku?: string;

  @ApiPropertyOptional({ type: String, example: '899123456789' })
  @IsString()
  @IsOptional()
  barcode?: string | null;

  @ApiPropertyOptional({ type: String, example: 'Kemeja - Merah, L' })
  @IsString()
  @IsOptional()
  variantName?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  imageUrl?: string | null;

  @ApiPropertyOptional({ type: Number, example: 50000 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  costPrice?: number;

  @ApiPropertyOptional({ type: Number, example: 0.25 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  weight?: number;

  @ApiPropertyOptional({ type: Boolean, example: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpsertVariantOutletPriceDto {
  @ApiPropertyOptional({ type: Number, example: 45000 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  purchasePrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 60000 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  sellingPrice?: number | null;

  @ApiPropertyOptional({ type: Number, example: 45000 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  valuationCost?: number | null;

  @ApiPropertyOptional({ type: Number, example: 11 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number | null;

  @ApiPropertyOptional({ type: Number, example: 5 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  minStock?: number | null;

  @ApiPropertyOptional({ type: Number, example: 100 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  maxStock?: number | null;

  @ApiPropertyOptional({ type: Boolean, example: true, default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class AdjustVariantValuationCostDto {
  @ApiProperty({ type: Number, example: 45000, description: 'New valuation cost / unit for variant' })
  @IsNumber()
  @Min(0)
  @IsNotEmpty()
  valuationCost!: number;

  @ApiPropertyOptional({ type: String, example: 'Penyesuaian nilai valuasi HPP varian di outlet' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class ProductVariantQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  productId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (value === 'true' || value === true || value === '1' || value === 1) return true;
    if (value === 'false' || value === false || value === '0' || value === 0) return false;
    return value;
  })
  isActive?: boolean;

  @ApiPropertyOptional({ type: Number, default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ type: Number, default: 20 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}

export class CreateProductDto {
  @ApiProperty({ type: String, example: 'PROD_MIE_01', description: 'Unique product code' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Indomie Goreng Spesial 85g', description: 'Product name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ type: String, example: 'SKU_INDOMIE_01', description: 'Stock Keeping Unit SKU' })
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiPropertyOptional({ type: String, example: '899888811111', description: 'Barcode for scanner lookup' })
  @IsString()
  @IsOptional()
  barcode?: string | null;

  @ApiPropertyOptional({ type: String, description: 'Product image URL or base64 data URI' })
  @IsString()
  @IsOptional()
  imageUrl?: string | null;

  @ApiPropertyOptional({ type: String, example: 'Indomie instant noodle' })
  @IsString()
  @IsOptional()
  description?: string | null;

  @ApiPropertyOptional({ enum: ProductTypeEnum, default: ProductTypeEnum.STORABLE, description: 'Product type: STORABLE (inventory tracked), CONSUMABLE, or SERVICE' })
  @IsEnum(ProductTypeEnum)
  @IsOptional()
  type?: ProductTypeEnum;

  @ApiPropertyOptional({ enum: InvoicePolicyEnum, default: InvoicePolicyEnum.RECEIVED_QTY, description: 'PO Invoice policy: ORDERED_QTY or RECEIVED_QTY' })
  @IsEnum(InvoicePolicyEnum)
  @IsOptional()
  invoicePolicy?: InvoicePolicyEnum;

  @ApiPropertyOptional({ type: Boolean, description: 'Override general blockNegativeStock setting. If null/undefined, general setting applies.' })
  @IsBoolean()
  @IsOptional()
  blockNegativeStock?: boolean | null;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, description: 'Stock allocation policy (FIFO, FEFO, LIFO). If null/undefined, inherits from Category or General Setting.' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;

  @ApiPropertyOptional({ type: String, description: 'Category ID' })
  @IsString()
  @IsOptional()
  categoryId?: string | null;

  @ApiPropertyOptional({ type: String, description: 'Brand ID' })
  @IsString()
  @IsOptional()
  brandId?: string | null;

  @ApiProperty({ type: String, description: 'Base UOM ID (e.g. PCS)' })
  @IsString()
  @IsNotEmpty()
  baseUomId!: string;

  @ApiPropertyOptional({ type: Number, example: 2800, default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  basePurchasePrice?: number;

  @ApiPropertyOptional({ type: Number, example: 3500, default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  baseSellingPrice?: number;

  @ApiPropertyOptional({ type: [String], description: 'Master Sales Tax IDs applied by default' })
  @IsArray()
  @IsOptional()
  salesTaxIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Master Purchase Tax IDs applied by default' })
  @IsArray()
  @IsOptional()
  purchaseTaxIds?: string[];

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  isLotTracked?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  isExpiryTracked?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Menu Add-on / Modifier flag (can also be sold standalone)' })
  @IsBoolean()
  @IsOptional()
  isAddon?: boolean;

  @ApiPropertyOptional({ type: Number, default: 0, description: 'Packaging fee per unit for Takeaway/Delivery' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  takeawayPackagingFee?: number;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Whether product can be sold in POS and Sales Orders' })
  @IsBoolean()
  @IsOptional()
  canBeSold?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: true, description: 'Whether product can be purchased in Purchase Orders' })
  @IsBoolean()
  @IsOptional()
  canBePurchased?: boolean;

  @ApiPropertyOptional({ type: Number, description: 'Default shelf-life days for auto-expiry lot generation in Manufacturing Orders' })
  @IsInt()
  @Min(0)
  @IsOptional()
  shelfLifeDays?: number | null;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Archived status for company-wide product' })
  @IsBoolean()
  @IsOptional()
  isArchived?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Whether product has variants' })
  @IsBoolean()
  @IsOptional()
  hasVariants?: boolean;

  @ApiPropertyOptional({ type: [ProductAttributeLineInputDto], description: 'Attribute lines for variants' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeLineInputDto)
  attributeLines?: ProductAttributeLineInputDto[];

  @ApiPropertyOptional({ type: [ProductWarehouseOverrideItemDto], description: 'Optional per-warehouse prices, costs, and min/max stock overrides' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductWarehouseOverrideItemDto)
  warehouseOverrides?: ProductWarehouseOverrideItemDto[];

  @ApiPropertyOptional({ type: [ProductOutletPriceItemDto], description: 'Optional per-outlet prices, costs, and min/max stock' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductOutletPriceItemDto)
  outletPrices?: ProductOutletPriceItemDto[];

  @ApiPropertyOptional({ type: [ProductUomConversionItemDto], description: 'Optional UOM conversions for this product' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductUomConversionItemDto)
  uomConversions?: ProductUomConversionItemDto[];

  @ApiPropertyOptional({ type: [ProductComboItemDto], description: 'Optional combo component products and quantities when type is COMBO' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductComboItemDto)
  comboItems?: ProductComboItemDto[];
}

export class UpdateProductDto {
  @ApiPropertyOptional({ type: String, example: 'Indomie Goreng Spesial Jumbo' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: String, example: 'SKU_INDOMIE_01_MOD' })
  @IsString()
  @IsOptional()
  sku?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  barcode?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  imageUrl?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  description?: string | null;

  @ApiPropertyOptional({ enum: ProductTypeEnum, description: 'Product type: STORABLE, CONSUMABLE, or SERVICE' })
  @IsEnum(ProductTypeEnum)
  @IsOptional()
  type?: ProductTypeEnum;

  @ApiPropertyOptional({ enum: InvoicePolicyEnum, description: 'PO Invoice policy: ORDERED_QTY or RECEIVED_QTY' })
  @IsEnum(InvoicePolicyEnum)
  @IsOptional()
  invoicePolicy?: InvoicePolicyEnum;

  @ApiPropertyOptional({ type: Boolean, description: 'Override general blockNegativeStock setting. If null, general setting applies.' })
  @IsBoolean()
  @IsOptional()
  blockNegativeStock?: boolean | null;

  @ApiPropertyOptional({ enum: AllocationPolicyEnum, description: 'Stock allocation policy (FIFO, FEFO, LIFO). If null, inherits from Category or General Setting.' })
  @IsEnum(AllocationPolicyEnum)
  @IsOptional()
  allocationPolicy?: AllocationPolicyEnum;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  categoryId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  brandId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  baseUomId?: string;

  @ApiPropertyOptional({ type: Number })
  @IsNumber()
  @Min(0)
  @IsOptional()
  basePurchasePrice?: number;

  @ApiPropertyOptional({ type: Number })
  @IsNumber()
  @Min(0)
  @IsOptional()
  baseSellingPrice?: number;

  @ApiPropertyOptional({ type: [String], description: 'Master Sales Tax IDs applied by default' })
  @IsArray()
  @IsOptional()
  salesTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: [String], description: 'Master Purchase Tax IDs applied by default' })
  @IsArray()
  @IsOptional()
  purchaseTaxIds?: string[] | null;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isLotTracked?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isExpiryTracked?: boolean;

  @ApiPropertyOptional({ type: Boolean, description: 'Menu Add-on / Modifier flag (can also be sold standalone)' })
  @IsBoolean()
  @IsOptional()
  isAddon?: boolean;

  @ApiPropertyOptional({ type: Number, description: 'Packaging fee per unit for Takeaway/Delivery' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  takeawayPackagingFee?: number;

  @ApiPropertyOptional({ type: Boolean, description: 'Whether product can be sold in POS and Sales Orders' })
  @IsBoolean()
  @IsOptional()
  canBeSold?: boolean;

  @ApiPropertyOptional({ type: Boolean, description: 'Whether product can be purchased in Purchase Orders' })
  @IsBoolean()
  @IsOptional()
  canBePurchased?: boolean;

  @ApiPropertyOptional({ type: Number, description: 'Default shelf-life days for auto-expiry lot generation in Manufacturing Orders' })
  @IsInt()
  @Min(0)
  @IsOptional()
  shelfLifeDays?: number | null;

  @ApiPropertyOptional({ type: Boolean, description: 'Archived status for company-wide product' })
  @IsBoolean()
  @IsOptional()
  isArchived?: boolean;

  @ApiPropertyOptional({ type: Boolean, description: 'Whether product has variants' })
  @IsBoolean()
  @IsOptional()
  hasVariants?: boolean;

  @ApiPropertyOptional({ type: [ProductAttributeLineInputDto], description: 'Optional attribute lines when hasVariants is true' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeLineInputDto)
  attributeLines?: ProductAttributeLineInputDto[];

  @ApiPropertyOptional({ type: [ProductWarehouseOverrideItemDto], description: 'Optional per-warehouse prices, costs, and min/max stock overrides' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductWarehouseOverrideItemDto)
  warehouseOverrides?: ProductWarehouseOverrideItemDto[];

  @ApiPropertyOptional({ type: [ProductOutletPriceItemDto], description: 'Optional per-outlet prices, costs, and min/max stock' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductOutletPriceItemDto)
  outletPrices?: ProductOutletPriceItemDto[];

  @ApiPropertyOptional({ type: [ProductUomConversionItemDto], description: 'Optional UOM conversions for this product' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductUomConversionItemDto)
  uomConversions?: ProductUomConversionItemDto[];

  @ApiPropertyOptional({ type: [ProductComboItemDto], description: 'Optional combo component products and quantities when type is COMBO' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ProductComboItemDto)
  comboItems?: ProductComboItemDto[];
}

export class ProductQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Search term for name, SKU, or barcode' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ type: String, description: 'Filter by Category ID' })
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ type: String, description: 'Filter by Brand ID' })
  @IsString()
  @IsOptional()
  brandId?: string;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Include archived products in listing' })
  @IsBoolean()
  @IsOptional()
  @QueryBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ type: String, description: 'Filter stock balances by Warehouse ID' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Filter price by Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'Filter by hasVariants' })
  @IsOptional()
  hasVariants?: boolean | string;

  @ApiPropertyOptional({ type: Boolean, description: 'Filter by isAddon (Add-on / Topping products)' })
  @IsOptional()
  isAddon?: boolean | string;

  @ApiPropertyOptional({ type: Boolean, description: 'Filter by canBeSold (Saleable products for POS/Sales)' })
  @IsOptional()
  canBeSold?: boolean | string;

  @ApiPropertyOptional({ type: Boolean, description: 'Filter by canBePurchased (Purchasable products for PO)' })
  @IsOptional()
  canBePurchased?: boolean | string;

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

  @ApiPropertyOptional({ type: Boolean, description: 'Include inactive variants in product variants list' })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (value === 'true' || value === true || value === '1' || value === 1) return true;
    if (value === 'false' || value === false || value === '0' || value === 0) return false;
    return value;
  })
  includeInactiveVariants?: boolean;
}

export class UpsertProductWarehouseDto {
  @ApiPropertyOptional({ type: Number, example: 2900 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  purchasePrice?: number;

  @ApiPropertyOptional({ type: Number, example: 3800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  sellingPrice?: number;

  @ApiPropertyOptional({ type: Number, example: 2800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  valuationCost?: number;

  @ApiPropertyOptional({ type: Number, example: 11 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;

  @ApiPropertyOptional({ type: Number, example: 10 })
  @IsInt()
  @Min(0)
  @IsOptional()
  minStock?: number;

  @ApiPropertyOptional({ type: Number, example: 500 })
  @IsInt()
  @Min(0)
  @IsOptional()
  maxStock?: number;

  @ApiPropertyOptional({ type: String, example: 'A-01-12' })
  @IsString()
  @IsOptional()
  rackLocation?: string;
}

export class CreateUomConversionDto {
  @ApiProperty({ type: String, description: 'Source UOM ID (e.g. BOX)' })
  @IsString()
  @IsNotEmpty()
  fromUomId!: string;

  @ApiProperty({ type: String, description: 'Target UOM ID (e.g. PCS)' })
  @IsString()
  @IsNotEmpty()
  toUomId!: string;

  @ApiProperty({ type: Number, example: 24, description: 'Conversion ratio (1 BOX = 24 PCS)' })
  @IsNumber()
  @Min(0.0001)
  conversionRatio!: number;
}

/** Faktor konversi standar di master Satuan (acuan isi otomatis & peringatan di form produk). */
export class CreateUomStandardConversionDto {
  @ApiProperty({ type: String, description: 'Source UOM ID (e.g. KG)' })
  @IsString()
  @IsNotEmpty()
  fromUomId!: string;

  @ApiProperty({ type: String, description: 'Target UOM ID (e.g. GRAM)' })
  @IsString()
  @IsNotEmpty()
  toUomId!: string;

  @ApiProperty({ type: Number, example: 1000, description: 'Standard factor (1 KG = 1000 GRAM)' })
  @IsNumber()
  @Min(0.000001)
  factor!: number;
}

export class UpdateUomStandardConversionDto {
  @ApiProperty({ type: Number, example: 1000, description: 'Standard factor' })
  @IsNumber()
  @Min(0.000001)
  factor!: number;
}

export class CalculateLineItemDto {
  @ApiProperty({ type: String, description: 'Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Outlet ID for price resolution' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String, description: 'Warehouse ID for price override resolution' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Sales Channel ID for markup resolution' })
  @IsString()
  @IsOptional()
  salesChannelId?: string;

  @ApiProperty({ type: Number, example: 2, default: 1 })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;
}

export class ApplyRoundingDto {
  @ApiProperty({ type: Number, example: 15340, description: 'Raw total amount before rounding' })
  @IsNumber()
  amount!: number;

  @ApiPropertyOptional({ enum: ['NEAREST', 'UP', 'DOWN'], default: 'NEAREST' })
  @IsIn(['NEAREST', 'UP', 'DOWN'])
  @IsOptional()
  mode?: 'NEAREST' | 'UP' | 'DOWN';
}

export class ImportProductRowDto {
  @ApiProperty({ type: String, example: 'Indomie Goreng' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ type: String, example: 'SKU_IND_01' })
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiPropertyOptional({ type: String, example: '899888123456' })
  @IsString()
  @IsOptional()
  barcode?: string;

  @ApiPropertyOptional({ type: String, example: 'Makanan' })
  @IsString()
  @IsOptional()
  categoryName?: string;

  @ApiPropertyOptional({ type: String, example: 'Indofood' })
  @IsString()
  @IsOptional()
  brandName?: string;

  @ApiProperty({ type: String, example: 'PCS' })
  @IsString()
  @IsNotEmpty()
  uomName!: string;

  @ApiProperty({ type: Number, example: 3500 })
  @IsNumber()
  @Min(0)
  baseSellingPrice!: number;

  @ApiPropertyOptional({ type: Number, example: 2800 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  basePurchasePrice?: number;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  @IsOptional()
  isLotTracked?: boolean;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  imageUrl?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  description?: string;
}

export class ImportProductsDto {
  @ApiProperty({ type: [ImportProductRowDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportProductRowDto)
  items!: ImportProductRowDto[];
}

