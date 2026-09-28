import {
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { AgingQueryDto, StatementQueryDto } from './finance.dto';

@Injectable()
export class StatementAgingService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // =========================================================================
  // CUSTOMER & SUPPLIER STATEMENTS (M4-007)
  // =========================================================================

  /**
   * Generate Customer Statement of Account with chronological running balance ledger
   */
  async getCustomerStatement(
    organizationId: string,
    customerId: string,
    query: StatementQueryDto,
    allowedOutletIds?: string[],
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      include: { memberLevel: true, paymentTerm: true },
    });
    if (!customer) throw new NotFoundException(`Customer ${customerId} not found`);

    const startDate = query.startDate ? new Date(query.startDate) : new Date(0);
    const endDate = query.endDate ? new Date(query.endDate) : new Date();

    // 1. Fetch Sales Invoices
    const invoiceWhere: any = {
      organizationId,
      customerId,
      invoiceDate: { gte: startDate, lte: endDate },
    };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      invoiceWhere.outletId = { in: allowedOutletIds };
    }

    const invoices = await this.prisma.salesInvoice.findMany({
      where: invoiceWhere,
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDate: true,
        dueDate: true,
        totalAmount: true,
        status: true,
      },
    });

    // 2. Fetch Allocations / Payments
    const allocWhere: any = {
      organizationId,
      customerDebt: { customerId },
      allocatedAt: { gte: startDate, lte: endDate },
    };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      allocWhere.salesInvoice = { outletId: { in: allowedOutletIds } };
    }

    const allocations = await this.prisma.arPaymentAllocation.findMany({
      where: allocWhere,
      include: {
        salesInvoice: { select: { invoiceNumber: true } },
        creditNote: { select: { creditNoteNumber: true } },
      },
    });

    // 3. Assemble Chronological Ledger
    type LedgerEntry = {
      date: Date;
      type: 'INVOICE' | 'PAYMENT' | 'CREDIT_NOTE';
      reference: string;
      description: string;
      debit: number; // Increases customer debt
      credit: number; // Decreases customer debt
      runningBalance?: number;
    };

    const entries: LedgerEntry[] = [];

    for (const inv of invoices) {
      entries.push({
        date: inv.invoiceDate,
        type: 'INVOICE',
        reference: inv.invoiceNumber,
        description: `Sales Invoice ${inv.invoiceNumber}`,
        debit: inv.totalAmount,
        credit: 0,
      });
    }

    for (const alloc of allocations) {
      const isCreditNote = alloc.creditNoteId != null;
      entries.push({
        date: alloc.allocatedAt,
        type: isCreditNote ? 'CREDIT_NOTE' : 'PAYMENT',
        reference: isCreditNote
          ? alloc.creditNote?.creditNoteNumber ?? 'CN'
          : alloc.salesInvoice?.invoiceNumber ?? 'PAY',
        description: isCreditNote
          ? `Credit Note application against ${alloc.salesInvoice?.invoiceNumber}`
          : `Payment allocated to ${alloc.salesInvoice?.invoiceNumber}`,
        debit: 0,
        credit: alloc.amount,
      });
    }

    // Sort chronologically
    entries.sort((a, b) => a.date.getTime() - b.date.getTime());

    // Calculate Running Balance
    let runningBalance = 0;
    let totalDebit = 0;
    let totalCredit = 0;

    const calculatedEntries = entries.map((entry) => {
      runningBalance += entry.debit - entry.credit;
      totalDebit += entry.debit;
      totalCredit += entry.credit;
      return {
        ...entry,
        runningBalance,
      };
    });

    return {
      statementDate: new Date().toISOString(),
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      customer: {
        id: customer.id,
        code: customer.code,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        creditLimit: customer.creditLimit,
        paymentTerm: customer.paymentTerm?.name ?? 'Standard',
      },
      summary: {
        totalInvoiced: totalDebit,
        totalPaidOrCredited: totalCredit,
        endingOutstandingBalance: runningBalance,
      },
      entries: calculatedEntries,
    };
  }

  /**
   * Generate Supplier Statement of Account
   */
  async getSupplierStatement(
    organizationId: string,
    supplierId: string,
    query: StatementQueryDto,
    allowedOutletIds?: string[],
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, organizationId },
      include: { paymentTerm: true },
    });
    if (!supplier) throw new NotFoundException(`Supplier ${supplierId} not found`);

    const startDate = query.startDate ? new Date(query.startDate) : new Date(0);
    const endDate = query.endDate ? new Date(query.endDate) : new Date();

    const invoiceWhere: any = {
      organizationId,
      supplierId,
      invoiceDate: { gte: startDate, lte: endDate },
    };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      invoiceWhere.OR = [
        { outletId: { in: allowedOutletIds } },
        { purchaseReceipt: { warehouse: { outletId: { in: allowedOutletIds } } } },
      ];
    }

    const invoices = await this.prisma.purchaseInvoice.findMany({
      where: invoiceWhere,
      select: {
        id: true,
        invoiceNumber: true,
        invoiceDate: true,
        totalAmount: true,
        outstandingAmount: true,
        status: true,
      },
    });

    let totalInvoiced = 0;
    let totalOutstanding = 0;

    const entries = invoices.map((inv) => {
      totalInvoiced += inv.totalAmount;
      totalOutstanding += inv.outstandingAmount;
      return {
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        totalAmount: inv.totalAmount,
        paidAmount: inv.totalAmount - inv.outstandingAmount,
        outstandingAmount: inv.outstandingAmount,
        status: inv.status,
      };
    });

    return {
      statementDate: new Date().toISOString(),
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      supplier: {
        id: supplier.id,
        code: supplier.code,
        name: supplier.name,
        paymentTerm: supplier.paymentTerm?.name ?? 'Standard',
      },
      summary: {
        totalInvoiced,
        totalPaid: totalInvoiced - totalOutstanding,
        endingPayableBalance: totalOutstanding,
      },
      entries,
    };
  }

  // =========================================================================
  // AR & AP AGING ANALYSIS (M4-008)
  // =========================================================================

  /**
   * Calculate AR Aging with configurable buckets (e.g. 0-30, 31-60, 61-90, >90)
   */
  async getArAgingReport(organizationId: string, query: AgingQueryDto, allowedOutletIds?: string[]) {
    const asOf = query.asOfDate ? new Date(query.asOfDate) : new Date();

    const debtWhere: any = {
      organizationId,
      status: { in: ['OPEN', 'PARTIALLY_PAID', 'OVERDUE'] },
    };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      debtWhere.salesInvoice = { outletId: { in: allowedOutletIds } };
    }

    const openDebts = await this.prisma.customerDebt.findMany({
      where: debtWhere,
      include: {
        customer: { select: { id: true, code: true, name: true, phone: true } },
        salesInvoice: { select: { invoiceDate: true, dueDate: true, outletId: true } },
      },
    });

    // Bucket definitions: [0-30, 31-60, 61-90, >90]
    const customerBuckets: Record<
      string,
      {
        customer: { id: string; code: string; name: string };
        current: number; // 0-30 days
        bucket31to60: number;
        bucket61to90: number;
        bucketOver90: number;
        totalOutstanding: number;
      }
    > = {};

    let grandCurrent = 0;
    let grand31to60 = 0;
    let grand61to90 = 0;
    let grandOver90 = 0;
    let grandTotal = 0;

    for (const debt of openDebts) {
      const baseDate = debt.dueDate ?? debt.createdAt;
      const diffDays = Math.floor((asOf.getTime() - baseDate.getTime()) / (1000 * 60 * 60 * 24));
      const amount = debt.remainingAmount;

      if (!customerBuckets[debt.customerId]) {
        customerBuckets[debt.customerId] = {
          customer: {
            id: debt.customer.id,
            code: debt.customer.code,
            name: debt.customer.name,
          },
          current: 0,
          bucket31to60: 0,
          bucket61to90: 0,
          bucketOver90: 0,
          totalOutstanding: 0,
        };
      }

      const row = customerBuckets[debt.customerId]!;
      row.totalOutstanding += amount;
      grandTotal += amount;

      if (diffDays <= 30) {
        row.current += amount;
        grandCurrent += amount;
      } else if (diffDays <= 60) {
        row.bucket31to60 += amount;
        grand31to60 += amount;
      } else if (diffDays <= 90) {
        row.bucket61to90 += amount;
        grand61to90 += amount;
      } else {
        row.bucketOver90 += amount;
        grandOver90 += amount;
      }
    }

    return {
      asOfDate: asOf.toISOString(),
      buckets: ['Current (0-30d)', '31-60 Days', '61-90 Days', '>90 Days Overdue'],
      grandTotals: {
        current: grandCurrent,
        bucket31to60: grand31to60,
        bucket61to90: grand61to90,
        bucketOver90: grandOver90,
        totalOutstanding: grandTotal,
      },
      customers: Object.values(customerBuckets),
    };
  }

  /**
   * Calculate AP Aging report
   */
  async getApAgingReport(organizationId: string, query: AgingQueryDto, allowedOutletIds?: string[]) {
    const asOf = query.asOfDate ? new Date(query.asOfDate) : new Date();

    const debtWhere: any = {
      organizationId,
      status: { in: ['OPEN', 'PARTIALLY_PAID', 'OVERDUE'] },
    };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      debtWhere.purchaseInvoice = {
        OR: [
          { outletId: { in: allowedOutletIds } },
          { purchaseReceipt: { warehouse: { outletId: { in: allowedOutletIds } } } },
        ],
      };
    }

    const openDebts = await this.prisma.supplierDebt.findMany({
      where: debtWhere,
      include: {
        supplier: { select: { id: true, code: true, name: true } },
      },
    });

    const supplierBuckets: Record<string, any> = {};
    let grandTotal = 0;

    for (const debt of openDebts) {
      const baseDate = debt.dueDate ?? debt.createdAt;
      const diffDays = Math.floor((asOf.getTime() - baseDate.getTime()) / (1000 * 60 * 60 * 24));
      const amount = debt.remainingAmount;

      if (!supplierBuckets[debt.supplierId]) {
        supplierBuckets[debt.supplierId] = {
          supplier: debt.supplier,
          current: 0,
          bucket31to60: 0,
          bucket61to90: 0,
          bucketOver90: 0,
          totalOutstanding: 0,
        };
      }

      const row = supplierBuckets[debt.supplierId]!;
      row.totalOutstanding += amount;
      grandTotal += amount;

      if (diffDays <= 30) {
        row.current += amount;
      } else if (diffDays <= 60) {
        row.bucket31to60 += amount;
      } else if (diffDays <= 90) {
        row.bucket61to90 += amount;
      } else {
        row.bucketOver90 += amount;
      }
    }

    return {
      asOfDate: asOf.toISOString(),
      grandTotalPayable: grandTotal,
      suppliers: Object.values(supplierBuckets),
    };
  }
}
