import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompanyService, type ApprovalScope } from '../company/company.service';
import {
  ClosePosSessionDto,
  OpenPosSessionDto,
  PosCashInOutDto,
} from './pos.dto';
import { getStartAndEndOfDayInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';

@Injectable()
export class PosSessionService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
  ) {}

  // -------------------------------------------------------------------------
  // OPEN POS SESSION (M3-001)
  // -------------------------------------------------------------------------

  async openSession(organizationId: string, cashierUserId: string, dto: OpenPosSessionDto) {
    // 1. Validate outlet & warehouse
    const outlet = await this.db.outlet.findFirst({
      where: { id: dto.outletId, organizationId },
    });
    if (!outlet) {
      throw new NotFoundException('Outlet not found');
    }

    if (outlet.status && outlet.status !== 'ACTIVE') {
      const statusLabels: Record<string, string> = {
        RENOVATION: 'Renovasi (Renovation)',
        TEMPORARILY_CLOSED: 'Tutup Sementara (Temporarily Closed)',
        COMING_SOON: 'Segera Hadir (Coming Soon)',
        INACTIVE: 'Tidak Aktif / Diarsipkan (Inactive)',
      };
      const statusLabel = statusLabels[outlet.status] || outlet.status;
      throw new BadRequestException(
        `Tidak dapat membuka sesi kasir karena status outlet "${outlet.name}" saat ini adalah ${statusLabel}. Hanya outlet Aktif yang dapat membuka sesi kasir.`,
      );
    }

    const warehouse = await this.db.warehouse.findFirst({
      where: { id: dto.warehouseId, organizationId, status: 'ACTIVE' },
    });
    if (!warehouse) {
      throw new NotFoundException('Active warehouse not found');
    }
    if (!warehouse.isSalesWarehouse) {
      throw new BadRequestException('Hanya gudang penjualan (Sales Warehouse) yang dapat digunakan untuk transaksi POS');
    }
    // ANM-36: sesi kasir terkunci pada gudang milik outlet sesi (AGENTS.md §2.2).
    if (warehouse.outletId !== dto.outletId) {
      throw new BadRequestException(
        `Gudang "${warehouse.name}" bukan milik outlet sesi. Pilih gudang penjualan outlet tersebut.`,
      );
    }

    const register = await this.db.register.findFirst({
      where: { id: dto.registerId, outletId: dto.outletId },
    });
    if (!register) {
      throw new NotFoundException('Register not found for this outlet');
    }
    // ANM-36: register nonaktif (termasuk REG-BACKOFFICE penampung dokumen backoffice) tidak bisa dipakai shift kasir.
    if (register.status === 'INACTIVE') {
      throw new BadRequestException(`Register "${register.name}" tidak aktif dan tidak dapat dipakai untuk membuka sesi kasir.`);
    }

    // 1b. Check POS Open Session Authorization Policy (ANM-31: kebijakan per outlet)
    const policy = await this.companyService.getPosAuthorizationPolicy(organizationId, dto.outletId);
    if (policy?.openSession?.required || dto.supervisorPin) {
      const allowedRoles = policy?.openSession?.allowedRoleCodes || ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
      const supervisorAuth = await this.verifySupervisor(
        organizationId,
        dto.supervisorPin,
        dto.supervisorUserId,
        allowedRoles,
        { outletId: dto.outletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Otorisasi Buka Sesi Kasir Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
    }

    // 2–4 dijalankan dalam satu transaksi berkunci (advisory lock per organisasi) agar
    // klik ganda / request bersamaan tidak lolos cek dan membuat >1 sesi OPEN pada
    // kasir atau register yang sama (juga mencegah bentrok nomor sesi).
    const session = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pos_session_open:${organizationId}`}))`;

      // 2. Check if cashier already has an OPEN session
      const existingCashierSession = await tx.posSession.findFirst({
        where: {
          organizationId,
          cashierUserId,
          status: 'OPEN',
        },
        include: { register: true, outlet: true },
      });
      if (existingCashierSession) {
        throw new BadRequestException(
          `Kasir sudah memiliki sesi aktif (${existingCashierSession.sessionNumber}) pada register "${existingCashierSession.register?.name || '-'}" di outlet ${existingCashierSession.outlet?.name || '-'}. Satu kasir hanya dapat membuka satu sesi aktif.`,
        );
      }

      // 2b. Check if the register is already in use by another cashier in an OPEN session
      const existingRegisterSession = await tx.posSession.findFirst({
        where: {
          organizationId,
          registerId: dto.registerId,
          status: 'OPEN',
        },
        include: { register: true, cashier: true },
      });
      if (existingRegisterSession) {
        const occupiedBy = existingRegisterSession.cashier?.displayName || existingRegisterSession.cashier?.email || 'Kasir lain';
        const registerName = existingRegisterSession.register?.name || 'Register';
        throw new BadRequestException(
          `Register "${registerName}" sedang digunakan oleh kasir ${occupiedBy} (Sesi: ${existingRegisterSession.sessionNumber}). Satu register tidak dapat digunakan bersamaan oleh kasir lain.`,
        );
      }

      // 3. Generate session number: SES-YYYYMMDD-XXXX using outlet's timezone
      const { startOfDay, dateStr } = getStartAndEndOfDayInTimezone(new Date(), outlet.timezone || DEFAULT_OUTLET_TIMEZONE);
      const sessionCount = await tx.posSession.count({
        where: {
          organizationId,
          createdAt: { gte: startOfDay },
        },
      });
      const sessionNumber = `SES-${dateStr}-${(sessionCount + 1).toString().padStart(4, '0')}`;

      // 4. Create POS Session
      return tx.posSession.create({
        data: {
          organizationId,
          outletId: dto.outletId,
          warehouseId: dto.warehouseId,
          registerId: dto.registerId,
          cashierUserId,
          sessionNumber,
          status: 'OPEN',
          openingCashFloat: dto.openingCashFloat ?? dto.openingBalance ?? 0,
          openedAt: new Date(),
        },
        include: {
          outlet: { select: { id: true, name: true, code: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          register: { select: { id: true, name: true, code: true } },
          cashier: { select: { id: true, displayName: true, email: true } },
        },
      });
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_session.open',
      entityType: 'PosSession',
      entityId: session.id,
      metadata: {
        sessionNumber: session.sessionNumber,
        openingCashFloat: dto.openingCashFloat,
        registerId: dto.registerId,
        warehouseId: dto.warehouseId,
      },
    });

    return session;
  }

  // -------------------------------------------------------------------------
  // LIST SESSIONS / QUERY (ACTIVE, CLOSED, ALL)
  // -------------------------------------------------------------------------

  async listSessions(
    organizationId: string,
    query: {
      status?: 'OPEN' | 'CLOSED' | 'ALL';
      warehouseId?: string;
      outletId?: string;
      allowedOutletIds?: string[];
      cashierUserId?: string;
    },
  ) {
    const where: any = { organizationId };
    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.warehouseId) where.warehouseId = query.warehouseId;
    if (query.outletId) {
      where.outletId = query.outletId;
    } else if (query.allowedOutletIds && query.allowedOutletIds.length > 0) {
      where.outletId = { in: query.allowedOutletIds };
    }
    if (query.cashierUserId) where.cashierUserId = query.cashierUserId;


    const sessions = await this.db.posSession.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true, code: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        register: { select: { id: true, name: true, code: true } },
        cashier: { select: { id: true, displayName: true, email: true } },
        supervisorApprovedBy: { select: { id: true, displayName: true, email: true } },
        salesOrders: {
          where: { status: 'COMPLETED' },
          select: {
            id: true,
            totalAmount: true,
            payments: {
              include: { paymentMethod: true },
            },
          },
        },
        salesReturns: {
          where: { status: 'COMPLETED' },
          select: {
            id: true,
            refundAmount: true,
            refundPaymentMethod: true,
          },
        },
        _count: { select: { salesOrders: true } },
      },
      orderBy: { openedAt: 'desc' },
    });

    return await Promise.all(
      sessions.map(async (s: any) => {
        let totalSales = 0;
        let cashSales = 0;
        let nonCashSales = 0;

        for (const order of s.salesOrders || []) {
          totalSales += order.totalAmount || 0;
          for (const p of order.payments || []) {
            if (p.paymentMethod?.type === 'CASH') {
              cashSales += p.amount || 0;
            } else {
              nonCashSales += p.amount || 0;
            }
          }
        }

        let totalRefunds = 0;
        for (const ret of s.salesReturns || []) {
          totalRefunds += ret.refundAmount || 0;
          if (ret.refundPaymentMethod?.type === 'CASH') {
            cashSales -= ret.refundAmount || 0;
          } else {
            nonCashSales -= ret.refundAmount || 0;
          }
        }

        // Cash In / Out Adjustments
        const cashAdjustLogs = await this.db.auditLog.findMany({
          where: {
            organizationId,
            entityType: 'PosSession',
            entityId: s.id,
            action: { in: ['pos_session.cash_in', 'pos_session.cash_out'] },
          },
        });

        let cashIn = 0;
        let cashOut = 0;
        for (const log of cashAdjustLogs) {
          const meta: any = log.metadata;
          if (meta?.type === 'CASH_IN') cashIn += Number(meta.amount || 0);
          if (meta?.type === 'CASH_OUT') cashOut += Number(meta.amount || 0);
        }

        const calculatedExpected = s.openingCashFloat + cashSales + cashIn - cashOut;
        const expectedBalance = s.closingCashExpected ?? calculatedExpected;
        const closingBalance = s.closingCashActual;
        const discrepancy = s.cashDifference ?? (closingBalance !== null && closingBalance !== undefined ? closingBalance - expectedBalance : null);

        return {
          ...s,
          openingBalance: s.openingCashFloat,
          closingBalance,
          expectedBalance,
          discrepancy,
          totalSales: totalSales - totalRefunds,
          cashSales,
          nonCashSales,
          cashIn,
          cashOut,
          totalTransactions: s._count?.salesOrders ?? 0,
        };
      }),
    );
  }

  async getActiveSessions(
    organizationId: string,
    warehouseId?: string,
    allowedOutletIds?: string[],
    outletId?: string,
  ) {
    return this.listSessions(organizationId, {
      status: 'OPEN',
      warehouseId,
      allowedOutletIds,
      outletId,
    });
  }

  async getCurrentCashierSession(organizationId: string, cashierUserId: string) {
    const session = await this.db.posSession.findFirst({
      where: {
        organizationId,
        cashierUserId,
        status: 'OPEN',
      },
      include: {
        outlet: { select: { id: true, name: true, code: true, logoUrl: true, address: true, phone: true } },
        warehouse: { select: { id: true, name: true, code: true, isSalesWarehouse: true, isDefault: true } },
        register: { select: { id: true, name: true, code: true, status: true } },
        cashier: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { openedAt: 'desc' },
    });

    return session || null;
  }

  async switchSessionWarehouse(
    organizationId: string,
    cashierUserId: string,
    sessionId: string,
    newWarehouseId: string,
  ) {
    const session = await this.db.posSession.findFirst({
      where: { id: sessionId, organizationId },
    });
    if (!session) {
      throw new NotFoundException('Session not found');
    }
    if (session.cashierUserId !== cashierUserId) {
      throw new ForbiddenException('Cannot modify session belonging to another user');
    }
    if (session.status !== 'OPEN') {
      throw new BadRequestException('Session is not open');
    }

    // Verify warehouse belongs to session outlet and is a sales warehouse
    const warehouse = await this.db.warehouse.findFirst({
      where: { id: newWarehouseId, organizationId, status: 'ACTIVE', outletId: session.outletId },
    });
    if (!warehouse) {
      throw new BadRequestException('Gudang tidak ditemukan atau bukan milik cabang outlet sesi aktif ini');
    }
    if (!warehouse.isSalesWarehouse) {
      throw new BadRequestException('Hanya gudang penjualan (Sales Warehouse) yang dapat dipilih untuk sesi kasir POS');
    }

    // Check active cart
    const activeCart = await this.db.posCart.findFirst({
      where: { posSessionId: sessionId, status: 'ACTIVE' },
      include: { lines: true },
    });

    if (activeCart && activeCart.lines.length > 0) {
      // Clear reservations from old warehouse and cart lines
      await this.db.stockReservation.deleteMany({ where: { cartId: activeCart.id } });
      await this.db.posCartLine.deleteMany({ where: { cartId: activeCart.id } });
      await this.db.posCart.update({
        where: { id: activeCart.id },
        data: {
          warehouseId: newWarehouseId,
          voucherCode: null,
          loyaltyPointsRedeemed: 0,
          loyaltyDiscountAmount: 0,
        },
      });
    } else if (activeCart) {
      await this.db.posCart.update({
        where: { id: activeCart.id },
        data: { warehouseId: newWarehouseId },
      });
    }

    // Update session warehouse
    const updated = await this.db.posSession.update({
      where: { id: sessionId },
      data: { warehouseId: newWarehouseId },
      include: {
        outlet: { select: { id: true, name: true, code: true, logoUrl: true, address: true, phone: true } },
        warehouse: { select: { id: true, name: true, code: true, isSalesWarehouse: true, isDefault: true } },
        register: { select: { id: true, name: true, code: true, status: true } },
        cashier: { select: { id: true, displayName: true, email: true } },
      },
    });

    return updated;
  }


  async getSessionById(organizationId: string, sessionId: string) {
    const session = await this.db.posSession.findFirst({
      where: { id: sessionId, organizationId },
      include: {
        outlet: true,
        warehouse: true,
        register: true,
        cashier: { select: { id: true, displayName: true, email: true } },
        supervisorApprovedBy: { select: { id: true, displayName: true, email: true } },
        paymentSummaries: {
          include: { paymentMethod: true },
        },
      },
    });

    if (!session) {
      throw new NotFoundException(`POS session ${sessionId} not found`);
    }

    return session;
  }

  // -------------------------------------------------------------------------
  // X-REPORT / REAL-TIME SESSION SUMMARY (M3-015)
  // -------------------------------------------------------------------------

  async getSessionSummary(organizationId: string, sessionId: string) {
    const session = await this.getSessionById(organizationId, sessionId);
    const isRestaurantOutlet = (session.outlet as any)?.outletType === 'RESTAURANT';

    // Aggregate sales orders in this session
    const salesOrders = await this.db.salesOrder.findMany({
      where: {
        posSessionId: sessionId,
        status: 'COMPLETED',
      },
      include: {
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true, barcode: true, baseUom: { select: { name: true, code: true } } } },
            uom: { select: { id: true, name: true, code: true } },
          },
        },
        customer: { select: { id: true, name: true, phone: true } },
        cashier: { select: { id: true, displayName: true, email: true } },
        payments: {
          include: { paymentMethod: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Aggregate sales returns in this session
    const salesReturns = await this.db.salesReturn.findMany({
      where: {
        posSessionId: sessionId,
        status: 'COMPLETED',
      },
      include: {
        refundPaymentMethod: true,
      },
    });

    let totalGrossSales = 0;
    let totalDiscounts = 0;
    let totalTaxes = 0;
    let totalNetSales = 0;
    let totalServiceCharge = 0;
    let totalPackagingFee = 0;

    const diningBreakdown = {
      dineIn: { orderCount: 0, totalAmount: 0 },
      takeaway: { orderCount: 0, totalAmount: 0 },
      delivery: { orderCount: 0, totalAmount: 0 },
      retail: { orderCount: 0, totalAmount: 0 },
    };

    const paymentTotals: Record<
      string,
      {
        paymentMethodId: string;
        name: string;
        type: string;
        totalReceived: number;
        totalRefunded: number;
        netAmount: number;
      }
    > = {};

    for (const order of salesOrders) {
      totalGrossSales += order.subtotal;
      totalDiscounts += order.discountAmount;
      totalTaxes += order.taxAmount;
      totalNetSales += order.totalAmount;
      if (isRestaurantOutlet) {
        totalServiceCharge += order.serviceChargeAmount || 0;
        totalPackagingFee += order.packagingFeeAmount || 0;

        // Dining type categorization
        if (order.diningType === 'DINE_IN') {
          diningBreakdown.dineIn.orderCount += 1;
          diningBreakdown.dineIn.totalAmount += order.totalAmount;
        } else if (order.diningType === 'TAKE_AWAY') {
          diningBreakdown.takeaway.orderCount += 1;
          diningBreakdown.takeaway.totalAmount += order.totalAmount;
        } else if (order.diningType === 'DELIVERY') {
          diningBreakdown.delivery.orderCount += 1;
          diningBreakdown.delivery.totalAmount += order.totalAmount;
        } else {
          diningBreakdown.retail.orderCount += 1;
          diningBreakdown.retail.totalAmount += order.totalAmount;
        }
      } else {
        diningBreakdown.retail.orderCount += 1;
        diningBreakdown.retail.totalAmount += order.totalAmount;
      }

      for (const p of order.payments) {
        let entry = paymentTotals[p.paymentMethodId];
        if (!entry) {
          entry = {
            paymentMethodId: p.paymentMethodId,
            name: p.paymentMethod.name,
            type: p.paymentMethod.type,
            totalReceived: 0,
            totalRefunded: 0,
            netAmount: 0,
          };
          paymentTotals[p.paymentMethodId] = entry;
        }
        entry.totalReceived += p.amount;
        entry.netAmount += p.amount;
      }
    }

    let totalRefunds = 0;
    for (const ret of salesReturns) {
      totalRefunds += ret.refundAmount;
      if (ret.refundPaymentMethodId && paymentTotals[ret.refundPaymentMethodId]) {
        const entry = paymentTotals[ret.refundPaymentMethodId]!;
        entry.totalRefunded += ret.refundAmount;
        entry.netAmount -= ret.refundAmount;
      }
    }

    // Cash In / Cash Out adjustments from audit logs
    const cashAdjustLogs = await this.db.auditLog.findMany({
      where: {
        organizationId,
        entityType: 'PosSession',
        entityId: sessionId,
        action: { in: ['pos_session.cash_in', 'pos_session.cash_out'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    let cashIn = 0;
    let cashOut = 0;
    const adjustments = cashAdjustLogs.map((l) => {
      const meta: any = l.metadata;
      const amt = Number(meta?.amount || 0);
      if (meta?.type === 'CASH_IN') cashIn += amt;
      if (meta?.type === 'CASH_OUT') cashOut += amt;
      return {
        id: l.id,
        type: meta?.type || 'CASH_IN',
        amount: amt,
        reason: meta?.reason || '-',
        createdAt: l.createdAt,
      };
    });

    // Cash specific calculations
    const cashMethod = Object.values(paymentTotals).find((pm) => pm.type === 'CASH');
    const cashSales = cashMethod ? cashMethod.totalReceived : 0;
    const cashRefunds = cashMethod ? cashMethod.totalRefunded : 0;
    const closingCashExpected = session.openingCashFloat + cashSales - cashRefunds + cashIn - cashOut;

    let nonCashSales = 0;
    for (const pm of Object.values(paymentTotals)) {
      if (pm.type !== 'CASH') {
        nonCashSales += pm.netAmount;
      }
    }

    // M12: Restaurant Mode Breakdown & Food Waste / Voids
    const voidedOrders = await this.db.salesOrder.findMany({
      where: {
        posSessionId: sessionId,
        status: 'VOIDED',
      },
      select: {
        id: true,
        orderNumber: true,
        totalAmount: true,
        voidReason: true,
        createdAt: true,
      },
    });

    const foodWasteLogs = await this.db.foodWasteLog.findMany({
      where: {
        organizationId,
        outletId: session.outletId,
        createdAt: {
          gte: session.openedAt,
          ...(session.closedAt ? { lte: session.closedAt } : {}),
        },
      },
      include: {
        product: { select: { id: true, name: true, sku: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalFoodWasteCost = foodWasteLogs.reduce((sum, w) => sum + Number(w.totalCost || 0), 0);
    const totalFoodWasteQty = foodWasteLogs.reduce((sum, w) => sum + Number(w.quantity || 0), 0);

    return {
      session: {
        id: session.id,
        sessionNumber: session.sessionNumber,
        status: session.status,
        openedAt: session.openedAt,
        closedAt: session.closedAt,
        openingCashFloat: session.openingCashFloat,
        openingBalance: session.openingCashFloat,
        closingCashExpected: session.closingCashExpected ?? closingCashExpected,
        expectedBalance: session.closingCashExpected ?? closingCashExpected,
        closingCashActual: session.closingCashActual,
        closingBalance: session.closingCashActual,
        cashDifference: session.cashDifference,
        discrepancy: session.cashDifference,
        closingNotes: session.closingNotes,
        cashier: session.cashier,
        supervisorApprovedBy: session.supervisorApprovedBy,
        outlet: { id: session.outlet.id, name: session.outlet.name, outletType: (session.outlet as any).outletType },
        warehouse: { id: session.warehouse.id, name: session.warehouse.name },
        register: { id: session.register.id, name: session.register.name },
      },
      // Root alias properties for frontend compatibility:
      openingBalance: session.openingCashFloat,
      openingCashFloat: session.openingCashFloat,
      cashSales,
      nonCashSales,
      cashIn,
      cashOut,
      totalSales: totalNetSales,
      expectedCash: closingCashExpected,
      salesSummary: {
        orderCount: salesOrders.length,
        totalGrossSales,
        totalDiscounts,
        totalTaxes,
        totalNetSales,
        totalServiceCharge,
        totalPackagingFee,
        returnCount: salesReturns.length,
        totalRefunds,
      },
      restaurantSummary: isRestaurantOutlet
        ? {
            totalServiceCharge,
            totalPackagingFee,
            diningBreakdown,
            foodWaste: {
              totalCount: foodWasteLogs.length,
              totalQty: totalFoodWasteQty,
              totalCost: totalFoodWasteCost,
              logs: foodWasteLogs.map((w) => ({
                id: w.id,
                productName: w.product?.name || '-',
                quantity: w.quantity,
                totalCost: w.totalCost,
                reason: w.reason,
                createdAt: w.createdAt,
              })),
            },
            voidedOrders: {
              totalCount: voidedOrders.length,
              totalAmount: voidedOrders.reduce((sum, v) => sum + Number(v.totalAmount || 0), 0),
              orders: voidedOrders,
            },
          }
        : null,
      transactions: salesOrders.map((order) => {
        const totalQty = (order.lines || []).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
        const itemCount = (order.lines || []).length;
        const paymentNames = (order.payments || []).map((p) => p.paymentMethod?.name || p.paymentMethod?.type || 'Other');
        return {
          id: order.id,
          orderNumber: order.orderNumber,
          createdAt: order.createdAt,
          itemCount,
          totalQty,
          subtotal: order.subtotal,
          discountAmount: order.discountAmount,
          taxAmount: order.taxAmount,
          totalAmount: order.totalAmount,
          paymentMethods: paymentNames,
          paymentMethodStr: paymentNames.join(', ') || '-',
          customerName: order.customer?.name || '-',
          cashierName: order.cashier?.displayName || order.cashier?.email || '-',
          lines: (order.lines || []).map((l: any) => ({
            id: l.id,
            productName: l.product?.name || l.productName || 'Item',
            productSku: l.product?.sku || '-',
            quantity: Number(l.quantity) || 0,
            unitPrice: Number(l.unitPrice) || 0,
            discountAmount: Number(l.discountAmount) || 0,
            taxAmount: Number(l.taxAmount) || 0,
            subtotal: Number(l.subtotal) || 0,
            uomName: l.uom?.name || l.uom?.code || l.product?.baseUom?.name || l.product?.baseUom?.code || 'Unit',
          })),
        };
      }),
      paymentBreakdown: Object.values(paymentTotals),
      adjustments,
      cashReconciliation: {
        openingCashFloat: session.openingCashFloat,
        cashSales,
        cashRefunds,
        cashIn,
        cashOut,
        expectedCashInDrawer: closingCashExpected,
        actualCashInDrawer: session.closingCashActual,
        cashDifference: session.cashDifference ?? (session.closingCashActual !== null && session.closingCashActual !== undefined ? session.closingCashActual - closingCashExpected : null),
      },
    };
  }

  // -------------------------------------------------------------------------
  // SUPERVISOR VALIDATION & OVERRIDE
  // -------------------------------------------------------------------------

  async verifySupervisor(
    organizationId: string,
    supervisorPin?: string,
    supervisorUserId?: string,
    allowedRoleCodes?: string[],
    scope?: ApprovalScope,
  ): Promise<{ authorized: boolean; supervisor?: { id: string; displayName: string } }> {
    return this.companyService.verifyRolePin(
      organizationId,
      supervisorPin,
      allowedRoleCodes,
      supervisorUserId,
      scope,
    );
  }

  // -------------------------------------------------------------------------
  // CLOSE POS SESSION (M3-002, BR-009 Multi-Cashier Closing Guard, M3-008, M3-009)
  // -------------------------------------------------------------------------

  async closeSession(
    organizationId: string,
    cashierUserId: string,
    sessionId: string,
    dto: ClosePosSessionDto,
  ) {
    const session = await this.db.posSession.findFirst({
      where: { id: sessionId, organizationId },
      include: {
        warehouse: true,
        outlet: true,
      },
    });

    if (!session) {
      throw new NotFoundException(`POS session ${sessionId} not found`);
    }

    if (session.status !== 'OPEN') {
      throw new BadRequestException(`POS session is already ${session.status}`);
    }

    // M12-024: Restaurant Mode Shift Close Guard (Open Bill Check)
    if (session.outlet?.outletType === 'RESTAURANT') {
      const activeOpenOrdersCount = await this.db.salesOrder.count({
        where: {
          organizationId,
          outletId: session.outletId,
          status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
          diningType: { in: ['DINE_IN', 'TAKE_AWAY', 'DELIVERY'] as any },
        },
      });

      const occupiedTablesCount = await this.db.restaurantTable.count({
        where: {
          organizationId,
          outletId: session.outletId,
          status: 'OCCUPIED',
        },
      });

      const totalOpenRestaurantOrders = Math.max(activeOpenOrdersCount, occupiedTablesCount);

      if (totalOpenRestaurantOrders > 0) {
        const activeSessionsInOutlet = await this.db.posSession.count({
          where: {
            organizationId,
            outletId: session.outletId,
            status: 'OPEN',
          },
        });

        if (activeSessionsInOutlet <= 1) {
          throw new BadRequestException(
            `Tidak dapat menutup shift kasir terakhir (M12-024). Masih terdapat ${totalOpenRestaurantOrders} meja/tagihan aktif (Open Bill) di restoran ini. Selesaikan (bayar) atau batalkan seluruh tagihan aktif terlebih dahulu sebelum menutup shift terakhir.`,
          );
        }
      }
    }

    // Calculate cash reconciliation & discrepancy first
    const summary = await this.getSessionSummary(organizationId, sessionId);
    const closingCashExpected = summary.cashReconciliation.expectedCashInDrawer;
    const actualEndingCash = dto.closingCashActual ?? dto.actualEndingBalance ?? 0;
    const cashDifference = actualEndingCash - closingCashExpected;
    const hasDiscrepancy = Math.abs(cashDifference) > 0.01;

    // Check active sessions in warehouse
    const activeSessionsInWarehouse = await this.db.posSession.count({
      where: {
        organizationId,
        warehouseId: session.warehouseId,
        status: 'OPEN',
      },
    });

    // Check held carts for this session (Pesanan Tertahan)
    const heldCartsCount = await this.db.posCart.count({
      where: {
        organizationId,
        posSessionId: sessionId,
        status: 'HOLD',
      },
    });

    // POS Authorization Policy evaluation (ANM-31: kebijakan per outlet sesi)
    const policy = await this.companyService.getPosAuthorizationPolicy(organizationId, session.outletId);
    let requireSupervisorAuth = false;
    let authReason = '';
    let allowedRoles = ['ADMIN', 'SUPER_ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
    const approvalScope = { outletId: session.outletId };
    // ANM-40: kewenangan kasir dinilai dari role kebijakan + cakupan outlet, bukan daftar role tetap.
    const cashierIsApprover = (roles: string[]) =>
      this.companyService.actorHasApproverRole(organizationId, cashierUserId, roles, approvalScope);

    if (policy.closeSession?.required) {
      requireSupervisorAuth = true;
      allowedRoles = policy.closeSession.allowedRoleCodes || allowedRoles;
      authReason = 'Kebijakan Toko: Setiap penutupan sesi kasir wajib diotorisasi supervisor.';
    } else if (policy.discrepancyOnly?.required && hasDiscrepancy) {
      requireSupervisorAuth = true;
      allowedRoles = policy.discrepancyOnly.allowedRoleCodes || allowedRoles;
      authReason = `Terdapat selisih kas fisik (Selisih: Rp ${cashDifference.toLocaleString()}): Wajib otorisasi supervisor sebelum sesi dapat ditutup.`;
    } else if (heldCartsCount > 0) {
      requireSupervisorAuth = true;
      authReason = `Terdapat ${heldCartsCount} pesanan tertahan (Held Cart) yang belum diselesaikan: Penutupan sesi memerlukan otorisasi supervisor.`;
    } else if (activeSessionsInWarehouse === 1 && !(await cashierIsApprover(allowedRoles))) {
      requireSupervisorAuth = true;
      authReason = 'Multi-Cashier Closing Guard (BR-009): Penutupan sesi kasir terakhir/satu-satunya di outlet ini memerlukan otorisasi supervisor.';
    }

    let supervisorApprovedById: string | null = null;

    if (requireSupervisorAuth || dto.supervisorPin) {
      // ANM-40: tanpa PIN, kasir hanya boleh menyetujui sendiri bila memegang role yang diizinkan kebijakan
      // untuk alasan ini dan berwenang di outlet sesi; selisih kas / pesanan tertahan tetap wajib PIN.
      if (
        !dto.supervisorPin &&
        !hasDiscrepancy &&
        heldCartsCount === 0 &&
        (await cashierIsApprover(allowedRoles))
      ) {
        supervisorApprovedById = cashierUserId;
      } else {
        const supervisorAuth = await this.verifySupervisor(
          organizationId,
          dto.supervisorPin,
          dto.supervisorUserId,
          allowedRoles,
          approvalScope,
        );

        if (!supervisorAuth.authorized) {
          throw new ForbiddenException(
            `${authReason || 'Otorisasi Tutup Sesi Kasir Gagal'}: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
          );
        }

        supervisorApprovedById = supervisorAuth.supervisor?.id ?? null;
      }
    }

    // Save payment method summaries
    if (dto.paymentSummaries && dto.paymentSummaries.length > 0) {
      for (const ps of dto.paymentSummaries) {
        const expectedForMethod =
          summary.paymentBreakdown.find((p) => p.paymentMethodId === ps.paymentMethodId)
            ?.netAmount ?? (ps.paymentMethodId === 'CASH' ? closingCashExpected : 0);

        await this.db.posSessionPaymentSummary.upsert({
          where: {
            posSessionId_paymentMethodId: {
              posSessionId: sessionId,
              paymentMethodId: ps.paymentMethodId,
            },
          },
          create: {
            posSessionId: sessionId,
            paymentMethodId: ps.paymentMethodId,
            actualAmount: ps.actualAmount,
            expectedAmount: expectedForMethod,
            differenceAmount: ps.actualAmount - expectedForMethod,
            notes: ps.notes ?? null,
          },
          update: {
            actualAmount: ps.actualAmount,
            expectedAmount: expectedForMethod,
            differenceAmount: ps.actualAmount - expectedForMethod,
            notes: ps.notes ?? null,
          },
        });
      }
    }

    // Close any active carts or release abandoned cart stock reservations
    const activeCarts = await this.db.posCart.findMany({
      where: { posSessionId: sessionId, status: 'ACTIVE' },
    });
    for (const cart of activeCarts) {
      await this.db.posCart.update({
        where: { id: cart.id },
        data: { status: 'CANCELLED' },
      });
      // Release reservation
      await this.db.stockReservation.updateMany({
        where: { cartId: cart.id, status: 'ACTIVE' },
        data: { status: 'RELEASED' },
      });
    }

    // Update POS Session to CLOSED
    const closedSession = await this.db.posSession.update({
      where: { id: sessionId },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closingCashExpected,
        closingCashActual: actualEndingCash,
        cashDifference,
        closingNotes: dto.closingNotes ?? null,
        supervisorApprovedById,
        reconciledById: cashierUserId,
      },
      include: {
        outlet: true,
        warehouse: true,
        register: true,
        cashier: { select: { id: true, displayName: true, email: true } },
        supervisorApprovedBy: { select: { id: true, displayName: true, email: true } },
        paymentSummaries: { include: { paymentMethod: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_session.close',
      entityType: 'PosSession',
      entityId: session.id,
      metadata: {
        sessionNumber: session.sessionNumber,
        closingCashExpected,
        closingCashActual: dto.closingCashActual,
        cashDifference,
        isDiscrepancy: Math.abs(cashDifference) > 0.01,
        supervisorApprovedById,
        activeSessionsAtClose: activeSessionsInWarehouse,
      },
    });

    return {
      message: 'POS Session successfully closed (Z-Report generated)',
      session: closedSession,
      summary: await this.getSessionSummary(organizationId, sessionId),
    };
  }

  // -------------------------------------------------------------------------
  // CASH DRAWER ADJUSTMENT (CASH IN / CASH OUT - M3-014)
  // -------------------------------------------------------------------------

  async recordCashAdjustment(
    organizationId: string,
    cashierUserId: string,
    sessionId: string,
    dto: PosCashInOutDto,
  ) {
    const session = await this.db.posSession.findFirst({
      where: { id: sessionId, organizationId, status: 'OPEN' },
    });
    if (!session) {
      throw new NotFoundException('Active POS session not found');
    }

    // Kebijakan "Kas Masuk / Keluar Sesi" (posAuth.cashAdjust) per outlet sesi. Bila wajib: pelaku dengan peran
    // approver boleh langsung; selain itu wajib PIN approver yang berwenang di outlet sesi.
    const approvalScope = { outletId: session.outletId };
    const posPolicy = await this.companyService.getPosAuthorizationPolicy(organizationId, session.outletId);
    const cashRule = posPolicy?.cashAdjust;
    const cashRoles: string[] = cashRule?.allowedRoleCodes?.length
      ? cashRule.allowedRoleCodes
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
    let approvedBy: { id: string; displayName: string } | undefined;
    if (dto.supervisorPin) {
      const auth = await this.companyService.verifyRolePin(organizationId, dto.supervisorPin, cashRoles, dto.supervisorUserId, approvalScope);
      if (!auth.authorized || !auth.supervisor) {
        throw new ForbiddenException(`Kas Masuk/Keluar Gagal: PIN tidak valid atau tidak memiliki wewenang dari role [${cashRoles.join(', ')}].`);
      }
      approvedBy = auth.supervisor;
    } else if (cashRule?.required) {
      const actorIsApprover = await this.companyService.actorHasApproverRole(organizationId, cashierUserId, cashRoles, approvalScope);
      if (!actorIsApprover) {
        throw new ForbiddenException(
          `Kas Masuk/Keluar wajib otorisasi: masukkan PIN approver dengan role [${cashRoles.join(', ')}] yang berwenang di outlet sesi ini.`,
        );
      }
    }

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: `pos_session.${dto.type.toLowerCase()}`,
      entityType: 'PosSession',
      entityId: session.id,
      metadata: {
        type: dto.type,
        amount: dto.amount,
        reason: dto.reason,
        ...(approvedBy ? { approvedById: approvedBy.id, approvedByName: approvedBy.displayName } : {}),
      },
    });

    return {
      message: `Cash ${dto.type === 'CASH_IN' ? 'In' : 'Out'} recorded successfully`,
      type: dto.type,
      amount: dto.amount,
      reason: dto.reason,
      timestamp: new Date().toISOString(),
    };
  }
}
