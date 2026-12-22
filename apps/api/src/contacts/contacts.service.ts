import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  AdjustLoyaltyDto,
  CreateCustomerDto,
  CreateMemberLevelDto,
  CreateSalesChannelDto,
  CreatePaymentMethodDto,
  CreatePaymentTermDto,
  CreateSupplierDto,
  CreateTaxDto,
  CustomerQueryDto,
  SupplierQueryDto,
  UpdateCustomerDto,
  UpdateMemberLevelDto,
  UpdateSalesChannelDto,
  UpdatePaymentMethodDto,
  UpdatePaymentTermDto,
  UpdateSupplierDto,
  UpdateTaxDto,
} from './contacts.dto';

@Injectable()
export class ContactsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // =========================================================================
  // MEMBER LEVELS
  // =========================================================================

  async listMemberLevels(organizationId: string) {
    return this.prisma.memberLevel.findMany({
      where: { organizationId },
      orderBy: { minPoint: 'asc' },
    });
  }

  async getMemberLevel(organizationId: string, id: string) {
    const level = await this.prisma.memberLevel.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { customers: true } } },
    });
    if (!level) throw new NotFoundException(`MemberLevel ${id} not found`);
    return level;
  }

  async createMemberLevel(
    organizationId: string,
    actorUserId: string,
    dto: CreateMemberLevelDto,
  ) {
    const exists = await this.prisma.memberLevel.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`MemberLevel code '${dto.code}' already exists`);

    if (dto.isDefault) {
      await this.prisma.memberLevel.updateMany({
        where: { organizationId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const level = await this.prisma.memberLevel.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        minPoint: dto.minPoint ?? 0,
        discountPercent: dto.discountPercent ?? 0,
        isDefault: dto.isDefault ?? false,
        tierOrder: dto.tierOrder ?? 0,
        upgradeMinPoints: dto.upgradeMinPoints ?? 0,
        maintainMinPoints: dto.maintainMinPoints ?? 0,
        pointMultiplier: dto.pointMultiplier ?? 1.0,
        rewardDescription: dto.rewardDescription ?? null,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'MemberLevel',
      entityId: level.id,
      metadata: { code: level.code, name: level.name, isDefault: level.isDefault },
    });

    return level;
  }

  async updateMemberLevel(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdateMemberLevelDto,
  ) {
    await this.getMemberLevel(organizationId, id);

    if (dto.isDefault) {
      await this.prisma.memberLevel.updateMany({
        where: { organizationId, isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });
    }

    const level = await this.prisma.memberLevel.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.minPoint !== undefined && { minPoint: dto.minPoint }),
        ...(dto.discountPercent !== undefined && { discountPercent: dto.discountPercent }),
        ...(dto.isDefault !== undefined && { isDefault: dto.isDefault }),
        ...(dto.tierOrder !== undefined && { tierOrder: dto.tierOrder }),
        ...(dto.upgradeMinPoints !== undefined && { upgradeMinPoints: dto.upgradeMinPoints }),
        ...(dto.maintainMinPoints !== undefined && { maintainMinPoints: dto.maintainMinPoints }),
        ...(dto.pointMultiplier !== undefined && { pointMultiplier: dto.pointMultiplier }),
        ...(dto.rewardDescription !== undefined && { rewardDescription: dto.rewardDescription }),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'MemberLevel',
      entityId: id,
      metadata: { ...dto },
    });

    return level;
  }

  async deleteMemberLevel(organizationId: string, actorUserId: string, id: string) {
    const level = await this.getMemberLevel(organizationId, id);
    if ((level as any)._count.customers > 0) {
      throw new BadRequestException('Cannot delete MemberLevel that has assigned customers');
    }

    await this.prisma.memberLevel.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'MemberLevel',
      entityId: id,
      metadata: { code: level.code },
    });
  }

  // =========================================================================
  // CUSTOMERS
  // =========================================================================

  async listCustomers(organizationId: string, query: CustomerQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 1000);
    const skip = (page - 1) * limit;

    const where: any = { organizationId };
    if (String(query.archivedOnly) === 'true' || query.archivedOnly === true) {
      where.isArchived = true;
    } else if (!query.includeArchived || String(query.includeArchived) === 'false') {
      where.isArchived = false;
    }
    if (query.status) where.status = query.status;
    if (query.memberLevelId) where.memberLevelId = query.memberLevelId;
    if (query.allowTop !== undefined) {
      where.allowTop = String(query.allowTop) === 'true' || query.allowTop === true;
    }
    if (query.search) {
      where.OR = [
        { code: { contains: query.search } },
        { name: { contains: query.search } },
        { phone: { contains: query.search } },
        { email: { contains: query.search } },
      ];
    }

    const [total, data] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        include: {
          memberLevel: { select: { id: true, code: true, name: true, discountPercent: true } },
          paymentTerm: { select: { id: true, code: true, name: true, dueDays: true } },
        },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
    ]);

    return { data, items: data, total, page, limit };
  }

  async getCustomer(organizationId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, organizationId },
      include: {
        memberLevel: true,
        paymentTerm: true,
      },
    });
    if (!customer) throw new NotFoundException(`Customer ${id} not found`);
    return customer;
  }

  async createCustomer(
    organizationId: string,
    actorUserId: string,
    dto: CreateCustomerDto,
  ) {
    const exists = await this.prisma.customer.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`Customer code '${dto.code}' already exists`);

    let memberLevelId = dto.memberLevelId;
    if (!memberLevelId) {
      const defaultLevel = await this.prisma.memberLevel.findFirst({
        where: { organizationId, isDefault: true },
      });
      if (defaultLevel) {
        memberLevelId = defaultLevel.id;
      }
    } else {
      const level = await this.prisma.memberLevel.findFirst({
        where: { id: memberLevelId, organizationId },
      });
      if (!level) throw new NotFoundException(`MemberLevel ${memberLevelId} not found`);
    }

    if (dto.paymentTermId) {
      const term = await this.prisma.paymentTerm.findFirst({
        where: { id: dto.paymentTermId, organizationId },
      });
      if (!term) throw new NotFoundException(`PaymentTerm ${dto.paymentTermId} not found`);
    }

    const customer = await this.prisma.customer.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        memberLevelId,
        paymentTermId: dto.paymentTermId,
        allowTop: dto.allowTop ?? false,
        creditLimit: dto.creditLimit ?? 0,
        status: dto.status ?? 'ACTIVE',
      },
      include: {
        memberLevel: true,
        paymentTerm: true,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'Customer',
      entityId: customer.id,
      metadata: { code: customer.code, name: customer.name },
    });

    return customer;
  }

  async updateCustomer(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdateCustomerDto,
  ) {
    await this.getCustomer(organizationId, id);

    if (dto.memberLevelId) {
      const level = await this.prisma.memberLevel.findFirst({
        where: { id: dto.memberLevelId, organizationId },
      });
      if (!level) throw new NotFoundException(`MemberLevel ${dto.memberLevelId} not found`);
    }

    if (dto.paymentTermId) {
      const term = await this.prisma.paymentTerm.findFirst({
        where: { id: dto.paymentTermId, organizationId },
      });
      if (!term) throw new NotFoundException(`PaymentTerm ${dto.paymentTermId} not found`);
    }

    const customer = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.memberLevelId !== undefined && { memberLevelId: dto.memberLevelId }),
        ...(dto.paymentTermId !== undefined && { paymentTermId: dto.paymentTermId }),
        ...(dto.allowTop !== undefined && { allowTop: dto.allowTop }),
        ...(dto.creditLimit !== undefined && { creditLimit: dto.creditLimit }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
      include: {
        memberLevel: true,
        paymentTerm: true,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'Customer',
      entityId: id,
      metadata: { ...dto },
    });

    return customer;
  }

  async checkCreditEligibility(
    organizationId: string,
    customerId: string,
    additionalAmount: number,
  ) {
    const customer = await this.getCustomer(organizationId, customerId);

    if (customer.status !== 'ACTIVE') {
      return {
        eligible: false,
        reason: 'CUSTOMER_INACTIVE_OR_BLOCKED',
        allowTop: customer.allowTop,
        creditLimit: customer.creditLimit,
        currentDebt: 0,
        availableCredit: 0,
        supervisorApproved: false,
        message: `Customer ${customer.name} is currently ${customer.status}`,
      };
    }

    if (!customer.allowTop) {
      return {
        eligible: false,
        reason: 'TOP_NOT_ALLOWED',
        allowTop: false,
        creditLimit: customer.creditLimit,
        currentDebt: 0,
        availableCredit: 0,
        supervisorApproved: false,
        message: `Customer ${customer.name} is not authorized for Terms of Payment (Credit)`,
      };
    }

    // Calculate current open/partially_paid AR debt
    const openDebts = await this.prisma.customerDebt.findMany({
      where: {
        organizationId,
        customerId,
        status: { in: ['OPEN', 'PARTIALLY_PAID', 'OVERDUE'] },
      },
    });

    // ANM-34: SO TOP yang belum difakturkan ikut memakai limit (sama dengan CustomerCreditService).
    const uninvoicedTopOrders = await this.prisma.salesOrder.findMany({
      where: {
        organizationId,
        customerId,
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
    const currentDebt = openDebts.reduce((sum, d) => sum + d.remainingAmount, 0) + uninvoicedOrderAmount;
    const newTotalDebt = currentDebt + additionalAmount;
    const availableCredit = Math.max(0, customer.creditLimit - currentDebt);

    // ANM-34: override PIN tidak lagi diproses di sini (dulu memakai daftar peran tetap tanpa kebijakan & cakupan outlet).
    // Endpoint ini hanya pratinjau; override limit/otorisasi TOP lewat POST /finance/credit-check & saat membuat SO TOP.
    const supervisorApproved = false;

    const exceedsLimit = newTotalDebt > customer.creditLimit;
    const eligible = !exceedsLimit || supervisorApproved;

    return {
      eligible,
      reason: exceedsLimit ? (supervisorApproved ? 'SUPERVISOR_OVERRIDE' : 'EXCEEDS_CREDIT_LIMIT') : 'OK',
      allowTop: true,
      creditLimit: customer.creditLimit,
      currentDebt,
      additionalAmount,
      newTotalDebt,
      availableCredit,
      excessAmount: Math.max(0, newTotalDebt - customer.creditLimit),
      paymentTerm: customer.paymentTerm,
      supervisorApproved,
      message: exceedsLimit && !supervisorApproved
        ? `Credit limit exceeded. Limit: Rp ${customer.creditLimit.toLocaleString()}, Current Debt: Rp ${currentDebt.toLocaleString()}, New Order: Rp ${additionalAmount.toLocaleString()}. Excess: Rp ${(newTotalDebt - customer.creditLimit).toLocaleString()}`
        : 'Eligible for credit purchase',
    };
  }

  async deleteCustomer(organizationId: string, actorUserId: string, id: string) {
    const customer = await this.getCustomer(organizationId, id);

    const customerWithCounts = await this.prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        name: true,
        _count: {
          select: {
            posCarts: true,
            salesOrders: true,
            salesInvoices: true,
            customerDebts: true,
            creditNotes: true,
            consolidatedBillings: true,
            promotionUsages: true,
            loyaltyLedgers: true,
          },
        },
      },
    });

    const counts = customerWithCounts?._count;
    if (counts) {
      const relatedItems: string[] = [];
      if (counts.salesInvoices > 0) relatedItems.push(`Faktur Penjualan (${counts.salesInvoices})`);
      if (counts.salesOrders > 0) relatedItems.push(`Pesanan Penjualan (${counts.salesOrders})`);
      if (counts.posCarts > 0) relatedItems.push(`Keranjang POS (${counts.posCarts})`);
      if (counts.customerDebts > 0) relatedItems.push(`Piutang (${counts.customerDebts})`);
      if (counts.creditNotes > 0) relatedItems.push(`Nota Kredit (${counts.creditNotes})`);
      if (counts.consolidatedBillings > 0) relatedItems.push(`Billing Tagihan (${counts.consolidatedBillings})`);
      if (counts.promotionUsages > 0) relatedItems.push(`Riwayat Promo (${counts.promotionUsages})`);
      if (counts.loyaltyLedgers > 0) relatedItems.push(`Buku Besar Poin Loyalty (${counts.loyaltyLedgers})`);

      if (relatedItems.length > 0) {
        throw new BadRequestException(
          `Pelanggan "${customer.name}" (${customer.code}) tidak dapat dihapus permanen karena memiliki relasi transaksi: ${relatedItems.join(', ')}. Silakan gunakan fitur 'Arsipkan (Soft Delete)' agar riwayat data masa lalu tetap terjaga.`,
        );
      }
    }

    await this.prisma.customer.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'Customer',
      entityId: id,
      metadata: { code: customer.code },
    });
  }

  async archiveCustomer(organizationId: string, actorUserId: string, id: string) {
    await this.getCustomer(organizationId, id);
    const customer = await this.prisma.customer.update({
      where: { id },
      data: { isArchived: true, archivedAt: new Date() },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'ARCHIVE',
      entityType: 'Customer',
      entityId: id,
      metadata: {},
    });

    return customer;
  }

  async unarchiveCustomer(organizationId: string, actorUserId: string, id: string) {
    await this.getCustomer(organizationId, id);
    const customer = await this.prisma.customer.update({
      where: { id },
      data: { isArchived: false, archivedAt: null },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UNARCHIVE',
      entityType: 'Customer',
      entityId: id,
      metadata: {},
    });

    return customer;
  }

  async adjustLoyaltyPoints(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: AdjustLoyaltyDto,
  ) {
    const customer = await this.getCustomer(organizationId, id);
    const newPoints = customer.loyaltyPoints + dto.delta;

    if (newPoints < 0) {
      throw new BadRequestException(
        `Insufficient loyalty points. Current: ${customer.loyaltyPoints}, Deducting: ${Math.abs(dto.delta)}`,
      );
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data: { loyaltyPoints: newPoints },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'LOYALTY_ADJUST',
      entityType: 'Customer',
      entityId: id,
      metadata: { delta: dto.delta, reason: dto.reason, newPoints },
    });

    return updated;
  }

  // =========================================================================
  // PAYMENT TERMS
  // =========================================================================

  async listPaymentTerms(organizationId: string) {
    return this.prisma.paymentTerm.findMany({
      where: { organizationId },
      orderBy: { dueDays: 'asc' },
    });
  }

  async getPaymentTerm(organizationId: string, id: string) {
    const term = await this.prisma.paymentTerm.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { suppliers: true } } },
    });
    if (!term) throw new NotFoundException(`PaymentTerm ${id} not found`);
    return term;
  }

  async createPaymentTerm(
    organizationId: string,
    actorUserId: string,
    dto: CreatePaymentTermDto,
  ) {
    const exists = await this.prisma.paymentTerm.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`PaymentTerm code '${dto.code}' already exists`);

    const term = await this.prisma.paymentTerm.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        dueDays: dto.dueDays ?? 0,
        discountPercent: dto.discountPercent ?? 0,
        discountDays: dto.discountDays ?? 0,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'PaymentTerm',
      entityId: term.id,
      metadata: { code: term.code },
    });

    return term;
  }

  async updatePaymentTerm(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdatePaymentTermDto,
  ) {
    await this.getPaymentTerm(organizationId, id);

    const term = await this.prisma.paymentTerm.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.dueDays !== undefined && { dueDays: dto.dueDays }),
        ...(dto.discountPercent !== undefined && { discountPercent: dto.discountPercent }),
        ...(dto.discountDays !== undefined && { discountDays: dto.discountDays }),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'PaymentTerm',
      entityId: id,
      metadata: { ...dto },
    });

    return term;
  }

  async deletePaymentTerm(organizationId: string, actorUserId: string, id: string) {
    const term = await this.getPaymentTerm(organizationId, id);
    if ((term as any)._count.suppliers > 0) {
      throw new BadRequestException('Cannot delete PaymentTerm that is referenced by suppliers');
    }

    await this.prisma.paymentTerm.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'PaymentTerm',
      entityId: id,
      metadata: { code: term.code },
    });
  }

  // =========================================================================
  // SUPPLIERS
  // =========================================================================

  async listSuppliers(organizationId: string, query: SupplierQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: any = { organizationId };
    if (String(query.archivedOnly) === 'true' || query.archivedOnly === true) {
      where.isArchived = true;
    } else if (!query.includeArchived || String(query.includeArchived) === 'false') {
      where.isArchived = false;
    }
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { code: { contains: query.search } },
        { name: { contains: query.search } },
        { contactPerson: { contains: query.search } },
        { phone: { contains: query.search } },
        { email: { contains: query.search } },
      ];
    }

    const [total, data] = await Promise.all([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        include: { paymentTerm: { select: { id: true, code: true, name: true } } },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
    ]);

    return { data, items: data, total, page, limit };
  }

  async getSupplier(organizationId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, organizationId },
      include: { paymentTerm: true },
    });
    if (!supplier) throw new NotFoundException(`Supplier ${id} not found`);
    return supplier;
  }

  async createSupplier(
    organizationId: string,
    actorUserId: string,
    dto: CreateSupplierDto,
  ) {
    const exists = await this.prisma.supplier.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`Supplier code '${dto.code}' already exists`);

    if (dto.paymentTermId) {
      const term = await this.prisma.paymentTerm.findFirst({
        where: { id: dto.paymentTermId, organizationId },
      });
      if (!term) throw new NotFoundException(`PaymentTerm ${dto.paymentTermId} not found`);
    }

    const supplier = await this.prisma.supplier.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        contactPerson: dto.contactPerson,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        taxId: dto.taxId,
        paymentTermId: dto.paymentTermId,
        bankName: dto.bankName,
        bankAccountNumber: dto.bankAccountNumber,
        bankAccountName: dto.bankAccountName,
        status: dto.status ?? 'ACTIVE',
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'Supplier',
      entityId: supplier.id,
      metadata: { code: supplier.code, name: supplier.name },
    });

    return supplier;
  }

  async updateSupplier(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdateSupplierDto,
  ) {
    await this.getSupplier(organizationId, id);

    if (dto.paymentTermId) {
      const term = await this.prisma.paymentTerm.findFirst({
        where: { id: dto.paymentTermId, organizationId },
      });
      if (!term) throw new NotFoundException(`PaymentTerm ${dto.paymentTermId} not found`);
    }

    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.contactPerson !== undefined && { contactPerson: dto.contactPerson }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.taxId !== undefined && { taxId: dto.taxId }),
        ...(dto.paymentTermId !== undefined && { paymentTermId: dto.paymentTermId }),
        ...(dto.bankName !== undefined && { bankName: dto.bankName }),
        ...(dto.bankAccountNumber !== undefined && { bankAccountNumber: dto.bankAccountNumber }),
        ...(dto.bankAccountName !== undefined && { bankAccountName: dto.bankAccountName }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'Supplier',
      entityId: id,
      metadata: { ...dto },
    });

    return supplier;
  }

  async deleteSupplier(organizationId: string, actorUserId: string, id: string) {
    const supplier = await this.getSupplier(organizationId, id);

    const supplierWithCounts = await this.prisma.supplier.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        name: true,
        _count: {
          select: {
            productLots: true,
            purchaseOrders: true,
            purchaseReceipts: true,
            purchaseInvoices: true,
            supplierDebts: true,
          },
        },
      },
    });

    const counts = supplierWithCounts?._count;
    if (counts) {
      const relatedItems: string[] = [];
      if (counts.purchaseOrders > 0) relatedItems.push(`Pesanan Pembelian / PO (${counts.purchaseOrders})`);
      if (counts.purchaseReceipts > 0) relatedItems.push(`Penerimaan Barang / GRN (${counts.purchaseReceipts})`);
      if (counts.purchaseInvoices > 0) relatedItems.push(`Faktur Tagihan Pemasok (${counts.purchaseInvoices})`);
      if (counts.supplierDebts > 0) relatedItems.push(`Hutang Usaha (${counts.supplierDebts})`);
      if (counts.productLots > 0) relatedItems.push(`Lot Produk (${counts.productLots})`);

      if (relatedItems.length > 0) {
        throw new BadRequestException(
          `Pemasok "${supplier.name}" (${supplier.code}) tidak dapat dihapus permanen karena memiliki relasi transaksi pengadaan: ${relatedItems.join(', ')}. Silakan gunakan fitur 'Arsipkan (Soft Delete)' agar riwayat data masa lalu tetap terjaga.`,
        );
      }
    }

    await this.prisma.supplier.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'Supplier',
      entityId: id,
      metadata: { code: supplier.code },
    });
  }

  async archiveSupplier(organizationId: string, actorUserId: string, id: string) {
    await this.getSupplier(organizationId, id);
    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: { isArchived: true, archivedAt: new Date() },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'ARCHIVE',
      entityType: 'Supplier',
      entityId: id,
      metadata: {},
    });

    return supplier;
  }

  async unarchiveSupplier(organizationId: string, actorUserId: string, id: string) {
    await this.getSupplier(organizationId, id);
    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: { isArchived: false, archivedAt: null },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UNARCHIVE',
      entityType: 'Supplier',
      entityId: id,
      metadata: {},
    });

    return supplier;
  }

  // =========================================================================
  // PAYMENT METHODS
  // =========================================================================

  async listPaymentMethods(organizationId: string) {
    return this.prisma.paymentMethod.findMany({
      where: { organizationId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async getPaymentMethod(organizationId: string, id: string) {
    const method = await this.prisma.paymentMethod.findFirst({
      where: { id, organizationId },
    });
    if (!method) throw new NotFoundException(`PaymentMethod ${id} not found`);
    return method;
  }

  async createPaymentMethod(
    organizationId: string,
    actorUserId: string,
    dto: CreatePaymentMethodDto,
  ) {
    const exists = await this.prisma.paymentMethod.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`PaymentMethod code '${dto.code}' already exists`);

    const method = await this.prisma.paymentMethod.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        type: dto.type ?? 'CASH',
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'PaymentMethod',
      entityId: method.id,
      metadata: { code: method.code },
    });

    return method;
  }

  async updatePaymentMethod(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdatePaymentMethodDto,
  ) {
    await this.getPaymentMethod(organizationId, id);

    const method = await this.prisma.paymentMethod.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'PaymentMethod',
      entityId: id,
      metadata: { ...dto },
    });

    return method;
  }

  async deletePaymentMethod(organizationId: string, actorUserId: string, id: string) {
    const method = await this.getPaymentMethod(organizationId, id);
    await this.prisma.paymentMethod.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'PaymentMethod',
      entityId: id,
      metadata: { code: method.code },
    });
  }

  // =========================================================================
  // TAXES
  // =========================================================================

  async listTaxes(organizationId: string, scope?: 'SALES' | 'PURCHASE' | 'BOTH') {
    const where: any = { organizationId };
    if (scope && scope !== 'BOTH') {
      where.OR = [{ scope }, { scope: 'BOTH' }];
    } else if (scope === 'BOTH') {
      where.scope = 'BOTH';
    }
    return this.prisma.tax.findMany({
      where,
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async getTax(organizationId: string, id: string) {
    const tax = await this.prisma.tax.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { salesChannels: true } } },
    });
    if (!tax) throw new NotFoundException(`Tax ${id} not found`);
    return tax;
  }

  async createTax(organizationId: string, actorUserId: string, dto: CreateTaxDto) {
    const exists = await this.prisma.tax.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`Tax code '${dto.code}' already exists`);

    // If setting as default, unset existing default
    if (dto.isDefault) {
      await this.prisma.tax.updateMany({
        where: { organizationId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const tax = await this.prisma.tax.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        rate: dto.rate,
        type: dto.type ?? 'EXCLUSIVE',
        scope: dto.scope ?? 'BOTH',
        isDefault: dto.isDefault ?? false,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'Tax',
      entityId: tax.id,
      metadata: { code: tax.code, rate: tax.rate, scope: tax.scope },
    });

    return tax;
  }

  async updateTax(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdateTaxDto,
  ) {
    await this.getTax(organizationId, id);

    // If setting as default, unset existing default first
    if (dto.isDefault) {
      await this.prisma.tax.updateMany({
        where: { organizationId, isDefault: true, NOT: { id } },
        data: { isDefault: false },
      });
    }

    const tax = await this.prisma.tax.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.rate !== undefined && { rate: dto.rate }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.scope !== undefined && { scope: dto.scope }),
        ...(dto.isDefault !== undefined && { isDefault: dto.isDefault }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'Tax',
      entityId: id,
      metadata: { ...dto },
    });

    return tax;
  }

  async deleteTax(organizationId: string, actorUserId: string, id: string) {
    const tax = await this.getTax(organizationId, id);
    if ((tax as any)._count?.salesChannels > 0) {
      throw new BadRequestException('Cannot delete Tax that is referenced by sales channels');
    }
    if (tax.isDefault) {
      throw new BadRequestException('Cannot delete the default tax. Set another tax as default first.');
    }

    await this.prisma.tax.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'Tax',
      entityId: id,
      metadata: { code: tax.code },
    });
  }

  // =========================================================================
  // SALES CHANNELS
  // =========================================================================

  async listSalesChannels(organizationId: string) {
    return this.prisma.salesChannel.findMany({
      where: { organizationId },
      include: { tax: { select: { id: true, code: true, name: true, rate: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async getSalesChannel(organizationId: string, id: string) {
    const channel = await this.prisma.salesChannel.findFirst({
      where: { id, organizationId },
      include: { tax: true },
    });
    if (!channel) throw new NotFoundException(`SalesChannel ${id} not found`);
    return channel;
  }

  async createSalesChannel(
    organizationId: string,
    actorUserId: string,
    dto: CreateSalesChannelDto,
  ) {
    const exists = await this.prisma.salesChannel.findUnique({
      where: { organizationId_code: { organizationId, code: dto.code } },
    });
    if (exists) throw new ConflictException(`SalesChannel code '${dto.code}' already exists`);

    if (dto.taxId) {
      const tax = await this.prisma.tax.findFirst({ where: { id: dto.taxId, organizationId } });
      if (!tax) throw new NotFoundException(`Tax ${dto.taxId} not found`);
    }

    const channel = await this.prisma.salesChannel.create({
      data: {
        organizationId,
        code: dto.code,
        name: dto.name,
        channelType: dto.channelType ?? 'STORE',
        basePriceMode: (dto.basePriceMode as any) ?? 'BASE_ONLY',
        markupPercent: dto.markupPercent ?? 0,
        markupAmount: dto.markupAmount ?? 0,
        taxId: dto.taxId,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'SalesChannel',
      entityId: channel.id,
      metadata: { code: channel.code, channelType: channel.channelType },
    });

    return channel;
  }

  async updateSalesChannel(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdateSalesChannelDto,
  ) {
    await this.getSalesChannel(organizationId, id);

    if (dto.taxId) {
      const tax = await this.prisma.tax.findFirst({ where: { id: dto.taxId, organizationId } });
      if (!tax) throw new NotFoundException(`Tax ${dto.taxId} not found`);
    }

    const channel = await this.prisma.salesChannel.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.channelType !== undefined && { channelType: dto.channelType }),
        ...(dto.basePriceMode !== undefined && { basePriceMode: dto.basePriceMode as any }),
        ...(dto.markupPercent !== undefined && { markupPercent: dto.markupPercent }),
        ...(dto.markupAmount !== undefined && { markupAmount: dto.markupAmount }),
        ...(dto.taxId !== undefined && { taxId: dto.taxId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'SalesChannel',
      entityId: id,
      metadata: { ...dto },
    });

    return channel;
  }

  async deleteSalesChannel(organizationId: string, actorUserId: string, id: string) {
    const channel = await this.getSalesChannel(organizationId, id);
    await this.prisma.salesChannel.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'SalesChannel',
      entityId: id,
      metadata: { code: channel.code },
    });
  }
}
