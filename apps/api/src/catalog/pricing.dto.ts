export type CalculateLinePriceDto = {
  productId: string;
  outletId?: string;
  warehouseId?: string;
  salesChannelId?: string;
  taxId?: string;
  uomId?: string;
  quantity: number;
  customPrice?: number;
};

export type RoundingMode = 'NEAREST' | 'UP' | 'DOWN';

export type CalculateRoundingDto = {
  amount: number;
  precision?: number;
  mode?: RoundingMode;
};

export type PriceCalculationResult = {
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

export type RoundingResult = {
  originalAmount: number;
  roundedAmount: number;
  roundingDifference: number;
};
