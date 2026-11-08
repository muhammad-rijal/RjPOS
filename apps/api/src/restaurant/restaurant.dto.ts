import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export enum TableShapeEnum {
  SQUARE = 'SQUARE',
  RECTANGLE = 'RECTANGLE',
  ROUND = 'ROUND',
}

export enum TableStatusEnum {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  RESERVED = 'RESERVED',
  CLEANING = 'CLEANING',
  BLOCKED = 'BLOCKED',
}

export enum KitchenStationTypeEnum {
  KITCHEN = 'KITCHEN',
  PRINT = 'PRINT',
  KITCHEN_PRINT = 'KITCHEN_PRINT',
}

export enum StockDeductTriggerEnum {
  ON_START_COOKING = 'ON_START_COOKING',
  ON_SEND_ORDER = 'ON_SEND_ORDER',
  ON_PAYMENT = 'ON_PAYMENT',
}

// =========================================================================
// RESTAURANT SECTIONS (Lantai 1, Outdoor, VIP, etc.)
// =========================================================================

export class RestaurantSectionQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  includeInactive?: string;
}

export class CreateRestaurantSectionDto {
  @ApiProperty({ type: String, example: 'outlet-id' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, example: 'Lantai 1 - Indoor AC' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ type: Number, example: 1, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRestaurantSectionDto {
  @ApiPropertyOptional({ type: String, example: 'Lantai 1 - Indoor AC' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ type: Number, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// =========================================================================
// RESTAURANT TABLES & VISUAL FLOOR PLAN
// =========================================================================

export class RestaurantTableQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  sectionId?: string;

  @ApiPropertyOptional({ enum: TableStatusEnum })
  @IsOptional()
  @IsEnum(TableStatusEnum)
  status?: TableStatusEnum;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  includeInactive?: string;
}

export class CreateRestaurantTableDto {
  @ApiProperty({ type: String, example: 'outlet-id' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String, example: 'section-id' })
  @IsString()
  @IsNotEmpty()
  sectionId!: string;

  @ApiProperty({ type: String, example: 'M-01' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code!: string;

  @ApiPropertyOptional({ type: String, example: 'Meja Pojok Jendela 01' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ type: Number, example: 4, default: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number;

  @ApiPropertyOptional({ enum: TableShapeEnum, default: TableShapeEnum.SQUARE })
  @IsOptional()
  @IsEnum(TableShapeEnum)
  shape?: TableShapeEnum;

  @ApiPropertyOptional({ type: Number, example: 40, default: 40 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  posX?: number;

  @ApiPropertyOptional({ type: Number, example: 40, default: 40 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  posY?: number;

  @ApiPropertyOptional({ type: Number, example: 96, default: 96 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(40)
  width?: number;

  @ApiPropertyOptional({ type: Number, example: 96, default: 96 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(40)
  height?: number;

  @ApiPropertyOptional({ enum: TableStatusEnum, default: TableStatusEnum.AVAILABLE })
  @IsOptional()
  @IsEnum(TableStatusEnum)
  status?: TableStatusEnum;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRestaurantTableDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  sectionId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  code?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number;

  @ApiPropertyOptional({ enum: TableShapeEnum })
  @IsOptional()
  @IsEnum(TableShapeEnum)
  shape?: TableShapeEnum;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  posX?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  posY?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(40)
  width?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(40)
  height?: number;

  @ApiPropertyOptional({ enum: TableStatusEnum })
  @IsOptional()
  @IsEnum(TableStatusEnum)
  status?: TableStatusEnum;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class BatchUpdateTableLayoutItemDto {
  @ApiProperty({ type: String })
  @IsString()
  @IsNotEmpty()
  id!: string;

  @ApiProperty({ type: Number })
  @Type(() => Number)
  @IsNumber()
  posX!: number;

  @ApiProperty({ type: Number })
  @Type(() => Number)
  @IsNumber()
  posY!: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(40)
  width?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(40)
  height?: number;

  @ApiPropertyOptional({ enum: TableShapeEnum })
  @IsOptional()
  @IsEnum(TableShapeEnum)
  shape?: TableShapeEnum;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  sectionId?: string;
}

export class BatchUpdateTableLayoutDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiProperty({ type: [BatchUpdateTableLayoutItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchUpdateTableLayoutItemDto)
  items!: BatchUpdateTableLayoutItemDto[];
}

export class UpdateTableStatusDto {
  @ApiProperty({ enum: TableStatusEnum })
  @IsEnum(TableStatusEnum)
  status!: TableStatusEnum;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  notes?: string;
}

// =========================================================================
// KITCHEN STATIONS & MENU ROUTING RULES
// =========================================================================

export class KitchenStationQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  includeInactive?: string;
}

export class CreateKitchenStationDto {
  @ApiProperty({ type: String, example: 'outlet-id' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiPropertyOptional({ type: String, description: 'Specific deduction warehouse ID; null falls back to default outlet warehouse' })
  @IsOptional()
  @IsString()
  warehouseId?: string | null;

  @ApiProperty({ type: String, example: 'ST-HOT' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code!: string;

  @ApiProperty({ type: String, example: 'Hot Kitchen & Grill' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ enum: KitchenStationTypeEnum, default: KitchenStationTypeEnum.KITCHEN })
  @IsOptional()
  @IsEnum(KitchenStationTypeEnum)
  stationType?: KitchenStationTypeEnum;

  @ApiPropertyOptional({ enum: StockDeductTriggerEnum, default: StockDeductTriggerEnum.ON_START_COOKING })
  @IsOptional()
  @IsEnum(StockDeductTriggerEnum)
  deductTrigger?: StockDeductTriggerEnum;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Whether this station serves as global checker receiving all items' })
  @IsOptional()
  @IsBoolean()
  isChecker?: boolean;

  @ApiPropertyOptional({ type: String, example: 'NETWORK_WIFI', default: 'NETWORK_WIFI', description: 'Printer connection interface: NETWORK_WIFI, WEB_BLUETOOTH, WEB_USB, WEB_SERIAL, SYSTEM_DIALOG' })
  @IsOptional()
  @IsString()
  printerInterface?: string;

  @ApiPropertyOptional({ type: String, example: 'Panda PRJ-80' })
  @IsOptional()
  @IsString()
  printerDeviceName?: string | null;

  @ApiPropertyOptional({ type: String, example: '192.168.1.201' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  printerIp?: string | null;

  @ApiPropertyOptional({ type: Number, example: 9100, default: 9100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerPort?: number | null;

  @ApiPropertyOptional({ type: Number, example: 80, default: 80 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerPaperWidth?: number;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  printerAutoCut?: boolean;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  printerBeep?: boolean;

  @ApiPropertyOptional({ type: Number, example: 3, default: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerFeedLines?: number;

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  printKitchenNotes?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  includedCategoryIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedCategoryIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  includedProductIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedProductIds?: string[];

  @ApiPropertyOptional({ type: Boolean, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateKitchenStationDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  warehouseId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  code?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ enum: KitchenStationTypeEnum })
  @IsOptional()
  @IsEnum(KitchenStationTypeEnum)
  stationType?: KitchenStationTypeEnum;

  @ApiPropertyOptional({ enum: StockDeductTriggerEnum })
  @IsOptional()
  @IsEnum(StockDeductTriggerEnum)
  deductTrigger?: StockDeductTriggerEnum;

  @ApiPropertyOptional({ type: Boolean, description: 'Whether this station serves as global checker receiving all items' })
  @IsOptional()
  @IsBoolean()
  isChecker?: boolean;

  @ApiPropertyOptional({ type: String, description: 'Printer connection interface' })
  @IsOptional()
  @IsString()
  printerInterface?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  printerDeviceName?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  printerIp?: string | null;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerPort?: number | null;

  @ApiPropertyOptional({ type: Number, example: 80 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerPaperWidth?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  printerAutoCut?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  printerBeep?: boolean;

  @ApiPropertyOptional({ type: Number, example: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  printerFeedLines?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  printKitchenNotes?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  includedCategoryIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedCategoryIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  includedProductIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedProductIds?: string[];

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// =========================================================================
// 4. KITCHEN DISPLAY SYSTEM (KDS), 86 TOGGLE & FOOD WASTE LOG (M12-018, M12-019)
// =========================================================================

export enum KitchenItemStatusEnum {
  NEW = 'NEW',
  COOKING = 'COOKING',
  DONE = 'DONE',
  CHECKED = 'CHECKED',
  VOIDED = 'VOIDED',
}

export class KdsTicketQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  stationId?: string;

  @ApiPropertyOptional({ type: String, description: 'ACTIVE | COMPLETED | ALL' })
  @IsOptional()
  @IsString()
  viewMode?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  search?: string;
}

export class UpdateKdsItemStatusDto {
  @ApiProperty({ enum: KitchenItemStatusEnum })
  @IsEnum(KitchenItemStatusEnum)
  status!: KitchenItemStatusEnum;
}

export class BumpKdsTicketDto {
  @ApiProperty({ enum: KitchenItemStatusEnum, description: 'Target status for eligible items in the ticket (COOKING, DONE, CHECKED)' })
  @IsEnum(KitchenItemStatusEnum)
  targetStatus!: KitchenItemStatusEnum;
}

export class VoidKdsItemDto {
  @ApiProperty({ type: String, example: 'Tamu batalkan pesanan / salah pencet menu' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  reason!: string;
}

export class ToggleMenuSoldOutDto {
  @ApiProperty({ type: String })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: Boolean })
  @IsBoolean()
  isSoldOut!: boolean;
}

export class FoodWasteLogQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  search?: string;
}

// =========================================================================
// M12-020 s/d M12-022: OPERASIONAL MEJA LANJUTAN (TRANSFER, MERGE, SPLIT)
// =========================================================================

export class TransferTableDto {
  @ApiProperty({ type: String, description: 'ID Meja Asal yang sedang terisi' })
  @IsString()
  @IsNotEmpty()
  sourceTableId!: string;

  @ApiProperty({ type: String, description: 'ID Meja Tujuan yang masih kosong (AVAILABLE)' })
  @IsString()
  @IsNotEmpty()
  targetTableId!: string;

  @ApiPropertyOptional({ type: String, description: 'Alasan kepindahan meja' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class MergeTablesDto {
  @ApiProperty({ type: [String], description: 'Daftar ID Meja Sumber yang ingin digabungkan ke meja target' })
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  sourceTableIds!: string[];

  @ApiProperty({ type: String, description: 'ID Meja Tujuan Utama' })
  @IsString()
  @IsNotEmpty()
  targetTableId!: string;

  @ApiPropertyOptional({ type: String, description: 'Alasan penggabungan meja' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export enum SplitModeEnum {
  BY_ITEM = 'BY_ITEM',
  EVENLY = 'EVENLY',
}

export class SplitItemLineDto {
  @ApiProperty({ type: String, description: 'ID baris pesanan (SalesOrderLine ID)' })
  @IsString()
  @IsNotEmpty()
  lineId!: string;

  @ApiProperty({ type: Number, description: 'Jumlah kuantitas yang dipisahkan ke tagihan baru' })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;
}

export class SplitBillDto {
  @ApiPropertyOptional({ type: String, description: 'ID Pesanan yang ingin dipisah' })
  @IsOptional()
  @IsString()
  sourceOrderId?: string;

  @ApiPropertyOptional({ type: String, description: 'ID Meja sumber' })
  @IsOptional()
  @IsString()
  sourceTableId?: string;

  @ApiProperty({ enum: SplitModeEnum, default: SplitModeEnum.BY_ITEM })
  @IsEnum(SplitModeEnum)
  splitMode!: SplitModeEnum;

  @ApiPropertyOptional({ type: Number, description: 'Jumlah pembagian jika split evenly (misal 2, 3, 4 orang)' })
  @IsOptional()
  @IsInt()
  @Min(2)
  splitCount?: number;

  @ApiPropertyOptional({ type: [SplitItemLineDto], description: 'Daftar item dan kuantitas jika split by item' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SplitItemLineDto)
  items?: SplitItemLineDto[];

  @ApiPropertyOptional({ type: String, description: 'ID Meja Baru jika tagihan pecahan ditempatkan di meja lain' })
  @IsOptional()
  @IsString()
  targetTableId?: string;

  @ApiPropertyOptional({ type: String, description: 'Catatan atau nama tamu pada tagihan baru' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  guestNote?: string;
}

// =========================================================================
// M12-RESERVATIONS: RESTAURANT TABLE RESERVATIONS
// =========================================================================

export enum TableReservationStatusEnum {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  SEATED = 'SEATED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
}

export class RestaurantReservationQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  outletId?: string;

  @ApiPropertyOptional({ enum: TableReservationStatusEnum })
  @IsOptional()
  @IsEnum(TableReservationStatusEnum)
  status?: TableReservationStatusEnum;

  @ApiPropertyOptional({ type: String, description: 'Filter tanggal reservasi (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  date?: string;

  @ApiPropertyOptional({ type: String, description: 'Filter meja spesifik' })
  @IsOptional()
  @IsString()
  tableId?: string;

  @ApiPropertyOptional({ type: String, description: 'Pencarian nama tamu, telepon, atau nomor reservasi' })
  @IsOptional()
  @IsString()
  search?: string;
}

export class CreateRestaurantReservationDto {
  @ApiProperty({ type: String, description: 'ID Outlet Restoran' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiPropertyOptional({ type: String, description: 'ID Meja yang di-booking' })
  @IsOptional()
  @IsString()
  tableId?: string;

  @ApiPropertyOptional({ type: String, description: 'ID Pelanggan (jika terdaftar di Master Pelanggan)' })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiProperty({ type: String, description: 'Nama Tamu / Pemesan' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  customerName!: string;

  @ApiProperty({ type: String, description: 'Nomor WhatsApp / Telepon Tamu' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  customerPhone!: string;

  @ApiPropertyOptional({ type: String, description: 'Email Tamu' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  customerEmail?: string;

  @ApiProperty({ type: String, description: 'Waktu Reservasi (ISO string)' })
  @IsString()
  @IsNotEmpty()
  reservationTime!: string;

  @ApiPropertyOptional({ type: Number, description: 'Estimasi Durasi Makan (menit), default 120' })
  @IsOptional()
  @IsInt()
  @Min(15)
  durationMinutes?: number;

  @ApiProperty({ type: Number, description: 'Jumlah Tamu (Pax)' })
  @IsInt()
  @Min(1)
  guestCount!: number;

  @ApiPropertyOptional({ type: Number, description: 'Nominal Uang Muka / DP Reservasi' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  @ApiPropertyOptional({ type: Boolean, description: 'Status pembayaran DP' })
  @IsOptional()
  @IsBoolean()
  depositPaid?: boolean;

  @ApiPropertyOptional({ type: String, description: 'Permintaan khusus (contoh: baby chair, kue ultah)' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  specialRequests?: string;

  @ApiPropertyOptional({ type: String, description: 'Catatan internal staf restoran' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateRestaurantReservationDto {
  @ApiPropertyOptional({ type: String, description: 'ID Meja yang di-booking' })
  @IsOptional()
  @IsString()
  tableId?: string;

  @ApiPropertyOptional({ type: String, description: 'ID Pelanggan (jika terdaftar di Master Pelanggan)' })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  customerName?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  customerPhone?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  customerEmail?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  reservationTime?: string;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @IsInt()
  @Min(15)
  durationMinutes?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @IsInt()
  @Min(1)
  guestCount?: number;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  depositPaid?: boolean;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  specialRequests?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateReservationStatusDto {
  @ApiProperty({ enum: TableReservationStatusEnum })
  @IsEnum(TableReservationStatusEnum)
  status!: TableReservationStatusEnum;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CheckInReservationDto {
  @ApiPropertyOptional({ type: String, description: 'Tentukan atau ganti meja saat check in' })
  @IsOptional()
  @IsString()
  tableId?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'Otomatis buat/buka keranjang pesanan meja', default: true })
  @IsOptional()
  @IsBoolean()
  openTableCart?: boolean;
}


