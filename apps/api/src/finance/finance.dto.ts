import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  @ApiProperty({ description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ description: 'Additional invoice / order amount to be evaluated on credit' })
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ description: 'Supervisor PIN to override credit limit breaches' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ description: 'Supervisor User ID to override credit limit breaches' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

// ----- Payment Allocation Item -----
export class InvoiceAllocationItemDto {
  @ApiPropertyOptional({ description: 'Customer Debt ID or Sales Invoice ID' })
  @IsString()
  @IsOptional()
  invoiceId?: string;

  @ApiPropertyOptional({ description: 'Sales Invoice ID alias' })
  @IsString()
  @IsOptional()
  salesInvoiceId?: string;

  @ApiProperty({ description: 'Amount to allocate to this invoice' })
  @IsNumber()
  @Min(0.01)
  amount!: number;
}

export class AllocatePaymentDto {
  @ApiProperty({ description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ description: 'Payment Method ID' })
  @IsString()
  @IsNotEmpty()
  paymentMethodId!: string;

  @ApiProperty({ description: 'Total payment amount received' })
  @IsNumber()
  @Min(0.01)
  totalAmount!: number;

  @ApiPropertyOptional({ description: 'Payment reference or transaction ID' })
  @IsString()
  @IsOptional()
  referenceNumber?: string;

  @ApiPropertyOptional({ description: 'Allocations list. If omitted or empty, auto-FIFO allocation across oldest invoices is performed.' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceAllocationItemDto)
  @IsOptional()
  allocations?: InvoiceAllocationItemDto[];

  @ApiPropertyOptional({ description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

// ----- Credit Note Line & Header -----
export class CreateCreditNoteLineDto {
  @ApiPropertyOptional({ description: 'Product ID (if item returned/credited)' })
  @IsString()
  @IsOptional()
  productId?: string;

  @ApiProperty({ description: 'Item / reason description' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional({ description: 'Quantity', default: 1 })
  @IsNumber()
  @Min(0.001)
  @IsOptional()
  quantity?: number;

  @ApiProperty({ description: 'Unit price' })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ description: 'Tax rate percentage', default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRate?: number;
}

export class CreateCreditNoteDto {
  @ApiProperty({ description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiPropertyOptional({ description: 'Linked Sales Invoice ID (if credit is for a specific invoice)' })
  @IsString()
  @IsOptional()
  salesInvoiceId?: string;

  @ApiProperty({ description: 'Reason for Credit Note' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ description: 'Credit Note lines' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCreditNoteLineDto)
  @IsNotEmpty()
  lines!: CreateCreditNoteLineDto[];

  @ApiPropertyOptional({ description: 'Supervisor approval PIN (if required to approve directly)' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ description: 'Supervisor user ID for authorization' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;

  @ApiPropertyOptional({ description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class ApproveCreditNoteDto {
  @ApiPropertyOptional({ description: 'Supervisor approval PIN' })
  @IsString()
  @IsOptional()
  supervisorPin?: string;

  @ApiPropertyOptional({ description: 'Supervisor user ID for authorization' })
  @IsString()
  @IsOptional()
  supervisorUserId?: string;
}

export class ApplyCreditNoteDto {
  @ApiProperty({ description: 'Sales Invoice ID to apply the credit note toward' })
  @IsString()
  @IsNotEmpty()
  salesInvoiceId!: string;

  @ApiPropertyOptional({ description: 'Amount from credit note to apply. If omitted, applies maximum possible.' })
  @IsNumber()
  @Min(0.01)
  @IsOptional()
  amount?: number;
}

// ----- Consolidated Billing -----
export class CreateConsolidatedBillingDto {
  @ApiProperty({ description: 'Outlet ID' })
  @IsString()
  @IsNotEmpty()
  outletId!: string;

  @ApiProperty({ description: 'Customer ID' })
  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @ApiProperty({ description: 'List of Sales Invoice IDs to consolidate into this bill' })
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty()
  salesInvoiceIds!: string[];

  @ApiPropertyOptional({ description: 'Due Date for the consolidated bill' })
  @IsDateString()
  @IsOptional()
  dueDate?: string;

  @ApiPropertyOptional({ description: 'Notes' })
  @IsString()
  @IsOptional()
  notes?: string;
}

// ----- Query Filters -----
export class ArQueryDto {
  @ApiPropertyOptional({ description: 'Outlet ID filter' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ enum: ArStatusDto })
  @IsEnum(ArStatusDto)
  @IsOptional()
  status?: ArStatusDto;

  @ApiPropertyOptional({ description: 'Only show overdue invoices' })
  @IsBoolean()
  @IsOptional()
  overdueOnly?: boolean;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Page limit', default: 20 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  limit?: number;
}

export class StatementQueryDto {
  @ApiPropertyOptional({ description: 'Outlet ID filter' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ description: 'Start Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  endDate?: string;
}

export class AgingQueryDto {
  @ApiPropertyOptional({ description: 'Outlet ID filter' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ description: 'As of Date (YYYY-MM-DD), defaults to today' })
  @IsDateString()
  @IsOptional()
  asOfDate?: string;

  @ApiPropertyOptional({ description: 'Custom bucket intervals (e.g. "30,60,90,120")', default: '30,60,90' })
  @IsString()
  @IsOptional()
  buckets?: string;
}

export class ReportFilterDto {
  @ApiPropertyOptional({ description: 'Start Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End Date (YYYY-MM-DD)' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Outlet ID' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ description: 'Warehouse ID' })
  @IsString()
  @IsOptional()
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Product Category ID' })
  @IsString()
  @IsOptional()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Customer ID' })
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Supplier ID' })
  @IsString()
  @IsOptional()
  supplierId?: string;

  @ApiPropertyOptional({ description: 'Cashier User ID' })
  @IsString()
  @IsOptional()
  cashierUserId?: string;

  @ApiPropertyOptional({ description: 'Payment Method ID' })
  @IsString()
  @IsOptional()
  paymentMethodId?: string;

  @ApiPropertyOptional({ description: 'Export format: json, csv' })
  @IsString()
  @IsOptional()
  format?: 'json' | 'csv';
}
