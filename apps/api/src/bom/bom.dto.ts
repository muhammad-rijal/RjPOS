import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum BomTypeEnum {
  KIT = 'KIT',
  MANUFACTURE = 'MANUFACTURE',
}

export enum ManufacturingOrderStatusEnum {
  DRAFT = 'DRAFT',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export class CreateBomItemDto {
  @ApiProperty({ type: String, description: 'Raw material / component Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Optional Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string | null;

  @ApiProperty({ type: Number, example: 0.25, description: 'Quantity required per batch/yield' })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiPropertyOptional({ type: String, description: 'Optional UOM ID (defaults to product baseUomId)' })
  @IsString()
  @IsOptional()
  uomId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  notes?: string | null;
}

export class CreateBomOutputDto {
  @ApiProperty({ type: String, description: 'Output finished/WIP Product ID' })
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional({ type: String, description: 'Optional Product Variant ID' })
  @IsString()
  @IsOptional()
  variantId?: string | null;

  @ApiProperty({ type: Number, example: 10, description: 'Target output yield quantity per batch' })
  @IsNumber()
  @Min(0.0001)
  targetQuantity!: number;

  @ApiPropertyOptional({ type: String, description: 'Optional UOM ID' })
  @IsString()
  @IsOptional()
  uomId?: string | null;

  @ApiProperty({ type: Number, example: 85, description: 'Cost allocation percentage (0 - 100). Total across outputs must be 100%.' })
  @IsNumber()
  @Min(0)
  @Max(100)
  costAllocationPercent!: number;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Whether this output is a co-product / by-product' })
  @IsBoolean()
  @IsOptional()
  isByProduct?: boolean;
}

export class CreateBomDto {
  @ApiPropertyOptional({ type: String, example: 'BOM-KIT-NASGOR' })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiProperty({ type: String, example: 'Resep Nasi Goreng Spesial' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: BomTypeEnum, default: BomTypeEnum.KIT })
  @IsEnum(BomTypeEnum)
  bomType!: BomTypeEnum;

  @ApiPropertyOptional({ type: String, description: 'Menu / Product ID for KIT BoM (or primary product for MANUFACTURE)' })
  @IsString()
  @IsOptional()
  productId?: string | null;

  @ApiPropertyOptional({ type: String, description: 'Optional Variant ID for KIT BoM' })
  @IsString()
  @IsOptional()
  variantId?: string | null;

  @ApiPropertyOptional({ type: Number, default: 1, description: 'Yield quantity per recipe batch (for KIT)' })
  @IsNumber()
  @Min(0.0001)
  @IsOptional()
  yieldQuantity?: number;

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: 'If true (e.g. free table condiments/sambal meja), completing MO immediately expenses cost without adding sellable stock',
  })
  @IsBoolean()
  @IsOptional()
  expenseOnCompletion?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  notes?: string | null;

  @ApiProperty({ type: [CreateBomItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateBomItemDto)
  items!: CreateBomItemDto[];

  @ApiPropertyOptional({ type: [CreateBomOutputDto], description: 'Multi-output items for MANUFACTURE BoM' })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateBomOutputDto)
  outputs?: CreateBomOutputDto[];
}

export class UpdateBomDto {
  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: BomTypeEnum })
  @IsEnum(BomTypeEnum)
  @IsOptional()
  bomType?: BomTypeEnum;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  productId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  variantId?: string | null;

  @ApiPropertyOptional({ type: Number })
  @IsNumber()
  @Min(0.0001)
  @IsOptional()
  yieldQuantity?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  expenseOnCompletion?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  notes?: string | null;

  @ApiPropertyOptional({ type: [CreateBomItemDto] })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateBomItemDto)
  items?: CreateBomItemDto[];

  @ApiPropertyOptional({ type: [CreateBomOutputDto] })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateBomOutputDto)
  outputs?: CreateBomOutputDto[];
}

export class BomQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: BomTypeEnum })
  @IsEnum(BomTypeEnum)
  @IsOptional()
  bomType?: BomTypeEnum;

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
  warehouseId?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  includeInactive?: boolean | string;
}

export class CreateManufacturingOrderDto {
  @ApiProperty({ type: String, description: 'Bill of Material ID (bomType = MANUFACTURE)' })
  @IsString()
  @IsNotEmpty()
  bomId!: string;

  @ApiProperty({ type: String, description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, description: 'Warehouse ID where raw materials are consumed and outputs are stored' })
  @IsString()
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ type: String, description: 'Source warehouse ID where raw materials are deducted (defaults to warehouseId)' })
  @IsString()
  @IsOptional()
  sourceWarehouseId?: string;

  @ApiPropertyOptional({ type: String, description: 'Destination warehouse ID where finished/WIP outputs are stored (defaults to warehouseId)' })
  @IsString()
  @IsOptional()
  destinationWarehouseId?: string;

  @ApiProperty({ type: Number, default: 1, example: 2, description: 'Number of recipe batches to produce' })
  @IsNumber()
  @Min(0.0001)
  batchCount!: number;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  notes?: string | null;

  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description: 'If true, immediately executes stock deduction and output lot creation upon creation',
  })
  @IsBoolean()
  @IsOptional()
  executeImmediately?: boolean;
}

export class ManufacturingOrderQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ enum: ManufacturingOrderStatusEnum })
  @IsEnum(ManufacturingOrderStatusEnum)
  @IsOptional()
  status?: ManufacturingOrderStatusEnum;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  bomId?: string;

  @ApiPropertyOptional({ type: String })
  @IsString()
  @IsOptional()
  search?: string;
}

