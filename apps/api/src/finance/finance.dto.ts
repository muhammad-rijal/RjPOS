import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QueryBoolean } from '../common/validation/query-transforms';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum ArStatusDto {
  OPEN = 'OPEN',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  OVERDUE = 'OVERDUE',
  WRITTEN_OFF = 'WRITTEN_OFF',
}

export enum ApStatusDto {
  OPEN = 'OPEN',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  OVERDUE = 'OVERDUE',
}

export enum CreditNoteStatusDto {
  DRAFT = 'DRAFT',
  APPROVED = 'APPROVED',
  APPLIED = 'APPLIED',
  REFUNDED = 'REFUNDED',
  CANCELLED = 'CANCELLED',
}

export enum AllocationTypeDto {
  INVOICE_PAYMENT = 'INVOICE_PAYMENT',
  CREDIT_NOTE_APPLICATION = 'CREDIT_NOTE_APPLICATION',
  DEPOSIT_DEDUCTION = 'DEPOSIT_DEDUCTION',
}

// ----- Customer Credit Check -----
export class CheckCreditLimitDto {
  @ApiProperty({ type: String,  description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ type: Number,  description: 'Additional invoice / order amount to be evaluated on credit' })
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ type: String,  description: 'Supervisor PIN to override credit limit breaches' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String,  description: 'Supervisor User ID to override credit limit breaches' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String, description: 'Outlet transaksi (kebijakan TOP & akses pemberi persetujuan per outlet)' })
  @IsString()
  @IsOptional()
  outletId?: string;
}

// ----- Payment Allocation Item -----
export class InvoiceAllocationItemDto {
  @ApiPropertyOptional({ type: String,  description: 'Customer Debt ID or Sales Invoice ID' })
  @IsString()
  @IsOptional()
  invoiceId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Sales Invoice ID alias' })
  @IsString()
  @IsOptional()
  salesInvoiceId?: string;

  @ApiProperty({ type: Number,  description: 'Amount to allocate to this invoice' })
  @IsNumber()
  @Min(0.01)
  amount!: number;
}

export class AllocatePaymentDto {
  @ApiProperty({ type: String,  description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ type: String,  description: 'Payment Method ID' })
  @IsString()
  @IsNotEmpty()
  paymentMethodId!: string;

  @ApiProperty({ type: Number,  description: 'Total payment amount received' })
  @IsNumber()
  @Min(0.01)
  totalAmount!: number;

  @ApiPropertyOptional({ type: String,  description: 'Payment reference or transaction ID' })
  @IsString()
  @IsOptional()
  referenceNumber?: string;

  @ApiPropertyOptional({ type: [Object],  description: 'Allocations list. If omitted or empty, auto-FIFO allocation across oldest invoices is performed.' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceAllocationItemDto)
  @IsOptional()
  allocations?: InvoiceAllocationItemDto[];

  @ApiPropertyOptional({ type: String,  description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

// ----- Credit Note Line & Header -----
export class CreateCreditNoteLineDto {
  @ApiPropertyOptional({ type: String,  description: 'Product ID (if item returned/credited)' })
  @IsString()
  @IsOptional()
  productId?: string;

  @ApiProperty({ type: String,  description: 'Item / reason description' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional({ type: Number,  description: 'Quantity', default: 1 })
  @IsNumber()
  @Min(0.001)
  @IsOptional()
  quantity?: number;

  @ApiProperty({ type: Number,  description: 'Unit price' })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ type: Number,  description: 'Tax rate percentage', default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;
}

export class CreateCreditNoteDto {
  @ApiProperty({ type: String,  description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String,  description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiPropertyOptional({ type: String,  description: 'Linked Sales Invoice ID (if credit is for a specific invoice)' })
  @IsString()
  @IsOptional()
  salesInvoiceId?: string;

  @ApiProperty({ type: String,  description: 'Reason for Credit Note' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ type: [Object],  description: 'Credit Note lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCreditNoteLineDto)
  @IsNotEmpty()
  lines!: CreateCreditNoteLineDto[];

  @ApiPropertyOptional({ type: String,  description: 'Supervisor approval PIN (if required to approve directly)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String,  description: 'Supervisor user ID for authorization' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ApproveCreditNoteDto {
  @ApiPropertyOptional({ type: String,  description: 'Supervisor approval PIN' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ type: String,  description: 'Supervisor user ID for authorization' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class ApplyCreditNoteDto {
  @ApiProperty({ type: String,  description: 'Sales Invoice ID to apply the credit note toward' })
  @IsString()
  @IsNotEmpty()
  salesInvoiceId!: string;

  @ApiPropertyOptional({ type: Number,  description: 'Amount from credit note to apply. If omitted, applies maximum possible.' })
  @IsNumber()
  @Min(0.01)
  @IsOptional()
  amount?: number;
}

// ----- Consolidated Billing -----
export class CreateConsolidatedBillingDto {
  @ApiProperty({ type: String,  description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ type: String,  description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ type: [Object],  description: 'List of Sales Invoice IDs to consolidate into this bill' })
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty()
  salesInvoiceIds!: string[];

  @ApiPropertyOptional({ type: String,  description: 'Due Date for the consolidated bill' })
  @IsDateString()
  @IsOptional()
  dueDate?: string;

  @ApiPropertyOptional({ type: String,  description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

// ----- Query Filters -----
export class ArQueryDto {
  @ApiPropertyOptional({ type: String,  description: 'Outlet ID filter' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ enum: ArStatusDto })
  @IsEnum(ArStatusDto)
  @IsOptional()
  status?: ArStatusDto;

  @ApiPropertyOptional({ type: Boolean,  description: 'Only show overdue invoices' })
  @IsBoolean()
  @IsOptional()
  @QueryBoolean()
  overdueOnly?: boolean;

  @ApiPropertyOptional({ type: Number,  description: 'Page number', default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ type: Number,  description: 'Page limit', default: 20 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}

export class StatementQueryDto {
  @ApiPropertyOptional({ type: String,  description: 'Outlet ID filter' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Start Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ type: String,  description: 'End Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  endDate?: string;
}

export class AgingQueryDto {
  @ApiPropertyOptional({ type: String,  description: 'Outlet ID filter' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String,  description: 'As of Date (YYYY-MM-DD), defaults to today' })
  @IsDateString()
  @IsOptional()
  asOfDate?: string;

  @ApiPropertyOptional({ type: String,  description: 'Custom bucket intervals (e.g. "30,60,90,120")', default: '30,60,90' })
  @IsString()
  @IsOptional()
  buckets?: string;
}

export class ReportFilterDto {
  @ApiPropertyOptional({ type: String,  description: 'Start Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ type: String,  description: 'End Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ type: String,  description: 'Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Warehouse ID' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Product Category ID' })
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Supplier ID' })
  @IsString()
  @IsOptional()
  supplierId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Cashier User ID' })
  @IsString()
  @IsOptional()
  cashierUserId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Payment Method ID' })
  @IsString()
  @IsOptional()
  paymentMethodId?: string;

  @ApiPropertyOptional({ type: String,  description: 'Export format: json, csv' })
  @IsString()
  @IsOptional()
  format?: 'json' | 'csv';
}
