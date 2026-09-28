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

    // 1. Fetch sales orders with lines and customer info for data mining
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
                category: { select: { name: true } },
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

    // 7. General Marketing Health KPIs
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
}
