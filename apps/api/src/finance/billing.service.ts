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
  /** Peran cadangan pemberi persetujuan nota kredit bila kebijakan `creditNote` tidak menentukan peran. */
  static readonly CREDIT_NOTE_APPROVER_ROLES = ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
  ) {}

  // =========================================================================
  // CREDIT NOTES (M4-006)
  // =========================================================================

  /** Kebijakan persetujuan nota kredit per outlet (kartu "Nota Kredit" di Pengaturan Approval). */
  private async creditNoteRule(organizationId: string, outletId?: string | null): Promise<{ required: boolean; roles: string[] }> {
    const policy = await this.companyService.getApprovalSettingsPolicy(organizationId, outletId);
    const rule = policy?.creditNote;
    return {
      required: rule?.required ?? true,
      roles: Array.isArray(rule?.allowedRoleCodes) && rule.allowedRoleCodes.length > 0 ? rule.allowedRoleCodes : BillingService.CREDIT_NOTE_APPROVER_ROLES,
    };
  }

  /**
   * Create a Credit Note for a customer (e.g. price adjustment, discount, goods credit)
   */
  async createCreditNote(
    organizationId: string,
    actorUserId: string,
    dto: CreateCreditNoteDto,
  ) {
    let status: CreditNoteStatus = CreditNoteStatus.DRAFT;
    let approvedBySupervisorId: string | null = null;

    if (dto.supervisorPin || dto.supervisorUserId) {
      const cnRule = await this.creditNoteRule(organizationId, dto.outletId);
      const pinAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        cnRule.roles,
        dto.supervisorUserId,
        { outletId: dto.outletId },
      );
      if (pinAuth.authorized && pinAuth.supervisor) {
        status = CreditNoteStatus.APPROVED;
        approvedBySupervisorId = pinAuth.supervisor.id;
      } else {
        throw new ForbiddenException('PIN / Otorisasi Supervisor tidak valid untuk persetujuan Nota Kredit');
      }
    }

    if (!dto.lines || !Array.isArray(dto.lines) || dto.lines.length === 0) {
      throw new BadRequestException('Item credit note tidak boleh kosong');
    }

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) throw new NotFoundException(`Customer ${dto.customerId} not found`);

      const outlet = await tx.outlet.findFirst({
        where: { id: dto.outletId, organizationId },
      });
      if (!outlet) throw new NotFoundException(`Outlet ${dto.outletId} not found`);

      if (dto.salesInvoiceId) {
        const inv = await tx.salesInvoice.findFirst({
          where: { id: dto.salesInvoiceId, organizationId },
        });
        if (!inv) {
          throw new NotFoundException(`Faktur penjualan ${dto.salesInvoiceId} tidak ditemukan`);
        }
        if (inv.customerId !== dto.customerId) {
          throw new BadRequestException(`Faktur ${inv.invoiceNumber} bukan milik pelanggan yang dipilih`);
        }
        if (inv.outletId && dto.outletId && inv.outletId !== dto.outletId) {
          throw new BadRequestException(
            `Faktur ${inv.invoiceNumber} diterbitkan di outlet lain. Credit Note hanya dapat diterbitkan oleh outlet aktif yang bersangkutan.`,
          );
        }
      }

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

      let finalAppliedAmount = 0;
      let finalRemainingAmount = totalAmount;
      let finalStatus: CreditNoteStatus = status;

      // If status is APPROVED and salesInvoiceId is provided, auto-offset the referenced invoice
      if (status === CreditNoteStatus.APPROVED && dto.salesInvoiceId) {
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

        if (debt) {
          const offsetAmount = Math.min(totalAmount, debt.remainingAmount);
          if (offsetAmount > 0) {
            finalAppliedAmount = offsetAmount;
            finalRemainingAmount = Math.max(0, totalAmount - offsetAmount);
            finalStatus = finalRemainingAmount <= 0.001 ? CreditNoteStatus.APPLIED : CreditNoteStatus.APPROVED;

            const newPaid = debt.paidAmount + offsetAmount;
            const newRemaining = Math.max(0, debt.totalAmount - newPaid);
            const newDebtStatus: ArStatus = newRemaining <= 0.001 ? ArStatus.PAID : ArStatus.PARTIALLY_PAID;

            await tx.customerDebt.update({
              where: { id: debt.id },
              data: {
                paidAmount: newPaid,
                remainingAmount: newRemaining,
                status: newDebtStatus,
              },
            });

            await tx.salesInvoice.update({
              where: { id: debt.salesInvoiceId },
              data: {
                paidAmount: newPaid,
                outstandingAmount: newRemaining,
                status: (newRemaining <= 0.001 ? SalesInvoiceStatus.PAID : SalesInvoiceStatus.PARTIALLY_PAID) as any,
              },
            });
          }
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
          appliedAmount: finalAppliedAmount,
          remainingAmount: finalRemainingAmount,
          status: finalStatus,
          approvedBySupervisorId,
          notes: dto.notes,
          lines: {
            create: linesData,
          },
        },
        include: { lines: true },
      });

      if (finalAppliedAmount > 0 && dto.salesInvoiceId) {
        const debt = await tx.customerDebt.findFirst({
          where: { organizationId, salesInvoiceId: dto.salesInvoiceId },
        });
        if (debt) {
          await tx.arPaymentAllocation.create({
            data: {
              organizationId,
              customerDebtId: debt.id,
              salesInvoiceId: debt.salesInvoiceId,
              creditNoteId: creditNote.id,
              allocationType: AllocationType.CREDIT_NOTE_APPLICATION,
              amount: finalAppliedAmount,
              notes: `Credit Note ${creditNoteNumber} auto-applied upon issuance`,
            },
          });
        }
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'CREDIT_NOTE_CREATED',
        entityType: 'CreditNote',
        entityId: creditNote.id,
        metadata: {
          creditNoteNumber,
          totalAmount,
          appliedAmount: finalAppliedAmount,
          remainingAmount: finalRemainingAmount,
          customerId: customer.id,
          status: finalStatus,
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
    supervisorUserId?: string,
    allowedOutletIds?: string[],
  ) {
    const cn = await this.prisma.creditNote.findFirst({
      where: { id, organizationId },
    });
    if (!cn) throw new NotFoundException(`Credit Note ${id} not found`);
    // ANM-44: user wajib berhak atas outlet nota kredit.
    if (allowedOutletIds && !allowedOutletIds.includes(cn.outletId)) {
      throw new ForbiddenException('Nota kredit ini milik outlet yang tidak termasuk akses Anda.');
    }
    if (cn.status !== CreditNoteStatus.DRAFT) {
      throw new BadRequestException(`Credit Note is already in status ${cn.status}`);
    }

    // ANM-44: tanpa PIN hanya approver sah (peran approver + berwenang di outlet nota kredit) yang boleh menyetujui;
    // selain itu wajib PIN approver. Sebelumnya setiap pemegang finance.manage bisa menyetujui langsung.
    // Peran & kewajiban mengikuti kartu kebijakan "Nota Kredit" outlet nota kredit.
    const cnRule = await this.creditNoteRule(organizationId, cn.outletId);
    const actorIsApprover =
      !supervisorPin &&
      (!cnRule.required ||
        (await this.companyService.actorHasApproverRole(organizationId, actorUserId, cnRule.roles, {
          outletId: cn.outletId,
        })));
    if (!actorIsApprover) {
      const pinAuth = await this.companyService.verifyRolePin(
        organizationId,
        supervisorPin,
        cnRule.roles,
        supervisorUserId,
        { outletId: cn.outletId },
      );
      if (!pinAuth.authorized || !pinAuth.supervisor) {
        throw new ForbiddenException(
          `Persetujuan nota kredit wajib PIN approver dengan peran [${cnRule.roles.join(', ')}] yang berwenang di outlet nota kredit.`,
        );
      }
      actorUserId = pinAuth.supervisor.id;
    }

    let updated = await this.prisma.creditNote.update({
      where: { id },
      data: {
        status: CreditNoteStatus.APPROVED,
        approvedBySupervisorId: actorUserId,
      },
      include: { lines: true },
    });

    // If credit note was created with a referenced invoice, auto-apply offset upon approval
    if (cn.salesInvoiceId && cn.remainingAmount > 0) {
      try {
        await this.applyCreditNoteToInvoice(organizationId, actorUserId, id, {
          salesInvoiceId: cn.salesInvoiceId,
          amount: cn.remainingAmount,
        });
        updated = await this.prisma.creditNote.findFirst({
          where: { id },
          include: { lines: true },
        }) as any;
      } catch (err: any) {
        console.warn('Auto-apply on approval skipped/deferred:', err?.message);
      }
    }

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
    activeOutletId?: string,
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

      if (activeOutletId && cn.outletId && cn.outletId !== activeOutletId) {
        throw new BadRequestException(
          `Credit Note diterbitkan untuk outlet lain. Hanya dapat diaplikasikan saat login di outlet yang bersangkutan.`,
        );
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
        include: { salesInvoice: true },
      });
      if (!debt) {
        throw new NotFoundException(`Open AR debt for sales invoice ${dto.salesInvoiceId} not found`);
      }

      if (cn.customerId !== debt.customerId) {
        throw new BadRequestException('Credit Note hanya dapat dialokasikan pada faktur milik pelanggan yang sama');
      }

      if (activeOutletId && debt.salesInvoice?.outletId && debt.salesInvoice.outletId !== activeOutletId) {
        throw new BadRequestException(
          `Faktur ${debt.invoiceNumber} diterbitkan di outlet lain. Hanya dapat dialokasikan oleh outlet aktif yang bersangkutan.`,
        );
      }

      if (cn.outletId && debt.salesInvoice?.outletId && debt.salesInvoice.outletId !== cn.outletId) {
        throw new BadRequestException(
          `Faktur ${debt.invoiceNumber} diterbitkan di outlet lain. Credit Note hanya dapat dialokasikan pada faktur di outlet yang sama (${cn.outletId}).`,
        );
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
  async listCreditNotes(organizationId: string, customerId?: string, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (customerId) where.customerId = customerId;
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }

    return this.prisma.creditNote.findMany({
      where,
      include: {
        customer: { select: { id: true, code: true, name: true } },
        outlet: { select: { id: true, name: true } },
        salesInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            dueDate: true,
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
    if (!dto.salesInvoiceIds || !Array.isArray(dto.salesInvoiceIds) || dto.salesInvoiceIds.length === 0) {
      throw new BadRequestException('Pilih minimal satu faktur penjualan untuk consolidated billing');
    }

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

      if (dto.outletId) {
        const diffOutletInv = invoices.find((inv) => inv.outletId && inv.outletId !== dto.outletId);
        if (diffOutletInv) {
          throw new BadRequestException(
            `Faktur ${diffOutletInv.invoiceNumber} berasal dari outlet lain. Consolidated billing hanya dapat dibuat untuk faktur pada outlet yang sama (${dto.outletId}).`,
          );
        }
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
  async listConsolidatedBillings(organizationId: string, customerId?: string, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (customerId) where.customerId = customerId;
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }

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
