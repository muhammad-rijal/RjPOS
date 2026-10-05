import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

export interface MarketBasketRule {
  productAId: string;
  productAName: string;
  productASku: string;
  productAPrice: number;
  productBId: string;
  productBName: string;
  productBSku: string;
  productBPrice: number;
  pairCount: number;
  confidencePercent: number;
  recommendedBundlePrice: number;
  estimatedSavingPercent: number;
}

export interface RfmSegmentSummary {
  segment: 'CHAMPIONS' | 'LOYAL' | 'AT_RISK' | 'FIRST_TIME' | 'DORMANT';
  title: string;
  description: string;
  customerCount: number;
  averageSpending: number;
  recommendedAction: string;
  suggestedDiscountPercent: number;
  suggestedVoucherPrefix: string;
  customers: Array<{
    id: string;
    code: string;
    name: string;
    phone?: string | null;
    totalSpent: number;
    orderCount: number;
    daysSinceLastPurchase: number;
  }>;
}

export interface DeadstockRecommendation {
  productId: string;
  productCode: string;
  productName: string;
  sku: string;
  categoryName?: string;
  stockOnHand: number;
  avgCost: number;
  currentSellingPrice: number;
  stalledCapital: number;
  daysWithoutSales: number;
  recommendedAction: 'CLEARANCE_SALE' | 'BUNDLE_WITH_BESTSELLER' | 'BUY_1_GET_1';
  recommendedDiscountPercent: number;
  heroProductToPair?: {
    id: string;
    name: string;
    price: number;
  };
}

export interface TrafficBoosterInsight {
  offPeakHours: Array<{
    hour: number;
    hourLabel: string;
    orderCount: number;
    totalRevenue: number;
  }>;
  slowestDays: Array<{
    dayOfWeek: number;
    dayName: string;
    orderCount: number;
    avgDailyRevenue: number;
  }>;
  recommendedHappyHour: {
    startHour: number;
    endHour: number;
    timeLabel: string;
    suggestedDiscountPercent: number;
    suggestedPromoName: string;
  };
  recommendedSlowDayPromo: {
    dayName: string;
    suggestedPromoName: string;
    suggestedDiscountPercent: number;
  };
}

export interface PromoRoiEvaluation {
  id: string;
  code: string;
  name: string;
  isVoucher: boolean;
  usageCount: number;
  totalDiscountGiven: number;
  salesGenerated: number;
  estimatedGrossProfit: number;
  roiMultiplier: number;
  statusRecommendation: 'SCALE_UP' | 'OPTIMIZE' | 'PAUSE_OR_REVISE';
  advice: string;
}

export interface StaffPerformanceMetric {
  cashierId: string;
  cashierName: string;
  orderCount: number;
  totalRevenue: number;
  avgOrderValue: number;
  avgItemsPerOrder: number;
  totalItemsSold: number;
  topSoldProduct?: string;
  totalDiscountGiven: number;
  performanceGrade: 'A+' | 'A' | 'B' | 'C';
}

export interface HourlyCategoryInsight {
  hourlyDistribution: Array<{
    hour: number;
    hourLabel: string;
    orderCount: number;
    totalRevenue: number;
    topCategoryName: string;
  }>;
  timeSlotSummary: Array<{
    slotName: string;
    orderCount: number;
    totalRevenue: number;
    revenuePercent: number;
    topCategories: Array<{ categoryName: string; quantity: number; revenue: number }>;
  }>;
  peakHour: {
    hour: number;
    hourLabel: string;
    orderCount: number;
    totalRevenue: number;
  };
}

export interface PaymentPreferenceInsight {
  paymentMethod: string;
  transactionCount: number;
  totalAmount: number;
  percentage: number;
}

@Injectable()
export class MarketingInsightsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getMarketingInsights(organizationId: string, outletId?: string, allowedOutletIds?: string[]) {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

    const orderWhere: any = {
      organizationId,
      status: { not: 'VOIDED' },
      createdAt: { gte: ninetyDaysAgo },
    };
    if (outletId) {
      orderWhere.outletId = outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      orderWhere.outletId = { in: allowedOutletIds };
    }

