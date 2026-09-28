import { PromotionsService } from '../apps/api/src/promotions/promotions.service';
import { DomainEvaluatorService } from '../apps/api/src/promotions/domain-evaluator.service';
import { PromotionType, StackingMode, ApplyTarget } from '../apps/api/src/promotions/promotions.dto';

async function testPromotionRules() {
  console.log('🧪 Starting Promotion & Voucher Engine Verification...');

  const mockPrisma: any = {
    promotion: {
      findMany: async () => [],
    },
    promotionUsage: {
      count: async () => 0,
    },
    category: {
      findMany: async () => [{ id: 'cat-lip', parentId: null }],
    },
    customer: {
      findUnique: async () => null,
    },
  };

  const domainEvaluator = new DomainEvaluatorService(mockPrisma);
  const service = new PromotionsService(mockPrisma, domainEvaluator);

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string) {
    total++;
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${testName}`);
    }
  }

  // TEST 1: Buy X Get Y - Mode B (Specific Free Gift SKU)
  console.log('\n--- 1. Testing Buy X Get Y (Free Gift SKU Mode) ---');
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'promo-b1g1-gift',
      code: 'PROMO-B1G1-GIFT',
      name: 'Beli 1 Skintific Gel Gratis 1 Beauty Sponge',
      type: PromotionType.BUY_X_GET_Y,
      rewardType: 'SPECIFIC_PRODUCT',
      rewardProductId: 'prod-sponge-01',
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 35,
      stackingMode: StackingMode.STACKABLE,
      applyTarget: ApplyTarget.LINE_ITEM,
      buyQty: 1,
      getQty: 1,
      getDiscountPercent: 100,
      includedProductIds: ['prod-skintific-gel'],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
  ];

  const res1 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 164000,
    totalQuantity: 2,
    lines: [
      { lineId: 'l1', productId: 'prod-skintific-gel', categoryId: 'cat-skincare', quantity: 1, unitPrice: 139000, subtotal: 139000 },
      { lineId: 'l2', productId: 'prod-sponge-01', categoryId: 'cat-tools', quantity: 1, unitPrice: 25000, subtotal: 25000 },
    ],
  });

  assert(res1.totalDiscount === 25000, 'Total discount is Rp 25.000 (100% off Beauty Sponge)');
  assert(res1.appliedPromotions.length === 1 && res1.appliedPromotions[0].code === 'PROMO-B1G1-GIFT', 'Applied promo is PROMO-B1G1-GIFT');
  assert(res1.lineDiscounts[0]?.productId === 'prod-sponge-01', 'Line discount target is prod-sponge-01');
  assert(res1.eligiblePromotions.length === 1, 'Eligible promotions list contains PROMO-B1G1-GIFT for cashier switcher');

  // TEST 2: Buy X Get Y - Mode A (Same / Category Pool - Cheapest item discounted)
  console.log('\n--- 2. Testing Buy X Get Y (Same Category Mode) ---');
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'promo-b2g1-lip',
      code: 'PROMO-B2G1-LIP',
      name: 'Beli 2 Gratis 1 Lip Makeup',
      type: PromotionType.BUY_X_GET_Y,
      rewardType: 'SAME_OR_CATEGORY',
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 25,
      stackingMode: StackingMode.STACKABLE,
      applyTarget: ApplyTarget.LINE_ITEM,
      buyQty: 2,
      getQty: 1,
      getDiscountPercent: 100,
      includedProductIds: [],
      excludedProductIds: [],
      includedCategoryIds: ['cat-lip'],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
  ];

  const res2 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 210000,
    totalQuantity: 3,
    lines: [
      { lineId: 'l1', productId: 'prod-lip-a', categoryId: 'cat-lip', quantity: 2, unitPrice: 80000, subtotal: 160000 },
      { lineId: 'l2', productId: 'prod-lip-b', categoryId: 'cat-lip', quantity: 1, unitPrice: 50000, subtotal: 50000 },
    ],
  });

  assert(res2.totalDiscount === 50000, 'Cheapest item (Rp 50.000) discounted 100%');
  assert(res2.lineDiscounts[0]?.productId === 'prod-lip-b', 'Discount applied to lowest price product prod-lip-b');

  // TEST 3: Tiered Wholesale Volume Discount
  console.log('\n--- 3. Testing Tiered Wholesale Volume Discount ---');
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'promo-tiered',
      code: 'PROMO-TIERED',
      name: 'Diskon Grosir Bertingkat',
      type: PromotionType.TIERED_DISCOUNT,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 15,
      stackingMode: StackingMode.STACKABLE,
      applyTarget: ApplyTarget.LINE_ITEM,
      includedProductIds: [],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [
        { tierNumber: 1, minThreshold: 3, discountValue: 5 },
        { tierNumber: 2, minThreshold: 6, discountValue: 10 },
        { tierNumber: 3, minThreshold: 12, discountValue: 15 },
      ],
    },
  ];

  const res3 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 600000,
    totalQuantity: 6,
    lines: [
      { lineId: 'l1', productId: 'prod-cream', categoryId: 'cat-skincare', quantity: 6, unitPrice: 100000, subtotal: 600000 },
    ],
  });

  assert(res3.totalDiscount === 60000, 'Qty 6 matched Tier 2 (10%): Rp 60.000 discount');

  // TEST 4: Stacking Engine - BEST_BENEFIT
  console.log('\n--- 4. Testing BEST_BENEFIT Stacking Mode ---');
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'p-10',
      code: 'PROMO-10',
      name: 'Diskon 10%',
      type: PromotionType.PERCENTAGE,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 10,
      stackingMode: StackingMode.BEST_BENEFIT,
      applyTarget: ApplyTarget.ORDER_HEADER,
      discountValue: 10,
      includedProductIds: [],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
    {
      id: 'p-20',
      code: 'PROMO-20',
      name: 'Diskon 20%',
      type: PromotionType.PERCENTAGE,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 10,
      stackingMode: StackingMode.BEST_BENEFIT,
      applyTarget: ApplyTarget.ORDER_HEADER,
      discountValue: 20,
      includedProductIds: [],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
  ];

  const res4 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 100000,
    totalQuantity: 1,
    lines: [
      { lineId: 'l1', productId: 'prod-1', quantity: 1, unitPrice: 100000, subtotal: 100000 },
    ],
  });

  assert(res4.totalDiscount === 20000, 'BEST_BENEFIT selected 20% discount (Rp 20.000)');
  assert(res4.appliedPromotions[0].code === 'PROMO-20', 'Applied promo is PROMO-20');
  assert(res4.disqualifiedPromotions.some((d) => d.promotionCode === 'PROMO-10' && d.rejectionReason === 'BEST_BENEFIT_LOWER_VALUE'), 'PROMO-10 rejected with BEST_BENEFIT_LOWER_VALUE');
  assert(res4.eligiblePromotions.length === 2, 'Eligible list contains both candidate promos for manual cashier switcher');

  // TEST 5: Exclusive Dynamic Auto-Best Benefit (Rp 10.000 Fixed vs 20% on Rp 100.000)
  console.log('\n--- 5. Testing Exclusive Dynamic Auto-Best Benefit (Rp 10.000 vs 20% on Rp 100.000) ---');
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'p-fixed-10k',
      code: 'PROMO-10K',
      name: 'Potongan Rp 10.000 (Eksklusif)',
      type: PromotionType.FIXED_AMOUNT,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 20, // Higher priority but lower value
      stackingMode: StackingMode.EXCLUSIVE,
      applyTarget: ApplyTarget.LINE_ITEM,
      discountValue: 10000,
      includedProductIds: ['prod-a'],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
    {
      id: 'p-member-20',
      code: 'PROMO-MEMBER-20',
      name: 'Diskon Member 20% (Eksklusif)',
      type: PromotionType.PERCENTAGE,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 10,
      stackingMode: StackingMode.EXCLUSIVE,
      applyTarget: ApplyTarget.LINE_ITEM,
      discountValue: 20,
      includedProductIds: ['prod-a'],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
  ];

  const res5 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 100000,
    totalQuantity: 1,
    lines: [
      { lineId: 'l1', productId: 'prod-a', quantity: 1, unitPrice: 100000, subtotal: 100000 },
    ],
  });

  assert(res5.totalDiscount === 20000, 'Auto-Best Benefit picked 20% (Rp 20.000) instead of Rp 10.000');
  assert(res5.appliedPromotions[0].code === 'PROMO-MEMBER-20', 'Applied promo is PROMO-MEMBER-20');

  // TEST 6: Exclusive Dynamic Auto-Best Benefit on cheaper item (Product A = Rp 30.000)
  console.log('\n--- 6. Testing Auto-Best Benefit on Cheaper Item (Rp 30.000) ---');
  const res6 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 30000,
    totalQuantity: 1,
    lines: [
      { lineId: 'l1', productId: 'prod-a', quantity: 1, unitPrice: 30000, subtotal: 30000 },
    ],
  });

  // Rp 10.000 Fixed vs 20% (Rp 6.000) -> Rp 10.000 should win!
  assert(res6.totalDiscount === 10000, 'Auto-Best Benefit picked Rp 10.000 fixed discount over 20% (Rp 6.000)');
  assert(res6.appliedPromotions[0].code === 'PROMO-10K', 'Applied promo is PROMO-10K');

  // TEST 7: Daily Quota Exhaustion Fallback
  console.log('\n--- 7. Testing Daily Quota Exhaustion Fallback ---');
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'p-fixed-10k-quota',
      code: 'PROMO-10K-QUOTA',
      name: 'Flash Sale Rp 10.000 (Kuota 5/hari)',
      type: PromotionType.FIXED_AMOUNT,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 20,
      usageLimitPerDay: 5,
      stackingMode: StackingMode.EXCLUSIVE,
      applyTarget: ApplyTarget.LINE_ITEM,
      discountValue: 10000,
      includedProductIds: ['prod-a'],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
    {
      id: 'p-member-fallback',
      code: 'PROMO-MEMBER-FALLBACK',
      name: 'Diskon Member 5% Fallback',
      type: PromotionType.PERCENTAGE,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 10,
      stackingMode: StackingMode.EXCLUSIVE,
      applyTarget: ApplyTarget.LINE_ITEM,
      discountValue: 5,
      includedProductIds: ['prod-a'],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
  ];

  // Mock Prisma usage count to simulate quota exhausted (5 used today)
  mockPrisma.promotionUsage.count = async (params: any) => {
    if (params.where.promotionId === 'p-fixed-10k-quota') return 5;
    return 0;
  };

  const res7 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 50000,
    totalQuantity: 1,
    lines: [
      { lineId: 'l1', productId: 'prod-a', quantity: 1, unitPrice: 50000, subtotal: 50000 },
    ],
  });

  assert(res7.disqualifiedPromotions.some((d) => d.promotionCode === 'PROMO-10K-QUOTA' && d.rejectionReason === 'DAILY_USAGE_LIMIT_EXCEEDED'), 'PROMO-10K-QUOTA disqualified due to DAILY_USAGE_LIMIT_EXCEEDED');
  assert(res7.appliedPromotions[0]?.code === 'PROMO-MEMBER-FALLBACK', 'PROMO-MEMBER-FALLBACK automatically activated as fallback');
  assert(res7.totalDiscount === 2500, 'Customer got 5% member discount (Rp 2.500) seamlessly');

  // TEST 8: Anti-Overdiscounting Cap at Subtotal
  console.log('\n--- 8. Testing Anti-Overdiscounting Cap at Line Subtotal ---');
  mockPrisma.promotionUsage.count = async () => 0; // Reset count
  mockPrisma.promotion.findMany = async () => [
    {
      id: 'p-stack-1',
      code: 'PROMO-STACK-1',
      name: 'Diskon 70%',
      type: PromotionType.PERCENTAGE,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 10,
      stackingMode: StackingMode.STACKABLE,
      applyTarget: ApplyTarget.LINE_ITEM,
      discountValue: 70,
      includedProductIds: [],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
    {
      id: 'p-stack-2',
      code: 'PROMO-STACK-2',
      name: 'Potongan Rp 50.000',
      type: PromotionType.FIXED_AMOUNT,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 100000),
      endDate: null,
      priority: 10,
      stackingMode: StackingMode.STACKABLE,
      applyTarget: ApplyTarget.LINE_ITEM,
      discountValue: 50000,
      includedProductIds: [],
      excludedProductIds: [],
      includedCategoryIds: [],
      excludedCategoryIds: [],
      outletScopes: [],
      channelScopes: [],
      tiers: [],
    },
  ];

  const res8 = await service.evaluatePromotions('org-1', {
    organizationId: 'org-1',
    subtotal: 100000,
    totalQuantity: 1,
    lines: [
      { lineId: 'l1', productId: 'prod-item', quantity: 1, unitPrice: 100000, subtotal: 100000 },
    ],
  });

  // 70% of 100k = 70k. Second promo offers 50k, but line only has 30k remaining.
  // Total discount must cap at 100.000!
  assert(res8.totalDiscount === 100000, 'Total discount capped exactly at line subtotal (Rp 100.000)');

  console.log(`\n========================================`);
  console.log(`🎯 Test Summary: ${passed} / ${total} tests passed!`);
  console.log(`========================================\n`);

  if (passed !== total) {
    process.exit(1);
  }
}

testPromotionRules().catch((err) => {
  console.error(err);
  process.exit(1);
});
