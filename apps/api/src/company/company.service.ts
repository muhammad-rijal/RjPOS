import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import type {
  CreateOutletDto,
  CreateRegisterDto,
  CreateWarehouseDto,
  GenerateNumberDto,
  TestSmtpDto,
  UpdateCompanyDto,
  UpdateOutletDto,
  UpdateRegisterDto,
  UpdateSequenceDto,
  UpdateWarehouseDto,
  UpsertSmtpConfigDto,
} from './company.dto';

@Injectable()
export class CompanyService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(MailService) private readonly mailService: MailService,
  ) {}

  async getCompanyProfile(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    return this.prisma.organization.findUniqueOrThrow({
      where: { id: actor.organizationId },
    });
  }

  async updateCompanyProfile(actorUserId: string, dto: UpdateCompanyDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const updated = await this.prisma.organization.update({
      where: { id: actor.organizationId },
      data: dto,
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.profile.update',
      entityType: 'Organization',
      entityId: actor.organizationId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async listOutlets(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({
      where: { id: actorUserId },
      include: {
        roles: { include: { role: true } },
        outletAccess: {
          include: {
            outlet: {
              include: {
                warehouses: true,
                registers: true,
              },
            },
          },
        },
      },
    });

    const isSuperOrAdmin = actor.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'STORE_MANAGER', 'MANAGER'].includes(
        r.role.code.toUpperCase(),
      ),
    );

    if (isSuperOrAdmin || actor.outletAccess.length === 0) {
      return this.prisma.outlet.findMany({
        where: { organizationId: actor.organizationId },
        include: {
          warehouses: true,
          registers: true,
        },
        orderBy: { code: 'asc' },
      });
    }

    // For store staff/restricted users, return their assigned outlets PLUS any DC/Headquarters outlets
    const dcOutlets = await this.prisma.outlet.findMany({
      where: {
        organizationId: actor.organizationId,
        OR: [
          { isHeadquarters: true },
          {
            warehouses: {
              some: {
                isDistributionCenter: true,
              },
            },
          },
        ],
      },
      include: {
        warehouses: true,
        registers: true,
      },
      orderBy: { code: 'asc' },
    });

    const userOutlets = actor.outletAccess.map((oa) => oa.outlet);
    const outletMap = new Map<string, any>();
    userOutlets.forEach((o) => outletMap.set(o.id, o));
    dcOutlets.forEach((o) => outletMap.set(o.id, o));
    return Array.from(outletMap.values());
  }

  async createOutlet(actorUserId: string, dto: CreateOutletDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.outlet.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code: dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(`Outlet with code ${dto.code} already exists`);
    }

    if (dto.isDefault) {
      await this.prisma.outlet.updateMany({
        where: { organizationId: actor.organizationId },
        data: { isDefault: false },
      });
    }

    if (dto.isHeadquarters) {
      await this.prisma.outlet.updateMany({
        where: { organizationId: actor.organizationId },
        data: { isHeadquarters: false },
      });
    }

    const outlet = await this.prisma.outlet.create({
      data: {
        organizationId: actor.organizationId,
        code: dto.code,
        name: dto.name,
        status: (dto.status as any) ?? 'ACTIVE',
        logoUrl: dto.logoUrl,
        promoMediaUrl: dto.promoMediaUrl,
        promoMediaType: dto.promoMediaType ?? 'IMAGE',
        promoBannerText: dto.promoBannerText,
        timezone: dto.timezone ?? 'Asia/Makassar',
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        website: dto.website,
        socialMedia: dto.socialMedia,
        receiptHeaderNotes: dto.receiptHeaderNotes,
        receiptFooter: dto.receiptFooter,
        isDefault: dto.isDefault ?? false,
        isHeadquarters: dto.isHeadquarters ?? false,
        allocationPolicy: dto.allocationPolicy as any,
        allowNegativeStockMode: dto.allowNegativeStockMode ?? 'INHERIT',
        enableCustomerRating: dto.enableCustomerRating ?? true,
        customerRatingTimeoutSeconds: dto.customerRatingTimeoutSeconds ?? 10,
        outletType: (dto.outletType as any) ?? 'RETAIL',
        restaurantPaymentTiming: (dto.restaurantPaymentTiming as any) ?? 'PAY_LATER',
        enableServiceCharge: dto.enableServiceCharge ?? false,
        serviceChargeRate: dto.serviceChargeRate ?? 0,
        serviceChargeScope: (dto.serviceChargeScope as any) ?? 'DINE_IN_ONLY',
        taxCalculationBase: (dto.taxCalculationBase as any) ?? 'AFTER_SERVICE_CHARGE',
        unroutedStockDeductTrigger: (dto.unroutedStockDeductTrigger as any) ?? 'ON_SEND_ORDER',
        unroutedStockWarehouseId: dto.unroutedStockWarehouseId,
        printTableRunnerSlip: dto.printTableRunnerSlip ?? true,
        tableRunnerPrinterInterface: dto.tableRunnerPrinterInterface ?? 'CASHIER_ACTIVE',
        tableRunnerPrinterDeviceName: dto.tableRunnerPrinterDeviceName,
        tableRunnerPrinterIp: dto.tableRunnerPrinterIp,
        tableRunnerPrinterPort: dto.tableRunnerPrinterPort ?? 9100,
        tableRunnerPaperWidth: dto.tableRunnerPaperWidth ?? 80,
        tableRunnerAutoCut: dto.tableRunnerAutoCut ?? true,
        tableRunnerFeedLines: dto.tableRunnerFeedLines ?? 3,
      },
    });

    // Auto-create default document sequences for this new outlet
    await this.ensureOutletDocumentSequences(actor.organizationId, outlet.id, outlet.code);

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.outlet.create',
      entityType: 'Outlet',
      entityId: outlet.id,
      metadata: { code: outlet.code, name: outlet.name },
    });

    return outlet;
  }

  async updateOutlet(actorUserId: string, outletId: string, dto: UpdateOutletDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId: actor.organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Outlet with ID ${outletId} not found`);
    }

    if (dto.status && dto.status !== 'ACTIVE') {
      const activeSession = await this.prisma.posSession.findFirst({
        where: {
          outletId,
          status: { in: ['OPEN', 'ACTIVE'] },
        },
        include: {
          register: true,
          cashier: { select: { displayName: true } },
        },
      });
      if (activeSession) {
        throw new BadRequestException(
          `Tidak dapat mengubah status outlet ke non-aktif karena masih terdapat sesi kasir yang sedang aktif / buka (Sesi #${activeSession.sessionNumber || activeSession.id}, Kasir: ${activeSession.cashier?.displayName || '-'}). Tutup semua sesi kasir terlebih dahulu.`,
        );
      }
    }

    if (dto.isDefault) {
      await this.prisma.outlet.updateMany({
        where: { organizationId: actor.organizationId, id: { not: outletId } },
        data: { isDefault: false },
      });
    }

    if (dto.isHeadquarters) {
      await this.prisma.outlet.updateMany({
        where: { organizationId: actor.organizationId, id: { not: outletId } },
        data: { isHeadquarters: false },
      });
    }

    const updated = await this.prisma.outlet.update({
      where: { id: outletId },
      data: {
        name: dto.name,
        status: dto.status as any,
        logoUrl: dto.logoUrl,
        promoMediaUrl: dto.promoMediaUrl,
        promoMediaType: dto.promoMediaType,
        promoBannerText: dto.promoBannerText,
        timezone: dto.timezone,
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        website: dto.website,
        socialMedia: dto.socialMedia,
        receiptHeaderNotes: dto.receiptHeaderNotes,
        receiptFooter: dto.receiptFooter,
        isDefault: dto.isDefault,
        isHeadquarters: dto.isHeadquarters,
        allocationPolicy: dto.allocationPolicy as any,
        allowNegativeStockMode: dto.allowNegativeStockMode,
        enableCustomerRating: dto.enableCustomerRating,
        customerRatingTimeoutSeconds: dto.customerRatingTimeoutSeconds,
        outletType: dto.outletType as any,
        restaurantPaymentTiming: dto.restaurantPaymentTiming as any,
        enableServiceCharge: dto.enableServiceCharge,
        serviceChargeRate: dto.serviceChargeRate,
        serviceChargeScope: dto.serviceChargeScope as any,
        taxCalculationBase: dto.taxCalculationBase as any,
        unroutedStockDeductTrigger: dto.unroutedStockDeductTrigger as any,
        unroutedStockWarehouseId: dto.unroutedStockWarehouseId,
        printTableRunnerSlip: dto.printTableRunnerSlip,
        tableRunnerPrinterInterface: dto.tableRunnerPrinterInterface,
        tableRunnerPrinterDeviceName: dto.tableRunnerPrinterDeviceName,
        tableRunnerPrinterIp: dto.tableRunnerPrinterIp,
        tableRunnerPrinterPort: dto.tableRunnerPrinterPort,
        tableRunnerPaperWidth: dto.tableRunnerPaperWidth,
        tableRunnerAutoCut: dto.tableRunnerAutoCut,
        tableRunnerFeedLines: dto.tableRunnerFeedLines,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.outlet.update',
      entityType: 'Outlet',
      entityId: outletId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteOutlet(actorUserId: string, outletId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId: actor.organizationId },
      include: { warehouses: true, registers: true },
    });
    if (!existing) {
      throw new NotFoundException(`Outlet with ID ${outletId} not found`);
    }

    if (existing.isDefault) {
      throw new ForbiddenException('Cannot delete the default outlet');
    }

    if (existing.warehouses.length > 0 || existing.registers.length > 0) {
      throw new BadRequestException('Cannot delete outlet with linked warehouses or registers');
    }

    const activeSession = await this.prisma.posSession.findFirst({
      where: {
        outletId,
        status: { in: ['OPEN', 'ACTIVE'] },
      },
    });
    if (activeSession) {
      throw new BadRequestException('Cannot delete outlet with active POS sessions. Close all sessions first.');
    }

    await this.prisma.documentSequence.deleteMany({ where: { outletId } });
    await this.prisma.outlet.delete({ where: { id: outletId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.outlet.delete',
      entityType: 'Outlet',
      entityId: outletId,
      metadata: { code: existing.code },
    });

    return { message: `Outlet ${existing.code} deleted successfully` };
  }

  async listWarehouses(
    actorUserId: string,
    options?: { outletId?: string; effectiveOutletIds?: string[] },
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({
      where: { id: actorUserId },
      include: {
        roles: { include: { role: true } },
        outletAccess: true,
      },
    });

    const isSuperOrAdmin = actor.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'STORE_MANAGER', 'MANAGER'].includes(
        r.role.code.toUpperCase(),
      ),
    );

    const userAllowedIds = isSuperOrAdmin ? undefined : actor.outletAccess.map((oa) => oa.outletId);

    const where: any = { organizationId: actor.organizationId };

    if (options?.outletId && options.outletId !== 'ALL') {
      where.outletId = options.outletId;
    } else if (options?.effectiveOutletIds && options.effectiveOutletIds.length > 0) {
      where.outletId = { in: options.effectiveOutletIds };
    } else if (userAllowedIds && userAllowedIds.length > 0) {
      // Allow user's assigned outlets PLUS any Distribution Center (DC) warehouses for inter-outlet logistics
      where.OR = [
        { outletId: { in: userAllowedIds } },
        { isDistributionCenter: true },
      ];
    }

    return this.prisma.warehouse.findMany({
      where,
      include: { outlet: true },
      orderBy: { code: 'asc' },
    });
  }

  async createWarehouse(actorUserId: string, dto: CreateWarehouseDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.warehouse.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code: dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(`Warehouse with code ${dto.code} already exists`);
    }

    if (dto.isDefault) {
      await this.prisma.warehouse.updateMany({
        where: { organizationId: actor.organizationId },
        data: { isDefault: false },
      });
    }

    const warehouse = await this.prisma.warehouse.create({
      data: {
        organizationId: actor.organizationId,
        outletId: dto.outletId,
        code: dto.code,
        name: dto.name,
        logoUrl: dto.logoUrl,
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        website: dto.website,
        socialMedia: dto.socialMedia,
        receiptHeaderNotes: dto.receiptHeaderNotes,
        receiptFooter: dto.receiptFooter,
        isDefault: dto.isDefault ?? false,
        isSalesWarehouse: dto.isSalesWarehouse ?? true,
        isDistributionCenter: dto.isDistributionCenter ?? false,
        status: dto.status ?? 'ACTIVE',
      },
      include: { outlet: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.warehouse.create',
      entityType: 'Warehouse',
      entityId: warehouse.id,
      metadata: { code: warehouse.code, name: warehouse.name },
    });

    return warehouse;
  }

  async updateWarehouse(actorUserId: string, warehouseId: string, dto: UpdateWarehouseDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, organizationId: actor.organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Warehouse with ID ${warehouseId} not found`);
    }

    if (dto.status === 'INACTIVE') {
      const stockBalance = await this.prisma.stockBalance.aggregate({
        where: { warehouseId, qtyOnHand: { gt: 0 } },
        _sum: { qtyOnHand: true },
      });
      const totalStock = stockBalance._sum.qtyOnHand ? Number(stockBalance._sum.qtyOnHand) : 0;
      if (totalStock > 0) {
        throw new BadRequestException(
          `Gudang tidak dapat diarsipkan/dinonaktifkan karena masih memiliki stok tersimpan sebanyak ${totalStock} unit. Harap lakukan pemindahan (transfer) atau penyesuaian (adjustment) stok hingga kosong terlebih dahulu.`,
        );
      }
    }

    if (dto.isDefault) {
      await this.prisma.warehouse.updateMany({
        where: { organizationId: actor.organizationId },
        data: { isDefault: false },
      });
    }

    const updated = await this.prisma.warehouse.update({
      where: { id: warehouseId },
      data: {
        outletId: dto.outletId,
        name: dto.name,
        logoUrl: dto.logoUrl,
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        website: dto.website,
        socialMedia: dto.socialMedia,
        receiptHeaderNotes: dto.receiptHeaderNotes,
        receiptFooter: dto.receiptFooter,
        isDefault: dto.isDefault,
        isSalesWarehouse: dto.isSalesWarehouse,
        isDistributionCenter: dto.isDistributionCenter,
        status: dto.status as any,
      },
      include: { outlet: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.warehouse.update',
      entityType: 'Warehouse',
      entityId: warehouseId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteWarehouse(actorUserId: string, warehouseId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, organizationId: actor.organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Warehouse with ID ${warehouseId} not found`);
    }

    if (existing.isDefault) {
      throw new ForbiddenException('Cannot delete the default warehouse');
    }

    const stockBalance = await this.prisma.stockBalance.aggregate({
      where: { warehouseId, qtyOnHand: { gt: 0 } },
      _sum: { qtyOnHand: true },
    });
    const totalStock = stockBalance._sum.qtyOnHand ? Number(stockBalance._sum.qtyOnHand) : 0;
    if (totalStock > 0) {
      throw new BadRequestException(
        `Gudang tidak dapat dihapus karena masih memiliki stok tersimpan sebanyak ${totalStock} unit.`,
      );
    }

    await this.prisma.warehouse.delete({ where: { id: warehouseId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.warehouse.delete',
      entityType: 'Warehouse',
      entityId: warehouseId,
      metadata: { code: existing.code },
    });

    return { message: `Warehouse ${existing.code} deleted successfully` };
  }

  async listRegisters(
    actorUserId: string,
    outletId?: string,
    effectiveOutletIds?: string[],
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({
      where: { id: actorUserId },
      include: {
        roles: { include: { role: true } },
        outletAccess: true,
      },
    });

    const isSuperOrAdmin = actor.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'STORE_MANAGER', 'MANAGER'].includes(
        r.role.code.toUpperCase(),
      ),
    );

    const userAllowedIds = isSuperOrAdmin ? undefined : actor.outletAccess.map((oa) => oa.outletId);

    let targetOutletFilter: any = {};
    if (outletId && outletId !== 'ALL') {
      targetOutletFilter = { id: outletId };
    } else if (effectiveOutletIds && effectiveOutletIds.length > 0) {
      targetOutletFilter = { id: { in: effectiveOutletIds } };
    } else if (userAllowedIds && userAllowedIds.length > 0) {
      targetOutletFilter = { id: { in: userAllowedIds } };
    }

    return this.prisma.register.findMany({
      where: {
        outlet: {
          organizationId: actor.organizationId,
          ...targetOutletFilter,
        },
      },
      include: { outlet: true },
      orderBy: { code: 'asc' },
    });
  }


  async createRegister(actorUserId: string, dto: CreateRegisterDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const outlet = await this.prisma.outlet.findFirst({
      where: { id: dto.outletId, organizationId: actor.organizationId },
    });
    if (!outlet) {
      throw new NotFoundException(`Outlet with ID ${dto.outletId} not found`);
    }

    const existing = await this.prisma.register.findUnique({
      where: {
        outletId_code: {
          outletId: dto.outletId,
          code: dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(`Register with code ${dto.code} already exists in this outlet`);
    }

    const register = await this.prisma.register.create({
      data: {
        outletId: dto.outletId,
        code: dto.code,
        name: dto.name,
        status: dto.status ?? 'ACTIVE',
      },
      include: { outlet: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.register.create',
      entityType: 'Register',
      entityId: register.id,
      metadata: { code: register.code, name: register.name, outletCode: outlet.code },
    });

    return register;
  }

  async updateRegister(actorUserId: string, registerId: string, dto: UpdateRegisterDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.register.findFirst({
      where: { id: registerId, outlet: { organizationId: actor.organizationId } },
    });
    if (!existing) {
      throw new NotFoundException(`Register with ID ${registerId} not found`);
    }

    if (dto.status === 'INACTIVE') {
      const activeSession = await this.prisma.posSession.findFirst({
        where: {
          registerId,
          status: { in: ['OPEN', 'ACTIVE'] },
        },
      });
      if (activeSession) {
        throw new BadRequestException(
          `Register POS tidak dapat diarsipkan/dinonaktifkan karena sedang memiliki sesi kasir aktif (${activeSession.sessionNumber}). Harap tutup sesi kasir (Close Session) terlebih dahulu.`,
        );
      }
    }

    const updated = await this.prisma.register.update({
      where: { id: registerId },
      data: dto,
      include: { outlet: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.register.update',
      entityType: 'Register',
      entityId: registerId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteRegister(actorUserId: string, registerId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.register.findFirst({
      where: { id: registerId, outlet: { organizationId: actor.organizationId } },
    });
    if (!existing) {
      throw new NotFoundException(`Register with ID ${registerId} not found`);
    }

    const activeSession = await this.prisma.posSession.findFirst({
      where: {
        registerId,
        status: { in: ['OPEN', 'ACTIVE'] },
      },
    });
    if (activeSession) {
      throw new BadRequestException(
        `Register POS tidak dapat dihapus karena sedang memiliki sesi kasir aktif (${activeSession.sessionNumber}).`,
      );
    }

    await this.prisma.register.delete({ where: { id: registerId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.register.delete',
      entityType: 'Register',
      entityId: registerId,
      metadata: { code: existing.code },
    });

    return { message: `Register ${existing.code} deleted successfully` };
  }

  async ensureOutletDocumentSequences(organizationId: string, outletId: string, outletCode: string) {
    const defaultSequences = [
      { docType: 'SALES_INVOICE', prefix: `INV/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'PURCHASE_ORDER', prefix: `PO/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'STOCK_TRANSFER', prefix: `TRF/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'STOCK_ADJUSTMENT', prefix: `ADJ/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'STOCK_RECEIPT', prefix: `GRN/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'CREDIT_NOTE', prefix: `CRN/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'STOCK_OPNAME', prefix: `OPN/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
      { docType: 'SALES_RETURN', prefix: `RET/${outletCode}/{YYYY}{MM}/`, seqLength: 5, resetCycle: 'MONTHLY' as const },
    ];

    for (const def of defaultSequences) {
      await this.prisma.documentSequence.upsert({
        where: {
          organizationId_outletId_docType: {
            organizationId,
            outletId,
            docType: def.docType,
          },
        },
        update: {},
        create: {
          organizationId,
          outletId,
          docType: def.docType,
          prefix: def.prefix,
          currentSeq: 0,
          seqLength: def.seqLength,
          resetCycle: def.resetCycle,
          lastResetAt: new Date(),
        },
      });
    }
  }

  async initDefaultSequences(actorUserId: string, targetOutletId?: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const outlets = await this.prisma.outlet.findMany({
      where: {
        organizationId: actor.organizationId,
        ...(targetOutletId && targetOutletId !== 'ALL' ? { id: targetOutletId } : {}),
      },
      select: { id: true, code: true },
    });

    for (const ot of outlets) {
      await this.ensureOutletDocumentSequences(actor.organizationId, ot.id, ot.code);
    }

    return this.listDocumentSequences(actorUserId);
  }

  async listDocumentSequences(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    // Auto-heal: Ensure every active outlet in this organization has default document sequences
    const outlets = await this.prisma.outlet.findMany({
      where: { organizationId: actor.organizationId },
      select: { id: true, code: true },
    });

    for (const ot of outlets) {
      await this.ensureOutletDocumentSequences(actor.organizationId, ot.id, ot.code);
    }

    return this.prisma.documentSequence.findMany({
      where: { organizationId: actor.organizationId },
      include: { outlet: true },
      orderBy: [
        { outlet: { code: 'asc' } },
        { docType: 'asc' },
      ],
    });
  }

  async updateDocumentSequence(actorUserId: string, sequenceId: string, dto: UpdateSequenceDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.documentSequence.findFirst({
      where: { id: sequenceId, organizationId: actor.organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`Document sequence with ID ${sequenceId} not found`);
    }

    const updated = await this.prisma.documentSequence.update({
      where: { id: sequenceId },
      data: dto,
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.numbering.update',
      entityType: 'DocumentSequence',
      entityId: sequenceId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async generateNextNumber(actorUserId: string, dto: GenerateNumberDto): Promise<{ documentNumber: string; seq: number }> {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    let outletCode = dto.outletCode ?? 'HQ';
    if (dto.outletId) {
      const outlet = await this.prisma.outlet.findFirst({ where: { id: dto.outletId, organizationId: actor.organizationId } });
      if (outlet) outletCode = outlet.code;
    }

    let seqRecord = await this.prisma.documentSequence.findFirst({
      where: {
        organizationId: actor.organizationId,
        docType: dto.docType,
        outletId: dto.outletId ?? null,
      },
    });

    if (!seqRecord) {
      // Create default sequence if not present
      seqRecord = await this.prisma.documentSequence.create({
        data: {
          organizationId: actor.organizationId,
          outletId: dto.outletId ?? null,
          docType: dto.docType,
          prefix: `{docType}/${outletCode}/{YYYY}{MM}/`,
          currentSeq: 0,
          seqLength: 5,
          resetCycle: 'MONTHLY',
          lastResetAt: new Date(),
        },
      });
    }

    const now = new Date();
    let nextSeq = seqRecord.currentSeq + 1;
    let shouldReset = false;

    if (seqRecord.resetCycle === 'DAILY') {
      shouldReset = now.toDateString() !== seqRecord.lastResetAt.toDateString();
    } else if (seqRecord.resetCycle === 'MONTHLY') {
      shouldReset = now.getMonth() !== seqRecord.lastResetAt.getMonth() || now.getFullYear() !== seqRecord.lastResetAt.getFullYear();
    } else if (seqRecord.resetCycle === 'YEARLY') {
      shouldReset = now.getFullYear() !== seqRecord.lastResetAt.getFullYear();
    }

    if (shouldReset) {
      nextSeq = 1;
    }

    const updatedSeq = await this.prisma.documentSequence.update({
      where: { id: seqRecord.id },
      data: {
        currentSeq: nextSeq,
        lastResetAt: shouldReset ? now : seqRecord.lastResetAt,
      },
    });

    const year = now.getFullYear().toString();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const day = now.getDate().toString().padStart(2, '0');
    const seqPadded = nextSeq.toString().padStart(updatedSeq.seqLength, '0');

    let formattedNumber = updatedSeq.prefix
      .replace('{docType}', dto.docType)
      .replace('{outletCode}', outletCode)
      .replace('{YYYY}', year)
      .replace('{MM}', month)
      .replace('{DD}', day)
      + seqPadded;

    if (updatedSeq.suffix) {
      formattedNumber += updatedSeq.suffix;
    }

    return {
      documentNumber: formattedNumber,
      seq: nextSeq,
    };
  }

  // -------------------------------------------------------------------------
  // PER-OUTLET AUTHORIZATION & TIER APPROVAL POLICY
  // -------------------------------------------------------------------------

  private static approvalSettingsStore = new Map<string, any>();
  private static posAuthPolicyStore = new Map<string, any>();
  private static hydratedOrgs = new Set<string>();

  async ensureApprovalSettingsHydrated(organizationId: string): Promise<void> {
    if (CompanyService.hydratedOrgs.has(organizationId)) {
      return;
    }
    CompanyService.hydratedOrgs.add(organizationId);
    try {
      const logs = await this.prisma.auditLog.findMany({
        where: {
          organizationId,
          action: { in: ['company.approval_settings.update', 'company.pos_authorization.update'] },
        },
        orderBy: { createdAt: 'asc' },
      });
      for (const log of logs) {
        if (!log.metadata || typeof log.metadata !== 'object') continue;
        const meta = log.metadata as any;
        if (log.action === 'company.pos_authorization.update') {
          CompanyService.posAuthPolicyStore.set(organizationId, meta);
        } else {
          const targetOutlet = meta.outletId || 'ALL';
          const key = `${organizationId}:${targetOutlet}`;
          CompanyService.approvalSettingsStore.set(key, meta);
          if (meta.posAuth) {
            CompanyService.posAuthPolicyStore.set(organizationId, meta.posAuth);
          }
        }
      }
    } catch {
      // Best-effort hydration
    }
  }

  getDefaultApprovalSettings(_organizationId: string, outletId = 'ALL') {
    return {
      outletId: outletId || 'ALL',
      useCustom: !outletId || outletId === 'ALL',
      poApproval: {
        required: true,
        mode: 'ROLE',
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'PURCHASING'],
        thresholdAmount: 5000000,
      },
      poBillVoid: {
        required: true,
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FINANCE'],
      },
      purchaseReturn: {
        required: true,
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SUPERVISOR', 'WAREHOUSE_STAFF', 'PURCHASING'],
      },
      stockAdjustment: {
        required: true,
        mode: 'PIN_ROLE',
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'],
      },
      topTransaction: {
        required: true,
        mode: 'PIN_ROLE',
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'STORE_MANAGER', 'FINANCE'],
      },
      topInvoiceVoid: {
        required: true,
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FINANCE'],
      },
      salesReturn: {
        required: true,
        allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER', 'WAREHOUSE_STAFF'],
      },
      posAuth: {
        voidRefund: {
          required: true,
          allowedRoleCodes: ['OWNER', 'MANAGER', 'SUPERVISOR', 'ADMIN', 'SUPER_ADMIN'],
        },
        openSession: {
          required: false,
          allowedRoleCodes: ['OWNER', 'MANAGER', 'SUPERVISOR', 'ADMIN', 'SUPER_ADMIN', 'STORE_MANAGER'],
        },
        closeSession: {
          required: false,
          allowedRoleCodes: ['OWNER', 'MANAGER', 'SUPERVISOR', 'ADMIN', 'SUPER_ADMIN', 'STORE_MANAGER'],
        },
        discrepancyOnly: {
          required: true,
          allowedRoleCodes: ['OWNER', 'MANAGER', 'SUPERVISOR', 'ADMIN', 'SUPER_ADMIN', 'STORE_MANAGER'],
        },
      },
      stockRequisition: {
        requesterApproval: {
          required: true,
          mode: 'PIN_ROLE',
          requirePin: true,
          allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'STORE_MANAGER', 'SUPERVISOR'],
        },
        senderApproval: {
          required: true,
          mode: 'ROLE',
          allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'SUPERVISOR'],
        },
      },
      interBranchReturn: {
        storeValidation: {
          required: true,
          allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'STORE_MANAGER', 'SUPERVISOR'],
        },
        dcValidation: {
          required: true,
          allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'SUPERVISOR'],
        },
      },
      deliveryFailure: {
        reportFailure: {
          required: true,
          allowedRoleCodes: ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'SUPERVISOR'],
        },
      },
    };
  }

  getApprovalSettingsPolicy(organizationId: string, outletId?: string) {
    const defaults = this.getDefaultApprovalSettings(organizationId, outletId || 'ALL');
    const globalKey = `${organizationId}:ALL`;
    const globalStored = CompanyService.approvalSettingsStore.get(globalKey);

    // If querying specific outlet
    if (outletId && outletId !== 'ALL') {
      const outletKey = `${organizationId}:${outletId}`;
      const outletStored = CompanyService.approvalSettingsStore.get(outletKey);

      if (outletStored && outletStored.useCustom) {
        const base = globalStored || defaults;
        return {
          outletId,
          useCustom: true,
          poApproval: {
            ...base.poApproval,
            ...(outletStored.poApproval || {}),
            required: outletStored.poApproval?.required ?? outletStored.poApproval?.enabled ?? base.poApproval.required,
            thresholdAmount: outletStored.poApproval?.thresholdAmount ?? outletStored.poApproval?.minAmount ?? base.poApproval.thresholdAmount,
            allowedRoleCodes: Array.isArray(outletStored.poApproval?.allowedRoleCodes) ? outletStored.poApproval.allowedRoleCodes : base.poApproval.allowedRoleCodes,
          },
          poBillVoid: {
            required: outletStored.poBillVoid?.required ?? base.poBillVoid?.required ?? defaults.poBillVoid.required,
            allowedRoleCodes: Array.isArray(outletStored.poBillVoid?.allowedRoleCodes) ? outletStored.poBillVoid.allowedRoleCodes : (base.poBillVoid?.allowedRoleCodes || defaults.poBillVoid.allowedRoleCodes),
          },
          purchaseReturn: {
            required: outletStored.purchaseReturn?.required ?? base.purchaseReturn?.required ?? defaults.purchaseReturn.required,
            allowedRoleCodes: Array.isArray(outletStored.purchaseReturn?.allowedRoleCodes) ? outletStored.purchaseReturn.allowedRoleCodes : (base.purchaseReturn?.allowedRoleCodes || defaults.purchaseReturn.allowedRoleCodes),
          },
          stockAdjustment: {
            ...base.stockAdjustment,
            ...(outletStored.stockAdjustment || {}),
            required: outletStored.stockAdjustment?.required ?? outletStored.stockAdjustment?.requirePin ?? base.stockAdjustment.required,
            allowedRoleCodes: Array.isArray(outletStored.stockAdjustment?.allowedRoleCodes) ? outletStored.stockAdjustment.allowedRoleCodes : base.stockAdjustment.allowedRoleCodes,
          },
          topTransaction: {
            ...base.topTransaction,
            ...(outletStored.topTransaction || {}),
            required: outletStored.topTransaction?.required ?? outletStored.topTransaction?.requirePin ?? base.topTransaction.required,
            allowedRoleCodes: Array.isArray(outletStored.topTransaction?.allowedRoleCodes) ? outletStored.topTransaction.allowedRoleCodes : base.topTransaction.allowedRoleCodes,
          },
          topInvoiceVoid: {
            required: outletStored.topInvoiceVoid?.required ?? base.topInvoiceVoid?.required ?? defaults.topInvoiceVoid.required,
            allowedRoleCodes: Array.isArray(outletStored.topInvoiceVoid?.allowedRoleCodes) ? outletStored.topInvoiceVoid.allowedRoleCodes : (base.topInvoiceVoid?.allowedRoleCodes || defaults.topInvoiceVoid.allowedRoleCodes),
          },
          salesReturn: {
            required: outletStored.salesReturn?.required ?? base.salesReturn?.required ?? defaults.salesReturn.required,
            allowedRoleCodes: Array.isArray(outletStored.salesReturn?.allowedRoleCodes) ? outletStored.salesReturn.allowedRoleCodes : (base.salesReturn?.allowedRoleCodes || defaults.salesReturn.allowedRoleCodes),
          },
          posAuth: {
            voidRefund: {
              required: outletStored.posAuth?.voidRefund?.required ?? outletStored.posAuth?.requirePinForVoidRefund ?? base.posAuth.voidRefund.required,
              allowedRoleCodes: Array.isArray(outletStored.posAuth?.voidRefund?.allowedRoleCodes) ? outletStored.posAuth.voidRefund.allowedRoleCodes : base.posAuth.voidRefund.allowedRoleCodes,
            },
            openSession: {
              required: outletStored.posAuth?.openSession?.required ?? outletStored.posAuth?.requirePinForOpenShift ?? base.posAuth.openSession.required,
              allowedRoleCodes: Array.isArray(outletStored.posAuth?.openSession?.allowedRoleCodes) ? outletStored.posAuth.openSession.allowedRoleCodes : base.posAuth.openSession.allowedRoleCodes,
            },
            closeSession: {
              required: outletStored.posAuth?.closeSession?.required ?? outletStored.posAuth?.requirePinForCloseShift ?? base.posAuth.closeSession.required,
              allowedRoleCodes: Array.isArray(outletStored.posAuth?.closeSession?.allowedRoleCodes) ? outletStored.posAuth.closeSession.allowedRoleCodes : base.posAuth.closeSession.allowedRoleCodes,
            },
            discrepancyOnly: {
              required: outletStored.posAuth?.discrepancyOnly?.required ?? outletStored.posAuth?.requirePinForCashDiscrepancy ?? base.posAuth.discrepancyOnly.required,
              allowedRoleCodes: Array.isArray(outletStored.posAuth?.discrepancyOnly?.allowedRoleCodes) ? outletStored.posAuth.discrepancyOnly.allowedRoleCodes : base.posAuth.discrepancyOnly.allowedRoleCodes,
            },
          },
          stockRequisition: {
            requesterApproval: {
              required: outletStored.stockRequisition?.requesterApproval?.required ?? base.stockRequisition.requesterApproval.required,
              mode: outletStored.stockRequisition?.requesterApproval?.mode ?? base.stockRequisition.requesterApproval.mode,
              requirePin: outletStored.stockRequisition?.requesterApproval?.requirePin ?? base.stockRequisition.requesterApproval.requirePin,
              allowedRoleCodes: Array.isArray(outletStored.stockRequisition?.requesterApproval?.allowedRoleCodes)
                ? outletStored.stockRequisition.requesterApproval.allowedRoleCodes
                : base.stockRequisition.requesterApproval.allowedRoleCodes,
            },
            senderApproval: {
              required: outletStored.stockRequisition?.senderApproval?.required ?? base.stockRequisition.senderApproval.required,
              mode: outletStored.stockRequisition?.senderApproval?.mode ?? base.stockRequisition.senderApproval.mode,
              allowedRoleCodes: Array.isArray(outletStored.stockRequisition?.senderApproval?.allowedRoleCodes)
                ? outletStored.stockRequisition.senderApproval.allowedRoleCodes
                : base.stockRequisition.senderApproval.allowedRoleCodes,
            },
          },
          interBranchReturn: {
            storeValidation: {
              required: outletStored.interBranchReturn?.storeValidation?.required ?? base.interBranchReturn.storeValidation.required,
              allowedRoleCodes: Array.isArray(outletStored.interBranchReturn?.storeValidation?.allowedRoleCodes)
                ? outletStored.interBranchReturn.storeValidation.allowedRoleCodes
                : base.interBranchReturn.storeValidation.allowedRoleCodes,
            },
            dcValidation: {
              required: outletStored.interBranchReturn?.dcValidation?.required ?? base.interBranchReturn.dcValidation.required,
              allowedRoleCodes: Array.isArray(outletStored.interBranchReturn?.dcValidation?.allowedRoleCodes)
                ? outletStored.interBranchReturn.dcValidation.allowedRoleCodes
                : base.interBranchReturn.dcValidation.allowedRoleCodes,
            },
          },
          deliveryFailure: {
            reportFailure: {
              required: outletStored.deliveryFailure?.reportFailure?.required ?? base.deliveryFailure.reportFailure.required,
              allowedRoleCodes: Array.isArray(outletStored.deliveryFailure?.reportFailure?.allowedRoleCodes)
                ? outletStored.deliveryFailure.reportFailure.allowedRoleCodes
                : base.deliveryFailure.reportFailure.allowedRoleCodes,
            },
          },
        };
      }

      // Outlet inherits from global
      const base = globalStored || defaults;
      return {
        ...base,
        outletId,
        useCustom: false,
      };
    }

    // Global
    const stored = globalStored || defaults;
    return {
      outletId: 'ALL',
      useCustom: true,
      poApproval: {
        ...defaults.poApproval,
        ...(stored.poApproval || {}),
        required: stored.poApproval?.required ?? stored.poApproval?.enabled ?? defaults.poApproval.required,
        thresholdAmount: stored.poApproval?.thresholdAmount ?? stored.poApproval?.minAmount ?? defaults.poApproval.thresholdAmount,
        allowedRoleCodes: Array.isArray(stored.poApproval?.allowedRoleCodes) ? stored.poApproval.allowedRoleCodes : defaults.poApproval.allowedRoleCodes,
      },
      poBillVoid: {
        required: stored.poBillVoid?.required ?? defaults.poBillVoid.required,
        allowedRoleCodes: Array.isArray(stored.poBillVoid?.allowedRoleCodes) ? stored.poBillVoid.allowedRoleCodes : defaults.poBillVoid.allowedRoleCodes,
      },
      purchaseReturn: {
        required: stored.purchaseReturn?.required ?? defaults.purchaseReturn.required,
        allowedRoleCodes: Array.isArray(stored.purchaseReturn?.allowedRoleCodes) ? stored.purchaseReturn.allowedRoleCodes : defaults.purchaseReturn.allowedRoleCodes,
      },
      stockAdjustment: {
        ...defaults.stockAdjustment,
        ...(stored.stockAdjustment || {}),
        required: stored.stockAdjustment?.required ?? stored.stockAdjustment?.requirePin ?? defaults.stockAdjustment.required,
        allowedRoleCodes: Array.isArray(stored.stockAdjustment?.allowedRoleCodes) ? stored.stockAdjustment.allowedRoleCodes : defaults.stockAdjustment.allowedRoleCodes,
      },
      topTransaction: {
        ...defaults.topTransaction,
        ...(stored.topTransaction || {}),
        required: stored.topTransaction?.required ?? stored.topTransaction?.requirePin ?? defaults.topTransaction.required,
        allowedRoleCodes: Array.isArray(stored.topTransaction?.allowedRoleCodes) ? stored.topTransaction.allowedRoleCodes : defaults.topTransaction.allowedRoleCodes,
      },
      topInvoiceVoid: {
        required: stored.topInvoiceVoid?.required ?? defaults.topInvoiceVoid.required,
        allowedRoleCodes: Array.isArray(stored.topInvoiceVoid?.allowedRoleCodes) ? stored.topInvoiceVoid.allowedRoleCodes : defaults.topInvoiceVoid.allowedRoleCodes,
      },
      salesReturn: {
        required: stored.salesReturn?.required ?? defaults.salesReturn.required,
        allowedRoleCodes: Array.isArray(stored.salesReturn?.allowedRoleCodes) ? stored.salesReturn.allowedRoleCodes : defaults.salesReturn.allowedRoleCodes,
      },
      posAuth: {
        voidRefund: {
          required: stored.posAuth?.voidRefund?.required ?? stored.posAuth?.requirePinForVoidRefund ?? defaults.posAuth.voidRefund.required,
          allowedRoleCodes: Array.isArray(stored.posAuth?.voidRefund?.allowedRoleCodes) ? stored.posAuth.voidRefund.allowedRoleCodes : defaults.posAuth.voidRefund.allowedRoleCodes,
        },
        openSession: {
          required: stored.posAuth?.openSession?.required ?? stored.posAuth?.requirePinForOpenShift ?? defaults.posAuth.openSession.required,
          allowedRoleCodes: Array.isArray(stored.posAuth?.openSession?.allowedRoleCodes) ? stored.posAuth.openSession.allowedRoleCodes : defaults.posAuth.openSession.allowedRoleCodes,
        },
        closeSession: {
          required: stored.posAuth?.closeSession?.required ?? stored.posAuth?.requirePinForCloseShift ?? defaults.posAuth.closeSession.required,
          allowedRoleCodes: Array.isArray(stored.posAuth?.closeSession?.allowedRoleCodes) ? stored.posAuth.closeSession.allowedRoleCodes : defaults.posAuth.closeSession.allowedRoleCodes,
        },
        discrepancyOnly: {
          required: stored.posAuth?.discrepancyOnly?.required ?? stored.posAuth?.requirePinForCashDiscrepancy ?? defaults.posAuth.discrepancyOnly.required,
          allowedRoleCodes: Array.isArray(stored.posAuth?.discrepancyOnly?.allowedRoleCodes) ? stored.posAuth.discrepancyOnly.allowedRoleCodes : defaults.posAuth.discrepancyOnly.allowedRoleCodes,
        },
      },
      stockRequisition: {
        requesterApproval: {
          required: stored.stockRequisition?.requesterApproval?.required ?? defaults.stockRequisition.requesterApproval.required,
          mode: stored.stockRequisition?.requesterApproval?.mode ?? defaults.stockRequisition.requesterApproval.mode,
          requirePin: stored.stockRequisition?.requesterApproval?.requirePin ?? defaults.stockRequisition.requesterApproval.requirePin,
          allowedRoleCodes: Array.isArray(stored.stockRequisition?.requesterApproval?.allowedRoleCodes)
            ? stored.stockRequisition.requesterApproval.allowedRoleCodes
            : defaults.stockRequisition.requesterApproval.allowedRoleCodes,
        },
        senderApproval: {
          required: stored.stockRequisition?.senderApproval?.required ?? defaults.stockRequisition.senderApproval.required,
          mode: stored.stockRequisition?.senderApproval?.mode ?? defaults.stockRequisition.senderApproval.mode,
          allowedRoleCodes: Array.isArray(stored.stockRequisition?.senderApproval?.allowedRoleCodes)
            ? stored.stockRequisition.senderApproval.allowedRoleCodes
            : defaults.stockRequisition.senderApproval.allowedRoleCodes,
        },
      },
      interBranchReturn: {
        storeValidation: {
          required: stored.interBranchReturn?.storeValidation?.required ?? defaults.interBranchReturn.storeValidation.required,
          allowedRoleCodes: Array.isArray(stored.interBranchReturn?.storeValidation?.allowedRoleCodes)
            ? stored.interBranchReturn.storeValidation.allowedRoleCodes
            : defaults.interBranchReturn.storeValidation.allowedRoleCodes,
        },
        dcValidation: {
          required: stored.interBranchReturn?.dcValidation?.required ?? defaults.interBranchReturn.dcValidation.required,
          allowedRoleCodes: Array.isArray(stored.interBranchReturn?.dcValidation?.allowedRoleCodes)
            ? stored.interBranchReturn.dcValidation.allowedRoleCodes
            : defaults.interBranchReturn.dcValidation.allowedRoleCodes,
        },
      },
      deliveryFailure: {
        reportFailure: {
          required: stored.deliveryFailure?.reportFailure?.required ?? defaults.deliveryFailure.reportFailure.required,
          allowedRoleCodes: Array.isArray(stored.deliveryFailure?.reportFailure?.allowedRoleCodes)
            ? stored.deliveryFailure.reportFailure.allowedRoleCodes
            : defaults.deliveryFailure.reportFailure.allowedRoleCodes,
        },
      },
    };
  }

  async getApprovalSettings(actorUserId: string, outletId?: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    await this.ensureApprovalSettingsHydrated(actor.organizationId);
    return this.getApprovalSettingsPolicy(actor.organizationId, outletId);
  }

  async updateApprovalSettings(actorUserId: string, dto: any) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const targetOutlet = dto.outletId || 'ALL';
    const key = `${actor.organizationId}:${targetOutlet}`;

    CompanyService.hydratedOrgs.add(actor.organizationId);
    CompanyService.approvalSettingsStore.set(key, dto);

    if (dto.posAuth) {
      CompanyService.posAuthPolicyStore.set(actor.organizationId, dto.posAuth);
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.approval_settings.update',
      entityType: 'Organization',
      entityId: actor.organizationId,
      metadata: { outletId: targetOutlet, ...dto },
    });

    return dto;
  }

  async listSupervisors(actorUserId: string, allowedRoleCodes?: string[]) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const rolesToMatch = (allowedRoleCodes && allowedRoleCodes.length > 0)
      ? allowedRoleCodes.map((r) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'];

    const supervisors = await this.prisma.user.findMany({
      where: {
        organizationId: actor.organizationId,
        status: 'ACTIVE',
        roles: {
          some: {
            role: {
              code: { in: rolesToMatch },
            },
          },
        },
      },
      select: {
        id: true,
        displayName: true,
        email: true,
        roles: {
          select: {
            role: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
      },
      orderBy: { displayName: 'asc' },
    });

    return supervisors.map((s) => ({
      id: s.id,
      displayName: s.displayName,
      email: s.email,
      roles: s.roles.map((r) => r.role.name),
      roleCodes: s.roles.map((r) => r.role.code),
    }));
  }

  async verifyRolePin(
    organizationId: string,
    pin?: string,
    allowedRoleCodes?: string[],
    supervisorUserId?: string,
  ): Promise<{ authorized: boolean; supervisor?: { id: string; displayName: string } }> {
    if (!pin && !supervisorUserId) {
      return { authorized: false };
    }

    await this.ensureApprovalSettingsHydrated(organizationId);

    const rolesToMatch = (allowedRoleCodes && allowedRoleCodes.length > 0)
      ? allowedRoleCodes.map((r) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'];

    // 1. If explicit supervisor user ID is provided
    if (supervisorUserId) {
      const supervisor = await this.prisma.user.findFirst({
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
        select: { id: true, displayName: true, pinHash: true, passwordHash: true },
      });

      if (!supervisor) {
        return { authorized: false };
      }

      if (pin) {
        const pinValid = supervisor.pinHash ? await argon2.verify(supervisor.pinHash, pin) : false;
        const passValid = !pinValid && supervisor.passwordHash ? await argon2.verify(supervisor.passwordHash, pin) : false;
        if (pinValid || passValid) {
          return { authorized: true, supervisor: { id: supervisor.id, displayName: supervisor.displayName } };
        }
        return { authorized: false };
      }

      return { authorized: true, supervisor: { id: supervisor.id, displayName: supervisor.displayName } };
    }

    // 2. If only PIN is provided, verify against all active users possessing the allowed roles
    if (pin && pin.trim().length >= 4) {
      const supervisors = await this.prisma.user.findMany({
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
        select: { id: true, displayName: true, pinHash: true, passwordHash: true },
      });

      for (const sup of supervisors) {
        if (sup.pinHash && (await argon2.verify(sup.pinHash, pin.trim()))) {
          return { authorized: true, supervisor: { id: sup.id, displayName: sup.displayName } };
        }
        if (sup.passwordHash && (await argon2.verify(sup.passwordHash, pin.trim()))) {
          return { authorized: true, supervisor: { id: sup.id, displayName: sup.displayName } };
        }
      }
    }

    return { authorized: false };
  }

  getPosAuthorizationPolicy(organizationId: string) {
    const existing = CompanyService.posAuthPolicyStore.get(organizationId);
    if (existing) {
      return existing;
    }
    const full = this.getApprovalSettingsPolicy(organizationId);
    return full.posAuth || this.getDefaultApprovalSettings(organizationId).posAuth;
  }

  async getPosAuthSettings(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    await this.ensureApprovalSettingsHydrated(actor.organizationId);
    return this.getPosAuthorizationPolicy(actor.organizationId);
  }

  async updatePosAuthSettings(actorUserId: string, policy: any) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    CompanyService.posAuthPolicyStore.set(actor.organizationId, policy);

    // Sync to global approval settings
    const existingApproval = this.getApprovalSettingsPolicy(actor.organizationId);
    existingApproval.posAuth = policy;
    CompanyService.approvalSettingsStore.set(`${actor.organizationId}:ALL`, existingApproval);

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.pos_authorization.update',
      entityType: 'Organization',
      entityId: actor.organizationId,
      metadata: policy,
    });

    return policy;
  }

  // -------------------------------------------------------------------------
  // SMTP CONFIGURATION & 2FA / OTP POLICY
  // -------------------------------------------------------------------------

  async getSmtpSettings(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const config = await this.prisma.smtpConfig.findUnique({
      where: { organizationId: actor.organizationId },
    });

    if (!config) {
      return {
        host: '',
        port: 587,
        secure: false,
        username: '',
        password: '',
        fromName: 'RjPOS Official',
        fromEmail: 'noreply@rjpos.local',
        twoFactorMode: 'DISABLED',
        topOtpEnabled: false,
        otpExpiryMinutes: 5,
        trustedDeviceDays: 30,
        isConfigured: false,
      };
    }

    return {
      ...config,
      // Mask password for security
      password: config.password ? '••••••••••••' : '',
      isConfigured: !!(config.host && config.fromEmail),
    };
  }

  async upsertSmtpSettings(actorUserId: string, dto: UpsertSmtpConfigDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    
    // If password was sent masked (or empty), keep existing password
    let actualPassword = dto.password;
    if (!actualPassword || actualPassword === '••••••••••••') {
      const existing = await this.prisma.smtpConfig.findUnique({
        where: { organizationId: actor.organizationId },
      });
      actualPassword = existing?.password || undefined;
    }

    const saved = await this.prisma.smtpConfig.upsert({
      where: { organizationId: actor.organizationId },
      update: {
        host: dto.host.trim(),
        port: dto.port,
        secure: dto.secure ?? false,
        username: dto.username?.trim(),
        password: actualPassword,
        fromName: dto.fromName?.trim() || 'RjPOS Official',
        fromEmail: dto.fromEmail.trim(),
        twoFactorMode: (dto.twoFactorMode as any) ?? 'DISABLED',
        topOtpEnabled: dto.topOtpEnabled ?? false,
        otpExpiryMinutes: dto.otpExpiryMinutes ?? 5,
        trustedDeviceDays: dto.trustedDeviceDays ?? 30,
      },
      create: {
        organizationId: actor.organizationId,
        host: dto.host.trim(),
        port: dto.port,
        secure: dto.secure ?? false,
        username: dto.username?.trim(),
        password: actualPassword,
        fromName: dto.fromName?.trim() || 'RjPOS Official',
        fromEmail: dto.fromEmail.trim(),
        twoFactorMode: (dto.twoFactorMode as any) ?? 'DISABLED',
        topOtpEnabled: dto.topOtpEnabled ?? false,
        otpExpiryMinutes: dto.otpExpiryMinutes ?? 5,
        trustedDeviceDays: dto.trustedDeviceDays ?? 30,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.smtp.update',
      entityType: 'SmtpConfig',
      entityId: saved.id,
      metadata: {
        host: saved.host,
        port: saved.port,
        fromEmail: saved.fromEmail,
        twoFactorMode: saved.twoFactorMode,
      },
    });

    return {
      ...saved,
      password: saved.password ? '••••••••••••' : '',
      isConfigured: true,
    };
  }

  async testSmtpSettings(actorUserId: string, dto: TestSmtpDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    await this.mailService.sendTestEmail(actor.organizationId, dto.testRecipientEmail);

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'company.smtp.test',
      entityType: 'SmtpConfig',
      entityId: actor.organizationId,
      metadata: { testRecipient: dto.testRecipientEmail },
    });

    return {
      success: true,
      message: `Email uji coba berhasil dikirimkan ke ${dto.testRecipientEmail}`,
    };
  }
}
