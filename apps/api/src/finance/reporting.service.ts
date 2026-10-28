import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { ReportFilterDto } from './finance.dto';

@Injectable()
export class ReportingService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // =========================================================================
  // 1. SALES & REVENUE REPORT (MULTI-DIMENSIONAL)
  // =========================================================================
  async getSalesReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
      status: { not: 'VOIDED' },
    };

    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }
    if (filter.warehouseId) where.warehouseId = filter.warehouseId;
    if (filter.customerId) where.customerId = filter.customerId;
    if (filter.cashierUserId) where.cashierUserId = filter.cashierUserId;

    const orders = await this.prisma.salesOrder.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true } },
        cashier: { select: { id: true, displayName: true } },
        salesChannel: { select: { id: true, name: true } },
        lines: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                categoryId: true,
                category: { select: { name: true } },
              },
            },
          },
        },
        payments: {
          include: { paymentMethod: { select: { id: true, name: true, type: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalSalesGross = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let totalRounding = 0;
    let totalSalesNet = 0;
    let totalItemsSold = 0;

    const paymentMethodBreakdown: Record<string, { name: string; type: string; amount: number; count: number }> = {};
    const categoryBreakdown: Record<string, { categoryId: string; categoryName: string; amount: number; qty: number }> = {};
    const channelBreakdown: Record<string, { channelName: string; amount: number; count: number }> = {};
    const dailyTrendMap: Record<string, { date: string; orders: number; gross: number; discount: number; net: number }> = {};
    const hourlyHeatmap: Record<number, { hour: number; label: string; count: number; total: number }> = {};
    const cashierBreakdown: Record<string, { cashierId: string; cashierName: string; orderCount: number; gross: number; discount: number; net: number; avgOrderValue: number }> = {};
    const outletBreakdown: Record<string, { outletId: string; outletName: string; orderCount: number; gross: number; discount: number; net: number }> = {};

    for (let h = 0; h < 24; h++) {
      hourlyHeatmap[h] = {
        hour: h,
        label: `${String(h).padStart(2, '0')}:00 - ${String(h + 1).padStart(2, '0')}:00`,
        count: 0,
        total: 0,
      };
    }

    for (const order of orders) {
      totalSalesGross += order.subtotal;
      totalDiscount += order.discountAmount;
      totalTax += order.taxAmount;
      totalRounding += order.roundingAmount;
      totalSalesNet += order.totalAmount;

      // Outlet Breakdown
      const outId = order.outletId;
      const outName = order.outlet?.name || 'Cabang';
      if (!outletBreakdown[outId]) {
        outletBreakdown[outId] = { outletId: outId, outletName: outName, orderCount: 0, gross: 0, discount: 0, net: 0 };
      }
      outletBreakdown[outId].orderCount += 1;
      outletBreakdown[outId].gross += order.subtotal;
      outletBreakdown[outId].discount += order.discountAmount;
      outletBreakdown[outId].net += order.totalAmount;

      // Cashier Breakdown
      const cId = order.cashierUserId || 'unknown';
      const cName = order.cashier?.displayName || 'Kasir';
      if (!cashierBreakdown[cId]) {
        cashierBreakdown[cId] = { cashierId: cId, cashierName: cName, orderCount: 0, gross: 0, discount: 0, net: 0, avgOrderValue: 0 };
      }
      cashierBreakdown[cId].orderCount += 1;
      cashierBreakdown[cId].gross += order.subtotal;
      cashierBreakdown[cId].discount += order.discountAmount;
      cashierBreakdown[cId].net += order.totalAmount;

      // Date string YYYY-MM-DD
      const dateStr = new Date(order.createdAt).toISOString().slice(0, 10);
      if (!dailyTrendMap[dateStr]) {
        dailyTrendMap[dateStr] = { date: dateStr, orders: 0, gross: 0, discount: 0, net: 0 };
      }
      dailyTrendMap[dateStr].orders += 1;
      dailyTrendMap[dateStr].gross += order.subtotal;
      dailyTrendMap[dateStr].discount += order.discountAmount;
      dailyTrendMap[dateStr].net += order.totalAmount;

      // Hourly Heatmap
      const hour = new Date(order.createdAt).getHours();
      const hh = hourlyHeatmap[hour];
      if (hh) {
        hh.count += 1;
        hh.total += order.totalAmount;
      }

      // Channel Breakdown
      const chName = order.salesChannel?.name || 'Toko Utama (POS)';
      if (!channelBreakdown[chName]) {
        channelBreakdown[chName] = { channelName: chName, amount: 0, count: 0 };
      }
      channelBreakdown[chName].amount += order.totalAmount;
      channelBreakdown[chName].count += 1;

      // Product & Category Lines
      for (const line of order.lines) {
        if (filter.categoryId && line.product.categoryId !== filter.categoryId) continue;
        totalItemsSold += line.quantity;
        const catId = line.product.categoryId ?? 'Uncategorized';
        const catName = line.product.category?.name || 'Tanpa Kategori';
        if (!categoryBreakdown[catId]) {
          categoryBreakdown[catId] = { categoryId: catId, categoryName: catName, amount: 0, qty: 0 };
        }
        categoryBreakdown[catId].amount += line.subtotal;
        categoryBreakdown[catId].qty += line.quantity;
      }

      // Payments Breakdown
      for (const pay of order.payments) {
        if (filter.paymentMethodId && pay.paymentMethodId !== filter.paymentMethodId) continue;
        const methodName = pay.paymentMethod?.name || 'Tunai';
        const methodType = pay.paymentMethod?.type || 'CASH';
        if (!paymentMethodBreakdown[methodName]) {
          paymentMethodBreakdown[methodName] = { name: methodName, type: methodType, amount: 0, count: 0 };
        }
        paymentMethodBreakdown[methodName].amount += pay.amount;
        paymentMethodBreakdown[methodName].count += 1;
      }
    }

    // Compute Cashier AOV
    for (const c of Object.values(cashierBreakdown)) {
      c.avgOrderValue = c.orderCount > 0 ? Number((c.net / c.orderCount).toFixed(2)) : 0;
    }

    const orderCount = orders.length;
    const avgOrderValue = orderCount > 0 ? totalSalesNet / orderCount : 0;
    const avgBasketSize = orderCount > 0 ? totalItemsSold / orderCount : 0;

    const summary = {
      orderCount,
      totalSalesGross: Number(totalSalesGross.toFixed(2)),
      totalDiscount: Number(totalDiscount.toFixed(2)),
      totalTax: Number(totalTax.toFixed(2)),
      totalRounding: Number(totalRounding.toFixed(2)),
      totalSalesNet: Number(totalSalesNet.toFixed(2)),
      totalItemsSold,
      avgOrderValue: Number(avgOrderValue.toFixed(2)),
      avgBasketSize: Number(avgBasketSize.toFixed(1)),
    };

    const result = {
      reportType: 'SALES_AND_REVENUE',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary,
      dailyTrend: Object.values(dailyTrendMap).sort((a, b) => a.date.localeCompare(b.date)),
      hourlyHeatmap: Object.values(hourlyHeatmap),
      cashierBreakdown: Object.values(cashierBreakdown).sort((a, b) => b.net - a.net),
      outletBreakdown: Object.values(outletBreakdown).sort((a, b) => b.net - a.net),
      paymentBreakdown: Object.values(paymentMethodBreakdown).sort((a, b) => b.amount - a.amount),
      categoryBreakdown: Object.values(categoryBreakdown).sort((a, b) => b.amount - a.amount),
      channelBreakdown: Object.values(channelBreakdown).sort((a, b) => b.amount - a.amount),
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        date: o.createdAt,
        outlet: o.outlet.name,
        cashier: o.cashier.displayName,
        customer: o.customer?.name ?? 'Umum',
        channel: o.salesChannel?.name ?? 'POS Store',
        subtotal: o.subtotal,
        discount: o.discountAmount,
        tax: o.taxAmount,
        total: o.totalAmount,
        status: o.status,
      })),
    };

    if (filter.format === 'csv') {
      return { csv: this.convertSalesToCsv(result), summary };
    }

    return result;
  }

  // =========================================================================
  // 2. CASHIER SESSIONS & STAFF PRODUCTIVITY (Z-REPORT)
  // =========================================================================
  async getCashierSessionReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      openedAt: { gte: startDate, lte: endDate },
    };
    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }
    if (filter.cashierUserId) where.cashierUserId = filter.cashierUserId;

    const sessions = await this.prisma.posSession.findMany({
      where,
      include: {
        outlet: { select: { name: true } },
        cashier: { select: { displayName: true } },
        register: { select: { name: true } },
        salesOrders: {
          where: { status: { not: 'VOIDED' } },
          select: {
            id: true,
            totalAmount: true,
            discountAmount: true,
          },
        },
      },
      orderBy: { openedAt: 'desc' },
    });

    let totalOpeningFloat = 0;
    let totalClosingCash = 0;
    let totalExpectedCash = 0;
    let totalDiscrepancy = 0;
    let totalOrdersProcessed = 0;
    let totalSalesThroughSessions = 0;

    const cashierProductivityMap: Record<
      string,
      {
        cashierName: string;
        sessionCount: number;
        orderCount: number;
        totalSales: number;
        totalDiscountsGiven: number;
        totalDiscrepancy: number;
      }
    > = {};

    const formattedSessions = sessions.map((s) => {
      totalOpeningFloat += s.openingCashFloat;
      totalClosingCash += s.closingCashActual ?? 0;
      totalExpectedCash += s.closingCashExpected ?? 0;
      totalDiscrepancy += s.cashDifference ?? 0;

      const sessionOrders = s.salesOrders.length;
      const sessionSales = s.salesOrders.reduce((sum, o) => sum + o.totalAmount, 0);
      const sessionDiscount = s.salesOrders.reduce((sum, o) => sum + o.discountAmount, 0);

      totalOrdersProcessed += sessionOrders;
      totalSalesThroughSessions += sessionSales;

      const cName = s.cashier.displayName;
      if (!cashierProductivityMap[cName]) {
        cashierProductivityMap[cName] = {
          cashierName: cName,
          sessionCount: 0,
          orderCount: 0,
          totalSales: 0,
          totalDiscountsGiven: 0,
          totalDiscrepancy: 0,
        };
      }
      cashierProductivityMap[cName].sessionCount += 1;
      cashierProductivityMap[cName].orderCount += sessionOrders;
      cashierProductivityMap[cName].totalSales += sessionSales;
      cashierProductivityMap[cName].totalDiscountsGiven += sessionDiscount;
      cashierProductivityMap[cName].totalDiscrepancy += s.cashDifference ?? 0;

      return {
        id: s.id,
        sessionNumber: s.sessionNumber,
        outlet: s.outlet.name,
        register: s.register.name,
        cashier: s.cashier.displayName,
        status: s.status,
        openedAt: s.openedAt,
        closedAt: s.closedAt,
        openingFloat: s.openingCashFloat,
        expectedCash: s.closingCashExpected ?? 0,
        actualCash: s.closingCashActual ?? 0,
        difference: s.cashDifference ?? 0,
        discrepancyReason: s.closingNotes,
        orderCount: sessionOrders,
        totalSales: sessionSales,
      };
    });

    return {
      reportType: 'CASHIER_SESSIONS_RECONCILIATION',
      summary: {
        totalSessions: sessions.length,
        totalOpeningFloat: Number(totalOpeningFloat.toFixed(2)),
        totalExpectedCash: Number(totalExpectedCash.toFixed(2)),
        totalClosingCash: Number(totalClosingCash.toFixed(2)),
        totalNetDiscrepancy: Number(totalDiscrepancy.toFixed(2)),
        totalOrdersProcessed,
        totalSalesThroughSessions: Number(totalSalesThroughSessions.toFixed(2)),
      },
      cashierProductivity: Object.values(cashierProductivityMap).map((cp) => ({
        ...cp,
        avgOrderValue: cp.orderCount > 0 ? Number((cp.totalSales / cp.orderCount).toFixed(2)) : 0,
      })),
      sessions: formattedSessions,
    };
  }

  // =========================================================================
  // 3. INVENTORY VALUATION & STOCK TURNOVER REPORT
  // =========================================================================
  async getInventoryValuationReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (filter.warehouseId) {
      where.warehouseId = filter.warehouseId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.warehouse = { outletId: { in: allowedOutletIds } };
    }

    const balances = await this.prisma.stockBalance.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            code: true,
            name: true,
            sku: true,
            categoryId: true,
            baseSellingPrice: true,
            category: { select: { name: true } },
          },
        },
        warehouse: { select: { id: true, name: true, code: true } },
      },
      orderBy: { product: { name: 'asc' } },
    });

    // Compute sales in last 30 days for DSI (Days Sales of Inventory)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentSales = await this.prisma.salesOrderLine.findMany({
      where: {
        salesOrder: {
          organizationId,
          status: { not: 'VOIDED' },
          createdAt: { gte: thirtyDaysAgo },
        },
      },
      select: {
        productId: true,
        quantity: true,
      },
    });

    const sales30dMap: Record<string, number> = {};
    for (const s of recentSales) {
      sales30dMap[s.productId] = (sales30dMap[s.productId] || 0) + s.quantity;
    }

    let totalValuation = 0;
    let totalOnHandQty = 0;
    let totalReservedQty = 0;
    let totalAvailableQty = 0;

    const warehouseMap: Record<string, { name: string; totalItems: number; onHand: number; valuation: number }> = {};

    const items = balances.map((b) => {
      const lineValuation = b.qtyOnHand * b.avgCost;
      totalValuation += lineValuation;
      totalOnHandQty += b.qtyOnHand;
      totalReservedQty += b.qtyReserved;
      totalAvailableQty += b.qtyAvailable;

      const wName = b.warehouse.name;
      if (!warehouseMap[wName]) {
        warehouseMap[wName] = { name: wName, totalItems: 0, onHand: 0, valuation: 0 };
      }
      warehouseMap[wName].totalItems += 1;
      warehouseMap[wName].onHand += b.qtyOnHand;
      warehouseMap[wName].valuation += lineValuation;

      const monthlySales = sales30dMap[b.productId] || 0;
      const dailySalesRate = monthlySales / 30;
      const dsi = dailySalesRate > 0 ? Math.round(b.qtyOnHand / dailySalesRate) : b.qtyOnHand > 0 ? 999 : 0;

      return {
        productId: b.productId,
        productCode: b.product.code,
        productName: b.product.name,
        sku: b.product.sku || b.product.code,
        categoryName: b.product.category?.name || 'Umum',
        warehouse: b.warehouse.name,
        qtyOnHand: b.qtyOnHand,
        qtyReserved: b.qtyReserved,
        qtyAvailable: b.qtyAvailable,
        avgCost: b.avgCost,
        sellingPrice: b.product.baseSellingPrice,
        totalValuation: lineValuation,
        sales30d: monthlySales,
        estimatedDsiDays: dsi,
        stockStatus: b.qtyOnHand <= 0 ? 'HABIS' : b.qtyOnHand <= 5 ? 'MENIPIS' : 'AMAN',
      };
    });

    return {
      reportType: 'INVENTORY_VALUATION',
      summary: {
        totalItems: balances.length,
        totalOnHandQty,
        totalReservedQty,
        totalAvailableQty,
        totalValuation: Number(totalValuation.toFixed(2)),
      },
      warehouseBreakdown: Object.values(warehouseMap).map((w) => ({
        ...w,
        valuation: Number(w.valuation.toFixed(2)),
      })),
      items,
    };
  }

  // =========================================================================
  // 4. PRODUCT & CATEGORY MARGIN WITH PARETO ABC ANALYSIS
  // =========================================================================
  async getMarginAnalysisReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
      status: { not: 'VOIDED' },
    };

    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }
    if (filter.warehouseId) where.warehouseId = filter.warehouseId;

    const orders = await this.prisma.salesOrder.findMany({
      where,
      include: {
        lines: {
          include: {
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                sku: true,
                categoryId: true,
                basePurchasePrice: true,
                category: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    const productMap: Record<
      string,
      {
        productId: string;
        code: string;
        name: string;
        sku: string;
        categoryName: string;
        qtySold: number;
        revenue: number;
        cogs: number;
        grossProfit: number;
        marginPercent: number;
      }
    > = {};

    let grandTotalRevenue = 0;
    let grandTotalCOGS = 0;
    let grandTotalGrossProfit = 0;

    for (const order of orders) {
      for (const line of order.lines) {
        if (filter.categoryId && line.product.categoryId !== filter.categoryId) continue;

        const pid = line.productId;
        const lineCost = line.unitCost > 0 ? line.unitCost : line.product.basePurchasePrice || 0;
        const lineCOGS = lineCost * line.quantity;
        const lineRevenue = line.subtotal;

        grandTotalRevenue += lineRevenue;
        grandTotalCOGS += lineCOGS;

        if (!productMap[pid]) {
          productMap[pid] = {
            productId: pid,
            code: line.product.code,
            name: line.product.name,
            sku: line.product.sku,
            categoryName: line.product.category?.name || 'Umum',
            qtySold: 0,
            revenue: 0,
            cogs: 0,
            grossProfit: 0,
            marginPercent: 0,
          };
        }

        productMap[pid].qtySold += line.quantity;
        productMap[pid].revenue += lineRevenue;
        productMap[pid].cogs += lineCOGS;
      }
    }

    grandTotalGrossProfit = grandTotalRevenue - grandTotalCOGS;

    // Convert to array and sort by revenue descending for ABC Analysis
    const sortedItems = Object.values(productMap).sort((a, b) => b.revenue - a.revenue);

    let cumulativeRevenue = 0;
    const items = sortedItems.map((p) => {
      const grossProfit = p.revenue - p.cogs;
      const marginPercent = p.revenue > 0 ? (grossProfit / p.revenue) * 100 : 0;
      cumulativeRevenue += p.revenue;
      const cumulativePercent = grandTotalRevenue > 0 ? (cumulativeRevenue / grandTotalRevenue) * 100 : 0;

      // ABC Classification: A = Top 80%, B = Next 15% (80-95%), C = Bottom 5% (>95%)
      let abcClass: 'A' | 'B' | 'C' = 'C';
      if (cumulativePercent <= 80) {
        abcClass = 'A';
      } else if (cumulativePercent <= 95) {
        abcClass = 'B';
      } else {
        abcClass = 'C';
      }

      return {
        ...p,
        revenue: Number(p.revenue.toFixed(2)),
        cogs: Number(p.cogs.toFixed(2)),
        grossProfit: Number(grossProfit.toFixed(2)),
        marginPercent: Number(marginPercent.toFixed(2)),
        cumulativePercent: Number(cumulativePercent.toFixed(1)),
        abcClass,
      };
    });

    return {
      reportType: 'PRODUCT_MARGIN_AND_ABC_ANALYSIS',
      summary: {
        totalProductsAnalyzed: items.length,
        totalRevenue: Number(grandTotalRevenue.toFixed(2)),
        totalCOGS: Number(grandTotalCOGS.toFixed(2)),
        totalGrossProfit: Number(grandTotalGrossProfit.toFixed(2)),
        overallMarginPercent: grandTotalRevenue > 0 ? Number(((grandTotalGrossProfit / grandTotalRevenue) * 100).toFixed(2)) : 0,
      },
      items,
    };
  }

  // =========================================================================
  // 5. PROCUREMENT & SUPPLIER PERFORMANCE REPORT
  // =========================================================================
  async getProcurementReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const poWhere: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
    };
    if (filter.outletId) {
      poWhere.OR = [
        { outletId: filter.outletId },
        { receipts: { some: { warehouse: { outletId: filter.outletId } } } },
      ];
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      poWhere.OR = [
        { outletId: { in: allowedOutletIds } },
        { receipts: { some: { warehouse: { outletId: { in: allowedOutletIds } } } } },
      ];
    }

    const poList = await this.prisma.purchaseOrder.findMany({
      where: poWhere,
      include: {
        supplier: { select: { id: true, name: true, code: true } },
        lines: true,
        receipts: {
          include: {
            lines: true,
            warehouse: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Fetch purchase return stock movements for this organization
    const retWhere: any = {
      organizationId,
      referenceType: 'PURCHASE_RETURN',
      createdAt: { gte: startDate, lte: endDate },
    };
    if (filter.outletId) {
      retWhere.warehouse = { outletId: filter.outletId };
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      retWhere.warehouse = { outletId: { in: allowedOutletIds } };
    }

    const returnMovements = await this.prisma.stockMovement.findMany({
      where: retWhere,
    });

    let totalSpend = 0;
    let totalQtyOrdered = 0;
    let totalQtyReceived = 0;
    let totalQtyReturned = 0;

    const supplierMap: Record<
      string,
      {
        supplierName: string;
        poCount: number;
        totalSpend: number;
        qtyOrdered: number;
        qtyReceived: number;
        qtyReturned: number;
      }
    > = {};

    for (const po of poList) {
      totalSpend += po.totalAmount;
      const sName = po.supplier?.name || 'Unknown Supplier';
      if (!supplierMap[sName]) {
        supplierMap[sName] = {
          supplierName: sName,
          poCount: 0,
          totalSpend: 0,
          qtyOrdered: 0,
          qtyReceived: 0,
          qtyReturned: 0,
        };
      }
      const sMap = supplierMap[sName];
      if (sMap) {
        sMap.poCount += 1;
        sMap.totalSpend += po.totalAmount;
      }

      for (const line of po.lines) {
        totalQtyOrdered += line.qtyOrdered;
        if (sMap) sMap.qtyOrdered += line.qtyOrdered;
      }

      for (const rc of po.receipts) {
        for (const rl of rc.lines) {
          totalQtyReceived += rl.qtyReceived;
          if (sMap) sMap.qtyReceived += rl.qtyReceived;
        }

        // Count returns associated with this receipt
        const rcReturns = returnMovements.filter((rm) => rm.notes?.includes(rc.receiptNumber));
        for (const rm of rcReturns) {
          const absQty = Math.abs(rm.quantity);
          totalQtyReturned += absQty;
          if (sMap) sMap.qtyReturned += absQty;
        }
      }
    }

    const fulfillmentRate = totalQtyOrdered > 0 ? (totalQtyReceived / totalQtyOrdered) * 100 : 0;
    const returnRate = totalQtyReceived > 0 ? (totalQtyReturned / totalQtyReceived) * 100 : 0;

    return {
      reportType: 'PROCUREMENT_AND_SUPPLIER_PERFORMANCE',
      summary: {
        totalOrders: poList.length,
        totalSpend: Number(totalSpend.toFixed(2)),
        totalQtyOrdered,
        totalQtyReceived,
        totalQtyReturned,
        fulfillmentRate: Number(fulfillmentRate.toFixed(1)),
        returnRate: Number(returnRate.toFixed(1)),
      },
      supplierBreakdown: Object.values(supplierMap).map((s) => ({
        ...s,
        totalSpend: Number(s.totalSpend.toFixed(2)),
        fulfillmentRate: s.qtyOrdered > 0 ? Number(((s.qtyReceived / s.qtyOrdered) * 100).toFixed(1)) : 0,
      })),
      orders: poList.map((po) => ({
        id: po.id,
        poNumber: po.poNumber,
        supplierName: po.supplier?.name || 'Unknown',
        warehouseName: po.receipts[0]?.warehouse?.name || 'Gudang Utama',
        orderDate: po.orderDate,
        totalAmount: po.totalAmount,
        status: po.status,
      })),
    };
  }

  // =========================================================================
  // 6. CUSTOMER COHORT & LOYALTY REPORT
  // =========================================================================
  async getCustomerCohortReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const orderWhere: any = {
      status: { not: 'VOIDED' },
      createdAt: { gte: startDate, lte: endDate },
    };
    if (filter.outletId) {
      orderWhere.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      orderWhere.outletId = { in: allowedOutletIds };
    }

    const customers = await this.prisma.customer.findMany({
      where: { organizationId },
      include: {
        memberLevel: { select: { name: true } },
        salesOrders: {
          where: orderWhere,
          select: {
            id: true,
            totalAmount: true,
            createdAt: true,
          },
        },
      },
    });

    const newCustomersCount = customers.filter(
      (c) => new Date(c.createdAt) >= startDate && new Date(c.createdAt) <= endDate
    ).length;

    let totalActiveCustomersInPeriod = 0;
    let totalSalesFromMembers = 0;

    const topSpenders = customers
      .map((c) => {
        const periodSpent = c.salesOrders.reduce((sum, o) => sum + o.totalAmount, 0);
        const periodOrders = c.salesOrders.length;
        if (periodOrders > 0) {
          totalActiveCustomersInPeriod += 1;
          totalSalesFromMembers += periodSpent;
        }
        return {
          id: c.id,
          code: c.code,
          name: c.name,
          phone: c.phone,
          tier: c.memberLevel?.name || 'Standard',
          periodOrders,
          periodSpent,
          redeemablePoints: c.redeemablePoints,
        };
      })
      .filter((c) => c.periodOrders > 0)
      .sort((a, b) => b.periodSpent - a.periodSpent);

    const loyaltyConfig = await this.prisma.loyaltyProgramConfig.findUnique({
      where: { organizationId },
    });
    const redeemRateValue = loyaltyConfig?.redeemRateValue || 100;

    const totalOutstandingPoints = customers.reduce((sum, c) => sum + c.redeemablePoints, 0);
    const totalPointsLiability = totalOutstandingPoints * redeemRateValue;

    return {
      reportType: 'CUSTOMER_COHORT_AND_LOYALTY',
      summary: {
        totalRegisteredMembers: customers.length,
        newMembersInPeriod: newCustomersCount,
        activeMembersInPeriod: totalActiveCustomersInPeriod,
        totalSalesFromMembers: Number(totalSalesFromMembers.toFixed(2)),
        totalOutstandingPoints,
        totalPointsLiability: Number(totalPointsLiability.toFixed(2)),
      },
      topSpenders: topSpenders.slice(0, 20),
    };
  }

  // =========================================================================
  // 7. PROMOTIONS & VOUCHERS REPORT (M5-009)
  // =========================================================================
  async getPromotionReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const usagesWhere: any = {
      organizationId,
      usedAt: { gte: startDate, lte: endDate },
    };
    if (filter.outletId) {
      usagesWhere.salesOrder = { outletId: filter.outletId };
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      usagesWhere.salesOrder = { outletId: { in: allowedOutletIds } };
    }

    const usages = await this.prisma.promotionUsage.findMany({
      where: usagesWhere,
      include: {
        promotion: true,
        customer: { select: { id: true, code: true, name: true } },
        salesOrder: {
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            salesChannel: { select: { name: true } },
            outlet: { select: { name: true } },
          },
        },
      },
      orderBy: { usedAt: 'desc' },
    });

    let totalDiscountsGiven = 0;
    let totalSalesWithPromo = 0;
    const promoBreakdown: Record<string, { code: string; name: string; isVoucher: boolean; usageCount: number; totalDiscount: number; salesGenerated: number }> = {};
    const channelBreakdown: Record<string, { channelName: string; usageCount: number; totalDiscount: number }> = {};

    for (const u of usages) {
      totalDiscountsGiven += u.discountAmount;
      const orderTotal = u.salesOrder?.totalAmount || 0;
      totalSalesWithPromo += orderTotal;

      const promoId = u.promotionId;
      if (!promoBreakdown[promoId]) {
        promoBreakdown[promoId] = {
          code: u.promotion.code,
          name: u.promotion.name,
          isVoucher: u.promotion.isVoucher,
          usageCount: 0,
          totalDiscount: 0,
          salesGenerated: 0,
        };
      }
      promoBreakdown[promoId].usageCount += 1;
      promoBreakdown[promoId].totalDiscount += u.discountAmount;
      promoBreakdown[promoId].salesGenerated += orderTotal;

      const channelName = u.salesOrder?.salesChannel?.name || 'POS Store';
      if (!channelBreakdown[channelName]) {
        channelBreakdown[channelName] = { channelName, usageCount: 0, totalDiscount: 0 };
      }
      channelBreakdown[channelName].usageCount += 1;
      channelBreakdown[channelName].totalDiscount += u.discountAmount;
    }

    return {
      reportType: 'PROMOTION_AND_VOUCHER_USAGE',
      summary: {
        totalRedemptions: usages.length,
        totalDiscountsGiven: Number(totalDiscountsGiven.toFixed(2)),
        totalSalesGenerated: Number(totalSalesWithPromo.toFixed(2)),
      },
      promotionBreakdown: Object.values(promoBreakdown),
      channelBreakdown: Object.values(channelBreakdown),
      recentUsages: usages.slice(0, 50).map((u) => ({
        id: u.id,
        usedAt: u.usedAt,
        promotionCode: u.promotion.code,
        promotionName: u.promotion.name,
        isVoucher: u.promotion.isVoucher,
        voucherCode: u.promotion.voucherCode,
        discountAmount: u.discountAmount,
        orderNumber: u.salesOrder?.orderNumber,
        customerName: u.customer?.name || 'Pelanggan Umum',
      })),
    };
  }

  // =========================================================================
  // 8. LOYALTY REPORT
  // =========================================================================
  async getLoyaltyReport(organizationId: string, filter: ReportFilterDto, _allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const ledgers = await this.prisma.loyaltyPointLedger.findMany({
      where: {
        organizationId,
        createdAt: { gte: startDate, lte: endDate },
      },
      include: {
        customer: { select: { id: true, code: true, name: true, memberLevel: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const config = await this.prisma.loyaltyProgramConfig.findUnique({
      where: { organizationId },
    });
    const redeemRateValue = config?.redeemRateValue || 100;

    let totalPointsEarned = 0;
    let totalPointsRedeemed = 0;
    let totalDiscountsFromPoints = 0;

    const typeBreakdown: Record<string, { type: string; count: number; pointsTotal: number }> = {};

    for (const entry of ledgers) {
      if (entry.type === 'EARN') {
        totalPointsEarned += entry.points;
      } else if (entry.type === 'REDEEM') {
        totalPointsRedeemed += Math.abs(entry.points);
        totalDiscountsFromPoints += Math.abs(entry.points) * redeemRateValue;
      }

      const currentBreakdown = typeBreakdown[entry.type] || { type: entry.type, count: 0, pointsTotal: 0 };
      currentBreakdown.count += 1;
      currentBreakdown.pointsTotal += entry.points;
      typeBreakdown[entry.type] = currentBreakdown;
    }

    const customerAggregates = await this.prisma.customer.aggregate({
      where: { organizationId },
      _sum: { redeemablePoints: true },
    });

    const totalOutstandingPoints = customerAggregates._sum.redeemablePoints || 0;
    const totalOutstandingLiability = totalOutstandingPoints * redeemRateValue;

    return {
      reportType: 'LOYALTY_PROGRAM_REPORT',
      summary: {
        totalPointsEarned: Number(totalPointsEarned.toFixed(2)),
        totalPointsRedeemed: Number(totalPointsRedeemed.toFixed(2)),
        totalDiscountsFromPoints: Number(totalDiscountsFromPoints.toFixed(2)),
        totalOutstandingPoints: Number(totalOutstandingPoints.toFixed(2)),
        totalOutstandingLiability: Number(totalOutstandingLiability.toFixed(2)),
        currency: 'IDR',
      },
      transactionTypeBreakdown: Object.values(typeBreakdown),
      recentActivities: ledgers.slice(0, 50).map((l) => ({
        id: l.id,
        createdAt: l.createdAt,
        type: l.type,
        points: l.points,
        customerName: l.customer.name,
        customerTier: l.customer.memberLevel?.name || 'Standard',
        referenceDocNumber: l.referenceDocNumber,
        notes: l.notes,
      })),
    };
  }

  // =========================================================================
  // 9. PROFIT & LOSS REPORT
  // =========================================================================
  async getProfitAndLossReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
      status: { not: 'VOIDED' },
    };

    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }
    if (filter.warehouseId) where.warehouseId = filter.warehouseId;

    const orders = await this.prisma.salesOrder.findMany({
      where,
      include: {
        lines: {
          include: {
            product: { select: { id: true, code: true, name: true, categoryId: true, basePurchasePrice: true } },
          },
        },
      },
    });

    let totalRevenueGross = 0;
    let totalDiscounts = 0;
    let totalRevenueNet = 0;
    let totalTax = 0;
    let totalCOGS = 0;
    let totalServiceCharge = 0;
    let totalPackagingFee = 0;

    for (const order of orders) {
      totalRevenueGross += order.subtotal;
      totalDiscounts += order.discountAmount;
      totalRevenueNet += Math.max(0, order.subtotal - order.discountAmount);
      totalTax += order.taxAmount;
      totalServiceCharge += order.serviceChargeAmount || 0;
      totalPackagingFee += order.packagingFeeAmount || 0;

      for (const line of order.lines) {
        const lineCost = line.unitCost > 0 ? line.unitCost : (line.product.basePurchasePrice || 0);
        totalCOGS += lineCost * line.quantity;
      }
    }

    // M12: RESTAURANT FOOD WASTE & OPERATIONAL LOSSES
    const wasteWhere: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
    };
    if (filter.outletId) {
      wasteWhere.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      wasteWhere.outletId = { in: allowedOutletIds };
    }

    const foodWasteLogs = await this.prisma.foodWasteLog.findMany({
      where: wasteWhere,
      select: { totalCost: true, quantity: true },
    });

    const totalFoodWasteCost = foodWasteLogs.reduce((acc, log) => acc + Number(log.totalCost || 0), 0);
    const totalFoodWasteQty = foodWasteLogs.reduce((acc, log) => acc + Number(log.quantity || 0), 0);

    const grossProfit = Number(
      (totalRevenueNet + totalServiceCharge + totalPackagingFee - totalCOGS - totalFoodWasteCost).toFixed(2),
    );
    const totalNetTurnover = totalRevenueNet + totalServiceCharge + totalPackagingFee;
    const grossMarginPercent = totalNetTurnover > 0 ? (grossProfit / totalNetTurnover) * 100 : 0;

    return {
      reportType: 'PROFIT_AND_LOSS_REPORT',
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      summary: {
        totalOrdersCount: orders.length,
        totalRevenueGross: Number(totalRevenueGross.toFixed(2)),
        totalDiscounts: Number(totalDiscounts.toFixed(2)),
        totalRevenueNet: Number(totalRevenueNet.toFixed(2)),
        totalServiceCharge: Number(totalServiceCharge.toFixed(2)),
        totalPackagingFee: Number(totalPackagingFee.toFixed(2)),
        totalCOGS: Number(totalCOGS.toFixed(2)),
        totalFoodWasteCost: Number(totalFoodWasteCost.toFixed(2)),
        totalFoodWasteQty: Number(totalFoodWasteQty.toFixed(2)),
        grossProfit,
        grossMarginPercent: Number(grossMarginPercent.toFixed(2)),
        totalTaxCollected: Number(totalTax.toFixed(2)),
        currency: 'IDR',
      },
    };
  }

  // =========================================================================
  // HELPER: CSV EXPORT
  // =========================================================================
  private convertSalesToCsv(report: any): string {
    const headers = ['Order Number', 'Date', 'Outlet', 'Cashier', 'Customer', 'Total Amount', 'Status'];
    const rows = report.orders.map((o: any) =>
      [
        o.orderNumber,
        o.date,
        `"${o.outlet}"`,
        `"${o.cashier}"`,
        `"${o.customer}"`,
        o.total,
        o.status,
      ].join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }
}
