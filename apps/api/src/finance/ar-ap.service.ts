import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AllocatePaymentDto, ArQueryDto } from './finance.dto';

const ArStatus = {
  OPEN: 'OPEN',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  OVERDUE: 'OVERDUE',
  WRITTEN_OFF: 'WRITTEN_OFF',
} as const;
type ArStatus = typeof ArStatus[keyof typeof ArStatus];

const ApStatus = {
  OPEN: 'OPEN',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  OVERDUE: 'OVERDUE',
} as const;
type ApStatus = typeof ApStatus[keyof typeof ApStatus];

const AllocationType = {
  INVOICE_PAYMENT: 'INVOICE_PAYMENT',
  CREDIT_NOTE_APPLICATION: 'CREDIT_NOTE_APPLICATION',
  DEPOSIT_DEDUCTION: 'DEPOSIT_DEDUCTION',
} as const;
type AllocationType = typeof AllocationType[keyof typeof AllocationType];

const SalesInvoiceStatus = {
  DRAFT: 'DRAFT',
  UNPAID: 'UNPAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  VOIDED: 'VOIDED',
} as const;
type SalesInvoiceStatus = typeof SalesInvoiceStatus[keyof typeof SalesInvoiceStatus];

@Injectable()
export class ArApService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // =========================================================================
  // ACCOUNTS RECEIVABLE (AR)
  // =========================================================================

  /**
   * Post new AR record when a Sales Invoice is created with outstanding balance
   */
  async recordSalesInvoiceAr(
    organizationId: string,
    salesInvoiceId: string,
    tx?: any,
  ) {
    const db = tx ?? this.prisma;
    const invoice = await db.salesInvoice.findFirst({
      where: { id: salesInvoiceId, organizationId },
      include: { customer: { include: { paymentTerm: true } } },
    });

    if (!invoice) throw new NotFoundException(`Sales Invoice ${salesInvoiceId} not found`);
    if (!invoice.customerId) return null; // Walk-in cash sale without customer AR

    // Calculate due date based on customer's payment term or invoice due date
    let dueDate = invoice.dueDate;
    if (!dueDate && invoice.customer?.paymentTerm) {
      const dueDays = invoice.customer.paymentTerm.dueDays;
      dueDate = new Date(invoice.invoiceDate);
      dueDate.setDate(dueDate.getDate() + dueDays);
    }

    const remainingAmount = invoice.outstandingAmount;
    const status: ArStatus =
      remainingAmount <= 0
        ? ArStatus.PAID
        : invoice.paidAmount > 0
        ? ArStatus.PARTIALLY_PAID
        : ArStatus.OPEN;

    return db.customerDebt.upsert({
      where: {
        organizationId_salesInvoiceId: {
          organizationId,
          salesInvoiceId,
        },
      },
      create: {
        organizationId,
        customerId: invoice.customerId,
        salesInvoiceId,
        invoiceNumber: invoice.invoiceNumber,
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.paidAmount,
        remainingAmount,
        dueDate,
        status,
        notes: invoice.notes,
      },
      update: {
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.paidAmount,
        remainingAmount,
        dueDate,
        status,
      },
    });
  }

  /**
   * Post new AP record when a Purchase Invoice is posted
   */
  async recordPurchaseInvoiceAp(
    organizationId: string,
    purchaseInvoiceId: string,
    tx?: any,
  ) {
    const db = tx ?? this.prisma;
    const invoice = await db.purchaseInvoice.findFirst({
      where: { id: purchaseInvoiceId, organizationId },
      include: { supplier: { include: { paymentTerm: true } } },
    });

    if (!invoice) throw new NotFoundException(`Purchase Invoice ${purchaseInvoiceId} not found`);

    let dueDate = invoice.dueDate;
    if (!dueDate && invoice.supplier?.paymentTerm) {
      const dueDays = invoice.supplier.paymentTerm.dueDays;
      dueDate = new Date(invoice.invoiceDate);
      dueDate.setDate(dueDate.getDate() + dueDays);
    }

    const remainingAmount = invoice.outstandingAmount;
    const status: ApStatus =
      remainingAmount <= 0
        ? ApStatus.PAID
        : remainingAmount < invoice.totalAmount
        ? ApStatus.PARTIALLY_PAID
        : ApStatus.OPEN;

    return db.supplierDebt.upsert({
      where: {
        organizationId_purchaseInvoiceId: {
          organizationId,
          purchaseInvoiceId,
        },
      },
      create: {
        organizationId,
        supplierId: invoice.supplierId,
        purchaseInvoiceId,
        invoiceNumber: invoice.invoiceNumber,
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.totalAmount - remainingAmount,
        remainingAmount,
        dueDate,
        status,
      },
      update: {
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.totalAmount - remainingAmount,
        remainingAmount,
        dueDate,
        status,
      },
    });
  }

  /**
   * Query customer AR debts with filters & pagination
   */
  async listCustomerDebts(organizationId: string, query: ArQueryDto, allowedOutletIds?: string[]) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: any = { organizationId };
    if (query.customerId) where.customerId = query.customerId;
    if (query.status) where.status = query.status;
    if (query.overdueOnly) {
      where.dueDate = { lt: new Date() };
      where.status = { in: [ArStatus.OPEN, ArStatus.PARTIALLY_PAID] };
    }
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.salesInvoice = { outletId: { in: allowedOutletIds } };
    }

    const [total, data] = await Promise.all([
      this.prisma.customerDebt.count({ where }),
      this.prisma.customerDebt.findMany({
        where,
        include: {
          customer: { select: { id: true, code: true, name: true, phone: true } },
          salesInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              invoiceDate: true,
              outlet: { select: { name: true } },
            },
          },
          allocations: true,
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return { data, total, page, limit };
  }

  /**
   * Multi-Invoice Payment Allocation Engine (BR-015)
   * Allocates a single payment across one or multiple customer invoices.
   */
  async allocateCustomerPayment(
    organizationId: string,
    actorUserId: string,
    dto: AllocatePaymentDto,
    activeOutletId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) throw new NotFoundException(`Customer ${dto.customerId} not found`);

      const paymentMethod = await tx.paymentMethod.findFirst({
        where: { id: dto.paymentMethodId, organizationId },
      });
      if (!paymentMethod) throw new NotFoundException(`Payment Method ${dto.paymentMethodId} not found`);

      // Determine target open debts strictly scoped to active outlet (BR: no cross-outlet payment allowed)
      const debtWhere: any = {
        organizationId,
        customerId: dto.customerId,
        status: { in: [ArStatus.OPEN, ArStatus.PARTIALLY_PAID, ArStatus.OVERDUE] },
      };
      if (activeOutletId && activeOutletId !== 'ALL') {
        debtWhere.salesInvoice = { outletId: activeOutletId };
      }

      const openDebts = await tx.customerDebt.findMany({
        where: debtWhere,
        include: { salesInvoice: true },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      });

      if (openDebts.length === 0) {
        throw new BadRequestException(
          `Pelanggan ${customer.name} tidak memiliki tagihan faktur terbuka di outlet aktif saat ini. Anda hanya dapat memproses pembayaran jika outlet aktif pada header sesuai dengan outlet asal faktur.`,
        );
      }

      let remainingPayment = dto.totalAmount;
      const plannedAllocations: { debt: typeof openDebts[0]; amount: number }[] = [];

      if (dto.allocations && dto.allocations.length > 0) {
        // Explicit allocation requested by user
        let totalExplicit = 0;
        for (const item of dto.allocations) {
          const targetId = item.invoiceId || item.salesInvoiceId;
          const debt = openDebts.find(
            (d) => d.id === targetId || d.salesInvoiceId === targetId,
          );
          if (!debt) {
            throw new NotFoundException(`Tagihan faktur ${targetId} tidak ditemukan pada outlet aktif saat ini.`);
          }
          if (activeOutletId && activeOutletId !== 'ALL' && debt.salesInvoice?.outletId && debt.salesInvoice.outletId !== activeOutletId) {
            throw new BadRequestException(
              `Faktur ${debt.invoiceNumber} milik outlet lain. Pembayaran faktur hanya diizinkan jika outlet yang aktif pada header sesuai dengan outlet faktur tersebut.`,
            );
          }
          if (item.amount > debt.remainingAmount + 0.001) {
            throw new BadRequestException(
              `Nominal alokasi Rp ${item.amount.toLocaleString()} melebihi sisa tagihan faktur ${debt.invoiceNumber} (Rp ${debt.remainingAmount.toLocaleString()})`,
            );
          }
          totalExplicit += item.amount;
          plannedAllocations.push({ debt, amount: item.amount });
        }
        if (Math.abs(totalExplicit - dto.totalAmount) > 0.01) {
          throw new BadRequestException(
            `Total rincian alokasi (Rp ${totalExplicit.toLocaleString()}) tidak sama dengan total nominal pembayaran (Rp ${dto.totalAmount.toLocaleString()})`,
          );
        }
      } else {
        // Auto-FIFO allocation across oldest due debts
        for (const debt of openDebts) {
          if (remainingPayment <= 0.001) break;
          const allocAmount = Math.min(debt.remainingAmount, remainingPayment);
          plannedAllocations.push({ debt, amount: allocAmount });
          remainingPayment -= allocAmount;
        }

        if (remainingPayment > 0.01) {
          throw new BadRequestException(
            `Payment amount Rp ${dto.totalAmount.toLocaleString()} exceeds total outstanding balance of Rp ${(dto.totalAmount - remainingPayment).toLocaleString()}`,
          );
        }
      }

      // Determine target payment outlet (prefer activeOutletId where user is collecting money, fallback to invoice outlet)
      const targetPaymentOutletId =
        (activeOutletId && activeOutletId !== 'ALL')
          ? activeOutletId
          : (plannedAllocations[0]?.debt?.salesInvoice?.outletId || (await tx.outlet.findFirst({ where: { organizationId } }))?.id || '');

      // Find or resolve posSession for payment recording
      let session = await tx.posSession.findFirst({
        where: { organizationId, outletId: targetPaymentOutletId, status: 'OPEN' },
      });
      if (!session) {
        session = await tx.posSession.findFirst({
          where: { organizationId, outletId: targetPaymentOutletId },
          orderBy: { createdAt: 'desc' },
        });
      }
      if (!session) {
        let defaultReg = await tx.register.findFirst({
          where: { outletId: targetPaymentOutletId },
        });
        if (!defaultReg) {
          defaultReg = await tx.register.create({
            data: {
              outletId: targetPaymentOutletId,
              name: 'Back-Office Register',
              code: `REG-BO-${targetPaymentOutletId.slice(-4)}`,
            },
          });
        }
        let wh = await tx.warehouse.findFirst({
          where: { organizationId, outletId: targetPaymentOutletId },
        });
        if (!wh) {
          wh = await tx.warehouse.findFirst({ where: { organizationId } });
        }
        const sessionCount = await tx.posSession.count({ where: { organizationId } });
        session = await tx.posSession.create({
          data: {
            organizationId,
            outletId: targetPaymentOutletId,
            warehouseId: wh?.id || '',
            registerId: defaultReg.id,
            cashierUserId: actorUserId,
            sessionNumber: `SES-BO-${(sessionCount + 1).toString().padStart(4, '0')}`,
            openingCashFloat: 0,
            status: 'CLOSED',
            openedAt: new Date(),
            closedAt: new Date(),
          },
        });
      }

      // Generate sequence payment number
      const paymentCount = await tx.salesPayment.count({ where: { organizationId } });
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const paymentNumber = dto.referenceNumber || `PAY-${dateStr}-${(paymentCount + 1).toString().padStart(4, '0')}`;

      // Create SalesPayment record so it is recorded in Payment History (BR-015)
      const salesPayment = await tx.salesPayment.create({
        data: {
          organizationId,
          outletId: targetPaymentOutletId,
          salesInvoiceId: plannedAllocations.length === 1 && plannedAllocations[0]?.debt ? plannedAllocations[0].debt.salesInvoiceId : null,
          paymentMethodId: dto.paymentMethodId,
          posSessionId: session!.id,
          cashierUserId: actorUserId,
          paymentNumber,
          amount: dto.totalAmount,
          referenceNumber: dto.referenceNumber || null,
          status: 'COMPLETED',
          notes: dto.notes || `Terima Pembayaran Piutang AR (${customer.name})`,
        },
      });

      // Execute allocations
      const allocationRecords: any[] = [];
      for (const plan of plannedAllocations) {
        const debt = plan.debt;
        const allocAmount = plan.amount;

        const newPaidAmount = debt.paidAmount + allocAmount;
        const newRemainingAmount = Math.max(0, debt.totalAmount - newPaidAmount);
        const newStatus: ArStatus =
          newRemainingAmount <= 0.001 ? ArStatus.PAID : ArStatus.PARTIALLY_PAID;

        // Update CustomerDebt
        await tx.customerDebt.update({
          where: { id: debt.id },
          data: {
            paidAmount: newPaidAmount,
            remainingAmount: newRemainingAmount,
            status: newStatus,
          },
        });

        // Update SalesInvoice
        const invoiceStatus: SalesInvoiceStatus =
          newRemainingAmount <= 0.001 ? SalesInvoiceStatus.PAID : SalesInvoiceStatus.PARTIALLY_PAID;

        await tx.salesInvoice.update({
          where: { id: debt.salesInvoiceId },
          data: {
            paidAmount: newPaidAmount,
            outstandingAmount: newRemainingAmount,
            status: invoiceStatus,
          },
        });

        // Create ArPaymentAllocation record linking salesPaymentId
        const alloc = await tx.arPaymentAllocation.create({
          data: {
            organizationId,
            customerDebtId: debt.id,
            salesInvoiceId: debt.salesInvoiceId,
            salesPaymentId: salesPayment.id,
            allocationType: AllocationType.INVOICE_PAYMENT,
            amount: allocAmount,
            notes: dto.notes ?? `Payment ${paymentNumber}`,
          },
        });
        allocationRecords.push(alloc);
      }

      // Audit log
      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'AR_PAYMENT_ALLOCATED',
        entityType: 'Customer',
        entityId: customer.id,
        metadata: {
          paymentNumber,
          totalAmount: dto.totalAmount,
          allocatedInvoicesCount: plannedAllocations.length,
          allocations: plannedAllocations.map((p) => ({
            invoiceNumber: p.debt.invoiceNumber,
            amount: p.amount,
          })),
        },
      });

      return {
        success: true,
        paymentNumber,
        customer: { id: customer.id, name: customer.name },
        totalPaid: dto.totalAmount,
        allocationsCount: plannedAllocations.length,
        allocations: plannedAllocations.map((p) => ({
          debtId: p.debt.id,
          invoiceNumber: p.debt.invoiceNumber,
          allocatedAmount: p.amount,
          newRemainingBalance: Math.max(0, p.debt.remainingAmount - p.amount),
        })),
      };
    });
  }
}
