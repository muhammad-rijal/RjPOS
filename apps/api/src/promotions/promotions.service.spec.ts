import { Test, TestingModule } from '@nestjs/testing';
import { PromotionsService } from './promotions.service';
import { DomainEvaluatorService } from './domain-evaluator.service';
import { PrismaService } from '../database/prisma.service';
import { PromotionType, StackingMode, ApplyTarget } from './promotions.dto';

describe('PromotionsService', () => {
  let service: PromotionsService;
  let domainEvaluator: DomainEvaluatorService;

  const mockPrismaService = {
    promotion: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    promotionUsage: {
      count: jest.fn().mockResolvedValue(0),
    },
  };

  const mockDomainEvaluator = {
    getCategoryAndDescendantIds: jest.fn().mockImplementation((orgId, catId) => Promise.resolve([catId])),
    evaluateDomain: jest.fn().mockResolvedValue({ isMatch: true }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PromotionsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: DomainEvaluatorService, useValue: mockDomainEvaluator },
      ],
    }).compile();

    service = module.get<PromotionsService>(PromotionsService);
    domainEvaluator = module.get<DomainEvaluatorService>(DomainEvaluatorService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('calculatePromoBenefit - BUY_X_GET_Y Mode B (Specific Free Gift SKU)', () => {
    it('should grant free gift product when trigger item quantity is satisfied', async () => {
      const promo = {
        id: 'promo-b1g1-gift',
        code: 'PROMO-B1G1-GIFT',
        name: 'Beli 1 Skintific Gel Gratis 1 Beauty Sponge',
        type: PromotionType.BUY_X_GET_Y,
        rewardType: 'SPECIFIC_PRODUCT',
        rewardProductId: 'prod-sponge-01',
        buyQty: 1,
        getQty: 1,
        getDiscountPercent: 100,
        includedProductIds: ['prod-skintific-gel'],
        excludedProductIds: [],
        includedCategoryIds: [],
        excludedCategoryIds: [],
        stackingMode: StackingMode.STACKABLE,
        applyTarget: ApplyTarget.LINE_ITEM,
      };

      mockPrismaService.promotion.findMany.mockResolvedValue([promo]);

      const result = await service.evaluatePromotions('org-1', {
        organizationId: 'org-1',
        subtotal: 164000,
        totalQuantity: 2,
        lines: [
          {
            lineId: 'line-1',
            productId: 'prod-skintific-gel',
            categoryId: 'cat-skincare',
            quantity: 1,
            unitPrice: 139000,
            subtotal: 139000,
          },
          {
            lineId: 'line-2',
            productId: 'prod-sponge-01',
            categoryId: 'cat-tools',
            quantity: 1,
            unitPrice: 25000,
            subtotal: 25000,
          },
        ],
      });

      expect(result.totalDiscount).toBe(25000);
      expect(result.appliedPromotions).toHaveLength(1);
      expect(result.appliedPromotions[0].code).toBe('PROMO-B1G1-GIFT');
      expect(result.lineDiscounts).toHaveLength(1);
      expect(result.lineDiscounts[0].productId).toBe('prod-sponge-01');
      expect(result.lineDiscounts[0].discountAmount).toBe(25000);
    });
  });

  describe('calculatePromoBenefit - BUY_X_GET_Y Mode A (Same / Category Pool)', () => {
    it('should discount cheapest item when buying 2 items in category and getting 1 free', async () => {
      const promo = {
        id: 'promo-b2g1-lip',
        code: 'PROMO-B2G1-LIP',
        name: 'Beli 2 Gratis 1 Lip Makeup',
        type: PromotionType.BUY_X_GET_Y,
        rewardType: 'SAME_OR_CATEGORY',
        buyQty: 2,
        getQty: 1,
        getDiscountPercent: 100,
        includedProductIds: [],
        excludedProductIds: [],
        includedCategoryIds: ['cat-lip'],
        excludedCategoryIds: [],
        stackingMode: StackingMode.STACKABLE,
        applyTarget: ApplyTarget.LINE_ITEM,
      };

      mockPrismaService.promotion.findMany.mockResolvedValue([promo]);

      const result = await service.evaluatePromotions('org-1', {
        organizationId: 'org-1',
        subtotal: 210000,
        totalQuantity: 3,
        lines: [
          {
            lineId: 'line-1',
            productId: 'prod-lip-expensive',
            categoryId: 'cat-lip',
            quantity: 2,
            unitPrice: 80000,
            subtotal: 160000,
          },
          {
            lineId: 'line-2',
            productId: 'prod-lip-cheap',
            categoryId: 'cat-lip',
            quantity: 1,
            unitPrice: 50000,
            subtotal: 50000,
          },
        ],
      });

      // Total items = 3, group size = 3, reward sets = 1. Cheapest item (50.000) is discounted 100%
      expect(result.totalDiscount).toBe(50000);
      expect(result.lineDiscounts[0].productId).toBe('prod-lip-cheap');
      expect(result.lineDiscounts[0].discountAmount).toBe(50000);
    });
  });

  describe('calculatePromoBenefit - TIERED_DISCOUNT (Wholesale Volume)', () => {
    it('should match tier based on line item quantity', async () => {
      const promo = {
        id: 'promo-tiered',
        code: 'PROMO-TIERED-QTY',
        name: 'Diskon Grosir Bertingkat',
        type: PromotionType.TIERED_DISCOUNT,
        includedProductIds: [],
        excludedProductIds: [],
        includedCategoryIds: [],
        excludedCategoryIds: [],
        stackingMode: StackingMode.STACKABLE,
        applyTarget: ApplyTarget.LINE_ITEM,
        tiers: [
          { tierNumber: 1, minThreshold: 3, discountValue: 5 },
          { tierNumber: 2, minThreshold: 6, discountValue: 10 },
          { tierNumber: 3, minThreshold: 12, discountValue: 15 },
        ],
      };

      mockPrismaService.promotion.findMany.mockResolvedValue([promo]);

      const result = await service.evaluatePromotions('org-1', {
        organizationId: 'org-1',
        subtotal: 600000,
        totalQuantity: 6,
        lines: [
          {
            lineId: 'line-1',
            productId: 'prod-moisturizer',
            categoryId: 'cat-skincare',
            quantity: 6,
            unitPrice: 100000,
            subtotal: 600000,
          },
        ],
      });

      // 6 units matches Tier 2 (10% discount): 600.000 * 10% = 60.000
      expect(result.totalDiscount).toBe(60000);
      expect(result.appliedPromotions).toHaveLength(1);
      expect(result.lineDiscounts[0].discountAmount).toBe(60000);
    });
  });

  describe('Stacking Engine - BEST_BENEFIT', () => {
    it('should automatically pick the promotion with the highest discount amount', async () => {
      const promoSmall = {
        id: 'promo-10pct',
        code: 'PROMO-10',
        name: 'Diskon 10%',
        type: PromotionType.PERCENTAGE,
        discountValue: 10,
        stackingMode: StackingMode.BEST_BENEFIT,
        applyTarget: ApplyTarget.ORDER_HEADER,
      };

      const promoLarge = {
        id: 'promo-20pct',
        code: 'PROMO-20',
        name: 'Diskon 20%',
        type: PromotionType.PERCENTAGE,
        discountValue: 20,
        stackingMode: StackingMode.BEST_BENEFIT,
        applyTarget: ApplyTarget.ORDER_HEADER,
      };

      mockPrismaService.promotion.findMany.mockResolvedValue([promoSmall, promoLarge]);

      const result = await service.evaluatePromotions('org-1', {
        organizationId: 'org-1',
        subtotal: 100000,
        totalQuantity: 1,
        lines: [
          {
            lineId: 'line-1',
            productId: 'prod-1',
            quantity: 1,
            unitPrice: 100000,
            subtotal: 100000,
          },
        ],
      });

      expect(result.totalDiscount).toBe(20000);
      expect(result.appliedPromotions).toHaveLength(1);
      expect(result.appliedPromotions[0].code).toBe('PROMO-20');
      expect(result.disqualifiedPromotions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            promotionCode: 'PROMO-10',
            rejectionReason: 'BEST_BENEFIT_LOWER_VALUE',
          }),
        ]),
      );
      // Both eligible promotions should be returned for cashier switcher
      expect(result.eligiblePromotions).toHaveLength(2);
    });
  });
});
