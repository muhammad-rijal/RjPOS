import {
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type {
  CalculateLinePriceDto,
  CalculateRoundingDto,
  PriceCalculationResult,
  RoundingResult,
} from './pricing.dto';

@Injectable()
export class PricingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /**
   * Calculates item pricing including warehouse price override, sales channel markup, and inclusive/exclusive tax.
   */
  async calculateLineItem(
    organizationId: string,
    dto: CalculateLinePriceDto,
  ): Promise<PriceCalculationResult> {
    const quantity = Math.max(0.0001, dto.quantity);

    // 1. Fetch product
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, organizationId },
    });
    if (!product) {
      throw new NotFoundException(`Product with ID '${dto.productId}' not found`);
    }

    // 2. Resolve base price & outlet / warehouse override
    let basePrice = dto.customPrice !== undefined ? dto.customPrice : Number(product.baseSellingPrice);
    let warehouseOverrideApplied = false;

    // Scale price by UoM conversion ratio if customPrice not provided
    if (dto.uomId && dto.uomId !== product.baseUomId && dto.customPrice === undefined) {
      const conversion = await this.prisma.productUomConversion.findFirst({
        where: {
          productId: dto.productId,
          fromUomId: dto.uomId,
        },
      });
      if (conversion) {
        const ratio = Number(conversion.conversionRatio) || 1;
        basePrice = basePrice * ratio;
      }
    }

    if (dto.customPrice === undefined) {
      if (dto.warehouseId) {
        const pw = await this.prisma.productWarehouse.findUnique({
          where: {
            productId_warehouseId: {
              productId: dto.productId,
              warehouseId: dto.warehouseId,
            },
          },
        });
        if (pw && pw.sellingPrice !== null && pw.sellingPrice !== undefined) {
          basePrice = Number(pw.sellingPrice);
          warehouseOverrideApplied = true;
        }
      }

      if (!warehouseOverrideApplied) {
        let resolvedOutletId = dto.outletId;
        if (!resolvedOutletId && dto.warehouseId) {
          const wh = await this.prisma.warehouse.findUnique({
            where: { id: dto.warehouseId },
            select: { outletId: true },
          });
          if (wh?.outletId) resolvedOutletId = wh.outletId;
        }

        if (resolvedOutletId) {
          const pop = await this.prisma.productOutletPrice.findUnique({
            where: {
              productId_outletId: {
                productId: dto.productId,
                outletId: resolvedOutletId,
              },
            },
          });
          if (pop && pop.sellingPrice !== null && pop.sellingPrice !== undefined && Number(pop.sellingPrice) !== Number(product.baseSellingPrice)) {
            basePrice = Number(pop.sellingPrice);
            warehouseOverrideApplied = true;
          }
        }
      }
    }

    // 3. Resolve Sales Channel markup
    let markupPercent = 0;
    let markupAmount = 0;
    let packagingAllowance = 0;

    if (dto.salesChannelId) {
      const channel = await this.prisma.salesChannel.findFirst({
        where: { id: dto.salesChannelId, organizationId, isActive: true },
      });
      if (channel) {
        markupPercent = Number(channel.markupPercent ?? 0);
        markupAmount = Number(channel.markupAmount ?? 0);
        if ((channel as any).basePriceMode === 'BASE_PLUS_TAKEAWAY_FEE') {
          packagingAllowance = Number((product as any).takeawayPackagingFee ?? 0);
        }
      }
    }

    // Calculate unit price with markup
    const effectiveBaseForMarkup = basePrice + packagingAllowance;
    const unitPriceWithMarkup = Math.max(
      0,
      effectiveBaseForMarkup * (1 + markupPercent / 100) + markupAmount,
    );

    // 4. Resolve Tax (ANM-08). Sales Channel hanya mengatur markup, tidak menentukan pajak.
    // Prioritas: taxId eksplisit > pajak jual per gudang > per outlet > master produk > default organisasi.
    // Daftar kosong ([]) dianggap "tidak diatur" sehingga turun ke level berikutnya.
    let taxRate = 0;
    let taxType: 'INCLUSIVE' | 'EXCLUSIVE' = 'EXCLUSIVE';

    const toTaxIds = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];

    let taxIdsToUse: string[] = dto.taxId ? [dto.taxId] : [];
    if (taxIdsToUse.length === 0 && dto.warehouseId) {
      const pwTax = await this.prisma.productWarehouse.findUnique({
        where: { productId_warehouseId: { productId: dto.productId, warehouseId: dto.warehouseId } },
        select: { salesTaxIds: true },
      });
      taxIdsToUse = toTaxIds(pwTax?.salesTaxIds);
    }
    if (taxIdsToUse.length === 0) {
      let taxOutletId = dto.outletId;
      if (!taxOutletId && dto.warehouseId) {
        const wh = await this.prisma.warehouse.findUnique({
          where: { id: dto.warehouseId },
          select: { outletId: true },
        });
        taxOutletId = wh?.outletId ?? undefined;
      }
      if (taxOutletId) {
        const popTax = await this.prisma.productOutletPrice.findUnique({
          where: { productId_outletId: { productId: dto.productId, outletId: taxOutletId } },
          select: { salesTaxIds: true },
        });
        taxIdsToUse = toTaxIds(popTax?.salesTaxIds);
      }
    }
    if (taxIdsToUse.length === 0) {
      taxIdsToUse = toTaxIds(product.salesTaxIds);
    }

    if (taxIdsToUse.length > 0) {
      const taxes = await this.prisma.tax.findMany({
        where: { id: { in: taxIdsToUse }, organizationId, isActive: true },
      });
      // Beberapa pajak dijumlahkan tarifnya; INCLUSIVE hanya bila seluruh pajak INCLUSIVE
      taxRate = taxes.reduce((sum, t) => sum + Number(t.rate || 0), 0);
      taxType = taxes.length > 0 && taxes.every((t) => t.type === 'INCLUSIVE') ? 'INCLUSIVE' : 'EXCLUSIVE';
    } else {
      // Fallback to default tax for organization
      const defaultTax = await this.prisma.tax.findFirst({
        where: { organizationId, isDefault: true, isActive: true },
      });
      if (defaultTax) {
        taxRate = Number(defaultTax.rate);
        taxType = defaultTax.type as 'INCLUSIVE' | 'EXCLUSIVE';
      }
    }

    // 5. Calculate Subtotal, Tax Amount, & Grand Total
    let subtotal = 0;
    let taxAmount = 0;
    let grandTotal = 0;

    if (taxType === 'EXCLUSIVE') {
      subtotal = unitPriceWithMarkup * quantity;
      taxAmount = subtotal * (taxRate / 100);
      grandTotal = subtotal + taxAmount;
    } else {
      // INCLUSIVE tax
      grandTotal = unitPriceWithMarkup * quantity;
      taxAmount = taxRate > 0 ? grandTotal - grandTotal / (1 + taxRate / 100) : 0;
      subtotal = grandTotal - taxAmount;
    }

    return {
      productId: product.id,
      basePrice: Number(basePrice.toFixed(4)),
      warehouseOverrideApplied,
      markupPercent,
      markupAmount,
      unitPriceWithMarkup: Number(unitPriceWithMarkup.toFixed(4)),
      quantity,
      subtotal: Number(subtotal.toFixed(4)),
      taxRate,
      taxType,
      taxAmount: Number(taxAmount.toFixed(4)),
      grandTotal: Number(grandTotal.toFixed(4)),
    };
  }

  /**
   * Applies rounding rules to invoice or payment amounts (e.g. rounding to nearest 100 Rp).
   */
  applyRounding(dto: CalculateRoundingDto): RoundingResult {
    const amount = dto.amount;
    const precision = dto.precision ?? 1;
    const mode = dto.mode ?? 'NEAREST';

    if (precision <= 0) {
      return { originalAmount: amount, roundedAmount: amount, roundingDifference: 0 };
    }

    let roundedAmount = amount;
    const factor = 1 / precision;
    const scaled = amount * factor;

    switch (mode) {
      case 'UP':
        roundedAmount = Math.ceil(scaled) / factor;
        break;
      case 'DOWN':
        roundedAmount = Math.floor(scaled) / factor;
        break;
      case 'NEAREST':
      default:
        roundedAmount = Math.round(scaled) / factor;
        break;
    }

    const roundingDifference = roundedAmount - amount;

    return {
      originalAmount: Number(amount.toFixed(4)),
      roundedAmount: Number(roundedAmount.toFixed(4)),
      roundingDifference: Number(roundingDifference.toFixed(4)),
    };
  }
}
