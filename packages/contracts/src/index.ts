// Health API Contract
export type HealthResponse = {
  status: 'ok';
  service: 'rjpos-api';
  timestamp: string;
  database: 'up';
};

// Access & RBAC Contracts
export type UserContract = {
  id: string;
  organizationId: string;
  email: string;
  displayName: string;
  status: 'ACTIVE' | 'INACTIVE';
  defaultOutletId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RoleContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
};

export type PermissionContract = {
  id: string;
  code: string;
  domain: string;
  action: string;
};

// Company & Numbering Contracts
export type OrganizationContract = {
  id: string;
  code: string;
  name: string;
  currency: string;
  timezone: string;
  address?: string | null;
  phone?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
};

export type OutletContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  timezone: string;
  address?: string | null;
  phone?: string | null;
  isDefault: boolean;
};

export type WarehouseContract = {
  id: string;
  organizationId: string;
  outletId?: string | null;
  code: string;
  name: string;
  isDefault: boolean;
  status: 'ACTIVE' | 'INACTIVE';
};

export type RegisterContract = {
  id: string;
  outletId: string;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
};

export type DocumentSequenceContract = {
  id: string;
  organizationId: string;
  outletId?: string | null;
  docType: string;
  prefix: string;
  suffix?: string | null;
  currentSeq: number;
  seqLength: number;
  resetCycle: 'NEVER' | 'DAILY' | 'MONTHLY' | 'YEARLY';
};

// Catalog Contracts
export type CategoryContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  parentId?: string | null;
};

export type BrandContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
};

export type UomContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  symbol?: string | null;
};

export type ProductContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  sku: string;
  barcode?: string | null;
  description?: string | null;
  categoryId?: string | null;
  brandId?: string | null;
  baseUomId: string;
  basePurchasePrice: number;
  baseSellingPrice: number;
  isLotTracked: boolean;
  isExpiryTracked: boolean;
  isArchived: boolean;
};

// Contacts & Financial Master Data Contracts
export type MemberLevelContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  minPoint: number;
  discountPercent: number;
};

export type CustomerContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  memberLevelId?: string | null;
  loyaltyPoints: number;
  creditLimit: number;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  isArchived: boolean;
};

export type SupplierContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  taxId?: string | null;
  paymentTermId?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  isArchived: boolean;
};

export type PaymentMethodContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  type: 'CASH' | 'TRANSFER' | 'CARD' | 'EWALLET' | 'OTHER';
  isActive: boolean;
  sortOrder: number;
};

export type PaymentTermContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  dueDays: number;
  discountPercent: number;
  discountDays: number;
};

export type TaxContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  rate: number;
  type: 'INCLUSIVE' | 'EXCLUSIVE';
  isDefault: boolean;
  isActive: boolean;
};

export type SalesChannelContract = {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  channelType: 'STORE' | 'MARKETPLACE' | 'OTHER';
  markupPercent: number;
  markupAmount: number;
  taxId?: string | null;
  isActive: boolean;
  sortOrder: number;
};

// Pricing Engine Contracts
export type CalculateLinePriceDto = {
  productId: string;
  warehouseId?: string;
  salesChannelId?: string;
  taxId?: string;
  quantity: number;
  customPrice?: number;
};

export type PriceCalculationResultContract = {
  productId: string;
  basePrice: number;
  warehouseOverrideApplied: boolean;
  markupPercent: number;
  markupAmount: number;
  unitPriceWithMarkup: number;
  quantity: number;
  subtotal: number;
  taxRate: number;
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  taxAmount: number;
  grandTotal: number;
};

export type CalculateRoundingDto = {
  amount: number;
  precision?: number;
  mode?: 'NEAREST' | 'UP' | 'DOWN';
};

export type RoundingResultContract = {
  originalAmount: number;
  roundedAmount: number;
  roundingDifference: number;
};
