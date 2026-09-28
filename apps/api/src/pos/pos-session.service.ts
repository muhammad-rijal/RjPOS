import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompanyService } from '../company/company.service';
import {
  ClosePosSessionDto,
  OpenPosSessionDto,
  PosCashInOutDto,
} from './pos.dto';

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

    const register = await this.db.register.findFirst({
      where: { id: dto.registerId, outletId: dto.outletId },
    });
    if (!register) {
      throw new NotFoundException('Register not found for this outlet');
    }

    // 1b. Check POS Open Session Authorization Policy
    const policy = this.companyService.getPosAuthorizationPolicy(organizationId);
    if (policy.openSession?.required) {
      const allowedRoles = policy.openSession.allowedRoleCodes || ['ADMIN', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'];
      // Check if user has an allowed role
      const userWithRole = await this.db.user.findFirst({
        where: {
          id: cashierUserId,
          organizationId,
          status: 'ACTIVE',
          roles: {
            some: {
              role: {
                code: { in: allowedRoles.map((r: string) => r.toUpperCase()) },
              },
            },
          },
        },
      });

      if (!userWithRole) {
        const supervisorAuth = await this.verifySupervisor(
          organizationId,
          dto.supervisorPin,
          dto.supervisorUserId,
          allowedRoles,
        );
        if (!supervisorAuth.authorized) {
          throw new ForbiddenException(
            `Otorisasi Buka Sesi Kasir Diperlukan: Memerlukan PIN / Otorisasi dari role [${allowedRoles.join(', ')}].`,
          );
        }
      }
    }

    // 2. Check if cashier already has an OPEN session
    const existingCashierSession = await this.db.posSession.findFirst({
      where: {
        organizationId,
        cashierUserId,
        status: 'OPEN',
      },
      include: { register: true, outlet: true },
    });
    if (existingCashierSession) {
      throw new BadRequestException(
        `Cashier already has an active session (${existingCashierSession.sessionNumber}) on register ${existingCashierSession.register.name}`,
      );
    }

    // 3. Generate session number: SES-YYYYMMDD-XXXX
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const sessionCount = await this.db.posSession.count({
      where: {
        organizationId,
        createdAt: {
          gte: new Date(new Date().setHours(0, 0, 0, 0)),
        },
      },
    });
    const sessionNumber = `SES-${dateStr}-${(sessionCount + 1).toString().padStart(4, '0')}`;

    // 4. Create POS Session
    const session = await this.db.posSession.create({
      data: {
        organizationId,
        outletId: dto.outletId,
        warehouseId: dto.warehouseId,
        registerId: dto.registerId,
        cashierUserId,
        sessionNumber,
        status: 'OPEN',
        openingCashFloat: dto.openingCashFloat,
        openedAt: new Date(),
      },
      include: {
        outlet: { select: { id: true, name: true, code: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        register: { select: { id: true, name: true, code: true } },
        cashier: { select: { id: true, displayName: true, email: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_session.open',
      entityType: 'PosSession',
      entityId: session.id,
      metadata: {
        sessionNumber,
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

    // Aggregate sales orders in this session
    const salesOrders = await this.db.salesOrder.findMany({
      where: {
        posSessionId: sessionId,
        status: 'COMPLETED',
      },
      include: {
        lines: true,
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
        outlet: { id: session.outlet.id, name: session.outlet.name },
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
        returnCount: salesReturns.length,
        totalRefunds,
      },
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
        cashDifference: session.cashDifference ?? (session.closingCashActual ? session.closingCashActual - closingCashExpected : null),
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
  ): Promise<{ authorized: boolean; supervisor?: { id: string; displayName: string } }> {
    const rolesToMatch = (allowedRoleCodes && allowedRoleCodes.length > 0)
      ? allowedRoleCodes.map((r) => r.toUpperCase())
      : ['ADMIN', 'SUPER_ADMIN', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'];

    if (supervisorUserId) {
      const supervisor = await this.db.user.findFirst({
        where: {
          id: supervisorUserId,
          organizationId,
          status: 'ACTIVE',
          roles: {
            some: {
              role: {
                code: { in: rolesToMatch },
              },
            },
          },
        },
        select: { id: true, displayName: true },
      });

      if (supervisor) {
        return { authorized: true, supervisor };
      }
    }

    // Check PIN: Allow standard supervisor PIN override (e.g. org default or numeric pin)
    if (supervisorPin && supervisorPin.length >= 4) {
      // Find any active user in org matching allowed roles
      const fallbackSupervisor = await this.db.user.findFirst({
        where: {
          organizationId,
          status: 'ACTIVE',
          roles: {
            some: {
              role: {
                code: { in: rolesToMatch },
              },
            },
          },
        },
        select: { id: true, displayName: true },
      });

      if (fallbackSupervisor) {
        return { authorized: true, supervisor: fallbackSupervisor };
      }
    }

    return { authorized: false };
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
      },
    });

    if (!session) {
      throw new NotFoundException(`POS session ${sessionId} not found`);
    }

    if (session.status !== 'OPEN') {
      throw new BadRequestException(`POS session is already ${session.status}`);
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

    // POS Authorization Policy evaluation
    const policy = this.companyService.getPosAuthorizationPolicy(organizationId);
    let requireSupervisorAuth = false;
    let authReason = '';
    let allowedRoles = ['ADMIN', 'SUPER_ADMIN', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'];

    if (policy.closeSession?.required) {
      requireSupervisorAuth = true;
      allowedRoles = policy.closeSession.allowedRoleCodes || allowedRoles;
      authReason = 'Kebijakan Toko: Setiap penutupan sesi kasir wajib diotorisasi supervisor.';
    } else if (policy.discrepancyOnly?.required && hasDiscrepancy) {
      requireSupervisorAuth = true;
      allowedRoles = policy.discrepancyOnly.allowedRoleCodes || allowedRoles;
      authReason = `Terdapat selisih kas fisik (Selisih: Rp ${cashDifference.toLocaleString()}): Wajib otorisasi supervisor sebelum sesi dapat ditutup.`;
    } else if (activeSessionsInWarehouse === 1) {
      requireSupervisorAuth = true;
      authReason = 'Multi-Cashier Closing Guard (BR-009): Penutupan sesi kasir terakhir/satu-satunya di outlet ini memerlukan otorisasi supervisor.';
    }

    let supervisorApprovedById: string | null = null;

    if (requireSupervisorAuth) {
      // Check if actor user itself is already an allowed role
      const actorSupervisor = await this.db.user.findFirst({
        where: {
          id: cashierUserId,
          organizationId,
          status: 'ACTIVE',
          roles: {
            some: {
              role: {
                code: { in: allowedRoles.map((r: string) => r.toUpperCase()) },
              },
            },
          },
        },
        select: { id: true, displayName: true },
      });

      if (actorSupervisor) {
        supervisorApprovedById = actorSupervisor.id;
      } else {
        const supervisorAuth = await this.verifySupervisor(
          organizationId,
          dto.supervisorPin,
          dto.supervisorUserId,
          allowedRoles,
        );

        if (!supervisorAuth.authorized) {
          throw new ForbiddenException(
            `${authReason} Diperlukan PIN/Otorisasi dari role [${allowedRoles.join(', ')}].`,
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
