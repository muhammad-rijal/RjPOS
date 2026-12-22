import { Inject, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { DomainEvaluatorService, EvaluationContext } from './domain-evaluator.service';
import {
  CreatePromotionDto,
  UpdatePromotionDto,
  PromotionQueryDto,
  SimulatePromotionDto,
  GenerateVoucherBatchDto,
  GenerateUniqueVoucherSerialsDto,
  VoucherQueryDto,
  UpdateVoucherTemplateDto,
  PromotionType,
  PromotionStatus,
  StackingMode,
  ApplyTarget,
} from './promotions.dto';

export interface AppliedPromotionLine {
  lineId?: string;
  productId: string;
  promotionId: string;
  promotionCode: string;
  promotionName: string;
  discountAmount: number;
}

export interface AppliedPromotionHeader {
  promotionId: string;
  promotionCode: string;
  promotionName: string;
  discountAmount: number;
}

export interface DisqualifiedPromotion {
  promotionId: string;
  promotionCode: string;
  promotionName: string;
  rejectionReason: string;
}

export interface PromotionEvaluationResult {
  subtotalGross: number;
  totalLineDiscount: number;
  totalHeaderDiscount: number;
  totalDiscount: number;
  finalTotal: number;
  headerDiscounts: AppliedPromotionHeader[];
  lineDiscounts: AppliedPromotionLine[];
  appliedPromotions: Array<{
    id: string;
    code: string;
    name: string;
    discountAmount: number;
    type: string;
    isVoucher?: boolean;
    voucherCode?: string | null;
  }>;
  eligiblePromotions: Array<{
    id: string;
    code: string;
    name: string;
    discountAmount: number;
    type: string;
    isVoucher?: boolean;
    voucherCode?: string | null;
  }>;
  disqualifiedPromotions: DisqualifiedPromotion[];
}

@Injectable()
export class PromotionsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEvaluatorService) private readonly domainEvaluator: DomainEvaluatorService,
  ) {}

  private sanitizePromotionData(data: any) {
    const sanitized = { ...data };
    if (sanitized.usageLimitGlobal !== undefined) {
      sanitized.usageLimitGlobal = sanitized.usageLimitGlobal && Number(sanitized.usageLimitGlobal) > 0 ? Number(sanitized.usageLimitGlobal) : null;
    }
    if (sanitized.usageLimitPerCustomer !== undefined) {
      sanitized.usageLimitPerCustomer = sanitized.usageLimitPerCustomer && Number(sanitized.usageLimitPerCustomer) > 0 ? Number(sanitized.usageLimitPerCustomer) : null;
    }
    if (sanitized.usageLimitPerDay !== undefined) {
      sanitized.usageLimitPerDay = sanitized.usageLimitPerDay && Number(sanitized.usageLimitPerDay) > 0 ? Number(sanitized.usageLimitPerDay) : null;
    }
    if (sanitized.usageLimitPerWeek !== undefined) {
      sanitized.usageLimitPerWeek = sanitized.usageLimitPerWeek && Number(sanitized.usageLimitPerWeek) > 0 ? Number(sanitized.usageLimitPerWeek) : null;
    }
    if (sanitized.usageLimitPerMonth !== undefined) {
      sanitized.usageLimitPerMonth = sanitized.usageLimitPerMonth && Number(sanitized.usageLimitPerMonth) > 0 ? Number(sanitized.usageLimitPerMonth) : null;
    }
    if (sanitized.usageLimitPerYear !== undefined) {
      sanitized.usageLimitPerYear = sanitized.usageLimitPerYear && Number(sanitized.usageLimitPerYear) > 0 ? Number(sanitized.usageLimitPerYear) : null;
    }
    if (sanitized.usageLimitPerCustomerPerDay !== undefined) {
      sanitized.usageLimitPerCustomerPerDay = sanitized.usageLimitPerCustomerPerDay && Number(sanitized.usageLimitPerCustomerPerDay) > 0 ? Number(sanitized.usageLimitPerCustomerPerDay) : null;
    }
    if (sanitized.minSpendAmount !== undefined) {
      sanitized.minSpendAmount = sanitized.minSpendAmount && Number(sanitized.minSpendAmount) > 0 ? Number(sanitized.minSpendAmount) : null;
    }
    if (sanitized.maxDiscountAmount !== undefined) {
      sanitized.maxDiscountAmount = sanitized.maxDiscountAmount && Number(sanitized.maxDiscountAmount) > 0 ? Number(sanitized.maxDiscountAmount) : null;
    }
    if (sanitized.isVoucher && sanitized.voucherMode === 'UNIQUE_SERIALS') {
      // For unique serial numbers (Single-Use), periodic resets are incompatible and nullified
      sanitized.usageLimitPerDay = null;
      sanitized.usageLimitPerWeek = null;
      sanitized.usageLimitPerMonth = null;
      sanitized.usageLimitPerYear = null;
      sanitized.usageLimitPerCustomerPerDay = null;
    }
    if (sanitized.isDeliveryOnly) {
      sanitized.applicableForDelivery = true;
    }
    return sanitized;
  }

  async create(organizationId: string, dto: CreatePromotionDto) {
    // Validate uniqueness of code
    const existing = await this.prisma.promotion.findUnique({
      where: {
        organizationId_code: {
          organizationId,
          code: dto.code,
        },
      },
    });
    if (existing) {
      throw new BadRequestException(`Promotion code '${dto.code}' already exists`);
    }

    if (dto.voucherCode) {
      const existingVoucher = await this.prisma.promotion.findFirst({
        where: {
          organizationId,
          voucherCode: dto.voucherCode,
          status: PromotionStatus.ACTIVE as any,
        },
      });
      if (existingVoucher) {
        throw new BadRequestException(`Active voucher with code '${dto.voucherCode}' already exists`);
      }
    }

    const { salesChannelIds, outletIds, tiers, ...promoData } = dto;
    const sanitizedData = this.sanitizePromotionData(promoData);

    return this.prisma.promotion.create({
      data: {
        ...sanitizedData,
        organizationId,
        isVoucher: dto.isVoucher ?? (!!dto.voucherCode),
        voucherMode: dto.voucherMode || (dto.isVoucher ? 'SINGLE_CODE' : 'SINGLE_CODE'),
        voucherImageUrl: dto.voucherImageUrl || null,
        startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        domainConditions: dto.domainConditions ? (dto.domainConditions as any) : undefined,
        channelScopes: salesChannelIds && salesChannelIds.length > 0
          ? {
              create: salesChannelIds.map((salesChannelId) => ({ salesChannelId })),
            }
          : undefined,
        outletScopes: outletIds && outletIds.length > 0
          ? {
              create: outletIds.map((outletId) => ({ outletId })),
            }
          : undefined,
        tiers: tiers && tiers.length > 0
          ? {
              create: tiers.map((t) => ({
                tierNumber: t.tierNumber,
                minThreshold: t.minThreshold,
                discountValue: t.discountValue,
                tierType: t.tierType as any,
              })),
            }
          : undefined,
      },
      include: {
        channelScopes: { include: { salesChannel: true } },
        outletScopes: { include: { outlet: true } },
        tiers: { orderBy: { tierNumber: 'asc' } },
      },
    });
  }

  async generateBatch(organizationId: string, dto: GenerateVoucherBatchDto) {
    const count = Math.min(200, Math.max(1, Number(dto.count) || 1));
    const prefix = (dto.prefix || 'VCH-').trim().toUpperCase();
    const nameTpl = dto.nameTemplate || 'Voucher Batch';
    const now = new Date();
    const startDate = dto.startDate ? new Date(dto.startDate) : now;
    const endDate = dto.endDate ? new Date(dto.endDate) : null;

    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const generateCode = () => {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return `${prefix}${code}`;
    };

    const createdVouchers: any[] = [];
    const generatedCodes = new Set<string>();

    for (let i = 0; i < count; i++) {
      let uniqueCode = generateCode();
      let attempts = 0;
      while ((generatedCodes.has(uniqueCode) || (await this.prisma.promotion.findFirst({ where: { organizationId, voucherCode: uniqueCode } }))) && attempts < 15) {
        uniqueCode = generateCode();
        attempts++;
      }
      generatedCodes.add(uniqueCode);

      const voucher = await this.prisma.promotion.create({
        data: {
          organizationId,
          code: `VCH-${Date.now()}-${i + 1}-${Math.floor(Math.random() * 1000)}`,
          name: `${nameTpl} #${i + 1} (${uniqueCode})`,
          isVoucher: true,
          voucherCode: uniqueCode,
          type: dto.type,
          status: PromotionStatus.ACTIVE as any,
          priority: 20,
          stackingMode: StackingMode.STACKABLE as any,
          discountValue: Number(dto.discountValue) || 0,
          minSpendAmount: dto.minSpendAmount && Number(dto.minSpendAmount) > 0 ? Number(dto.minSpendAmount) : null,
          maxDiscountAmount: dto.maxDiscountAmount && Number(dto.maxDiscountAmount) > 0 ? Number(dto.maxDiscountAmount) : null,
          usageLimitGlobal: dto.usageLimitGlobal && Number(dto.usageLimitGlobal) > 0 ? Number(dto.usageLimitGlobal) : null,
          usageLimitPerCustomer: dto.usageLimitPerCustomer && Number(dto.usageLimitPerCustomer) > 0 ? Number(dto.usageLimitPerCustomer) : null,
          usageLimitPerDay: dto.usageLimitPerDay && Number(dto.usageLimitPerDay) > 0 ? Number(dto.usageLimitPerDay) : null,
          startDate,
          endDate,
        },
      });
      createdVouchers.push(voucher);
    }

    return {
      message: `Berhasil membuat ${createdVouchers.length} voucher unik`,
      count: createdVouchers.length,
      vouchers: createdVouchers,
    };
  }

  async findAll(organizationId: string, query?: PromotionQueryDto) {
    const where: any = { organizationId };
    if (query?.status) where.status = query.status;
    if (query?.type) where.type = query.type;
    if (query?.isVoucher !== undefined) where.isVoucher = query.isVoucher;
    if (query?.search) {
      where.OR = [
        { code: { contains: query.search } },
        { name: { contains: query.search } },
        { outletScopes: { some: { outletId: query.outletId } } },
      ];
    }
    if (query?.salesChannelId) {
      where.OR = [
        { isChannelExclusive: false },
        { channelScopes: { some: { salesChannelId: query.salesChannelId } } },
      ];
    }

    return this.prisma.promotion.findMany({
      where,
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      include: {
        channelScopes: { include: { salesChannel: true } },
        outletScopes: { include: { outlet: true } },
        tiers: { orderBy: { tierNumber: 'asc' } },
      },
    });
  }

  async findActive(organizationId: string, outletId?: string, salesChannelId?: string) {
    const now = new Date();
    const where: any = {
      organizationId,
      status: PromotionStatus.ACTIVE,
      startDate: { lte: now },
      OR: [
        { endDate: null },
        { endDate: { gte: now } },
      ],
    };

    if (outletId) {
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { outletScopes: { none: {} } },
            { outletScopes: { some: { outletId } } },
          ],
        },
      ];
    }

    if (salesChannelId) {
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { isChannelExclusive: false },
            { channelScopes: { some: { salesChannelId } } },
          ],
        },
      ];
    }

    return this.prisma.promotion.findMany({
      where,
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      include: {
        channelScopes: { include: { salesChannel: true } },
        outletScopes: { include: { outlet: true } },
        tiers: { orderBy: { tierNumber: 'asc' } },
      },
    });
  }

  async findOne(organizationId: string, id: string) {
    const promotion = await this.prisma.promotion.findFirst({
      where: { id, organizationId },
      include: {
        channelScopes: { include: { salesChannel: true } },
        outletScopes: { include: { outlet: true } },
        tiers: { orderBy: { tierNumber: 'asc' } },
      },
    });
    if (!promotion) {
      throw new NotFoundException(`Promotion with ID '${id}' not found`);
    }
    return promotion;
  }

  async update(organizationId: string, id: string, dto: UpdatePromotionDto) {
    await this.findOne(organizationId, id);

    const { salesChannelIds, outletIds, tiers, ...promoData } = dto;
    const sanitizedData = this.sanitizePromotionData(promoData);

    return this.prisma.$transaction(async (tx) => {
      if (salesChannelIds !== undefined) {
        await tx.promotionChannelScope.deleteMany({ where: { promotionId: id } });
        if (salesChannelIds.length > 0) {
          await tx.promotionChannelScope.createMany({
            data: salesChannelIds.map((salesChannelId) => ({ promotionId: id, salesChannelId })),
          });
        }
      }

      if (outletIds !== undefined) {
        await tx.promotionOutletScope.deleteMany({ where: { promotionId: id } });
        if (outletIds.length > 0) {
          await tx.promotionOutletScope.createMany({
            data: outletIds.map((outletId) => ({ promotionId: id, outletId })),
          });
        }
      }

      if (tiers !== undefined) {
        await tx.promotionTier.deleteMany({ where: { promotionId: id } });
        if (tiers.length > 0) {
          await tx.promotionTier.createMany({
            data: tiers.map((t) => ({
              promotionId: id,
              tierNumber: t.tierNumber,
              minThreshold: t.minThreshold,
              discountValue: t.discountValue,
              tierType: t.tierType as any,
            })),
          });
        }
      }

      return tx.promotion.update({
        where: { id },
        data: {
          ...sanitizedData,
          voucherMode: dto.voucherMode !== undefined ? dto.voucherMode : undefined,
          voucherImageUrl: dto.voucherImageUrl !== undefined ? dto.voucherImageUrl : undefined,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          endDate: dto.endDate ? new Date(dto.endDate) : undefined,
          domainConditions: dto.domainConditions ? (dto.domainConditions as any) : undefined,
        },
        include: {
          channelScopes: { include: { salesChannel: true } },
          outletScopes: { include: { outlet: true } },
          tiers: { orderBy: { tierNumber: 'asc' } },
        },
      });
    });
  }

  async remove(organizationId: string, id: string) {
    await this.findOne(organizationId, id);
    return this.prisma.promotion.update({
      where: { id },
      data: { status: PromotionStatus.INACTIVE as any },
    });
  }

  /** Aktifkan kembali promosi/voucher yang nonaktif, draft, atau kedaluwarsa (pasangan dari remove). */
  async activate(organizationId: string, id: string) {
    const promotion = await this.findOne(organizationId, id);
    if (promotion.status === (PromotionStatus.ACTIVE as any)) {
      return promotion;
    }
    if (promotion.endDate && promotion.endDate.getTime() < Date.now()) {
      throw new BadRequestException(
        'Masa berlaku promosi/voucher ini sudah berakhir. Ubah tanggal berakhir terlebih dahulu melalui menu Ubah Promosi, lalu aktifkan kembali.',
      );
    }
    return this.prisma.promotion.update({
      where: { id },
      data: { status: PromotionStatus.ACTIVE as any },
    });
  }

  /**
   * Generates a batch of unique, single-use voucher serial numbers under an existing promotion.
   */
  async generateUniqueSerials(
    organizationId: string,
    promotionId: string,
    dto: GenerateUniqueVoucherSerialsDto,
  ) {
    const promotion = await this.prisma.promotion.findFirst({
      where: { id: promotionId, organizationId },
    });
    if (!promotion) {
      throw new NotFoundException('Promosi tidak ditemukan');
    }
    if (!promotion.isVoucher) {
      throw new BadRequestException('Promosi ini bukan bertipe voucher');
    }

    // Check Global Issuance Cap (Total Kuota Global)
    const totalExistingCount = await this.prisma.promotionVoucherCode.count({
      where: { organizationId, promotionId, status: { in: ['AVAILABLE', 'REDEEMED'] } },
    });

    if (promotion.usageLimitGlobal && Number(promotion.usageLimitGlobal) > 0) {
      const remainingQuota = Math.max(0, promotion.usageLimitGlobal - totalExistingCount);
      if (remainingQuota <= 0) {
        throw new BadRequestException(
          `Plafon kuota penerbitan telah habis (${totalExistingCount} dari ${promotion.usageLimitGlobal} tiket telah diterbitkan).`
        );
      }
      const requested = Number(dto.count) || 1;
      if (requested > remainingQuota) {
        throw new BadRequestException(
          `Jumlah tiket yang diminta (${requested}) melebihi sisa kuota penerbitan (${remainingQuota} tiket tersisa dari total plafon ${promotion.usageLimitGlobal}).`
        );
      }
    }

    const count = Math.min(500, Math.max(1, Number(dto.count) || 1));
    const prefix = (dto.prefix || 'VCH-').trim().toUpperCase();
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

    const generateCode = () => {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return `${prefix}${code}`;
    };

    const newCodesSet = new Set<string>();
    let attempts = 0;
    while (newCodesSet.size < count && attempts < count * 20) {
      attempts++;
      const candidate = generateCode();
      if (!newCodesSet.has(candidate)) {
        newCodesSet.add(candidate);
      }
    }

    // Verify against existing codes in DB for this organization
    const existing = await this.prisma.promotionVoucherCode.findMany({
      where: {
        organizationId,
        code: { in: Array.from(newCodesSet) },
      },
      select: { code: true },
    });
    const existingCodes = new Set(existing.map((e: any) => e.code));
    const uniqueCodesToInsert = Array.from(newCodesSet).filter((c) => !existingCodes.has(c));

    // If collisions eliminated some codes, generate extra
    while (uniqueCodesToInsert.length < count) {
      const candidate = generateCode();
      if (!newCodesSet.has(candidate) && !existingCodes.has(candidate)) {
        newCodesSet.add(candidate);
        uniqueCodesToInsert.push(candidate);
      }
    }

    // Insert batch in transaction & update promotion voucherMode without altering usageLimitGlobal cap
    await this.prisma.$transaction(async (tx) => {
      await tx.promotionVoucherCode.createMany({
        data: uniqueCodesToInsert.map((code) => ({
          organizationId,
          promotionId,
          code,
          status: 'AVAILABLE',
        })),
      });

      await tx.promotion.update({
        where: { id: promotionId },
        data: {
          voucherMode: 'UNIQUE_SERIALS',
        },
      });
    });

    return {
      message: `Berhasil membuat ${uniqueCodesToInsert.length} nomor voucher unik.`,
      generatedCount: uniqueCodesToInsert.length,
      codes: uniqueCodesToInsert,
    };
  }

  /**
   * Retrieves paginated unique voucher codes under a promotion with status & usage info.
   */
  async getVouchers(
    organizationId: string,
    promotionId: string,
    query: VoucherQueryDto,
  ) {
    const promotion = await this.prisma.promotion.findFirst({
      where: { id: promotionId, organizationId },
    });
    if (!promotion) {
      throw new NotFoundException('Promosi tidak ditemukan');
    }

    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(query.pageSize) || 20));
    const skip = (page - 1) * pageSize;

    const where: any = { organizationId, promotionId };
    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.search && query.search.trim()) {
      where.code = { contains: query.search.trim() };
    }

    const [vouchers, total, availableCount, redeemedCount, voidCount] = await Promise.all([
      this.prisma.promotionVoucherCode.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize,
        include: {
          customer: { select: { id: true, code: true, name: true, phone: true } },
          salesOrder: { select: { id: true, orderNumber: true, totalAmount: true } },
          salesInvoice: { select: { id: true, invoiceNumber: true, totalAmount: true } },
        },
      }),
      this.prisma.promotionVoucherCode.count({ where }),
      this.prisma.promotionVoucherCode.count({ where: { organizationId, promotionId, status: 'AVAILABLE' } }),
      this.prisma.promotionVoucherCode.count({ where: { organizationId, promotionId, status: 'REDEEMED' } }),
      this.prisma.promotionVoucherCode.count({ where: { organizationId, promotionId, status: 'VOID' } }),
    ]);

    return {
      data: vouchers,
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
        usageLimitGlobal: promotion.usageLimitGlobal,
        counts: {
          total: availableCount + redeemedCount + voidCount,
          available: availableCount,
          redeemed: redeemedCount,
          void: voidCount,
        },
      },
    };
  }

  /**
   * Updates voucher design template image for card printing.
   */
  async updateVoucherTemplate(
    organizationId: string,
    promotionId: string,
    dto: UpdateVoucherTemplateDto,
  ) {
    const promo = await this.prisma.promotion.findFirst({
      where: { id: promotionId, organizationId },
    });
    if (!promo) {
      throw new NotFoundException('Promosi tidak ditemukan');
    }
    return this.prisma.promotion.update({
      where: { id: promotionId },
      data: { voucherImageUrl: dto.voucherImageUrl },
    });
  }

  /**
   * Deletes an unredeemed voucher serial code.
   */
  async deleteVoucher(
    organizationId: string,
    promotionId: string,
    codeId: string,
  ) {
    const voucher = await this.prisma.promotionVoucherCode.findFirst({
      where: { id: codeId, organizationId, promotionId },
    });
    if (!voucher) {
      throw new NotFoundException('Voucher tidak ditemukan');
    }
    if (voucher.status === 'REDEEMED') {
      throw new BadRequestException('Voucher yang sudah diredeem tidak dapat dihapus');
    }

    await this.prisma.promotionVoucherCode.delete({ where: { id: codeId } });

    return { success: true, message: 'Nomor voucher berhasil dihapus' };
  }

  /**
   * Evaluates active promotions for a given cart or simulation payload.
   */
  async evaluatePromotions(
    organizationId: string,
    context: EvaluationContext,
  ): Promise<PromotionEvaluationResult> {
    const now = new Date();

    // 1. Fetch all candidate active promotions
    const candidatePromotions = await this.prisma.promotion.findMany({
      where: {
        organizationId,
        status: PromotionStatus.ACTIVE as any,
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gte: now } }],
      },
      include: {
        channelScopes: true,
        outletScopes: true,
        tiers: { orderBy: { tierNumber: 'asc' } },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });

    const disqualifiedPromotions: DisqualifiedPromotion[] = [];
    const eligiblePromotions: Array<{
      promo: (typeof candidatePromotions)[0];
      calculatedDiscount: number;
      headerDiscount: number;
      lineDiscounts: AppliedPromotionLine[];
    }> = [];

    // Pre-fetch unique voucher code record if a voucher code was supplied in context
    let matchedUniqueVoucher: any = null;
    if (context.voucherCode && context.voucherCode.trim()) {
      matchedUniqueVoucher = await this.prisma.promotionVoucherCode.findFirst({
        where: {
          organizationId,
          code: context.voucherCode.trim().toUpperCase(),
        },
      });
    }

    // 2. Evaluate eligibility & calculate theoretical benefit for each candidate
    for (const promo of candidatePromotions) {
      // Check if manually excluded by cashier for this cart
      if (context.excludedPromotionIds && context.excludedPromotionIds.includes(promo.id)) {
        disqualifiedPromotions.push({
          promotionId: promo.id,
          promotionCode: promo.code,
          promotionName: promo.name,
          rejectionReason: 'MANUALLY_EXCLUDED_BY_CASHIER',
        });
        continue;
      }

      // Check Voucher Code matching if promo is voucher
      if (promo.isVoucher) {
        if (promo.voucherMode === 'UNIQUE_SERIALS') {
          if (!matchedUniqueVoucher || matchedUniqueVoucher.promotionId !== promo.id) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'VOUCHER_CODE_MISMATCH',
            });
            continue;
          }
          if (matchedUniqueVoucher.status !== 'AVAILABLE') {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'VOUCHER_ALREADY_REDEEMED',
            });
            continue;
          }
        } else {
          if (!context.voucherCode || (context.voucherCode.trim().toUpperCase() !== (promo.voucherCode || '').trim().toUpperCase())) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'VOUCHER_CODE_MISMATCH',
            });
            continue;
          }
        }
      }

      // Check Outlet Scope
      if (promo.isOutletExclusive && context.outletId) {
        const allowedOutlets = promo.outletScopes.map((o) => o.outletId);
        if (!allowedOutlets.includes(context.outletId)) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: 'OUTLET_NOT_IN_SCOPE',
          });
          continue;
        }
      }

      // Check Sales Channel Scope
      if (promo.isChannelExclusive && context.salesChannelId) {
        const allowedChannels = promo.channelScopes.map((c) => c.salesChannelId);
        if (!allowedChannels.includes(context.salesChannelId)) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: 'SALES_CHANNEL_NOT_IN_SCOPE',
          });
          continue;
        }
      }

      // Check Customer Member Tier Scope
      if (promo.isCustomerTierExclusive) {
        const allowedTiers = (promo.allowedCustomerTierIds as string[]) || [];
        if (!context.memberLevelId || !allowedTiers.includes(context.memberLevelId)) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: 'MEMBER_TIER_NOT_ELIGIBLE',
          });
          continue;
        }
      }

      // If promo is not exclusive to specific sales channels, apply general Delivery & Restaurant Order Type rules
      if (!promo.isChannelExclusive) {
        // Check Delivery Eligibility for general promotions
        const isDeliveryOrder = Boolean(context.isDelivery || context.diningType === 'DELIVERY');
        if (isDeliveryOrder) {
          if (!promo.applicableForDelivery && !promo.isDeliveryOnly) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'DELIVERY_NOT_ELIGIBLE',
            });
            continue;
          }

          const deliveryChannelIds = (promo.deliveryChannelIds as string[]) || [];
          if (deliveryChannelIds.length > 0 && context.salesChannelId) {
            if (!deliveryChannelIds.includes(context.salesChannelId)) {
              disqualifiedPromotions.push({
                promotionId: promo.id,
                promotionCode: promo.code,
                promotionName: promo.name,
                rejectionReason: 'DELIVERY_CHANNEL_NOT_IN_SCOPE',
              });
              continue;
            }
          }
        }

        // Check Restaurant Order Type Scope (DINE_IN vs TAKE_AWAY)
        if (context.diningType) {
          const restoScope = promo.restaurantOrderType || 'ALL';
          if (context.diningType === 'DINE_IN') {
            if (restoScope === 'TAKE_AWAY') {
              disqualifiedPromotions.push({
                promotionId: promo.id,
                promotionCode: promo.code,
                promotionName: promo.name,
                rejectionReason: 'RESTAURANT_DINE_IN_NOT_ELIGIBLE',
              });
              continue;
            }
          } else if (context.diningType === 'TAKE_AWAY') {
            if (restoScope === 'DINE_IN') {
              disqualifiedPromotions.push({
                promotionId: promo.id,
                promotionCode: promo.code,
                promotionName: promo.name,
                rejectionReason: 'RESTAURANT_TAKE_AWAY_NOT_ELIGIBLE',
              });
              continue;
            }
          } else if (context.diningType === 'DELIVERY') {
            if (restoScope === 'DINE_IN' || restoScope === 'TAKE_AWAY') {
              disqualifiedPromotions.push({
                promotionId: promo.id,
                promotionCode: promo.code,
                promotionName: promo.name,
                rejectionReason: 'RESTAURANT_ORDER_TYPE_MISMATCH',
              });
              continue;
            }
          }
        }
      }

      const isUniqueSerials = Boolean(promo.isVoucher && promo.voucherMode === 'UNIQUE_SERIALS');

      // For UNIQUE_SERIALS, redemptions are strictly gated by individual single-use serials (status: AVAILABLE)
      // and periodic reset quotas (daily, weekly, monthly, yearly) are bypassed to prevent rejecting valid physical/digital vouchers.
      if (!isUniqueSerials) {
        // Check Global Usage Limit (0 or null = Unlimited)
        if (promo.usageLimitGlobal && Number(promo.usageLimitGlobal) > 0 && promo.currentUsageCount >= promo.usageLimitGlobal) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: 'GLOBAL_USAGE_LIMIT_EXCEEDED',
          });
          continue;
        }

        // Check Daily Usage Limit (Max redemptions per day, 0 or null = Unlimited)
        if (promo.usageLimitPerDay && Number(promo.usageLimitPerDay) > 0) {
          const startOfDay = new Date();
          startOfDay.setHours(0, 0, 0, 0);
          const dailyUsage = await this.prisma.promotionUsage.count({
            where: {
              organizationId,
              promotionId: promo.id,
              usedAt: { gte: startOfDay },
            },
          });
          if (dailyUsage >= promo.usageLimitPerDay) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'DAILY_USAGE_LIMIT_EXCEEDED',
            });
            continue;
          }
        }

        // Check Weekly Usage Limit (Max redemptions per week, 0 or null = Unlimited)
        if (promo.usageLimitPerWeek && Number(promo.usageLimitPerWeek) > 0) {
          const startOfWeek = new Date();
          const day = startOfWeek.getDay();
          const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1);
          startOfWeek.setDate(diff);
          startOfWeek.setHours(0, 0, 0, 0);
          const weeklyUsage = await this.prisma.promotionUsage.count({
            where: {
              organizationId,
              promotionId: promo.id,
              usedAt: { gte: startOfWeek },
            },
          });
          if (weeklyUsage >= promo.usageLimitPerWeek) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'WEEKLY_USAGE_LIMIT_EXCEEDED',
            });
            continue;
          }
        }

        // Check Monthly Usage Limit (Max redemptions per month, 0 or null = Unlimited)
        if (promo.usageLimitPerMonth && Number(promo.usageLimitPerMonth) > 0) {
          const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          const monthlyUsage = await this.prisma.promotionUsage.count({
            where: {
              organizationId,
              promotionId: promo.id,
              usedAt: { gte: startOfMonth },
            },
          });
          if (monthlyUsage >= promo.usageLimitPerMonth) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'MONTHLY_USAGE_LIMIT_EXCEEDED',
            });
            continue;
          }
        }

        // Check Yearly Usage Limit (Max redemptions per year, 0 or null = Unlimited)
        if (promo.usageLimitPerYear && Number(promo.usageLimitPerYear) > 0) {
          const startOfYear = new Date(now.getFullYear(), 0, 1);
          const yearlyUsage = await this.prisma.promotionUsage.count({
            where: {
              organizationId,
              promotionId: promo.id,
              usedAt: { gte: startOfYear },
            },
          });
          if (yearlyUsage >= promo.usageLimitPerYear) {
            disqualifiedPromotions.push({
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              rejectionReason: 'YEARLY_USAGE_LIMIT_EXCEEDED',
            });
            continue;
          }
        }
      }

      // Check Per-Customer Usage Limit (0 or null = Unlimited)
      if (promo.usageLimitPerCustomer && Number(promo.usageLimitPerCustomer) > 0 && context.customerId) {
        const customerUsageCount = await this.prisma.promotionUsage.count({
          where: {
            organizationId,
            promotionId: promo.id,
            customerId: context.customerId,
          },
        });
        if (customerUsageCount >= promo.usageLimitPerCustomer) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: 'CUSTOMER_USAGE_LIMIT_EXCEEDED',
          });
          continue;
        }
      }

      // Check Per-Customer Daily Usage Limit (0 or null = Unlimited, bypassed for unique serials)
      if (!isUniqueSerials && promo.usageLimitPerCustomerPerDay && Number(promo.usageLimitPerCustomerPerDay) > 0 && context.customerId) {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const custDailyUsage = await this.prisma.promotionUsage.count({
          where: {
            organizationId,
            promotionId: promo.id,
            customerId: context.customerId,
            usedAt: { gte: startOfDay },
          },
        });
        if (custDailyUsage >= promo.usageLimitPerCustomerPerDay) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: 'CUSTOMER_DAILY_USAGE_LIMIT_EXCEEDED',
          });
          continue;
        }
      }

      // Check Minimum Total Spend
      if (promo.minSpendAmount && context.subtotal < promo.minSpendAmount) {
        disqualifiedPromotions.push({
          promotionId: promo.id,
          promotionCode: promo.code,
          promotionName: promo.name,
          rejectionReason: `MIN_SPEND_NOT_MET (Requires min Rp ${promo.minSpendAmount}, subtotal is Rp ${context.subtotal})`,
        });
        continue;
      }

      // Check Minimum Total Quantity
      if (promo.minQuantity && context.totalQuantity < promo.minQuantity) {
        disqualifiedPromotions.push({
          promotionId: promo.id,
          promotionCode: promo.code,
          promotionName: promo.name,
          rejectionReason: `MIN_QUANTITY_NOT_MET (Requires min ${promo.minQuantity} items)`,
        });
        continue;
      }

      // Evaluate Domain Condition Tree if configured
      if (promo.domainConditions) {
        const domainResult = await this.domainEvaluator.evaluateDomain(promo.domainConditions as any, context);
        if (!domainResult.isMatch) {
          disqualifiedPromotions.push({
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            rejectionReason: domainResult.failureReason || 'DOMAIN_CONDITIONS_NOT_MET',
          });
          continue;
        }
      }

      // Calculate Theoretical Discount for this Promo
      const calcResult = await this.calculatePromoBenefit(organizationId, promo, context);
      if (calcResult.totalBenefit <= 0) {
        disqualifiedPromotions.push({
          promotionId: promo.id,
          promotionCode: promo.code,
          promotionName: promo.name,
          rejectionReason: 'NO_QUALIFIED_ITEMS_FOR_DISCOUNT',
        });
        continue;
      }

      eligiblePromotions.push({
        promo,
        calculatedDiscount: calcResult.totalBenefit,
        headerDiscount: calcResult.headerDiscount,
        lineDiscounts: calcResult.lineDiscounts,
      });
    }

    // Prepare candidate eligible list for API response
    const eligiblePromotionsResponse = eligiblePromotions.map((e) => ({
      id: e.promo.id,
      code: e.promo.code,
      name: e.promo.name,
      discountAmount: e.calculatedDiscount,
      type: e.promo.type,
      isVoucher: e.promo.isVoucher,
      voucherCode: e.promo.voucherCode,
    }));

    const subtotalGross = context.subtotal;

    // 3. Apply Stacking Logic & Priority Engine
    // Check if any eligible promotion has `ignoreOtherPromo: true`
    const exclusiveOverride = eligiblePromotions.find((e) => e.promo.ignoreOtherPromo);
    if (exclusiveOverride) {
      for (const other of eligiblePromotions) {
        if (other.promo.id !== exclusiveOverride.promo.id) {
          disqualifiedPromotions.push({
            promotionId: other.promo.id,
            promotionCode: other.promo.code,
            promotionName: other.promo.name,
            rejectionReason: `OVERRIDDEN_BY_EXCLUSIVE_PROMO (${exclusiveOverride.promo.code})`,
          });
        }
      }
      const headerDisc = exclusiveOverride.headerDiscount;
      const lineDiscTotal = exclusiveOverride.lineDiscounts.reduce((s, l) => s + l.discountAmount, 0);
      const totalDisc = Math.min(subtotalGross, headerDisc + lineDiscTotal);

      return {
        subtotalGross,
        totalLineDiscount: lineDiscTotal,
        totalHeaderDiscount: headerDisc,
        totalDiscount: totalDisc,
        finalTotal: Math.max(0, subtotalGross - totalDisc),
        headerDiscounts: headerDisc > 0
          ? [
              {
                promotionId: exclusiveOverride.promo.id,
                promotionCode: exclusiveOverride.promo.code,
                promotionName: exclusiveOverride.promo.name,
                discountAmount: headerDisc,
              },
            ]
          : [],
        lineDiscounts: exclusiveOverride.lineDiscounts,
        appliedPromotions: [
          {
            id: exclusiveOverride.promo.id,
            code: exclusiveOverride.promo.code,
            name: exclusiveOverride.promo.name,
            discountAmount: totalDisc,
            type: exclusiveOverride.promo.type,
            isVoucher: exclusiveOverride.promo.isVoucher,
            voucherCode: exclusiveOverride.promo.voucherCode,
          },
        ],
        eligiblePromotions: eligiblePromotionsResponse,
        disqualifiedPromotions,
      };
    }

    // Step A: Line-Item Level Best Benefit Resolution (Anti Double-Dipping per Line Item)
    // 1 Item Line only receives 1 Best Promotion (highest discount value)
    const finalLineDiscounts: AppliedPromotionLine[] = [];
    const promoLineContribution: Record<string, number> = {};

    for (const line of context.lines) {
      const lineSubtotal = line.subtotal;

      // Collect all eligible promotions that provide a discount for this line item
      const lineCandidates: Array<{
        promo: any;
        lineDiscount: AppliedPromotionLine;
      }> = [];

      for (const item of eligiblePromotions) {
        const matchingDisc = item.lineDiscounts.find(
          (ld) => (ld.lineId && ld.lineId === line.lineId) || ld.productId === line.productId,
        );
        if (matchingDisc && matchingDisc.discountAmount > 0) {
          lineCandidates.push({
            promo: item.promo,
            lineDiscount: matchingDisc,
          });
        }
      }

      if (lineCandidates.length === 1 && lineCandidates[0]) {
        const winner = lineCandidates[0];
        const cappedDiscount = Math.min(lineSubtotal, winner.lineDiscount.discountAmount);
        finalLineDiscounts.push({
          ...winner.lineDiscount,
          discountAmount: Math.round(cappedDiscount * 100) / 100,
        });
        promoLineContribution[winner.promo.id] = (promoLineContribution[winner.promo.id] || 0) + cappedDiscount;
      } else if (lineCandidates.length > 1 && lineCandidates[0]) {
        // Sort candidates: forced promotions first, then by discount amount descending (Highest benefit wins)
        lineCandidates.sort((a, b) => {
          const aForced = context.forcedPromotionIds?.includes(a.promo.id) ? 1 : 0;
          const bForced = context.forcedPromotionIds?.includes(b.promo.id) ? 1 : 0;
          if (aForced !== bForced) return bForced - aForced;
          return b.lineDiscount.discountAmount - a.lineDiscount.discountAmount;
        });
        const winner = lineCandidates[0];
        if (winner) {
          const cappedDiscount = Math.min(lineSubtotal, winner.lineDiscount.discountAmount);

          finalLineDiscounts.push({
            ...winner.lineDiscount,
            discountAmount: Math.round(cappedDiscount * 100) / 100,
          });
          promoLineContribution[winner.promo.id] = (promoLineContribution[winner.promo.id] || 0) + cappedDiscount;

          // Disqualify losing promotions for this specific line item
          for (let i = 1; i < lineCandidates.length; i++) {
            const loser = lineCandidates[i];
            if (loser) {
              disqualifiedPromotions.push({
                promotionId: loser.promo.id,
                promotionCode: loser.promo.code,
                promotionName: loser.promo.name,
                rejectionReason: `LOWER_BENEFIT_ON_PRODUCT (${winner.promo.code} memberikan potongan lebih besar Rp ${cappedDiscount.toLocaleString('id-ID')} vs Rp ${loser.lineDiscount.discountAmount.toLocaleString('id-ID')})`,
              });
            }
          }
        }
      }
    }

    const totalLineDiscount = finalLineDiscounts.reduce((sum, ld) => sum + ld.discountAmount, 0);

    // Step B: Order-Header / Voucher Resolution (Stackable across transaction)
    const headerCandidates = eligiblePromotions.filter((item) => item.headerDiscount > 0);
    const finalHeaderDiscounts: AppliedPromotionHeader[] = [];
    const promoHeaderContribution: Record<string, number> = {};

    if (headerCandidates.length > 0) {
      // Check if any exclusive header promo exists
      const exclusiveHeader = headerCandidates.find((h) => h.promo.stackingMode === StackingMode.EXCLUSIVE);
      if (exclusiveHeader) {
        const remainingSubtotal = Math.max(0, subtotalGross - totalLineDiscount);
        const cappedHeaderDisc = Math.min(remainingSubtotal, exclusiveHeader.headerDiscount);
        if (cappedHeaderDisc > 0) {
          finalHeaderDiscounts.push({
            promotionId: exclusiveHeader.promo.id,
            promotionCode: exclusiveHeader.promo.code,
            promotionName: exclusiveHeader.promo.name,
            discountAmount: Math.round(cappedHeaderDisc * 100) / 100,
          });
          promoHeaderContribution[exclusiveHeader.promo.id] = cappedHeaderDisc;
        }
      } else {
        // Stackable / Best Benefit Header Promos
        let remainingSubtotal = Math.max(0, subtotalGross - totalLineDiscount);

        // Sort header candidates by discount amount descending
        headerCandidates.sort((a, b) => b.headerDiscount - a.headerDiscount);

        for (const item of headerCandidates) {
          if (remainingSubtotal <= 0) break;
          const mode = item.promo.stackingMode as StackingMode;

          if (mode === StackingMode.BEST_BENEFIT && finalHeaderDiscounts.length > 0) {
            disqualifiedPromotions.push({
              promotionId: item.promo.id,
              promotionCode: item.promo.code,
              promotionName: item.promo.name,
              rejectionReason: 'BEST_BENEFIT_HEADER_LOWER_VALUE',
            });
            continue;
          }

          const cappedDisc = Math.min(remainingSubtotal, item.headerDiscount);
          if (cappedDisc > 0) {
            finalHeaderDiscounts.push({
              promotionId: item.promo.id,
              promotionCode: item.promo.code,
              promotionName: item.promo.name,
              discountAmount: Math.round(cappedDisc * 100) / 100,
            });
            promoHeaderContribution[item.promo.id] = cappedDisc;
            remainingSubtotal -= cappedDisc;

            if (mode === StackingMode.BEST_BENEFIT) {
              break; // Only apply single best header promo in BEST_BENEFIT mode
            }
          }
        }
      }
    }

    const totalHeaderDiscount = finalHeaderDiscounts.reduce((sum, hd) => sum + hd.discountAmount, 0);
    const grandTotalDiscount = Math.min(subtotalGross, totalLineDiscount + totalHeaderDiscount);
    const finalTotal = Math.max(0, subtotalGross - grandTotalDiscount);

    // Step C: Build distinct Applied Promotions summary list
    const appliedPromoMap = new Map<string, {
      id: string;
      code: string;
      name: string;
      discountAmount: number;
      type: string;
      isVoucher?: boolean;
      voucherCode?: string | null;
    }>();

    for (const item of eligiblePromotions) {
      const lineBenefit = promoLineContribution[item.promo.id] || 0;
      const headerBenefit = promoHeaderContribution[item.promo.id] || 0;
      const totalPromoBenefit = Math.round((lineBenefit + headerBenefit) * 100) / 100;

      if (totalPromoBenefit > 0) {
        appliedPromoMap.set(item.promo.id, {
          id: item.promo.id,
          code: item.promo.code,
          name: item.promo.name,
          discountAmount: totalPromoBenefit,
          type: item.promo.type,
          isVoucher: item.promo.isVoucher,
          voucherCode: item.promo.voucherCode,
        });
      } else {
        // Promo was theoretically eligible, but yielded 0 benefit due to losing all line competitions
        const alreadyDisqualified = disqualifiedPromotions.some((dq) => dq.promotionId === item.promo.id);
        if (!alreadyDisqualified) {
          disqualifiedPromotions.push({
            promotionId: item.promo.id,
            promotionCode: item.promo.code,
            promotionName: item.promo.name,
            rejectionReason: 'SUPERSEDED_BY_BETTER_PROMOTION_OFFERS',
          });
        }
      }
    }

    return {
      subtotalGross: Math.round(subtotalGross * 100) / 100,
      totalLineDiscount: Math.round(totalLineDiscount * 100) / 100,
      totalHeaderDiscount: Math.round(totalHeaderDiscount * 100) / 100,
      totalDiscount: Math.round(grandTotalDiscount * 100) / 100,
      finalTotal: Math.round(finalTotal * 100) / 100,
      headerDiscounts: finalHeaderDiscounts,
      lineDiscounts: finalLineDiscounts,
      appliedPromotions: Array.from(appliedPromoMap.values()),
      eligiblePromotions: eligiblePromotionsResponse,
      disqualifiedPromotions,
    };
  }

  /**
   * Helper to calculate the discount value for a specific promotion type and applyTarget.
   */
  private async calculatePromoBenefit(
    _organizationId: string,
    promo: any,
    context: EvaluationContext,
  ): Promise<{
    totalBenefit: number;
    headerDiscount: number;
    lineDiscounts: AppliedPromotionLine[];
  }> {
    const includedProductIds = (promo.includedProductIds as string[]) || [];
    const excludedProductIds = (promo.excludedProductIds as string[]) || [];
    const includedCategoryIds = (promo.includedCategoryIds as string[]) || [];
    const excludedCategoryIds = (promo.excludedCategoryIds as string[]) || [];

    // Expand included categories to include all recursive sub-categories (child categories)
    let allIncludedCategoryIds: string[] = [];
    if (includedCategoryIds.length > 0) {
      const set = new Set<string>();
      for (const catId of includedCategoryIds) {
        const descendantIds = await this.domainEvaluator.getCategoryAndDescendantIds(_organizationId, catId);
        descendantIds.forEach((id) => set.add(id));
      }
      allIncludedCategoryIds = Array.from(set);
    }

    // Expand excluded categories to include all recursive sub-categories
    let allExcludedCategoryIds: string[] = [];
    if (excludedCategoryIds.length > 0) {
      const set = new Set<string>();
      for (const catId of excludedCategoryIds) {
        const descendantIds = await this.domainEvaluator.getCategoryAndDescendantIds(_organizationId, catId);
        descendantIds.forEach((id) => set.add(id));
      }
      allExcludedCategoryIds = Array.from(set);
    }

    // Filter qualifying lines
    let qualifyingLines = context.lines.filter((line) => {
      // 1. Excluded products are never eligible
      if (excludedProductIds.includes(line.productId)) return false;
      // 2. Excluded categories (including sub-categories) are not eligible
      if (allExcludedCategoryIds.length > 0 && line.categoryId && allExcludedCategoryIds.includes(line.categoryId)) {
        return false;
      }
      // 3. If specific products are specified, item must be in includedProductIds
      if (includedProductIds.length > 0 && !includedProductIds.includes(line.productId)) {
        return false;
      }
      // 4. If specific categories are specified, item category must be in allIncludedCategoryIds
      if (allIncludedCategoryIds.length > 0 && (!line.categoryId || !allIncludedCategoryIds.includes(line.categoryId))) {
        return false;
      }
      return true;
    });

    let totalBenefit = 0;
    let headerDiscount = 0;
    const lineDiscounts: AppliedPromotionLine[] = [];

    const promoType = promo.type as PromotionType;
    const applyTarget = promo.applyTarget as ApplyTarget;

    const qualifyingSubtotal = qualifyingLines.reduce((sum, l) => sum + l.subtotal, 0);

    if (promoType === PromotionType.PERCENTAGE) {
      const pct = (promo.discountValue || 0) / 100;

      if (applyTarget === ApplyTarget.ORDER_HEADER) {
        // If specific categories/products are defined, apply header % only on qualifying subtotal
        const baseAmount = (allIncludedCategoryIds.length > 0 || includedProductIds.length > 0 || excludedProductIds.length > 0)
          ? qualifyingSubtotal
          : context.subtotal;

        let disc = baseAmount * pct;
        if (promo.maxDiscountAmount && disc > promo.maxDiscountAmount) {
          disc = promo.maxDiscountAmount;
        }
        headerDiscount = Math.round(disc * 100) / 100;
        totalBenefit = headerDiscount;
      } else {
        // Line-item percentage discount
        for (const line of qualifyingLines) {
          let lineDisc = line.subtotal * pct;
          if (promo.maxDiscountAmount && lineDisc > promo.maxDiscountAmount) {
            lineDisc = promo.maxDiscountAmount;
          }
          lineDisc = Math.round(lineDisc * 100) / 100;
          lineDiscounts.push({
            lineId: line.lineId,
            productId: line.productId,
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            discountAmount: lineDisc,
          });
          totalBenefit += lineDisc;
        }
      }
    } else if (promoType === PromotionType.FIXED_AMOUNT) {
      const isMultiple = promo.isMultiple !== false;
      if (applyTarget === ApplyTarget.ORDER_HEADER) {
        const disc = Math.min(context.subtotal, promo.discountValue || 0);
        headerDiscount = disc;
        totalBenefit = disc;
      } else {
        // Fixed amount per qualifying line
        for (const line of qualifyingLines) {
          const baseDisc = promo.discountValue || 0;
          const targetDisc = isMultiple ? baseDisc * line.quantity : baseDisc;
          let lineDisc = Math.min(line.subtotal, targetDisc);
          if (promo.maxDiscountAmount && lineDisc > promo.maxDiscountAmount) {
            lineDisc = promo.maxDiscountAmount;
          }
          lineDisc = Math.round(lineDisc * 100) / 100;
          lineDiscounts.push({
            lineId: line.lineId,
            productId: line.productId,
            promotionId: promo.id,
            promotionCode: promo.code,
            promotionName: promo.name,
            discountAmount: lineDisc,
          });
          totalBenefit += lineDisc;
        }
      }
    } else if (promoType === PromotionType.BUY_X_GET_Y) {
      // Buy X (buyQty), Get Y (getQty) at getDiscountPercent% discount (100% = Free)
      const isMultiple = promo.isMultiple !== false;
      const buyQty = promo.buyQty || 1;
      const getQty = promo.getQty || 1;
      const discountPct = (promo.getDiscountPercent !== undefined && promo.getDiscountPercent !== null ? promo.getDiscountPercent : 100) / 100;

      if (promo.rewardType === 'SPECIFIC_PRODUCT' || (promo.rewardProductId && promo.rewardProductId.trim().length > 0)) {
        // Mode B: Buy X items from qualifying lines (trigger), Get Y items of a specific rewardProductId
        const totalTriggerUnits = qualifyingLines.reduce((sum, l) => sum + l.quantity, 0);
        if (totalTriggerUnits >= buyQty) {
          const maxSets = Math.floor(totalTriggerUnits / buyQty);
          const rewardSets = isMultiple ? maxSets : Math.min(1, maxSets);
          let remainingRewardUnits = rewardSets * getQty;

          // Find reward product in cart context lines
          const rewardLines = context.lines.filter((l) => l.productId === promo.rewardProductId);
          for (const line of rewardLines) {
            if (remainingRewardUnits <= 0) break;
            const discountedUnitsOnLine = Math.min(line.quantity, remainingRewardUnits);
            const lineDisc = discountedUnitsOnLine * line.unitPrice * discountPct;
            remainingRewardUnits -= discountedUnitsOnLine;

            lineDiscounts.push({
              lineId: line.lineId,
              productId: line.productId,
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              discountAmount: Math.round(lineDisc * 100) / 100,
            });
            totalBenefit += lineDisc;
          }
        }
      } else {
        // Mode A: SAME_OR_CATEGORY (Default)
        // Group size = buyQty + getQty
        const groupSize = buyQty + getQty;
        const totalQualifyingUnits = qualifyingLines.reduce((sum, l) => sum + l.quantity, 0);
        if (totalQualifyingUnits >= groupSize) {
          const maxSets = Math.floor(totalQualifyingUnits / groupSize);
          const rewardSets = isMultiple ? maxSets : Math.min(1, maxSets);
          let remainingRewardUnits = rewardSets * getQty;

          // Sort lines by unitPrice ascending (reward lowest price first)
          const sortedLines = [...qualifyingLines].sort((a, b) => a.unitPrice - b.unitPrice);
          for (const line of sortedLines) {
            if (remainingRewardUnits <= 0) break;
            const discountedUnitsOnLine = Math.min(line.quantity, remainingRewardUnits);
            const lineDisc = discountedUnitsOnLine * line.unitPrice * discountPct;
            remainingRewardUnits -= discountedUnitsOnLine;

            lineDiscounts.push({
              lineId: line.lineId,
              productId: line.productId,
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              discountAmount: Math.round(lineDisc * 100) / 100,
            });
            totalBenefit += lineDisc;
          }
        }
      }
    } else if (promoType === PromotionType.TIERED_DISCOUNT) {
      // Tiered discount based on quantity threshold
      const tiers = (promo.tiers || []) as any[];
      if (tiers.length > 0) {
        // Sort tiers descending to match highest qualifying threshold
        const sortedTiers = [...tiers].sort((a, b) => b.minThreshold - a.minThreshold);

        for (const line of qualifyingLines) {
          const matchedTier = sortedTiers.find((t) => line.quantity >= t.minThreshold);
          if (matchedTier) {
            const tierPct = matchedTier.discountValue / 100;
            const lineDisc = Math.round(line.subtotal * tierPct * 100) / 100;
            lineDiscounts.push({
              lineId: line.lineId,
              productId: line.productId,
              promotionId: promo.id,
              promotionCode: promo.code,
              promotionName: promo.name,
              discountAmount: lineDisc,
            });
            totalBenefit += lineDisc;
          }
        }
      }
    } else if (promoType === PromotionType.BUNDLE_PRICE) {
      // Bundle price for qualifying lines
      const qualifyingSubtotal = qualifyingLines.reduce((sum, l) => sum + l.subtotal, 0);
      if (qualifyingSubtotal > (promo.discountValue || 0) && (promo.discountValue || 0) > 0) {
        const bundleDisc = qualifyingSubtotal - (promo.discountValue || 0);
        headerDiscount = Math.round(bundleDisc * 100) / 100;
        totalBenefit = headerDiscount;
      }
    }

    return {
      totalBenefit: Math.round(totalBenefit * 100) / 100,
      headerDiscount: Math.round(headerDiscount * 100) / 100,
      lineDiscounts,
    };
  }

  /**
   * Simulates promotion calculations on an arbitrary cart payload without modifying DB.
   */
  /**
   * Simulasi promo memakai konteks yang sama dengan keranjang POS (PosCartService.formatCartResponse):
   * level member dari pelanggan, tipe pesanan hanya untuk outlet RESTAURANT, deteksi delivery dari
   * channel, serta pengecualian/pemaksaan promo oleh kasir. Juga mengembalikan daftar promo kandidat
   * yang sama dengan modal "Promo / Diskon" di POS.
   */
  async simulate(organizationId: string, dto: SimulatePromotionDto) {
    const outlet = await this.prisma.outlet.findFirst({
      where: { id: dto.outletId, organizationId },
      select: { id: true, name: true, outletType: true },
    });
    if (!outlet) {
      throw new NotFoundException('Outlet tidak ditemukan');
    }
    const lines = dto.lines || [];
    if (lines.length === 0) {
      throw new BadRequestException('Tambahkan minimal 1 item ke keranjang simulasi.');
    }

    const [customer, salesChannel, products] = await Promise.all([
      dto.customerId
        ? this.prisma.customer.findFirst({
            where: { id: dto.customerId, organizationId },
            select: { id: true, memberLevelId: true },
          })
        : Promise.resolve(null),
      dto.salesChannelId
        ? this.prisma.salesChannel.findFirst({
            where: { id: dto.salesChannelId, organizationId },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve(null),
      this.prisma.product.findMany({
        where: { organizationId, id: { in: lines.map((l) => l.productId) } },
        select: { id: true, name: true, categoryId: true },
      }),
    ]);
    if (dto.customerId && !customer) {
      throw new NotFoundException('Pelanggan tidak ditemukan');
    }
    const productMap = new Map(products.map((p) => [p.id, p]));

    const linesWithSubtotal = lines.map((l, idx) => {
      const product = productMap.get(l.productId);
      if (!product) {
        throw new BadRequestException(`Produk pada baris ${idx + 1} tidak ditemukan`);
      }
      return {
        lineId: l.lineId || `sim-line-${idx + 1}`,
        productId: l.productId,
        productName: l.productName || product.name,
        categoryId: l.categoryId || product.categoryId || undefined,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        subtotal: l.quantity * l.unitPrice,
      };
    });

    const subtotal = linesWithSubtotal.reduce((sum, l) => sum + l.subtotal, 0);
    const totalQuantity = linesWithSubtotal.reduce((sum, l) => sum + l.quantity, 0);

    const isRestaurant = outlet.outletType === 'RESTAURANT';
    const diningType = isRestaurant ? dto.diningType || 'DINE_IN' : undefined;
    const isDelivery =
      diningType === 'DELIVERY' ||
      Boolean(salesChannel?.name?.toLowerCase().includes('delivery') || salesChannel?.code?.toLowerCase().includes('delivery'));
    // Sama seperti POS: pelanggan terdaftar memakai level membernya sendiri; level manual hanya untuk walk-in.
    const memberLevelId = customer ? customer.memberLevelId ?? undefined : dto.memberLevelId || undefined;

    const context: EvaluationContext = {
      organizationId,
      outletId: outlet.id,
      salesChannelId: salesChannel?.id,
      customerId: customer?.id,
      memberLevelId,
      voucherCode: dto.voucherCode?.trim() ? dto.voucherCode.trim().toUpperCase() : undefined,
      diningType,
      isDelivery,
      subtotal,
      totalQuantity,
      excludedPromotionIds: dto.excludedPromotionIds || [],
      forcedPromotionIds: dto.forcedPromotionIds || [],
      lines: linesWithSubtotal,
    };

    const [evaluation, availablePromotions] = await Promise.all([
      this.evaluatePromotions(organizationId, context),
      this.getAvailablePromotionsForCartContext(organizationId, context),
    ]);

    return {
      ...evaluation,
      availablePromotions,
      context: {
        outletType: outlet.outletType,
        diningType: diningType ?? null,
        isDelivery,
        memberLevelId: memberLevelId ?? null,
        voucherCode: context.voucherCode ?? null,
      },
    };
  }

  /**
   * Retrieves and classifies all promotions that qualify for a given cart context.
   * Only returns promotions that meet all requirements and produce > 0 theoretical discount.
   * Promos are marked as APPLIED, OVERRIDDEN, EXCLUDED, or AVAILABLE.
   */
  async getAvailablePromotionsForCartContext(
    organizationId: string,
    context: EvaluationContext,
  ) {
    const now = new Date();

    // 1. Fetch active candidate promotions
    const candidatePromotions = await this.prisma.promotion.findMany({
      where: {
        organizationId,
        status: PromotionStatus.ACTIVE as any,
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gte: now } }],
      },
      include: {
        channelScopes: true,
        outletScopes: true,
        tiers: { orderBy: { tierNumber: 'asc' } },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });

    // 2. Evaluate current cart state to determine what is currently applied
    const evaluationResult = await this.evaluatePromotions(organizationId, context);
    const appliedPromoIds = new Set(evaluationResult.appliedPromotions.map((p) => p.id));

    let matchedUniqueVoucher: any = null;
    if (context.voucherCode && context.voucherCode.trim()) {
      matchedUniqueVoucher = await this.prisma.promotionVoucherCode.findFirst({
        where: {
          organizationId,
          code: context.voucherCode.trim().toUpperCase(),
        },
      });
    }
    const excludedIds = new Set(context.excludedPromotionIds || []);
    const forcedIds = new Set(context.forcedPromotionIds || []);

    const availablePromotions: any[] = [];

    for (const promo of candidatePromotions) {
      // General constraint checks
      // 1. Outlet Scope
      if (promo.isOutletExclusive && context.outletId) {
        const allowedOutlets = promo.outletScopes.map((o) => o.outletId);
        if (!allowedOutlets.includes(context.outletId)) continue;
      }

      // 2. Channel Scope
      if (promo.isChannelExclusive && context.salesChannelId) {
        const allowedChannels = promo.channelScopes.map((c) => c.salesChannelId);
        if (!allowedChannels.includes(context.salesChannelId)) continue;
      }

      // 3. Customer Tier Scope
      if (promo.isCustomerTierExclusive) {
        const allowedTiers = (promo.allowedCustomerTierIds as string[]) || [];
        if (!context.memberLevelId || !allowedTiers.includes(context.memberLevelId)) continue;
      }

      // 4. Global Usage Limit
      if (promo.usageLimitGlobal && Number(promo.usageLimitGlobal) > 0 && promo.currentUsageCount >= promo.usageLimitGlobal) {
        continue;
      }

      // 5. Min Spend Amount
      if (promo.minSpendAmount && context.subtotal < promo.minSpendAmount) {
        continue;
      }

      // 6. Min Quantity
      if (promo.minQuantity && context.totalQuantity < promo.minQuantity) {
        continue;
      }

      // 7. Domain Conditions
      if (promo.domainConditions) {
        const domainResult = await this.domainEvaluator.evaluateDomain(promo.domainConditions as any, context);
        if (!domainResult.isMatch) continue;
      }

      // 8. Calculate Theoretical Benefit
      // For vouchers: they require a matching voucherCode in context to compute actual benefit.
      // However we always want to SHOW vouchers in the modal so the cashier can select & apply them.
      // We compute either the real benefit (if code matches) or a theoretical estimate (if not yet entered).
      let calcResult: { totalBenefit: number; headerDiscount: number; lineDiscounts: any[] };
      const isVoucherPromo = promo.isVoucher;
      const voucherAlreadyApplied = isVoucherPromo && context.voucherCode && (
        (promo.voucherMode === 'UNIQUE_SERIALS' && matchedUniqueVoucher && matchedUniqueVoucher.promotionId === promo.id) ||
        (promo.voucherMode !== 'UNIQUE_SERIALS' && context.voucherCode.trim().toUpperCase() === (promo.voucherCode || '').trim().toUpperCase())
      );

      if (isVoucherPromo && !voucherAlreadyApplied) {
        // Voucher not yet entered — compute theoretical benefit with a fake matching context
        const theoreticalContext = { ...context, voucherCode: promo.voucherCode || '' };
        calcResult = await this.calculatePromoBenefit(organizationId, promo, theoreticalContext);
        if (calcResult.totalBenefit <= 0) {
          // Even theoretically no benefit (e.g. items don't qualify) — skip
          continue;
        }
      } else {
        calcResult = await this.calculatePromoBenefit(organizationId, promo, context);
        if (calcResult.totalBenefit <= 0) {
          // No qualifying products in the cart or 0 discount -> NOT ELIGIBLE -> DO NOT SHOW
          continue;
        }
      }

      // 9. Classify Promotion Status
      const isApplied = appliedPromoIds.has(promo.id);
      const isExcluded = excludedIds.has(promo.id);
      const isForced = forcedIds.has(promo.id);

      let isOverridden = false;
      let overriddenBy: { promotionId: string; promotionName: string; promotionCode: string; productName?: string } | null = null;

      if (!isApplied && !isExcluded && !promo.isVoucher) {
        // Check if overridden by a winning promotion on the line items it qualifies for
        for (const lineDisc of calcResult.lineDiscounts) {
          const appliedOnLine = evaluationResult.lineDiscounts.find(
            (ld) => (ld.lineId && ld.lineId === lineDisc.lineId) || ld.productId === lineDisc.productId,
          );
          if (appliedOnLine && appliedOnLine.promotionId !== promo.id) {
            isOverridden = true;
            const targetLine = context.lines.find(
              (l) => (lineDisc.lineId && l.lineId === lineDisc.lineId) || l.productId === lineDisc.productId,
            );
            overriddenBy = {
              promotionId: appliedOnLine.promotionId,
              promotionName: appliedOnLine.promotionName,
              promotionCode: appliedOnLine.promotionCode,
              productName: (targetLine as any)?.productName || undefined,
            };
            break;
          }
        }
      }

      let status = 'AVAILABLE';
      if (isApplied) {
        status = 'APPLIED';
      } else if (isExcluded) {
        status = 'EXCLUDED';
      } else if (isOverridden) {
        status = 'OVERRIDDEN';
      }

      availablePromotions.push({
        id: promo.id,
        code: promo.code,
        name: promo.name,
        description: promo.description,
        type: promo.type,
        isVoucher: promo.isVoucher,
        voucherCode: promo.voucherCode,
        stackingMode: promo.stackingMode,
        discountValue: promo.discountValue,
        minSpendAmount: promo.minSpendAmount,
        calculatedDiscount: calcResult.totalBenefit,
        headerDiscount: calcResult.headerDiscount,
        lineDiscounts: calcResult.lineDiscounts,
        status,
        isApplied,
        isAutoApplied: isApplied && !promo.isVoucher,
        isOverridden,
        isExcluded,
        isForced,
        overriddenBy,
      });
    }

    return availablePromotions;
  }
}

