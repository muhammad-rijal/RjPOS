import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { CompanyService } from '../company/company.service';
import type { CheckCreditLimitDto } from './finance.dto';

@Injectable()
export class CustomerCreditService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MailService) private readonly mailService: MailService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
  ) {}

  /**
   * Evaluate customer credit limit and TOP eligibility (BR-014)
   */
  async evaluateCreditEligibility(
    organizationId: string,
    dto: CheckCreditLimitDto,
    actorUserId?: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, organizationId },
      include: {
        memberLevel: true,
        paymentTerm: true,
      },
    });

    if (!customer) {
      throw new NotFoundException(`Customer ${dto.customerId} not found`);
    }

    const smtpConfig = await this.prisma.smtpConfig.findUnique({
      where: { organizationId },
    });
    const requireTopOtp = Boolean(smtpConfig?.topOtpEnabled);

    // Approval settings policy for TOP PIN authorization
    const policy = await this.companyService.getApprovalSettingsPolicy(organizationId, dto.outletId);
    const topConfig = policy?.topTransaction;
    const topMode = String(topConfig?.mode || 'PIN_ROLE').toUpperCase();
    const topPolicyActive = Boolean(topConfig?.required) && topMode !== 'NONE';
    const allowedTopRoles: string[] = (topConfig?.allowedRoleCodes && topConfig.allowedRoleCodes.length > 0)
      ? topConfig.allowedRoleCodes.map((r: string) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'FINANCE'];
    const scope = { outletId: dto.outletId };
    // ANM-34: pembuat transaksi yang memegang peran approver TOP (dan punya akses outlet) tidak perlu PIN
    // untuk transaksi TOP dalam limit (sesuai keputusan ANM-33), kecuali mode kebijakan = PIN (selalu PIN).
    const actorIsTopApprover = Boolean(
      actorUserId &&
        topPolicyActive &&
        topMode !== 'PIN' &&
        (await this.companyService.actorHasApproverRole(organizationId, actorUserId, allowedTopRoles, scope)),
    );
    const requireTopPin = topPolicyActive && !actorIsTopApprover;

    if (customer.status !== 'ACTIVE') {
      return {
        eligible: false,
        requireTopOtp,
        requireTopPin,
        reason: 'CUSTOMER_NOT_ACTIVE',
        status: customer.status,
        allowTop: customer.allowTop,
        creditLimit: customer.creditLimit,
        currentDebt: 0,
        availableCredit: 0,
        supervisorApproved: false,
        message: `Customer ${customer.name} status is ${customer.status}. Credit purchases not permitted.`,
      };
    }

    if (!customer.allowTop) {
      return {
        eligible: false,
        requireTopOtp,
        requireTopPin,
        reason: 'TOP_NOT_AUTHORIZED',
        status: customer.status,
        allowTop: false,
        creditLimit: customer.creditLimit,
        currentDebt: 0,
        availableCredit: 0,
        supervisorApproved: false,
        message: `Customer ${customer.name} does not have Terms of Payment (TOP) credit authorization.`,
      };
    }

    // Aggregate open / partially paid AR debts
    const openDebts = await this.prisma.customerDebt.findMany({
      where: {
        organizationId,
        customerId: dto.customerId,
        status: { in: ['OPEN', 'PARTIALLY_PAID', 'OVERDUE'] },
      },
    });

    const invoicedDebt = openDebts.reduce((sum, d) => sum + d.remainingAmount, 0);
    // ANM-34: SO TOP baru menjadi piutang (customer_debts) saat difakturkan. Order TOP yang belum
    // difakturkan tetap memakai limit kredit, agar beberapa SO tidak bisa melampaui limit bersama-sama.
    const uninvoicedTopOrders = await this.prisma.salesOrder.findMany({
      where: {
        organizationId,
        customerId: dto.customerId,
        orderType: 'TOP_CREDIT',
        status: { not: 'VOIDED' },
        invoices: { none: { status: { not: 'VOIDED' } } },
      },
      select: { totalAmount: true, paidAmount: true },
    });
    const uninvoicedOrderAmount = uninvoicedTopOrders.reduce(
      (sum, o) => sum + Math.max(0, Number(o.totalAmount) - Number(o.paidAmount || 0)),
      0,
    );
    const currentDebt = invoicedDebt + uninvoicedOrderAmount;
    const proposedTotalDebt = currentDebt + dto.amount;
    const availableCredit = Math.max(0, customer.creditLimit - currentDebt);
    const excessAmount = Math.max(0, proposedTotalDebt - customer.creditLimit);

    let supervisorApproved = false;
    let approvedBy: { id: string; displayName: string } | undefined;
    const pinProvided = Boolean(dto.supervisorPin?.trim());
    if (pinProvided) {
      const pinAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedTopRoles,
        dto.supervisorUserId,
        scope,
      );
      if (pinAuth.authorized) {
        supervisorApproved = true;
        approvedBy = pinAuth.supervisor;
      }
    }

    const exceedsLimit = proposedTotalDebt > customer.creditLimit;
    // Melebihi limit selalu butuh PIN approver (override eksplisit); dalam limit butuh PIN bila kebijakan TOP aktif.
    const pinRequired = exceedsLimit || requireTopPin;
    const eligible = !pinRequired || supervisorApproved;
    const reason = eligible
      ? exceedsLimit
        ? 'SUPERVISOR_OVERRIDE'
        : 'OK'
      : pinProvided
        ? 'INVALID_PIN'
        : exceedsLimit
          ? 'EXCEEDS_CREDIT_LIMIT'
          : 'TOP_PIN_REQUIRED';
    const fmt = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
    const message = eligible
      ? 'Eligible for credit checkout'
      : reason === 'INVALID_PIN'
        ? `PIN tidak valid, atau pemilik PIN tidak memiliki peran approver TOP (${allowedTopRoles.join(', ')}) dengan akses ke outlet transaksi.`
        : reason === 'EXCEEDS_CREDIT_LIMIT'
          ? `Limit kredit ${customer.name} ${fmt(customer.creditLimit)} terlampaui ${fmt(excessAmount)} (piutang berjalan ${fmt(currentDebt)} + order ${fmt(dto.amount)}). Butuh PIN approver TOP (${allowedTopRoles.join(', ')}).`
          : `Transaksi TOP wajib diotorisasi PIN approver (${allowedTopRoles.join(', ')}).`;

    // Calculate dynamic due date from payment term
    const dueDays = customer.paymentTerm?.dueDays ?? 30;
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + dueDays);

    return {
      eligible,
      requireTopOtp,
      requireTopPin,
      pinRequired,
      exceedsLimit,
      allowedTopRoles,
      reason,
      customer: {
        id: customer.id,
        code: customer.code,
        name: customer.name,
        memberLevel: customer.memberLevel?.name ?? 'Standard',
      },
      allowTop: true,
      creditLimit: customer.creditLimit,
      currentDebt,
      invoicedDebt,
      uninvoicedOrderAmount,
      newOrderAmount: dto.amount,
      proposedTotalDebt,
      availableCredit,
      excessAmount,
      paymentTerm: customer.paymentTerm
        ? {
            id: customer.paymentTerm.id,
            code: customer.paymentTerm.code,
            name: customer.paymentTerm.name,
            dueDays: customer.paymentTerm.dueDays,
          }
        : null,
      calculatedDueDate: dueDate.toISOString(),
      supervisorApproved,
      approvedBy,
      message,
    };
  }

  /**
   * Enforce credit purchase check during POS or Backoffice Sales
   */
  async assertCreditPurchaseAllowed(
    organizationId: string,
    actorUserId: string,
    customerId: string,
    invoiceAmount: number,
    options: { outletId?: string; supervisorPin?: string; supervisorUserId?: string; documentRef?: string } = {},
  ) {
    const result = await this.evaluateCreditEligibility(
      organizationId,
      {
        customerId,
        amount: invoiceAmount,
        outletId: options.outletId,
        supervisorPin: options.supervisorPin,
        supervisorUserId: options.supervisorUserId,
      },
      actorUserId,
    );

    if (!result.eligible) {
      // Pelanggan tidak aktif / tidak berizin TOP → bukan soal otorisasi, tidak bisa di-override PIN.
      if (result.reason === 'CUSTOMER_NOT_ACTIVE' || result.reason === 'TOP_NOT_AUTHORIZED') {
        throw new BadRequestException({ message: result.message, error: result.reason });
      }
      // `error` dipakai frontend untuk membuka modal PIN (GlobalExceptionFilter meneruskan field ini).
      throw new ForbiddenException({ message: result.message, error: 'TOP_APPROVAL_REQUIRED' });
    }

    if (result.supervisorApproved) {
      await this.audit.record({
        organizationId,
        actorUserId,
        action: result.exceedsLimit ? 'CREDIT_LIMIT_OVERRIDE' : 'TOP_TRANSACTION_APPROVED',
        entityType: 'Customer',
        entityId: customerId,
        metadata: {
          outletId: options.outletId ?? null,
          documentRef: options.documentRef ?? null,
          approvedByUserId: result.approvedBy?.id ?? null,
          approvedByName: result.approvedBy?.displayName ?? null,
          invoiceAmount,
          creditLimit: result.creditLimit,
          currentDebt: result.currentDebt,
          proposedTotalDebt: result.proposedTotalDebt,
          excessAmount: result.excessAmount,
        },
      });
    }

    return result;
  }

  // In-memory OTP storage for customer TOP authorizations
  private static otpStore: Map<string, { code: string; expiresAt: number; customerId: string }> = new Map();

  /**
   * Request an OTP for customer credit / TOP authorization
   */
  async requestCreditOtp(organizationId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
    });

    if (!customer) {
      throw new NotFoundException(`Customer ${customerId} not found`);
    }

    // Generate 6-digit random code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes validity

    CustomerCreditService.otpStore.set(`${organizationId}:${customerId}`, {
      code,
      expiresAt,
      customerId,
    });

    const targetDestination = customer.email || customer.phone || 'Email Terdaftar Pelanggan';

    // If customer has email, send transactional OTP email via SMTP
    if (customer.email) {
      await this.mailService.sendTransactionalOtpEmail({
        organizationId,
        toEmail: customer.email,
        recipientName: customer.name,
        otpCode: code,
        actionDescription: `Otorisasi Pembayaran Kredit TOP (${customer.name})`,
        expiryMinutes: 5,
      });
    }

    return {
      success: true,
      message: `Kode OTP verifikasi kredit (TOP) telah dikirim ke ${targetDestination}`,
      destination: targetDestination,
      expiresInSeconds: 300,
      previewOtp: code, // returned for preview/testing simulation
    };
  }

  /**
   * Verify an OTP for customer credit / TOP authorization
   */
  async verifyCreditOtp(organizationId: string, customerId: string, code: string) {
    const key = `${organizationId}:${customerId}`;
    const entry = CustomerCreditService.otpStore.get(key);

    if (!entry) {
      return { verified: false, message: 'Kode OTP belum diminta atau telah kedaluwarsa. Silakan minta OTP baru.' };
    }

    if (Date.now() > entry.expiresAt) {
      CustomerCreditService.otpStore.delete(key);
      return { verified: false, message: 'Kode OTP telah kedaluwarsa. Silakan minta OTP baru.' };
    }

    if (entry.code !== code) {
      return { verified: false, message: 'Kode OTP tidak cocok. Silakan periksa kembali.' };
    }

    // Burn OTP after successful single-use verification
    CustomerCreditService.otpStore.delete(key);
    return { verified: true, message: 'Verifikasi TOP OTP berhasil' };
  }
}

