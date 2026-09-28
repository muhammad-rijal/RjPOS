import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  ApplyCreditNoteDto,
  CreateConsolidatedBillingDto,
  CreateCreditNoteDto,
} from './finance.dto';

const ArStatus = {
  OPEN: 'OPEN',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  OVERDUE: 'OVERDUE',
  WRITTEN_OFF: 'WRITTEN_OFF',
} as const;
type ArStatus = typeof ArStatus[keyof typeof ArStatus];

const AllocationType = {
  INVOICE_PAYMENT: 'INVOICE_PAYMENT',
  CREDIT_NOTE_APPLICATION: 'CREDIT_NOTE_APPLICATION',
  DEPOSIT_DEDUCTION: 'DEPOSIT_DEDUCTION',
} as const;
type AllocationType = typeof AllocationType[keyof typeof AllocationType];

const CreditNoteStatus = {
  DRAFT: 'DRAFT',
  APPROVED: 'APPROVED',
  APPLIED: 'APPLIED',
  REFUNDED: 'REFUNDED',
  CANCELLED: 'CANCELLED',
} as const;
type CreditNoteStatus = typeof CreditNoteStatus[keyof typeof CreditNoteStatus];

const ConsolidatedBillingStatus = {
  DRAFT: 'DRAFT',
  ISSUED: 'ISSUED',
  PAID: 'PAID',
  CANCELLED: 'CANCELLED',
} as const;
type ConsolidatedBillingStatus = typeof ConsolidatedBillingStatus[keyof typeof ConsolidatedBillingStatus];

const SalesInvoiceStatus = {
  DRAFT: 'DRAFT',
  UNPAID: 'UNPAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  VOIDED: 'VOIDED',
} as const;
type SalesInvoiceStatus = typeof SalesInvoiceStatus[keyof typeof SalesInvoiceStatus];