    // 1. Fetch sales orders with lines, customer, cashier, and payment info
    const orders = await this.prisma.salesOrder.findMany({
      where: orderWhere,
      include: {
        customer: {
          select: {
            id: true,
            code: true,
            name: true,
            phone: true,
            createdAt: true,
          },
        },
        cashier: {
          select: {
            id: true,
            displayName: true,
            email: true,
          },
        },
        payments: {
          include: {
            paymentMethod: { select: { name: true, type: true } },
          },
        },
        lines: {
          include: {
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                sku: true,
                baseSellingPrice: true,
                basePurchasePrice: true,
                categoryId: true,
                category: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // 2. Compute Market Basket Analysis (Frequently Bought Together)
    const marketBasketRules = this.computeMarketBasket(orders);

    // 3. Compute Customer RFM Segmentation
    const rfmSegments = await this.computeRfmSegmentation(organizationId, outletId, allowedOutletIds);

    // 4. Compute Deadstock & Slow-Moving Clearance Recommendations
    const deadstockRecommendations = await this.computeDeadstockClearance(organizationId, orders, outletId, allowedOutletIds);

    // 5. Compute Hourly & Daily Traffic Peak & Booster (Happy Hour)
    const trafficBooster = this.computeTrafficBooster(orders);

    // 6. Compute Promotion & Voucher ROI Evaluator
    const promoEvaluations = await this.computePromoRoi(organizationId, ninetyDaysAgo);

    // 7. Compute Staff / Cashier Productivity Scorecard
    const staffPerformance = this.computeStaffPerformance(orders);

    // 8. Compute Hourly Category Heatmap & Peak Shopping Slots
    const hourlyCategoryInsights = this.computeHourlyCategoryHeatmap(orders);

    // 9. Compute Payment Method Preferences
    const paymentPreferences = this.computePaymentPreferences(orders);

    // 10. Compute CSAT & Customer Experience Intelligence
    const csatIntelligence = this.computeCsatIntelligence(orders);

    // 11. Compute Product Portfolio 4-Quadrant Matrix (Stars, Plowhorses, Puzzles, Dogs)
    const productPortfolioMatrix = this.computeProductPortfolioMatrix(orders);

    // 12. General Marketing Health KPIs
    const totalRevenue90d = orders.reduce((sum, o) => sum + o.totalAmount, 0);
    const totalOrders90d = orders.length;
    const avgBasketSize = totalOrders90d > 0
      ? orders.reduce((sum, o) => sum + o.lines.reduce((lSum, l) => lSum + l.quantity, 0), 0) / totalOrders90d
      : 0;
    const avgOrderValue = totalOrders90d > 0 ? totalRevenue90d / totalOrders90d : 0;

    const totalCustomers = await this.prisma.customer.count({ where: { organizationId } });
    const repeatCustomerCount = rfmSegments.reduce((sum, s) => {
      if (s.segment === 'CHAMPIONS' || s.segment === 'LOYAL') return sum + s.customerCount;
      return sum;
    }, 0);
    const retentionRate = totalCustomers > 0 ? (repeatCustomerCount / totalCustomers) * 100 : 0;

    const totalStalledCapital = deadstockRecommendations.reduce((sum, d) => sum + d.stalledCapital, 0);

    return {
      kpis: {
        totalRevenue90d: Number(totalRevenue90d.toFixed(2)),
        totalOrders90d,
        avgBasketSize: Number(avgBasketSize.toFixed(1)),
        avgOrderValue: Number(avgOrderValue.toFixed(2)),
        retentionRate: Number(retentionRate.toFixed(1)),
        totalCustomers,
        totalStalledCapital: Number(totalStalledCapital.toFixed(2)),
      },
      marketBasketRules,
      rfmSegments,
      deadstockRecommendations,
      trafficBooster,
      promoEvaluations,
      staffPerformance,
      hourlyCategoryInsights,
      paymentPreferences,
      csatIntelligence,
      productPortfolioMatrix,
    };
  }

  // =========================================================================
  // 1. MARKET BASKET ANALYSIS (CO-OCCURRENCE ENGINE)
  // =========================================================================
  private computeMarketBasket(orders: any[]): MarketBasketRule[] {
    const pairFrequency: Record<string, { productA: any; productB: any; count: number }> = {};
    const productFrequency: Record<string, { product: any; count: number }> = {};

    for (const order of orders) {
      const uniqueLines = new Map<string, any>();
      for (const line of order.lines) {
        if (line.product && line.product.id) {
          uniqueLines.set(line.product.id, line.product);
        }
      }

      const productList = Array.from(uniqueLines.values());

      for (const prod of productList) {
        if (!productFrequency[prod.id]) {
          productFrequency[prod.id] = { product: prod, count: 0 };
        }
        const pf = productFrequency[prod.id];
        if (pf) pf.count += 1;
      }

      // Generate pairs
      for (let i = 0; i < productList.length; i++) {
        for (let j = i + 1; j < productList.length; j++) {
          const p1 = productList[i];
          const p2 = productList[j];
          if (!p1 || !p2) continue;
          const key = p1.id < p2.id ? `${p1.id}_${p2.id}` : `${p2.id}_${p1.id}`;
          const orderedA = p1.id < p2.id ? p1 : p2;
          const orderedB = p1.id < p2.id ? p2 : p1;

          if (!pairFrequency[key]) {
            pairFrequency[key] = { productA: orderedA, productB: orderedB, count: 0 };
          }
          const pair = pairFrequency[key];
          if (pair) pair.count += 1;
        }
      }
    }

    const rules: MarketBasketRule[] = [];

    for (const pair of Object.values(pairFrequency)) {
      if (pair.count >= 2) { // At least bought together twice
        const freqA = productFrequency[pair.productA.id]?.count || pair.count;
        const confidence = (pair.count / freqA) * 100;
        const regularTotal = (pair.productA.baseSellingPrice || 0) + (pair.productB.baseSellingPrice || 0);
        const bundlePrice = Math.round((regularTotal * 0.88) / 1000) * 1000; // ~12% bundle discount rounded
        const savingPercent = regularTotal > 0 ? ((regularTotal - bundlePrice) / regularTotal) * 100 : 10;

        rules.push({
          productAId: pair.productA.id,
          productAName: pair.productA.name,
          productASku: pair.productA.sku || pair.productA.code,
          productAPrice: pair.productA.baseSellingPrice || 0,
          productBId: pair.productB.id,
          productBName: pair.productB.name,
          productBSku: pair.productB.sku || pair.productB.code,
          productBPrice: pair.productB.baseSellingPrice || 0,
          pairCount: pair.count,
          confidencePercent: Number(confidence.toFixed(1)),
          recommendedBundlePrice: bundlePrice,
          estimatedSavingPercent: Number(savingPercent.toFixed(1)),
        });
      }
    }

    return rules.sort((a, b) => b.pairCount - a.pairCount).slice(0, 8);
  }

  // =========================================================================
  // 2. CUSTOMER RFM SEGMENTATION
  // =========================================================================
  private async computeRfmSegmentation(
    organizationId: string,
    outletId?: string,
    allowedOutletIds?: string[],
  ): Promise<RfmSegmentSummary[]> {
    const customers = await this.prisma.customer.findMany({
      where: { organizationId },
      include: {
        salesOrders: {
          where: {
            status: { not: 'VOIDED' },
            ...(outletId
              ? { outletId }
              : allowedOutletIds && allowedOutletIds.length > 0
              ? { outletId: { in: allowedOutletIds } }
              : {}),
          },
          select: {
            id: true,
            totalAmount: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    const now = Date.now();
    const customerMetrics = customers.map((c) => {
      const orderCount = c.salesOrders.length;
      const totalSpent = c.salesOrders.reduce((sum, o) => sum + o.totalAmount, 0);
      const lastOrder = c.salesOrders[0];
      const daysSinceLastPurchase = lastOrder
        ? Math.floor((now - new Date(lastOrder.createdAt).getTime()) / (1000 * 60 * 60 * 24))
        : 999;

      return {
        id: c.id,
        code: c.code,
        name: c.name,
        phone: c.phone,
        totalSpent,
        orderCount,
        daysSinceLastPurchase,
      };
    });

    const champions = customerMetrics.filter((c) => c.orderCount >= 4 && c.daysSinceLastPurchase <= 30);
    const loyal = customerMetrics.filter(
      (c) => c.orderCount >= 2 && c.orderCount < 4 && c.daysSinceLastPurchase <= 45
    );
    const atRisk = customerMetrics.filter(
      (c) => c.orderCount >= 2 && c.daysSinceLastPurchase > 45 && c.daysSinceLastPurchase <= 120
    );
    const firstTime = customerMetrics.filter((c) => c.orderCount === 1 && c.daysSinceLastPurchase <= 45);
    const dormant = customerMetrics.filter((c) => c.orderCount === 0 || c.daysSinceLastPurchase > 120);

    const buildSummary = (
      segment: RfmSegmentSummary['segment'],
      title: string,
      description: string,
      list: typeof customerMetrics,
      recommendedAction: string,
      discount: number,
      prefix: string
    ): RfmSegmentSummary => {
      const sortedList = [...list].sort((a, b) => b.totalSpent - a.totalSpent);
      const totalSpent = sortedList.reduce((sum, c) => sum + c.totalSpent, 0);
      return {
        segment,
        title,
        description,
        customerCount: sortedList.length,
        averageSpending: sortedList.length > 0 ? Number((totalSpent / sortedList.length).toFixed(2)) : 0,
        recommendedAction,
        suggestedDiscountPercent: discount,
        suggestedVoucherPrefix: prefix,
        customers: sortedList,
      };
    };

    return [
      buildSummary(
        'CHAMPIONS',
        '🏆 Pelanggan Juara (Champions / VIP)',
        'Sering berbelanja dengan nominal tinggi dan baru saja transaksi (<30 hari). Aset paling berharga.',
        champions,
        'Beri Reward VIP Eksklusif, Poin Loyalitas Ganda, & Early Access Produk Baru',
        15,
        'VIP'
      ),
      buildSummary(
        'LOYAL',
        '💎 Pelanggan Loyal (Consistent Buyers)',
        'Rutin berbelanja dan memiliki kepercayaan tinggi pada toko Anda.',
        loyal,
        'Kirimkan voucher loyalitas bulanan & ajak bergabung ke program membership berjenjang',
        10,
        'LOYAL'
      ),
      buildSummary(
        'AT_RISK',
        '⚠️ Berisiko Churn (At-Risk / Need Attention)',
        'Dulu sering belanja, tetapi belum kembali dalam 45-120 hari terakhir. Berpotensi pindah ke kompetitor!',
        atRisk,
        'Kirimkan Kampanye Win-Back: "Kami Rindu Anda! Diskon 20% Khusus Hari Ini"',
        20,
        'WINBACK'
      ),
      buildSummary(
        'FIRST_TIME',
        '🌱 Pembeli Baru (First-Time Buyers)',
        'Baru melakukan 1 kali transaksi. Butuh dorongan agar repeat order menjadi pelanggan setia.',
        firstTime,
        'Kirimkan Voucher Pembelian Kedua dalam 7 hari agar terjadi kebiasaan berbelanja',
        12,
        'WELCOME2ND'
      ),
      buildSummary(
        'DORMANT',
        '💤 Pelanggan Pasif (Dormant)',
        'Tidak aktif berbelanja > 120 hari atau belum pernah transaksi sama sekali.',
        dormant,
        'Kirimkan promo cuci gudang massal atau broadcast WhatsApp pengingat hemat',
        25,
        'COMEBACK'
      ),
    ];
  }

  // =========================================================================
  // 3. DEADSTOCK & SLOW-MOVING CLEARANCE ENGINE
  // =========================================================================
  private async computeDeadstockClearance(
    organizationId: string,
    orders: any[],
    outletId?: string,
    allowedOutletIds?: string[],
  ): Promise<DeadstockRecommendation[]> {
    // 1. Calculate sales count per product in the last 90 days
    const productSalesCount: Record<string, number> = {};
    for (const order of orders) {
      for (const line of order.lines) {
        if (line.productId) {
          productSalesCount[line.productId] = (productSalesCount[line.productId] || 0) + line.quantity;
        }
      }
    }

    // 2. Find best-selling product to use as bundle hero
    let bestSellerProduct: any = null;
    let maxSales = -1;
    for (const order of orders) {
      for (const line of order.lines) {
        const totalSold = productSalesCount[line.productId] || 0;
        if (totalSold > maxSales && line.product) {
          maxSales = totalSold;
          bestSellerProduct = line.product;
        }
      }
    }

    // 3. Find stock balances
    const balanceWhere: any = {
      organizationId,
      qtyOnHand: { gt: 0 },
    };
    if (outletId) {
      balanceWhere.warehouse = { outletId };
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      balanceWhere.warehouse = { outletId: { in: allowedOutletIds } };
    }

    const balances = await this.prisma.stockBalance.findMany({
      where: balanceWhere,
      include: {
        product: {
          select: {
            id: true,
            code: true,
            name: true,
            sku: true,
            baseSellingPrice: true,
            basePurchasePrice: true,
            category: { select: { name: true } },
          },
        },
      },
    });

    const recommendations: DeadstockRecommendation[] = [];

    for (const b of balances) {
      const soldQty = productSalesCount[b.productId] || 0;
      // If stock >= 5 and sold in 90 days <= 2, it's considered slow-moving/deadstock
      if (b.qtyOnHand >= 3 && soldQty <= 2) {
        const stalledVal = b.qtyOnHand * (b.avgCost > 0 ? b.avgCost : b.product.basePurchasePrice || 0);
        const action: DeadstockRecommendation['recommendedAction'] =
          b.qtyOnHand > 15
            ? 'CLEARANCE_SALE'
            : bestSellerProduct && bestSellerProduct.id !== b.productId
            ? 'BUNDLE_WITH_BESTSELLER'
            : 'BUY_1_GET_1';

        recommendations.push({
          productId: b.productId,
          productCode: b.product.code,
          productName: b.product.name,
          sku: b.product.sku || b.product.code,
          categoryName: b.product.category?.name || 'Umum',
          stockOnHand: b.qtyOnHand,
          avgCost: b.avgCost > 0 ? b.avgCost : b.product.basePurchasePrice || 0,
          currentSellingPrice: b.product.baseSellingPrice || 0,
          stalledCapital: stalledVal,
          daysWithoutSales: soldQty === 0 ? 90 : 45,
          recommendedAction: action,
          recommendedDiscountPercent: action === 'CLEARANCE_SALE' ? 30 : action === 'BUY_1_GET_1' ? 50 : 20,
          heroProductToPair:
            action === 'BUNDLE_WITH_BESTSELLER' && bestSellerProduct
              ? {
                  id: bestSellerProduct.id,
                  name: bestSellerProduct.name,
                  price: bestSellerProduct.baseSellingPrice || 0,
                }
              : undefined,
        });
      }
    }

    return recommendations.sort((a, b) => b.stalledCapital - a.stalledCapital).slice(0, 10);
  }

  // =========================================================================
  // 4. HOURLY & DAILY TRAFFIC BOOSTER (HAPPY HOUR ENGINE)
  // =========================================================================
  private computeTrafficBooster(orders: any[]): TrafficBoosterInsight {
    const hourStats: Record<number, { count: number; revenue: number }> = {};
    for (let h = 0; h < 24; h++) {
      hourStats[h] = { count: 0, revenue: 0 };
    }

    const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const dayStats: Record<number, { count: number; revenue: number }> = {};
    for (let d = 0; d < 7; d++) {
      dayStats[d] = { count: 0, revenue: 0 };
    }

    for (const order of orders) {
      const date = new Date(order.createdAt);
      const hour = date.getHours();
      const day = date.getDay();

      const hs = hourStats[hour];
      if (hs) {
        hs.count += 1;
        hs.revenue += order.totalAmount;
      }

      const ds = dayStats[day];
      if (ds) {
        ds.count += 1;
        ds.revenue += order.totalAmount;
      }
    }

    // Business hours typically 09:00 - 21:00
    const businessHours = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    const offPeakHours = businessHours
      .map((h) => {
        const hs = hourStats[h] || { count: 0, revenue: 0 };
        return {
          hour: h,
          hourLabel: `${String(h).padStart(2, '0')}:00 - ${String(h + 1).padStart(2, '0')}:00`,
          orderCount: hs.count,
          totalRevenue: Number(hs.revenue.toFixed(2)),
        };
      })
      .sort((a, b) => a.orderCount - b.orderCount)
      .slice(0, 3);

    const slowestDays: { dayOfWeek: number; dayName: string; orderCount: number; avgDailyRevenue: number }[] = Object.entries(dayStats)
      .map(([dStr, stat]) => {
        const d = Number(dStr);
        return {
          dayOfWeek: d,
          dayName: dayNames[d] || 'Hari Lain',
          orderCount: stat.count,
          avgDailyRevenue: Number(stat.revenue.toFixed(2)),
        };
      })
      .sort((a, b) => a.orderCount - b.orderCount)
      .slice(0, 3);

    // Pick top off-peak hour
    const topOffPeak = offPeakHours[0] || { hour: 14, hourLabel: '14:00 - 17:00' };
    const happyHourStart = topOffPeak.hour;
    const happyHourEnd = happyHourStart + 3;

    const slowestDay = slowestDays[0] || { dayName: 'Selasa' };

    return {
      offPeakHours,
      slowestDays,
      recommendedHappyHour: {
        startHour: happyHourStart,
        endHour: happyHourEnd,
        timeLabel: `${String(happyHourStart).padStart(2, '0')}:00 - ${String(happyHourEnd).padStart(2, '0')}:00`,
        suggestedDiscountPercent: 15,
        suggestedPromoName: `⚡ Happy Hour Hemat Sore (${String(happyHourStart).padStart(2, '0')}:00 - ${String(happyHourEnd).padStart(2, '0')}:00)`,
      },
      recommendedSlowDayPromo: {
        dayName: slowestDay.dayName || 'Selasa',
        suggestedPromoName: `🎉 Promo Spesial ${slowestDay.dayName || 'Selasa'} Ceria`,
        suggestedDiscountPercent: 10,
      },
    };
  }

  // =========================================================================
  // 5. PROMOTION & VOUCHER ROI EVALUATOR
  // =========================================================================
  private async computePromoRoi(organizationId: string, sinceDate: Date): Promise<PromoRoiEvaluation[]> {
    const usages = await this.prisma.promotionUsage.findMany({
      where: {
        organizationId,
        usedAt: { gte: sinceDate },
      },
      include: {
        promotion: true,
        salesOrder: {
          select: {
            id: true,
            totalAmount: true,
            lines: {
              include: {
                product: {
                  select: { basePurchasePrice: true },
                },
              },
            },
          },
        },
      },
    });

    const promoMap: Record<
      string,
      {
        id: string;
        code: string;
        name: string;
        isVoucher: boolean;
        usageCount: number;
        totalDiscountGiven: number;
        salesGenerated: number;
        totalCost: number;
      }
    > = {};

    for (const u of usages) {
      const pId = u.promotionId;
      if (!promoMap[pId]) {
        promoMap[pId] = {
          id: pId,
          code: u.promotion.code,
          name: u.promotion.name,
          isVoucher: u.promotion.isVoucher,
          usageCount: 0,
          totalDiscountGiven: 0,
          salesGenerated: 0,
          totalCost: 0,
        };
      }

      promoMap[pId].usageCount += 1;
      promoMap[pId].totalDiscountGiven += u.discountAmount;

      const orderSales = u.salesOrder?.totalAmount || 0;
      promoMap[pId].salesGenerated += orderSales;

      if (u.salesOrder?.lines) {
        for (const l of u.salesOrder.lines) {
          const cost = l.product?.basePurchasePrice || 0;
          promoMap[pId].totalCost += cost * l.quantity;
        }
      }
    }

    const evaluations: PromoRoiEvaluation[] = Object.values(promoMap).map((p) => {
      const grossProfit = p.salesGenerated - p.totalCost - p.totalDiscountGiven;
      const roiMultiplier = p.totalDiscountGiven > 0 ? p.salesGenerated / p.totalDiscountGiven : 1;

      let statusRecommendation: PromoRoiEvaluation['statusRecommendation'] = 'OPTIMIZE';
      let advice = 'Performa normal, pantau berkala.';

      if (roiMultiplier >= 5 && grossProfit > 0) {
        statusRecommendation = 'SCALE_UP';
        advice = '🌟 ROI Sangat Tinggi! Diskon terbukti melipatgandakan omzet secara sehat. Direkomendasikan untuk diperpanjang / dinaikkan kuotanya.';
      } else if (grossProfit < 0 || (roiMultiplier < 2 && p.usageCount > 5)) {
        statusRecommendation = 'PAUSE_OR_REVISE';
        advice = '⚠️ Margin Tergerus (Boncos). Nilai diskon terlalu besar dibandingkan peningkatan penjualan. Turunkan persentase diskon atau pasang Min. Belanja lebih tinggi.';
      } else {
        statusRecommendation = 'OPTIMIZE';
        advice = '👍 Performa cukup baik. Coba kombinasikan dengan produk ber-margin tinggi untuk meningkatkan profitabilitas.';
      }

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        isVoucher: p.isVoucher,
        usageCount: p.usageCount,
        totalDiscountGiven: Number(p.totalDiscountGiven.toFixed(2)),
        salesGenerated: Number(p.salesGenerated.toFixed(2)),
        estimatedGrossProfit: Number(grossProfit.toFixed(2)),
        roiMultiplier: Number(roiMultiplier.toFixed(1)),
        statusRecommendation,
        advice,
      };
    });

    return evaluations.sort((a, b) => b.salesGenerated - a.salesGenerated);
  }

  // =========================================================================
  // 6. STAFF / CASHIER PRODUCTIVITY & UP-SELLING SCORECARD
  // =========================================================================
  private computeStaffPerformance(orders: any[]): StaffPerformanceMetric[] {
    const staffMap: Record<string, {
      cashierId: string;
      cashierName: string;
      orderCount: number;
      totalRevenue: number;
      totalItems: number;
      totalDiscount: number;
      productCounts: Record<string, { name: string; count: number }>;
    }> = {};

    for (const order of orders) {
      const cashierId = order.cashierUserId || order.cashier?.id || 'unknown';
      const cashierName = order.cashier?.displayName || order.cashier?.email || 'Kasir Default';

      if (!staffMap[cashierId]) {
        staffMap[cashierId] = {
          cashierId,
          cashierName,
          orderCount: 0,
          totalRevenue: 0,
          totalItems: 0,
          totalDiscount: 0,
          productCounts: {},
        };
      }

      const s = staffMap[cashierId];
      s.orderCount += 1;
      s.totalRevenue += Number(order.totalAmount || 0);
      s.totalDiscount += Number(order.discountAmount || 0);

      if (order.lines) {
        for (const line of order.lines) {
          const qty = Number(line.quantity || 0);
          s.totalItems += qty;
          if (line.product) {
            const pId = line.product.id;
            if (!s.productCounts[pId]) {
              s.productCounts[pId] = { name: line.product.name, count: 0 };
            }
            s.productCounts[pId].count += qty;
          }
        }
      }
    }

    const totalAllRevenue = orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const avgStoreBasket = orders.length > 0 ? totalAllRevenue / orders.length : 0;

    return Object.values(staffMap).map((s) => {
      const avgOrderValue = s.orderCount > 0 ? s.totalRevenue / s.orderCount : 0;
      const avgItemsPerOrder = s.orderCount > 0 ? s.totalItems / s.orderCount : 0;

      // Find top sold product
      let topSoldProduct = '-';
      let maxPCount = 0;
      for (const p of Object.values(s.productCounts)) {
        if (p.count > maxPCount) {
          maxPCount = p.count;
          topSoldProduct = `${p.name} (${p.count} pcs)`;
        }
      }

      let performanceGrade: StaffPerformanceMetric['performanceGrade'] = 'B';
      if (avgOrderValue >= avgStoreBasket * 1.15 && s.orderCount >= 5) {
        performanceGrade = 'A+'; // Star up-seller
      } else if (avgOrderValue >= avgStoreBasket && s.orderCount >= 3) {
        performanceGrade = 'A';
      } else if (s.orderCount < 3) {
        performanceGrade = 'C';
      }

      return {
        cashierId: s.cashierId,
        cashierName: s.cashierName,
        orderCount: s.orderCount,
        totalRevenue: Number(s.totalRevenue.toFixed(2)),
        avgOrderValue: Number(avgOrderValue.toFixed(2)),
        avgItemsPerOrder: Number(avgItemsPerOrder.toFixed(1)),
        totalItemsSold: Number(s.totalItems.toFixed(0)),
        topSoldProduct,
        totalDiscountGiven: Number(s.totalDiscount.toFixed(2)),
        performanceGrade,
      };
    }).sort((a, b) => b.totalRevenue - a.totalRevenue);
  }

  // =========================================================================
  // 7. HOURLY & CATEGORY SALES DISTRIBUTION MATRIX
  // =========================================================================
  private computeHourlyCategoryHeatmap(orders: any[]): HourlyCategoryInsight {
    const hourlyMap: Record<number, {
      orderCount: number;
      totalRevenue: number;
      categories: Record<string, { name: string; qty: number; revenue: number }>;
    }> = {};

    for (let h = 0; h < 24; h++) {
      hourlyMap[h] = { orderCount: 0, totalRevenue: 0, categories: {} };
    }

    const timeSlots = [
      { key: 'MORNING', slotName: 'Pagi (06:00 - 10:59)', start: 6, end: 10, orderCount: 0, totalRevenue: 0, categories: {} as Record<string, { name: string; qty: number; revenue: number }> },
      { key: 'AFTERNOON', slotName: 'Siang (11:00 - 14:59)', start: 11, end: 14, orderCount: 0, totalRevenue: 0, categories: {} as Record<string, { name: string; qty: number; revenue: number }> },
      { key: 'EVENING', slotName: 'Sore (15:00 - 17:59)', start: 15, end: 17, orderCount: 0, totalRevenue: 0, categories: {} as Record<string, { name: string; qty: number; revenue: number }> },
      { key: 'NIGHT', slotName: 'Malam (18:00 - 23:59)', start: 18, end: 23, orderCount: 0, totalRevenue: 0, categories: {} as Record<string, { name: string; qty: number; revenue: number }> },
      { key: 'LATE_NIGHT', slotName: 'Dini Hari (00:00 - 05:59)', start: 0, end: 5, orderCount: 0, totalRevenue: 0, categories: {} as Record<string, { name: string; qty: number; revenue: number }> },
    ];

    let grandTotalRevenue = 0;

    for (const o of orders) {
      const date = new Date(o.orderDate || o.createdAt);
      const h = date.getHours();
      const rev = Number(o.totalAmount || 0);
      grandTotalRevenue += rev;

      const hourEntry = hourlyMap[h];
      if (hourEntry) {
        hourEntry.orderCount += 1;
        hourEntry.totalRevenue += rev;
      }

      // Slot
      const slot = timeSlots.find(s => (s.start <= s.end ? (h >= s.start && h <= s.end) : (h >= s.start || h <= s.end)));
      if (slot) {
        slot.orderCount += 1;
        slot.totalRevenue += rev;
      }

      if (o.lines) {
        for (const line of o.lines) {
          const catName = line.product?.category?.name || 'Umum / Tanpa Kategori';
          const lineQty = Number(line.quantity || 0);
          const lineRev = Number(line.subtotal || 0);

          if (hourEntry) {
            if (!hourEntry.categories[catName]) {
              hourEntry.categories[catName] = { name: catName, qty: 0, revenue: 0 };
            }
            hourEntry.categories[catName].qty += lineQty;
            hourEntry.categories[catName].revenue += lineRev;
          }

          if (slot) {
            if (!slot.categories[catName]) {
              slot.categories[catName] = { name: catName, qty: 0, revenue: 0 };
            }
            slot.categories[catName].qty += lineQty;
            slot.categories[catName].revenue += lineRev;
          }
        }
      }
    }

    let peakH = 12;
    let maxHourOrders = -1;
    let maxHourRev = -1;

    const hourlyDistribution = Object.entries(hourlyMap).map(([hStr, data]) => {
      const h = parseInt(hStr, 10);
      if (data.orderCount > maxHourOrders) {
        maxHourOrders = data.orderCount;
        maxHourRev = data.totalRevenue;
        peakH = h;
      }

      let topCat = '-';
      let maxCatRev = 0;
      for (const cat of Object.values(data.categories)) {
        if (cat.revenue > maxCatRev) {
          maxCatRev = cat.revenue;
          topCat = cat.name;
        }
      }

      return {
        hour: h,
        hourLabel: `${String(h).padStart(2, '0')}:00 - ${String(h).padStart(2, '0')}:59`,
        orderCount: data.orderCount,
        totalRevenue: Number(data.totalRevenue.toFixed(2)),
        topCategoryName: topCat,
      };
    });

    const timeSlotSummary = timeSlots.map(s => {
      const sortedCats = Object.values(s.categories)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 3)
        .map(c => ({
          categoryName: c.name,
          quantity: Number(c.qty.toFixed(0)),
          revenue: Number(c.revenue.toFixed(2)),
        }));

      return {
        slotName: s.slotName,
        orderCount: s.orderCount,
        totalRevenue: Number(s.totalRevenue.toFixed(2)),
        revenuePercent: grandTotalRevenue > 0 ? Number(((s.totalRevenue / grandTotalRevenue) * 100).toFixed(1)) : 0,
        topCategories: sortedCats,
      };
    });

    return {
      hourlyDistribution,
      timeSlotSummary,
      peakHour: {
        hour: peakH,
        hourLabel: `${String(peakH).padStart(2, '0')}:00 - ${String(peakH).padStart(2, '0')}:59`,
        orderCount: maxHourOrders,
        totalRevenue: Number(maxHourRev.toFixed(2)),
      },
    };
  }

  // =========================================================================
  // 8. PAYMENT METHOD PREFERENCE INSIGHTS
  // =========================================================================
  private computePaymentPreferences(orders: any[]): PaymentPreferenceInsight[] {
    const paymentMap: Record<string, { count: number; total: number }> = {};
    let grandTotal = 0;

    for (const o of orders) {
      if (o.payments && o.payments.length > 0) {
        for (const p of o.payments) {
          const method = p.paymentMethod?.name || p.method || 'CASH';
          const amt = Number(p.amount || 0);
          if (!paymentMap[method]) {
            paymentMap[method] = { count: 0, total: 0 };
          }
          paymentMap[method].count += 1;
          paymentMap[method].total += amt;
          grandTotal += amt;
        }
      } else {
        const method = 'CASH';
        const amt = Number(o.totalAmount || 0);
        if (!paymentMap[method]) {
          paymentMap[method] = { count: 0, total: 0 };
        }
        paymentMap[method].count += 1;
        paymentMap[method].total += amt;
        grandTotal += amt;
      }
    }

    return Object.entries(paymentMap).map(([method, val]) => ({
      paymentMethod: method,
      transactionCount: val.count,
      totalAmount: Number(val.total.toFixed(2)),
      percentage: grandTotal > 0 ? Number(((val.total / grandTotal) * 100).toFixed(1)) : 0,
    })).sort((a, b) => b.totalAmount - a.totalAmount);
  }

  // =========================================================================
  // 9. CSAT & CUSTOMER EXPERIENCE INTELLIGENCE
  // =========================================================================
  private computeCsatIntelligence(orders: any[]) {
    const ratedOrders = orders.filter((o) => o.ratingScore && o.ratingScore >= 1 && o.ratingScore <= 5);
    const totalRated = ratedOrders.length;

    if (totalRated === 0) {
      return {
        hasData: false,
        averageCsat: 0,
        totalRatings: 0,
        fiveStarRate: 0,
        tagBreakdown: [],
        cashierLeaderboard: [],
        basketSizeComparison: {
          highCsatAvgSpending: 0,
          lowCsatAvgSpending: 0,
          upliftPercent: 0,
        },
        actionableAdvice: [
          'Aktifkan form kepuasan pelanggan di layar kedua untuk mulai mengumpulkan wawasan kepuasan dan kinerja pelayanan kasir.'
        ],
      };
    }

    const sumScore = ratedOrders.reduce((acc, o) => acc + o.ratingScore, 0);
    const avgScore = Number((sumScore / totalRated).toFixed(2));
    const fiveStarCount = ratedOrders.filter((o) => o.ratingScore === 5).length;
    const fiveStarRate = Number(((fiveStarCount / totalRated) * 100).toFixed(1));

    // Tag breakdown
    const tagCounts: Record<string, number> = {};
    for (const o of ratedOrders) {
      if (o.ratingTags) {
        const tags = Array.isArray(o.ratingTags) ? o.ratingTags : String(o.ratingTags).split(',');
        for (const rawTag of tags) {
          const t = rawTag.trim();
          if (t) {
            tagCounts[t] = (tagCounts[t] || 0) + 1;
          }
        }
      }
    }
    const tagBreakdown = Object.entries(tagCounts)
      .map(([tag, count]) => ({
        tag,
        count,
        percent: Number(((count / totalRated) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.count - a.count);

    // Cashier Leaderboard
    const cashierMap: Record<string, { cashierId: string; cashierName: string; count: number; sum: number; fiveStars: number; tags: Record<string, number> }> = {};
    for (const o of ratedOrders) {
      const cId = o.cashierUserId || o.cashier?.id || 'unknown';
      const cName = o.cashier?.displayName || o.cashier?.email || 'Kasir';
      if (!cashierMap[cId]) {
        cashierMap[cId] = { cashierId: cId, cashierName: cName, count: 0, sum: 0, fiveStars: 0, tags: {} };
      }
      cashierMap[cId].count += 1;
      cashierMap[cId].sum += o.ratingScore;
      if (o.ratingScore === 5) cashierMap[cId].fiveStars += 1;
      if (o.ratingTags) {
        const tags = Array.isArray(o.ratingTags) ? o.ratingTags : String(o.ratingTags).split(',');
        for (const rawTag of tags) {
          const t = rawTag.trim();
          if (t) cashierMap[cId].tags[t] = (cashierMap[cId].tags[t] || 0) + 1;
        }
      }
    }

    const cashierLeaderboard = Object.values(cashierMap)
      .map((c) => ({
        cashierId: c.cashierId,
        cashierName: c.cashierName,
        ratedCount: c.count,
        avgCsat: Number((c.sum / c.count).toFixed(2)),
        fiveStarRate: Number(((c.fiveStars / c.count) * 100).toFixed(1)),
        topTag: Object.entries(c.tags).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Pelayanan Standar',
      }))
      .sort((a, b) => b.avgCsat - a.avgCsat || b.ratedCount - a.ratedCount);

    // Basket size comparison (5-star customers vs 1-3 star customers)
    const highCsatOrders = ratedOrders.filter((o) => o.ratingScore >= 4);
    const lowCsatOrders = ratedOrders.filter((o) => o.ratingScore <= 3);

    const highAvg = highCsatOrders.length > 0
      ? highCsatOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0) / highCsatOrders.length
      : 0;
    const lowAvg = lowCsatOrders.length > 0
      ? lowCsatOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0) / lowCsatOrders.length
      : 0;
    const upliftPercent = lowAvg > 0 ? Number((((highAvg - lowAvg) / lowAvg) * 100).toFixed(1)) : 0;

    // Actionable advice
    const actionableAdvice: string[] = [];
    if (avgScore >= 4.5) {
      actionableAdvice.push('Tingkat kepuasan pelanggan sangat luar biasa (A+). Pertahankan standar keramahan staf dan gunakan testimoni kepuasan di media sosial.');
    } else if (avgScore >= 3.8) {
      actionableAdvice.push('Kepuasan pelanggan baik. Fokuskan pelatihan pada kecepatan transaksi di jam ramai untuk menaikkan skor ke level optimal.');
    } else {
      actionableAdvice.push('Perhatian diperlukan pada mutu pelayanan. Evaluasi keluhan pelanggan dan periksa kesesuaian harga/promo di kasir.');
    }

    if (upliftPercent > 0) {
      actionableAdvice.push(`Pelanggan yang puas (Bintang 4-5) membelanjakan ${upliftPercent}% lebih banyak per transaksi dibanding pelanggan yang kurang puas.`);
    }

    return {
      hasData: true,
      averageCsat: avgScore,
      totalRatings: totalRated,
      fiveStarRate,
      tagBreakdown,
      cashierLeaderboard,
      basketSizeComparison: {
        highCsatAvgSpending: Math.round(highAvg),
        lowCsatAvgSpending: Math.round(lowAvg),
        upliftPercent,
      },
      actionableAdvice,
    };
  }

  // =========================================================================
  // 10. PRODUCT PORTFOLIO 4-QUADRANT MATRIX
  // =========================================================================
  private computeProductPortfolioMatrix(orders: any[]) {
    const productStats: Record<string, { id: string; name: string; sku: string; category: string; totalQty: number; totalRevenue: number; totalCost: number }> = {};

    for (const order of orders) {
      for (const line of order.lines) {
        if (!line.product) continue;
        const p = line.product;
        if (!productStats[p.id]) {
          productStats[p.id] = {
            id: p.id,
            name: p.name,
            sku: p.sku || p.code || '-',
            category: p.category?.name || 'Umum',
            totalQty: 0,
            totalRevenue: 0,
            totalCost: 0,
          };
        }
        const qty = line.quantity || 1;
        const lineRevenue = line.subtotal ?? (qty * (line.unitPrice || p.baseSellingPrice || 0));
        const unitCost = p.basePurchasePrice || (line.unitPrice ? line.unitPrice * 0.7 : 0);
        const lineCost = qty * unitCost;

        const stat = productStats[p.id];
        if (stat) {
          stat.totalQty += qty;
          stat.totalRevenue += lineRevenue;
          stat.totalCost += lineCost;
        }
      }
    }

    const productList = Object.values(productStats).map((p) => {
      const grossProfit = Math.max(0, p.totalRevenue - p.totalCost);
      const marginPercent = p.totalRevenue > 0 ? Number(((grossProfit / p.totalRevenue) * 100).toFixed(1)) : 0;
      return {
        ...p,
        grossProfit: Math.round(grossProfit),
        marginPercent,
      };
    });

    if (productList.length === 0) {
      return {
        hasData: false,
        stars: [],
        plowhorses: [],
        puzzles: [],
        dogs: [],
        summary: {
          starsCount: 0,
          plowhorsesCount: 0,
          puzzlesCount: 0,
          dogsCount: 0,
          avgVolume: 0,
          avgMargin: 0,
        },
      };
    }

    // Compute thresholds (average volume and average margin)
    const avgVolume = productList.reduce((acc, p) => acc + p.totalQty, 0) / productList.length;
    const avgMargin = productList.reduce((acc, p) => acc + p.marginPercent, 0) / productList.length;

    const stars: any[] = [];
    const plowhorses: any[] = [];
    const puzzles: any[] = [];
    const dogs: any[] = [];

    for (const p of productList) {
      const isHighVol = p.totalQty >= avgVolume;
      const isHighMargin = p.marginPercent >= avgMargin;

      if (isHighVol && isHighMargin) {
        stars.push({ ...p, quadrant: 'STARS', strategy: 'Produk Unggulan: Pertahankan ketersediaan stok & prioritaskan display utama.' });
      } else if (isHighVol && !isHighMargin) {
        plowhorses.push({ ...p, quadrant: 'PLOWHORSES', strategy: 'Penarik Volume: Naikkan harga sedikit atau jadikan bundle dengan produk bermargin tinggi.' });
      } else if (!isHighVol && isHighMargin) {
        puzzles.push({ ...p, quadrant: 'PUZZLES', strategy: 'Margin Tinggi Potensial: Pasang diskon bundling atau up-selling kasir untuk dongkrak volume.' });
      } else {
        dogs.push({ ...p, quadrant: 'DOGS', strategy: 'Performa Rendah: Lakukan cuci gudang (clearance) dan evaluasi penghentian stok.' });
      }
    }

    stars.sort((a, b) => b.grossProfit - a.grossProfit);
    plowhorses.sort((a, b) => b.totalQty - a.totalQty);
    puzzles.sort((a, b) => b.marginPercent - a.marginPercent);
    dogs.sort((a, b) => a.totalQty - b.totalQty);

    return {
      hasData: true,
      stars,
      plowhorses,
      puzzles,
      dogs,
      summary: {
        starsCount: stars.length,
        plowhorsesCount: plowhorses.length,
        puzzlesCount: puzzles.length,
        dogsCount: dogs.length,
        avgVolume: Math.round(avgVolume),
        avgMargin: Number(avgMargin.toFixed(1)),
      },
    };
  }
}
