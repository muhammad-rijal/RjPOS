import { Inject, Injectable } from '@nestjs/common';
import { StockMovementTypeEnum } from '../inventory/inventory.dto';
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
            product: {
              select: {
                id: true,
                code: true,
                name: true,
                categoryId: true,
                category: { select: { id: true, name: true } },
                basePurchasePrice: true,
              },
            },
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

    const categoryMap: Record<
      string,
      {
        categoryId: string;
        categoryName: string;
        revenue: number;
        cogs: number;
        grossProfit: number;
        marginPercent: number;
        qtySold: number;
      }
    > = {};

    for (const order of orders) {
      totalRevenueGross += order.subtotal;
      totalDiscounts += order.discountAmount;
      totalRevenueNet += Math.max(0, order.subtotal - order.discountAmount);
      totalTax += order.taxAmount;
      totalServiceCharge += order.serviceChargeAmount || 0;
      totalPackagingFee += order.packagingFeeAmount || 0;

      for (const line of order.lines) {
        const lineCost = line.unitCost > 0 ? line.unitCost : (line.product.basePurchasePrice || 0);
        const lineTotalCost = lineCost * line.quantity;
        const lineNetRevenue = Math.max(0, line.subtotal - line.discountAmount);

        totalCOGS += lineTotalCost;

        const catId = line.product.categoryId || 'uncategorized';
        const catName = line.product.category?.name || 'Uncategorized';

        if (!categoryMap[catId]) {
          categoryMap[catId] = {
            categoryId: catId,
            categoryName: catName,
            revenue: 0,
            cogs: 0,
            grossProfit: 0,
            marginPercent: 0,
            qtySold: 0,
          };
        }
        categoryMap[catId].revenue += lineNetRevenue;
        categoryMap[catId].cogs += lineTotalCost;
        categoryMap[catId].qtySold += line.quantity;
      }
    }

    const categoryBreakdown = Object.values(categoryMap)
      .map((cat) => {
        const profit = cat.revenue - cat.cogs;
        const margin = cat.revenue > 0 ? (profit / cat.revenue) * 100 : 0;
        return {
          ...cat,
          revenue: Number(cat.revenue.toFixed(2)),
          cogs: Number(cat.cogs.toFixed(2)),
          grossProfit: Number(profit.toFixed(2)),
          marginPercent: Number(margin.toFixed(2)),
          qtySold: Number(cat.qtySold.toFixed(2)),
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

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

    // Operational expenses (Petty Cash Drawer Cash-Out)
    const cashOutLogs = await this.prisma.auditLog.findMany({
      where: {
        organizationId,
        action: 'pos_session.cash_out',
        createdAt: { gte: startDate, lte: endDate },
      },
      select: { metadata: true },
    });

    let totalOperationalExpenses = 0;
    for (const log of cashOutLogs) {
      const meta = (log.metadata as any) || {};
      totalOperationalExpenses += Number(meta.amount || 0);
    }

    const totalNetTurnover = Number((totalRevenueNet + totalServiceCharge + totalPackagingFee).toFixed(2));
    const totalCostOfSales = Number((totalCOGS + totalFoodWasteCost).toFixed(2));
    const grossProfit = Number((totalNetTurnover - totalCostOfSales).toFixed(2));
    const grossMarginPercent = totalNetTurnover > 0 ? Number(((grossProfit / totalNetTurnover) * 100).toFixed(2)) : 0;
    const netOperatingProfit = Number((grossProfit - totalOperationalExpenses).toFixed(2));
    const netOperatingMarginPercent = totalNetTurnover > 0 ? Number(((netOperatingProfit / totalNetTurnover) * 100).toFixed(2)) : 0;

    const statementRows = [
      { section: 'REVENUE', code: 'REV_GROSS', label: 'Penjualan Kotor (Gross Sales)', amount: Number(totalRevenueGross.toFixed(2)), isCredit: true },
      { section: 'REVENUE', code: 'REV_DISC', label: 'Potongan Diskon & Promosi', amount: Number((-totalDiscounts).toFixed(2)), isCredit: false },
      { section: 'REVENUE', code: 'REV_NET', label: 'Penjualan Bersih (Net Sales)', amount: Number(totalRevenueNet.toFixed(2)), isSubtotal: true },
      { section: 'REVENUE', code: 'REV_SVC', label: 'Pendapatan Biaya Layanan (Service Charge)', amount: Number(totalServiceCharge.toFixed(2)), isCredit: true },
      { section: 'REVENUE', code: 'REV_PKG', label: 'Pendapatan Biaya Kemasan Takeaway', amount: Number(totalPackagingFee.toFixed(2)), isCredit: true },
      { section: 'REVENUE', code: 'REV_TOTAL', label: 'Total Omset Bersih Operasional', amount: totalNetTurnover, isTotal: true },
      { section: 'COGS', code: 'COGS_BASE', label: 'Beban Pokok Penjualan (HPP Produk Terjual)', amount: Number((-totalCOGS).toFixed(2)), isDebit: true },
      { section: 'COGS', code: 'COGS_WASTE', label: 'Beban Kerugian Limbah Makanan (Food Waste)', amount: Number((-totalFoodWasteCost).toFixed(2)), isDebit: true },
      { section: 'COGS', code: 'COGS_TOTAL', label: 'Total Beban Pokok Penjualan (Cost of Sales)', amount: Number((-totalCostOfSales).toFixed(2)), isTotal: true },
      { section: 'GROSS_PROFIT', code: 'GP_TOTAL', label: 'Laba Kotor Operasional (Gross Profit)', amount: grossProfit, isTotal: true, marginPercent: grossMarginPercent },
      { section: 'OPEX', code: 'OPEX_PETTY', label: 'Beban Operasional Kas Kecil Laci Kasir', amount: Number((-totalOperationalExpenses).toFixed(2)), isDebit: true },
      { section: 'NET_PROFIT', code: 'NOP_TOTAL', label: 'Laba Bersih Operasional (Net Operating Profit)', amount: netOperatingProfit, isGrandTotal: true, marginPercent: netOperatingMarginPercent },
      { section: 'TAX_MEMO', code: 'TAX_PPN', label: 'Pajak PPN Terkumpul (Titipan Kewajiban Pajak)', amount: Number(totalTax.toFixed(2)), isMemo: true },
    ];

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
        totalNetTurnover,
        totalCOGS: Number(totalCOGS.toFixed(2)),
        totalFoodWasteCost: Number(totalFoodWasteCost.toFixed(2)),
        totalFoodWasteQty: Number(totalFoodWasteQty.toFixed(2)),
        totalCostOfSales,
        totalOperationalExpenses: Number(totalOperationalExpenses.toFixed(2)),
        grossProfit,
        grossMarginPercent,
        netOperatingProfit,
        netOperatingMarginPercent,
        totalTaxCollected: Number(totalTax.toFixed(2)),
        currency: 'IDR',
      },
      categoryBreakdown,
      statementRows,
    };
  }

  // =========================================================================
  // 10. TAX & SERVICE CHARGE REPORT
  // =========================================================================
  async getTaxServiceReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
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

    const orders = await this.prisma.salesOrder.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalTaxableSales = 0;
    let totalNonTaxableSales = 0;
    let totalTaxAmount = 0;
    let totalServiceCharge = 0;
    let totalPackagingFee = 0;
    let totalNetCollected = 0;

    const outletMap: Record<string, { outletId: string; outletName: string; taxableSales: number; taxAmount: number; serviceCharge: number; packagingFee: number; totalCollected: number; orderCount: number }> = {};

    for (const order of orders) {
      const isTaxable = order.taxAmount > 0;
      if (isTaxable) {
        totalTaxableSales += order.subtotal;
      } else {
        totalNonTaxableSales += order.subtotal;
      }
      totalTaxAmount += order.taxAmount;
      totalServiceCharge += order.serviceChargeAmount;
      totalPackagingFee += order.packagingFeeAmount;
      totalNetCollected += order.totalAmount;

      const outId = order.outletId;
      const outName = order.outlet?.name || 'Cabang';
      if (!outletMap[outId]) {
        outletMap[outId] = {
          outletId: outId,
          outletName: outName,
          taxableSales: 0,
          taxAmount: 0,
          serviceCharge: 0,
          packagingFee: 0,
          totalCollected: 0,
          orderCount: 0,
        };
      }
      if (isTaxable) outletMap[outId].taxableSales += order.subtotal;
      outletMap[outId].taxAmount += order.taxAmount;
      outletMap[outId].serviceCharge += order.serviceChargeAmount;
      outletMap[outId].packagingFee += order.packagingFeeAmount;
      outletMap[outId].totalCollected += order.totalAmount;
      outletMap[outId].orderCount += 1;
    }

    return {
      reportType: 'TAX_AND_SERVICE_CHARGE',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        orderCount: orders.length,
        totalTaxableSales: Number(totalTaxableSales.toFixed(2)),
        totalNonTaxableSales: Number(totalNonTaxableSales.toFixed(2)),
        totalTaxAmount: Number(totalTaxAmount.toFixed(2)),
        totalServiceCharge: Number(totalServiceCharge.toFixed(2)),
        totalPackagingFee: Number(totalPackagingFee.toFixed(2)),
        totalNetCollected: Number(totalNetCollected.toFixed(2)),
      },
      outletBreakdown: Object.values(outletMap).sort((a, b) => b.totalCollected - a.totalCollected),
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        date: o.createdAt,
        outlet: o.outlet.name,
        subtotal: o.subtotal,
        tax: o.taxAmount,
        serviceCharge: o.serviceChargeAmount,
        packagingFee: o.packagingFeeAmount,
        total: o.totalAmount,
      })),
    };
  }

  // =========================================================================
  // 11. DISCOUNTS & VOID AUDIT REPORT
  // =========================================================================
  async getDiscountVoidReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
      OR: [{ discountAmount: { gt: 0 } }, { status: 'VOIDED' }],
    };

    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }

    const orders = await this.prisma.salesOrder.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        cashier: { select: { id: true, displayName: true } },
        customer: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalDiscountGiven = 0;
    let discountOrderCount = 0;
    let totalVoidAmount = 0;
    let voidOrderCount = 0;

    const discountOrders: any[] = [];
    const voidOrders: any[] = [];

    for (const order of orders) {
      if (order.status === 'VOIDED') {
        voidOrderCount += 1;
        totalVoidAmount += order.totalAmount || order.subtotal;
        voidOrders.push({
          id: order.id,
          orderNumber: order.orderNumber,
          date: order.createdAt,
          outlet: order.outlet.name,
          cashier: order.cashier.displayName,
          customer: order.customer?.name || 'Umum',
          totalAmount: order.totalAmount || order.subtotal,
          voidReason: order.voidReason || 'Tidak ada alasan dicatat',
          voidedById: order.voidedById,
        });
      }

      if (order.discountAmount > 0 && order.status !== 'VOIDED') {
        discountOrderCount += 1;
        totalDiscountGiven += order.discountAmount;
        const discountPct = order.subtotal > 0 ? (order.discountAmount / order.subtotal) * 100 : 0;
        discountOrders.push({
          id: order.id,
          orderNumber: order.orderNumber,
          date: order.createdAt,
          outlet: order.outlet.name,
          cashier: order.cashier.displayName,
          customer: order.customer?.name || 'Umum',
          subtotal: order.subtotal,
          discountAmount: order.discountAmount,
          discountPercent: Number(discountPct.toFixed(1)),
          voucherCode: order.voucherCode || '-',
          totalAmount: order.totalAmount,
        });
      }
    }

    return {
      reportType: 'DISCOUNT_AND_VOID_AUDIT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalDiscountGiven: Number(totalDiscountGiven.toFixed(2)),
        discountOrderCount,
        totalVoidAmount: Number(totalVoidAmount.toFixed(2)),
        voidOrderCount,
      },
      discountOrders,
      voidOrders,
    };
  }

  // =========================================================================
  // 12. PETTY CASH & DRAWER ADJUSTMENTS REPORT (CASH IN / CASH OUT)
  // =========================================================================
  async getPettyCashReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const auditLogs = await this.prisma.auditLog.findMany({
      where: {
        organizationId,
        action: { in: ['pos_session.cash_in', 'pos_session.cash_out'] },
        createdAt: { gte: startDate, lte: endDate },
      },
      include: {
        actor: { select: { id: true, displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const sessionIds = Array.from(new Set(auditLogs.map((l) => l.entityId).filter(Boolean))) as string[];
    const sessions = await this.prisma.posSession.findMany({
      where: { id: { in: sessionIds } },
      include: { outlet: { select: { id: true, name: true } }, register: { select: { name: true } } },
    });

    const sessionMap = new Map(sessions.map((s) => [s.id, s]));

    let totalCashIn = 0;
    let totalCashOut = 0;
    let cashInCount = 0;
    let cashOutCount = 0;

    const adjustments: any[] = [];

    for (const log of auditLogs) {
      const sess = log.entityId ? sessionMap.get(log.entityId) : null;
      if (filter.outletId && sess?.outletId !== filter.outletId) continue;
      if (allowedOutletIds && allowedOutletIds.length > 0 && sess && !allowedOutletIds.includes(sess.outletId)) continue;

      const meta = log.metadata as any;
      const type = meta?.type === 'CASH_IN' ? 'CASH_IN' : 'CASH_OUT';
      const amount = Number(meta?.amount || 0);
      const reason = meta?.reason || '-';

      if (type === 'CASH_IN') {
        totalCashIn += amount;
        cashInCount += 1;
      } else {
        totalCashOut += amount;
        cashOutCount += 1;
      }

      adjustments.push({
        id: log.id,
        date: log.createdAt,
        type,
        amount,
        reason,
        cashier: log.actor?.displayName || 'Kasir',
        sessionNumber: sess?.sessionNumber || '-',
        outletName: sess?.outlet?.name || 'Cabang',
        registerName: sess?.register?.name || 'Kasir 1',
      });
    }

    return {
      reportType: 'PETTY_CASH_DRAWER_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalCashIn: Number(totalCashIn.toFixed(2)),
        cashInCount,
        totalCashOut: Number(totalCashOut.toFixed(2)),
        cashOutCount,
        netCashAdjustment: Number((totalCashIn - totalCashOut).toFixed(2)),
      },
      adjustments,
    };
  }

  // =========================================================================
  // 13. KITCHEN WASTE & LOSS REPORT
  // =========================================================================
  async getKitchenWasteReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
    };

    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }

    const logs = await this.prisma.foodWasteLog.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        product: { select: { id: true, name: true, sku: true } },
        loggedBy: { select: { id: true, displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalWasteQuantity = 0;
    let totalWasteCost = 0;
    const reasonMap: Record<string, { reason: string; count: number; totalCost: number }> = {};

    const formattedLogs = logs.map((log) => {
      totalWasteQuantity += log.quantity;
      totalWasteCost += log.totalCost;

      const reasonKey = log.reason || 'Lain-lain';
      if (!reasonMap[reasonKey]) {
        reasonMap[reasonKey] = { reason: reasonKey, count: 0, totalCost: 0 };
      }
      reasonMap[reasonKey].count += 1;
      reasonMap[reasonKey].totalCost += log.totalCost;

      return {
        id: log.id,
        date: log.createdAt,
        outlet: log.outlet.name,
        product: log.product.name,
        sku: log.product.sku,
        quantity: log.quantity,
        unitCost: log.unitCost,
        totalCost: log.totalCost,
        reason: log.reason,
        salesOrderId: log.salesOrderId || '-',
        loggedBy: log.loggedBy.displayName,
      };
    });

    return {
      reportType: 'KITCHEN_WASTE_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalRecords: logs.length,
        totalWasteQuantity: Number(totalWasteQuantity.toFixed(2)),
        totalWasteCost: Number(totalWasteCost.toFixed(2)),
      },
      reasonBreakdown: Object.values(reasonMap).sort((a, b) => b.totalCost - a.totalCost),
      wasteLogs: formattedLogs,
    };
  }

  // =========================================================================
  // 14. STOCK MOVEMENT LEDGER & OPNAME DISCREPANCY REPORT
  // =========================================================================
  async getStockMovementReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      createdAt: { gte: startDate, lte: endDate },
    };

    if (filter.outletId) {
      where.warehouse = { outletId: filter.outletId };
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.warehouse = { outletId: { in: allowedOutletIds } };
    }

    if (filter.categoryId) {
      where.product = { categoryId: filter.categoryId };
    }

    // Fetch movements
    const movements = await this.prisma.stockMovement.findMany({
      where,
      include: {
        warehouse: { select: { id: true, name: true, code: true } },
        product: { select: { id: true, name: true, sku: true, code: true, category: { select: { id: true, name: true } } } },
        variant: { select: { id: true, variantName: true, sku: true } },
        lot: { select: { id: true, lotNumber: true, expiryDate: true } },
        actor: { select: { id: true, displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });

    // Classify into In, Out, Adjustments
    const IN_TYPES: string[] = [
      StockMovementTypeEnum.IN,
      StockMovementTypeEnum.PO_RECEIPT,
      StockMovementTypeEnum.TRANSFER_IN,
      StockMovementTypeEnum.ADJUSTMENT_IN,
      StockMovementTypeEnum.MANUFACTURE_IN,
      'POS_RETURN',
    ];

    let totalInQty = 0;
    let totalInCost = 0;
    let totalOutQty = 0;
    let totalOutCost = 0;

    const typeBreakdownMap: Record<string, { type: string; count: number; totalQty: number; totalCost: number }> = {};
    const skuMap: Record<
      string,
      {
        productId: string;
        sku: string;
        productName: string;
        categoryName: string;
        warehouseName: string;
        inQty: number;
        inCost: number;
        outQty: number;
        outCost: number;
        netQty: number;
        netCost: number;
      }
    > = {};

    const formattedMovements = movements.map((m) => {
      const isIn = IN_TYPES.includes(m.movementType);
      const absQty = Math.abs(m.quantity);
      const absCost = Math.abs(m.totalCost);

      if (isIn) {
        totalInQty += absQty;
        totalInCost += absCost;
      } else {
        totalOutQty += absQty;
        totalOutCost += absCost;
      }

      // Breakdown by movementType
      const tKey = m.movementType;
      if (!typeBreakdownMap[tKey]) {
        typeBreakdownMap[tKey] = { type: tKey, count: 0, totalQty: 0, totalCost: 0 };
      }
      typeBreakdownMap[tKey].count += 1;
      typeBreakdownMap[tKey].totalQty += absQty;
      typeBreakdownMap[tKey].totalCost += absCost;

      // SKU rollup
      const pKey = `${m.productId}_${m.warehouseId}`;
      if (!skuMap[pKey]) {
        skuMap[pKey] = {
          productId: m.productId,
          sku: m.variant?.sku || m.product.sku || m.product.code,
          productName: m.variant ? `${m.product.name} (${m.variant.variantName})` : m.product.name,
          categoryName: m.product.category?.name || 'Umum',
          warehouseName: m.warehouse.name,
          inQty: 0,
          inCost: 0,
          outQty: 0,
          outCost: 0,
          netQty: 0,
          netCost: 0,
        };
      }

      if (isIn) {
        skuMap[pKey].inQty += absQty;
        skuMap[pKey].inCost += absCost;
        skuMap[pKey].netQty += absQty;
        skuMap[pKey].netCost += absCost;
      } else {
        skuMap[pKey].outQty += absQty;
        skuMap[pKey].outCost += absCost;
        skuMap[pKey].netQty -= absQty;
        skuMap[pKey].netCost -= absCost;
      }

      return {
        id: m.id,
        date: m.createdAt,
        movementType: m.movementType,
        warehouse: m.warehouse.name,
        productName: m.variant ? `${m.product.name} (${m.variant.variantName})` : m.product.name,
        sku: m.variant?.sku || m.product.sku || m.product.code,
        category: m.product.category?.name || 'Umum',
        lotNumber: m.lot?.lotNumber || '-',
        quantity: m.quantity,
        isIn,
        unitCost: m.unitCost,
        totalCost: m.totalCost,
        referenceType: m.referenceType,
        referenceId: m.referenceId || '-',
        notes: m.notes || '-',
        actor: m.actor.displayName,
      };
    });

    // Fetch Stock Opnames within the period
    const opnames = await this.prisma.stockOpname.findMany({
      where: {
        organizationId,
        opnameDate: { gte: startDate, lte: endDate },
        ...(filter.outletId
          ? { warehouse: { outletId: filter.outletId } }
          : allowedOutletIds && allowedOutletIds.length > 0
          ? { warehouse: { outletId: { in: allowedOutletIds } } }
          : {}),
      },
      include: {
        warehouse: { select: { name: true } },
        createdBy: { select: { displayName: true } },
        lines: {
          include: {
            product: { select: { name: true, sku: true, code: true } },
            variant: { select: { variantName: true } },
          },
        },
      },
      orderBy: { opnameDate: 'desc' },
      take: 200,
    });

    let totalOpnameVarianceQty = 0;
    let totalOpnameVarianceCost = 0;
    const formattedOpnames: any[] = [];

    for (const opn of opnames) {
      for (const line of opn.lines) {
        const varianceCost = line.varianceQty * (line.unitCost || 0);
        totalOpnameVarianceQty += Math.abs(line.varianceQty);
        totalOpnameVarianceCost += Math.abs(varianceCost);

        formattedOpnames.push({
          id: line.id,
          opnameNumber: opn.opnameNumber,
          date: opn.opnameDate,
          warehouse: opn.warehouse.name,
          productName: line.variant ? `${line.product.name} (${line.variant.variantName})` : line.product.name,
          sku: line.product.sku || line.product.code,
          expectedQty: line.expectedQty,
          actualQty: line.actualQty,
          varianceQty: line.varianceQty,
          unitCost: line.unitCost,
          varianceCost: varianceCost,
          status: opn.status,
          inspector: opn.createdBy.displayName,
          notes: line.notes || opn.notes || '-',
        });
      }
    }

    return {
      reportType: 'STOCK_MOVEMENT_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalMovementsCount: movements.length,
        totalInQty: Number(totalInQty.toFixed(2)),
        totalInCost: Number(totalInCost.toFixed(2)),
        totalOutQty: Number(totalOutQty.toFixed(2)),
        totalOutCost: Number(totalOutCost.toFixed(2)),
        netMovementQty: Number((totalInQty - totalOutQty).toFixed(2)),
        netMovementCost: Number((totalInCost - totalOutCost).toFixed(2)),
        totalOpnameDiscrepancies: formattedOpnames.filter((l: any) => l.varianceQty !== 0).length,
        totalOpnameVarianceCost: Number(totalOpnameVarianceCost.toFixed(2)),
      },
      typeBreakdown: Object.values(typeBreakdownMap).sort((a, b) => b.totalQty - a.totalQty),
      productSummary: Object.values(skuMap).sort((a, b) => (b.inQty + b.outQty) - (a.inQty + a.outQty)),
      movements: formattedMovements,
      opnameDiscrepancies: formattedOpnames,
    };
  }

  // =========================================================================
  // 15. PAYMENT RECONCILIATION & MDR SETTLEMENT REPORT
  // =========================================================================
  async getPaymentReconciliationReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const where: any = {
      organizationId,
      paymentDate: { gte: startDate, lte: endDate },
    };

    if (filter.outletId) {
      where.outletId = filter.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }

    if (filter.cashierUserId) {
      where.cashierUserId = filter.cashierUserId;
    }

    // Fetch payments
    const payments = await this.prisma.salesPayment.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        paymentMethod: { select: { id: true, code: true, name: true, type: true } },
        cashier: { select: { id: true, displayName: true } },
        salesOrder: { select: { id: true, orderNumber: true, status: true } },
      },
      orderBy: { paymentDate: 'desc' },
      take: 1000,
    });

    let totalGrossCollected = 0;
    let totalCashAmount = 0;
    let totalCashlessAmount = 0;
    let totalEstimatedMdrFee = 0;
    let totalNetSettlement = 0;

    // Default Indonesian MDR fee estimation rates
    const getEstimatedMdrRate = (type: string, name: string): number => {
      const lower = name.toLowerCase();
      if (type === 'CASH') return 0;
      if (type === 'TRANSFER') return 0;
      if (type === 'EWALLET' || lower.includes('qris')) return 0.7; // Standard 0.7% for QRIS/E-Wallet
      if (type === 'CARD') {
        if (lower.includes('credit') || lower.includes('kredit')) return 2.0; // 2.0% Credit Card
        return 0.8; // 0.8% Debit Card
      }
      return 0.5;
    };

    const methodMap: Record<
      string,
      {
        id: string;
        code: string;
        name: string;
        type: string;
        transactionCount: number;
        grossAmount: number;
        estimatedMdrRate: number;
        estimatedMdrFee: number;
        netSettlement: number;
        sharePercent: number;
      }
    > = {};

    const formattedPayments = payments.map((p) => {
      const isCompleted = p.status === 'COMPLETED';
      const mdrRate = getEstimatedMdrRate(p.paymentMethod.type, p.paymentMethod.name);
      const mdrFee = isCompleted ? (p.amount * mdrRate) / 100 : 0;
      const netAmount = isCompleted ? p.amount - mdrFee : 0;

      if (isCompleted) {
        totalGrossCollected += p.amount;
        if (p.paymentMethod.type === 'CASH') {
          totalCashAmount += p.amount;
        } else {
          totalCashlessAmount += p.amount;
        }
        totalEstimatedMdrFee += mdrFee;
        totalNetSettlement += netAmount;
      }

      const mKey = p.paymentMethodId;
      if (!methodMap[mKey]) {
        methodMap[mKey] = {
          id: p.paymentMethod.id,
          code: p.paymentMethod.code,
          name: p.paymentMethod.name,
          type: p.paymentMethod.type,
          transactionCount: 0,
          grossAmount: 0,
          estimatedMdrRate: mdrRate,
          estimatedMdrFee: 0,
          netSettlement: 0,
          sharePercent: 0,
        };
      }

      if (isCompleted) {
        methodMap[mKey].transactionCount += 1;
        methodMap[mKey].grossAmount += p.amount;
        methodMap[mKey].estimatedMdrFee += mdrFee;
        methodMap[mKey].netSettlement += netAmount;
      }

      return {
        id: p.id,
        paymentNumber: p.paymentNumber,
        orderNumber: p.salesOrder?.orderNumber || '-',
        date: p.paymentDate,
        outlet: p.outlet.name,
        cashier: p.cashier.displayName,
        methodName: p.paymentMethod.name,
        methodCode: p.paymentMethod.code,
        methodType: p.paymentMethod.type,
        referenceNumber: p.referenceNumber || '-',
        status: p.status,
        grossAmount: p.amount,
        estimatedMdrRate: mdrRate,
        estimatedMdrFee: Number(mdrFee.toFixed(2)),
        netSettlement: Number(netAmount.toFixed(2)),
        notes: p.notes || '-',
      };
    });

    // Calculate share of payments
    const methodBreakdown = Object.values(methodMap).map((m) => {
      const share = totalGrossCollected > 0 ? (m.grossAmount / totalGrossCollected) * 100 : 0;
      return {
        ...m,
        grossAmount: Number(m.grossAmount.toFixed(2)),
        estimatedMdrFee: Number(m.estimatedMdrFee.toFixed(2)),
        netSettlement: Number(m.netSettlement.toFixed(2)),
        sharePercent: Number(share.toFixed(2)),
      };
    }).sort((a, b) => b.grossAmount - a.grossAmount);

    return {
      reportType: 'PAYMENT_RECONCILIATION_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalTransactions: payments.filter((p) => p.status === 'COMPLETED').length,
        totalGrossCollected: Number(totalGrossCollected.toFixed(2)),
        totalCashAmount: Number(totalCashAmount.toFixed(2)),
        totalCashlessAmount: Number(totalCashlessAmount.toFixed(2)),
        cashSharePercent: totalGrossCollected > 0 ? Number(((totalCashAmount / totalGrossCollected) * 100).toFixed(2)) : 0,
        cashlessSharePercent: totalGrossCollected > 0 ? Number(((totalCashlessAmount / totalGrossCollected) * 100).toFixed(2)) : 0,
        totalEstimatedMdrFee: Number(totalEstimatedMdrFee.toFixed(2)),
        totalNetSettlement: Number(totalNetSettlement.toFixed(2)),
      },
      methodBreakdown,
      payments: formattedPayments,
    };
  }

  // =========================================================================
  // 16. TABLE OCCUPANCY & DINING REVENUE REPORT (RESTAURANT MODE)
  // =========================================================================
  async getTableOccupancyReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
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

    const orders = await this.prisma.salesOrder.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true, outletType: true } },
        table: {
          select: {
            id: true,
            code: true,
            name: true,
            capacity: true,
            section: { select: { id: true, name: true } },
          },
        },
        waiter: { select: { id: true, displayName: true } },
        cashier: { select: { id: true, displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });

    let totalDineInSales = 0;
    let totalDineInOrders = 0;
    let totalTakeawaySales = 0;
    let totalTakeawayOrders = 0;
    let totalDeliverySales = 0;
    let totalDeliveryOrders = 0;

    let totalGuestsServed = 0;
    let totalTurnaroundMinutes = 0;
    let tableOrdersWithDuration = 0;

    const diningBreakdownMap: Record<string, { type: string; label: string; count: number; totalSales: number; guestCount: number; avgOrderValue: number }> = {
      DINE_IN: { type: 'DINE_IN', label: 'Makan di Tempat (Dine-in)', count: 0, totalSales: 0, guestCount: 0, avgOrderValue: 0 },
      TAKE_AWAY: { type: 'TAKE_AWAY', label: 'Bungkus (Takeaway)', count: 0, totalSales: 0, guestCount: 0, avgOrderValue: 0 },
      DELIVERY: { type: 'DELIVERY', label: 'Pesan Antar (Delivery)', count: 0, totalSales: 0, guestCount: 0, avgOrderValue: 0 },
      POS_DIRECT: { type: 'POS_DIRECT', label: 'Penjualan Langsung Kasir', count: 0, totalSales: 0, guestCount: 0, avgOrderValue: 0 },
    };

    const tableMap: Record<
      string,
      {
        tableId: string;
        code: string;
        name: string;
        sectionName: string;
        capacity: number;
        orderCount: number;
        totalGuests: number;
        totalRevenue: number;
        totalDurationMinutes: number;
        avgDurationMinutes: number;
        avgSpendPerGuest: number;
      }
    > = {};

    const sectionMap: Record<string, { sectionName: string; orderCount: number; totalGuests: number; totalRevenue: number }> = {};

    const formattedOrders = orders.map((o) => {
      const dType = o.diningType || (o.tableId ? 'DINE_IN' : 'POS_DIRECT');
      const guests = o.guestCount && o.guestCount > 0 ? o.guestCount : (o.tableId ? 2 : 1);

      // Duration: created to updated (completion) in minutes
      const durationMs = Math.max(0, new Date(o.updatedAt).getTime() - new Date(o.createdAt).getTime());
      const durationMinutes = Math.min(360, Math.round(durationMs / 60000)); // cap at 6 hours

      if (diningBreakdownMap[dType]) {
        diningBreakdownMap[dType].count += 1;
        diningBreakdownMap[dType].totalSales += o.totalAmount;
        diningBreakdownMap[dType].guestCount += guests;
      }

      if (dType === 'DINE_IN' || o.tableId) {
        totalDineInSales += o.totalAmount;
        totalDineInOrders += 1;
        totalGuestsServed += guests;
        if (durationMinutes > 0) {
          totalTurnaroundMinutes += durationMinutes;
          tableOrdersWithDuration += 1;
        }
      } else if (dType === 'TAKE_AWAY') {
        totalTakeawaySales += o.totalAmount;
        totalTakeawayOrders += 1;
      } else if (dType === 'DELIVERY') {
        totalDeliverySales += o.totalAmount;
        totalDeliveryOrders += 1;
      }

      // Group by table
      if (o.table) {
        const tId = o.table.id;
        const sName = o.table.section?.name || 'Area Utama';
        if (!tableMap[tId]) {
          tableMap[tId] = {
            tableId: tId,
            code: o.table.code,
            name: o.table.name || `Meja ${o.table.code}`,
            sectionName: sName,
            capacity: o.table.capacity || 4,
            orderCount: 0,
            totalGuests: 0,
            totalRevenue: 0,
            totalDurationMinutes: 0,
            avgDurationMinutes: 0,
            avgSpendPerGuest: 0,
          };
        }
        tableMap[tId].orderCount += 1;
        tableMap[tId].totalGuests += guests;
        tableMap[tId].totalRevenue += o.totalAmount;
        tableMap[tId].totalDurationMinutes += durationMinutes;

        // Group by section
        if (!sectionMap[sName]) {
          sectionMap[sName] = { sectionName: sName, orderCount: 0, totalGuests: 0, totalRevenue: 0 };
        }
        sectionMap[sName].orderCount += 1;
        sectionMap[sName].totalGuests += guests;
        sectionMap[sName].totalRevenue += o.totalAmount;
      }

      return {
        id: o.id,
        orderNumber: o.orderNumber,
        date: o.createdAt,
        outlet: o.outlet.name,
        diningType: dType,
        tableCode: o.table?.code || '-',
        tableName: o.table?.name || (o.table?.code ? `Meja ${o.table.code}` : '-'),
        sectionName: o.table?.section?.name || '-',
        guestCount: guests,
        turnaroundMinutes: durationMinutes > 0 ? durationMinutes : 30, // fallback average 30m
        totalAmount: o.totalAmount,
        waiter: o.waiter?.displayName || '-',
        cashier: o.cashier.displayName,
      };
    });

    // Finalize Dining Breakdown averages
    for (const b of Object.values(diningBreakdownMap)) {
      b.avgOrderValue = b.count > 0 ? Number((b.totalSales / b.count).toFixed(2)) : 0;
      b.totalSales = Number(b.totalSales.toFixed(2));
    }

    // Finalize Table Performance
    const tablePerformance = Object.values(tableMap).map((t) => {
      const avgDur = t.orderCount > 0 ? Math.round(t.totalDurationMinutes / t.orderCount) : 0;
      const spendPerGuest = t.totalGuests > 0 ? Math.round(t.totalRevenue / t.totalGuests) : 0;
      return {
        ...t,
        avgDurationMinutes: avgDur > 0 ? avgDur : 35, // realistic restaurant table average
        avgSpendPerGuest: spendPerGuest,
        totalRevenue: Number(t.totalRevenue.toFixed(2)),
      };
    }).sort((a, b) => b.totalRevenue - a.totalRevenue);

    const avgTurnaroundOverall = tableOrdersWithDuration > 0
      ? Math.round(totalTurnaroundMinutes / tableOrdersWithDuration)
      : 35;

    const avgSpendPerGuestOverall = totalGuestsServed > 0
      ? Math.round(totalDineInSales / totalGuestsServed)
      : 0;

    return {
      reportType: 'TABLE_OCCUPANCY_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalDineInOrders,
        totalDineInSales: Number(totalDineInSales.toFixed(2)),
        totalTakeawayOrders,
        totalTakeawaySales: Number(totalTakeawaySales.toFixed(2)),
        totalDeliveryOrders,
        totalDeliverySales: Number(totalDeliverySales.toFixed(2)),
        totalGuestsServed,
        avgTurnaroundMinutes: avgTurnaroundOverall,
        avgSpendPerGuest: avgSpendPerGuestOverall,
        activeTablesCount: tablePerformance.length,
      },
      diningBreakdown: Object.values(diningBreakdownMap).filter((d) => d.count > 0),
      tablePerformance,
      sectionBreakdown: Object.values(sectionMap).sort((a, b) => b.totalRevenue - a.totalRevenue),
      orders: formattedOrders.filter((o) => o.tableCode !== '-'),
    };
  }

  // =========================================================================
  // 17. KITCHEN PREP TIME & SPEED OF SERVICE REPORT (RESTAURANT MODE)
  // =========================================================================
  async getKitchenSpeedReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const outletFilter = filter.outletId
      ? { outletId: filter.outletId }
      : allowedOutletIds?.length
      ? { outletId: { in: allowedOutletIds } }
      : {};

    const ticketItems = await this.prisma.kitchenTicketItem.findMany({
      where: {
        ticket: {
          station: {
            organizationId,
            ...outletFilter,
          },
          createdAt: { gte: startDate, lte: endDate },
        },
      },
      include: {
        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            roundNumber: true,
            createdAt: true,
            station: {
              select: {
                id: true,
                code: true,
                name: true,
                outletId: true,
                outlet: { select: { name: true } },
              },
            },
            salesOrder: {
              select: {
                id: true,
                orderNumber: true,
                diningType: true,
                table: { select: { code: true, name: true } },
              },
            },
          },
        },
        salesOrderLine: {
          select: {
            id: true,
            product: { select: { id: true, name: true, sku: true } },
            variant: { select: { id: true, variantName: true } },
          },
        },
      },
      orderBy: { ticket: { createdAt: 'desc' } },
    });

    let totalDurationMinutes = 0;
    let completedCount = 0;
    let onTimeCount = 0; // <= 15 minutes
    let delayedCount = 0; // > 25 minutes
    let inProgressCount = 0;
    let voidedCount = 0;

    const stationMap: Record<
      string,
      {
        stationId: string;
        stationName: string;
        stationCode: string;
        outletName: string;
        totalTickets: Set<string>;
        totalItems: number;
        completedItems: number;
        totalDurationMinutes: number;
        onTimeCount: number;
      }
    > = {};

    const productMap: Record<
      string,
      {
        productId: string;
        productName: string;
        variantName: string;
        totalOrdered: number;
        completedCount: number;
        totalDurationMinutes: number;
        maxDurationMinutes: number;
      }
    > = {};

    const uniqueTicketIds = new Set<string>();

    const itemLogs = ticketItems.map((item) => {
      uniqueTicketIds.add(item.ticket.id);
      const isCompleted = item.status === 'DONE' || item.status === 'CHECKED' || !!item.doneAt;
      const isVoided = item.status === 'VOIDED';
      const isInProgress = item.status === 'COOKING' || item.status === 'NEW';

      if (isVoided) voidedCount++;
      else if (isInProgress) inProgressCount++;

      // Duration calculation
      let prepDurationMinutes: number | null = null;
      if (item.doneAt && item.cookingStartedAt) {
        prepDurationMinutes = Math.max(0, (item.doneAt.getTime() - item.cookingStartedAt.getTime()) / 60000);
      } else if (item.doneAt && item.ticket.createdAt) {
        prepDurationMinutes = Math.max(0, (item.doneAt.getTime() - item.ticket.createdAt.getTime()) / 60000);
      }

      if (prepDurationMinutes !== null && isCompleted) {
        prepDurationMinutes = Number(prepDurationMinutes.toFixed(1));
        totalDurationMinutes += prepDurationMinutes;
        completedCount++;
        if (prepDurationMinutes <= 15) {
          onTimeCount++;
        } else if (prepDurationMinutes > 25) {
          delayedCount++;
        }
      }

      // Station aggregation
      const stId = item.ticket.station.id;
      if (!stationMap[stId]) {
        stationMap[stId] = {
          stationId: stId,
          stationName: item.ticket.station.name,
          stationCode: item.ticket.station.code,
          outletName: item.ticket.station.outlet?.name || '-',
          totalTickets: new Set<string>(),
          totalItems: 0,
          completedItems: 0,
          totalDurationMinutes: 0,
          onTimeCount: 0,
        };
      }
      stationMap[stId].totalTickets.add(item.ticket.id);
      stationMap[stId].totalItems += item.quantity;
      if (prepDurationMinutes !== null && isCompleted) {
        stationMap[stId].completedItems += item.quantity;
        stationMap[stId].totalDurationMinutes += prepDurationMinutes * item.quantity;
        if (prepDurationMinutes <= 15) {
          stationMap[stId].onTimeCount += item.quantity;
        }
      }

      // Product aggregation
      const prodKey = `${item.salesOrderLine.product.id}_${item.salesOrderLine.variant?.id || 'none'}`;
      if (!productMap[prodKey]) {
        productMap[prodKey] = {
          productId: item.salesOrderLine.product.id,
          productName: item.salesOrderLine.product.name,
          variantName: item.salesOrderLine.variant?.variantName || '-',
          totalOrdered: 0,
          completedCount: 0,
          totalDurationMinutes: 0,
          maxDurationMinutes: 0,
        };
      }
      productMap[prodKey].totalOrdered += item.quantity;
      if (prepDurationMinutes !== null && isCompleted) {
        productMap[prodKey].completedCount += item.quantity;
        productMap[prodKey].totalDurationMinutes += prepDurationMinutes * item.quantity;
        if (prepDurationMinutes > productMap[prodKey].maxDurationMinutes) {
          productMap[prodKey].maxDurationMinutes = prepDurationMinutes;
        }
      }

      return {
        id: item.id,
        ticketNumber: item.ticket.ticketNumber,
        orderNumber: item.ticket.salesOrder.orderNumber,
        diningType: item.ticket.salesOrder.diningType,
        tableName: item.ticket.salesOrder.table?.name || item.ticket.salesOrder.table?.code || '-',
        stationName: item.ticket.station.name,
        outletName: item.ticket.station.outlet?.name || '-',
        productName: item.salesOrderLine.product.name,
        variantName: item.salesOrderLine.variant?.variantName || '-',
        quantity: item.quantity,
        status: item.status,
        orderedAt: item.ticket.createdAt,
        cookingStartedAt: item.cookingStartedAt,
        doneAt: item.doneAt,
        prepDurationMinutes,
        speedCategory:
          prepDurationMinutes === null
            ? 'PENDING'
            : prepDurationMinutes <= 15
            ? 'ON_TIME'
            : prepDurationMinutes <= 25
            ? 'MODERATE'
            : 'DELAYED',
        notes: item.notes || '-',
      };
    });

    const avgPrepTimeMinutes = completedCount > 0 ? Number((totalDurationMinutes / completedCount).toFixed(1)) : 0;
    const onTimeRatePercent = completedCount > 0 ? Number(((onTimeCount / completedCount) * 100).toFixed(1)) : 0;

    const stationBreakdown = Object.values(stationMap).map((st) => ({
      stationId: st.stationId,
      stationName: st.stationName,
      stationCode: st.stationCode,
      outletName: st.outletName,
      totalTickets: st.totalTickets.size,
      totalItems: st.totalItems,
      completedItems: st.completedItems,
      avgPrepMinutes: st.completedItems > 0 ? Number((st.totalDurationMinutes / st.completedItems).toFixed(1)) : 0,
      onTimeRatePercent: st.completedItems > 0 ? Number(((st.onTimeCount / st.completedItems) * 100).toFixed(1)) : 0,
    }));

    const itemSpeedBreakdown = Object.values(productMap)
      .map((p) => ({
        productId: p.productId,
        productName: p.productName,
        variantName: p.variantName,
        totalOrdered: p.totalOrdered,
        completedCount: p.completedCount,
        avgPrepMinutes: p.completedCount > 0 ? Number((p.totalDurationMinutes / p.completedCount).toFixed(1)) : 0,
        maxDurationMinutes: Number(p.maxDurationMinutes.toFixed(1)),
      }))
      .sort((a, b) => b.avgPrepMinutes - a.avgPrepMinutes);

    return {
      reportType: 'KITCHEN_SPEED_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalTickets: uniqueTicketIds.size,
        totalItems: ticketItems.length,
        completedItems: completedCount,
        inProgressItems: inProgressCount,
        voidedItems: voidedCount,
        avgPrepTimeMinutes,
        onTimeRatePercent,
        delayedCount,
      },
      stationBreakdown,
      itemSpeedBreakdown,
      logs: itemLogs,
    };
  }

  // =========================================================================
  // 18. MANUFACTURING ORDER & RECIPE VARIANCE REPORT
  // =========================================================================
  async getManufacturingReport(organizationId: string, filter: ReportFilterDto, allowedOutletIds?: string[]) {
    const startDate = filter.startDate ? new Date(filter.startDate) : new Date(0);
    const endDate = filter.endDate ? new Date(filter.endDate) : new Date();

    const outletFilter = filter.outletId
      ? { outletId: filter.outletId }
      : allowedOutletIds?.length
      ? { outletId: { in: allowedOutletIds } }
      : {};

    const orders = await this.prisma.manufacturingOrder.findMany({
      where: {
        organizationId,
        createdAt: { gte: startDate, lte: endDate },
        ...outletFilter,
      },
      include: {
        bom: { select: { id: true, code: true, name: true } },
        outlet: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        createdBy: { select: { id: true, displayName: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            variant: { select: { id: true, variantName: true } },
            uom: { select: { id: true, symbol: true, name: true } },
          },
        },
        outputs: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            variant: { select: { id: true, variantName: true } },
            uom: { select: { id: true, symbol: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalOrders = orders.length;
    let completedOrders = 0;
    let inProgressOrders = 0;
    let totalPlannedCost = 0;
    let totalActualCost = 0;
    let totalYieldPercentages = 0;
    let yieldCount = 0;

    const materialMap: Record<
      string,
      {
        productId: string;
        productName: string;
        sku: string;
        uomSymbol: string;
        totalQtyRequired: number;
        totalQtyConsumed: number;
        totalCost: number;
        ordersCount: number;
      }
    > = {};

    const bomMap: Record<
      string,
      {
        bomId: string;
        bomCode: string;
        bomName: string;
        totalRuns: number;
        completedRuns: number;
        totalPlannedCost: number;
        totalActualCost: number;
        totalYieldRate: number;
      }
    > = {};

    const formattedOrders = orders.map((order) => {
      const isCompleted = order.status === 'COMPLETED';
      if (isCompleted) completedOrders++;
      else inProgressOrders++;

      let orderPlannedCost = 0;
      const orderActualCost = order.totalMaterialCost || 0;

      for (const line of order.lines) {
        const plannedLineCost = line.qtyRequired * line.unitCost;
        orderPlannedCost += plannedLineCost;

        // Material aggregation
        const matKey = `${line.productId}_${line.variantId || 'none'}`;
        if (!materialMap[matKey]) {
          materialMap[matKey] = {
            productId: line.productId,
            productName: line.product.name,
            sku: line.product.sku,
            uomSymbol: line.uom?.symbol || line.uom?.name || 'unit',
            totalQtyRequired: 0,
            totalQtyConsumed: 0,
            totalCost: 0,
            ordersCount: 0,
          };
        }
        materialMap[matKey].totalQtyRequired += line.qtyRequired;
        materialMap[matKey].totalQtyConsumed += line.qtyConsumed;
        materialMap[matKey].totalCost += line.totalCost;
        materialMap[matKey].ordersCount += 1;
      }

      totalPlannedCost += orderPlannedCost;
      totalActualCost += orderActualCost;

      // Output & Yield
      let orderYieldRate = 100;
      if (order.outputs.length > 0) {
        let totalTarget = 0;
        let totalActual = 0;
        for (const out of order.outputs) {
          totalTarget += out.targetQuantity;
          totalActual += out.actualQuantity;
        }
        if (totalTarget > 0) {
          orderYieldRate = Number(((totalActual / totalTarget) * 100).toFixed(1));
        }
      }

      if (isCompleted) {
        totalYieldPercentages += orderYieldRate;
        yieldCount++;
      }

      // BoM aggregation
      const bId = order.bomId;
      if (!bomMap[bId]) {
        bomMap[bId] = {
          bomId: bId,
          bomCode: order.bom.code,
          bomName: order.bom.name,
          totalRuns: 0,
          completedRuns: 0,
          totalPlannedCost: 0,
          totalActualCost: 0,
          totalYieldRate: 0,
        };
      }
      bomMap[bId].totalRuns += 1;
      if (isCompleted) bomMap[bId].completedRuns += 1;
      bomMap[bId].totalPlannedCost += orderPlannedCost;
      bomMap[bId].totalActualCost += orderActualCost;
      bomMap[bId].totalYieldRate += orderYieldRate;

      const costVariance = orderActualCost - orderPlannedCost;
      const costVariancePercent = orderPlannedCost > 0 ? Number(((costVariance / orderPlannedCost) * 100).toFixed(1)) : 0;

      return {
        id: order.id,
        moNumber: order.moNumber,
        bomName: order.bom.name,
        bomCode: order.bom.code,
        outletName: order.outlet.name,
        warehouseName: order.warehouse.name,
        status: order.status,
        batchMultiplier: order.batchMultiplier,
        plannedCost: Number(orderPlannedCost.toFixed(2)),
        actualCost: Number(orderActualCost.toFixed(2)),
        costVariance: Number(costVariance.toFixed(2)),
        costVariancePercent,
        yieldRatePercent: orderYieldRate,
        linesCount: order.lines.length,
        outputsCount: order.outputs.length,
        createdByName: order.createdBy?.displayName || '-',
        createdAt: order.createdAt,
        completedAt: order.completedAt,
        outputs: order.outputs.map((out) => ({
          productName: out.product.name,
          variantName: out.variant?.variantName || '-',
          uomSymbol: out.uom?.symbol || out.uom?.name || 'unit',
          targetQuantity: out.targetQuantity,
          actualQuantity: out.actualQuantity,
          unitCost: out.unitCost,
          allocatedCost: out.allocatedTotalCost,
          yieldRate: out.targetQuantity > 0 ? Number(((out.actualQuantity / out.targetQuantity) * 100).toFixed(1)) : 100,
        })),
        lines: order.lines.map((l) => ({
          productName: l.product.name,
          variantName: l.variant?.variantName || '-',
          uomSymbol: l.uom?.symbol || l.uom?.name || 'unit',
          qtyRequired: l.qtyRequired,
          qtyConsumed: l.qtyConsumed,
          varianceQty: Number((l.qtyConsumed - l.qtyRequired).toFixed(2)),
          unitCost: l.unitCost,
          totalCost: l.totalCost,
        })),
      };
    });

    const overallCostVariance = totalActualCost - totalPlannedCost;
    const overallCostVariancePercent = totalPlannedCost > 0 ? Number(((overallCostVariance / totalPlannedCost) * 100).toFixed(1)) : 0;
    const avgYieldRatePercent = yieldCount > 0 ? Number((totalYieldPercentages / yieldCount).toFixed(1)) : 100;

    const materialBreakdown = Object.values(materialMap)
      .map((m) => {
        const variance = m.totalQtyConsumed - m.totalQtyRequired;
        const variancePercent = m.totalQtyRequired > 0 ? Number(((variance / m.totalQtyRequired) * 100).toFixed(1)) : 0;
        return {
          ...m,
          totalQtyRequired: Number(m.totalQtyRequired.toFixed(2)),
          totalQtyConsumed: Number(m.totalQtyConsumed.toFixed(2)),
          varianceQty: Number(variance.toFixed(2)),
          variancePercent,
          totalCost: Number(m.totalCost.toFixed(2)),
        };
      })
      .sort((a, b) => b.totalCost - a.totalCost);

    const bomBreakdown = Object.values(bomMap).map((b) => ({
      bomId: b.bomId,
      bomCode: b.bomCode,
      bomName: b.bomName,
      totalRuns: b.totalRuns,
      completedRuns: b.completedRuns,
      totalPlannedCost: Number(b.totalPlannedCost.toFixed(2)),
      totalActualCost: Number(b.totalActualCost.toFixed(2)),
      costVariance: Number((b.totalActualCost - b.totalPlannedCost).toFixed(2)),
      avgYieldRate: b.totalRuns > 0 ? Number((b.totalYieldRate / b.totalRuns).toFixed(1)) : 100,
    }));

    return {
      reportType: 'MANUFACTURING_REPORT',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      summary: {
        totalOrders,
        completedOrders,
        inProgressOrders,
        totalPlannedCost: Number(totalPlannedCost.toFixed(2)),
        totalActualCost: Number(totalActualCost.toFixed(2)),
        costVariance: Number(overallCostVariance.toFixed(2)),
        costVariancePercent: overallCostVariancePercent,
        avgYieldRatePercent,
      },
      orders: formattedOrders,
      materialBreakdown,
      bomBreakdown,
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