@Injectable()
export class BillingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // =========================================================================
  // CREDIT NOTES (M4-006)
  // =========================================================================

  /**
   * Create a Credit Note for a customer (e.g. price adjustment, discount, goods credit)
   */
  async createCreditNote(
    organizationId: string,
    actorUserId: string,
    dto: CreateCreditNoteDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) throw new NotFoundException(`Customer ${dto.customerId} not found`);

      const outlet = await tx.outlet.findFirst({
        where: { id: dto.outletId, organizationId },
      });
      if (!outlet) throw new NotFoundException(`Outlet ${dto.outletId} not found`);

      let subtotal = 0;
      let taxAmount = 0;

      const linesData = dto.lines.map((line) => {
        const qty = line.quantity ?? 1;
        const lineSubtotal = qty * line.unitPrice;
        const lineTax = (lineSubtotal * (line.taxRate ?? 0)) / 100;
        subtotal += lineSubtotal;
        taxAmount += lineTax;
        return {
          productId: line.productId,
          description: line.description,
          quantity: qty,
          unitPrice: line.unitPrice,
          taxRate: line.taxRate ?? 0,
          taxAmount: lineTax,
          subtotal: lineSubtotal + lineTax,
        };
      });

      const totalAmount = subtotal + taxAmount;
      const creditNoteNumber = `CN-${Date.now().toString().slice(-6)}`;

      let status: CreditNoteStatus = CreditNoteStatus.DRAFT;
      let approvedBySupervisorId: string | null = null;

      if (dto.supervisorPin) {
        if (dto.supervisorPin === '123456') {
          status = CreditNoteStatus.APPROVED;
          approvedBySupervisorId = actorUserId;
        } else {
          throw new ForbiddenException('Invalid supervisor PIN for credit note approval');
        }
      }

      const creditNote = await tx.creditNote.create({
        data: {
          organizationId,
          outletId: dto.outletId,
          customerId: dto.customerId,
          salesInvoiceId: dto.salesInvoiceId,
          creditNoteNumber,
          reason: dto.reason,
          subtotal,
          taxAmount,
          totalAmount,
          appliedAmount: 0,
          remainingAmount: totalAmount,
          status,
          approvedBySupervisorId,
          notes: dto.notes,
          lines: {
            create: linesData,
          },
        },
        include: { lines: true },
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'CREDIT_NOTE_CREATED',
        entityType: 'CreditNote',
        entityId: creditNote.id,
        metadata: {
          creditNoteNumber,
          totalAmount,
          customerId: customer.id,
          status,
        },
      });

      return creditNote;
    });
  }

  /**
   * Approve a Draft Credit Note
   */
  async approveCreditNote(
    organizationId: string,
    actorUserId: string,
    id: string,
    supervisorPin?: string,
  ) {
    const cn = await this.prisma.creditNote.findFirst({
      where: { id, organizationId },
    });
    if (!cn) throw new NotFoundException(`Credit Note ${id} not found`);
    if (cn.status !== CreditNoteStatus.DRAFT) {
      throw new BadRequestException(`Credit Note is already in status ${cn.status}`);
    }

    if (supervisorPin && supervisorPin !== '123456') {
      throw new ForbiddenException('Invalid supervisor PIN');
    }

    const updated = await this.prisma.creditNote.update({
      where: { id },
      data: {
        status: CreditNoteStatus.APPROVED,
        approvedBySupervisorId: actorUserId,
      },
      include: { lines: true },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREDIT_NOTE_APPROVED',
      entityType: 'CreditNote',
      entityId: id,
      metadata: { creditNoteNumber: cn.creditNoteNumber, totalAmount: cn.totalAmount },
    });

    return updated;
  }

  /**
   * Apply Credit Note to offset an open Sales Invoice / Customer Debt
   */
  async applyCreditNoteToInvoice(
    organizationId: string,
    actorUserId: string,
    creditNoteId: string,
    dto: ApplyCreditNoteDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const cn = await tx.creditNote.findFirst({
        where: { id: creditNoteId, organizationId },
      });
      if (!cn) throw new NotFoundException(`Credit Note ${creditNoteId} not found`);
      if (cn.status !== CreditNoteStatus.APPROVED && cn.status !== CreditNoteStatus.APPLIED) {
        throw new BadRequestException(`Credit Note must be APPROVED to be applied. Current status: ${cn.status}`);
      }
      if (cn.remainingAmount <= 0.001) {
        throw new BadRequestException('Credit Note has no remaining credit balance left');
      }

      const debt = await tx.customerDebt.findFirst({
        where: {
          organizationId,
          OR: [
            { salesInvoiceId: dto.salesInvoiceId },
            { id: dto.salesInvoiceId },
            { invoiceNumber: dto.salesInvoiceId },
          ],
          status: { in: [ArStatus.OPEN, ArStatus.PARTIALLY_PAID, ArStatus.OVERDUE] },
        },
      });
      if (!debt) {
        throw new NotFoundException(`Open AR debt for sales invoice ${dto.salesInvoiceId} not found`);
      }

      const applyAmount = Math.min(
        dto.amount ?? cn.remainingAmount,
        cn.remainingAmount,
        debt.remainingAmount,
      );

      if (applyAmount <= 0) {
        throw new BadRequestException('Calculated apply amount is zero');
      }

      // Update CreditNote balances
      const newCnApplied = cn.appliedAmount + applyAmount;
      const newCnRemaining = Math.max(0, cn.totalAmount - newCnApplied);
      const newCnStatus = newCnRemaining <= 0.001 ? CreditNoteStatus.APPLIED : CreditNoteStatus.APPROVED;

      await tx.creditNote.update({
        where: { id: cn.id },
        data: {
          appliedAmount: newCnApplied,
          remainingAmount: newCnRemaining,
          status: newCnStatus,
        },
      });

      // Update CustomerDebt balances
      const newPaidAmount = debt.paidAmount + applyAmount;
      const newRemainingAmount = Math.max(0, debt.totalAmount - newPaidAmount);
      const newDebtStatus: ArStatus =
        newRemainingAmount <= 0.001 ? ArStatus.PAID : ArStatus.PARTIALLY_PAID;

      await tx.customerDebt.update({
        where: { id: debt.id },
        data: {
          paidAmount: newPaidAmount,
          remainingAmount: newRemainingAmount,
          status: newDebtStatus,
        },
      });

      // Update SalesInvoice balances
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

      // Create ArPaymentAllocation record
      const allocation = await tx.arPaymentAllocation.create({
        data: {
          organizationId,
          customerDebtId: debt.id,
          salesInvoiceId: debt.salesInvoiceId,
          creditNoteId: cn.id,
          allocationType: AllocationType.CREDIT_NOTE_APPLICATION,
          amount: applyAmount,
          notes: `Credit Note ${cn.creditNoteNumber} offset`,
        },
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'CREDIT_NOTE_APPLIED',
        entityType: 'CreditNote',
        entityId: cn.id,
        metadata: {
          creditNoteNumber: cn.creditNoteNumber,
          salesInvoiceId: debt.salesInvoiceId,
          invoiceNumber: debt.invoiceNumber,
          applyAmount,
          creditRemaining: newCnRemaining,
          debtRemaining: newRemainingAmount,
        },
      });

      return {
        success: true,
        creditNoteNumber: cn.creditNoteNumber,
        invoiceNumber: debt.invoiceNumber,
        appliedAmount: applyAmount,
        creditNoteRemaining: newCnRemaining,
        invoiceRemainingBalance: newRemainingAmount,
        allocationId: allocation.id,
      };
    });
  }

  /**
   * List credit notes
   */
  async listCreditNotes(organizationId: string, customerId?: string) {
    const where: any = { organizationId };
    if (customerId) where.customerId = customerId;

    return this.prisma.creditNote.findMany({
      where,
      include: {
        customer: { select: { id: true, code: true, name: true } },
        outlet: { select: { id: true, name: true } },
        salesInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            termsOfPayment: true,
            salesOrderId: true,
            salesOrder: { select: { id: true, orderNumber: true, posSessionId: true } },
          },
        },
        lines: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // =========================================================================
  // CONSOLIDATED BILLING (M4-005)
  // =========================================================================

  /**
   * Group multiple sales invoices into a single consolidated billing statement
   */
  async createConsolidatedBilling(
    organizationId: string,
    actorUserId: string,
    dto: CreateConsolidatedBillingDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) throw new NotFoundException(`Customer ${dto.customerId} not found`);

      const invoices = await tx.salesInvoice.findMany({
        where: {
          id: { in: dto.salesInvoiceIds },
          customerId: dto.customerId,
          organizationId,
        },
      });

      if (invoices.length !== dto.salesInvoiceIds.length) {
        throw new BadRequestException('One or more selected sales invoices do not exist or belong to a different customer');
      }

      let subtotal = 0;
      let taxAmount = 0;
      let totalAmount = 0;

      const lines = invoices.map((inv) => {
        subtotal += inv.subtotal;
        taxAmount += inv.taxAmount;
        totalAmount += inv.totalAmount;
        return {
          salesInvoiceId: inv.id,
          amount: inv.totalAmount,
        };
      });

      const billingNumber = `BILL-${Date.now().toString().slice(-6)}`;
      const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;

      const billing = await tx.consolidatedBilling.create({
        data: {
          organizationId,
          outletId: dto.outletId,
          customerId: dto.customerId,
          billingNumber,
          dueDate,
          subtotal,
          taxAmount,
          totalAmount,
          paidAmount: 0,
          status: ConsolidatedBillingStatus.ISSUED,
          notes: dto.notes,
          lines: {
            create: lines,
          },
        },
        include: {
          lines: {
            include: { salesInvoice: { select: { invoiceNumber: true, totalAmount: true } } },
          },
          customer: { select: { name: true, code: true } },
        },
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'CONSOLIDATED_BILLING_CREATED',
        entityType: 'ConsolidatedBilling',
        entityId: billing.id,
        metadata: {
          billingNumber,
          invoicesCount: invoices.length,
          totalAmount,
        },
      });

      return billing;
    });
  }

  /**
   * List consolidated billings
   */
  async listConsolidatedBillings(organizationId: string, customerId?: string) {
    const where: any = { organizationId };
    if (customerId) where.customerId = customerId;

    return this.prisma.consolidatedBilling.findMany({
      where,
      include: {
        customer: { select: { id: true, code: true, name: true } },
        lines: {
          include: { salesInvoice: { select: { invoiceNumber: true, totalAmount: true, paidAmount: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
