import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { resolveDocumentTimezone, yearMonthInTimezone } from '../common/timezone.util';
import { AuditService } from '../audit/audit.service';
import { CompanyService } from '../company/company.service';
import { InventoryService } from './inventory.service';
import {
  ApproveRequisitionRequesterDto,
  ApproveRequisitionSenderDto,
  AssignTransfersToBatchDto,
  CompleteDeliveryBatchDto,
  CreateDeliveryBatchDto,
  CreateReturnTransferDto,
  CreateStockRequisitionDto,
  CreateStockTransferDto,
  DispatchDeliveryBatchDto,
  ReceiveTransferDto,
  RejectStockRequisitionDto,
  ReportDeliveryFailureDto,
  StockMovementTypeEnum,
  UpdateDeliveryBatchDto,
  UpdateStockRequisitionDto,
  ValidateReturnDto,
} from './inventory.dto';

@Injectable()
export class LogisticsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
  ) {}

  // =========================================================================
  // 1. STOCK REQUISITIONS (PERMINTAAN BARANG TOKO KE DC)
  // =========================================================================

  async createRequisition(
    organizationId: string,
    createdById: string,
    dto: CreateStockRequisitionDto,
    activeOutletId?: string,
  ) {
    if (!dto.lines || dto.lines.length === 0) {
      throw new BadRequestException('Permintaan barang wajib memiliki minimal 1 item.');
    }

    // SSoT Enforced: determine requesting outlet & warehouse
    let resolvedOutletId = activeOutletId || dto.toOutletId;
    if (!resolvedOutletId) {
      const defaultOutlet = await this.db.outlet.findFirst({
        where: { organizationId, isDefault: true },
      });
      resolvedOutletId = defaultOutlet?.id;
    }
    if (!resolvedOutletId) {
      throw new BadRequestException('Outlet peminta tidak terdefinisi.');
    }

    // Resolve target store warehouse
    let resolvedToWarehouseId = dto.toWarehouseId;
    if (!resolvedToWarehouseId) {
      const defaultWh = await this.db.warehouse.findFirst({
        where: { organizationId, outletId: resolvedOutletId, status: 'ACTIVE' },
        orderBy: { isDefault: 'desc' },
      });
      resolvedToWarehouseId = defaultWh?.id;
    }
    if (!resolvedToWarehouseId) {
      throw new BadRequestException('Gudang toko peminta tidak ditemukan.');
    }

    // Validate source DC warehouse
    const fromWarehouse = await this.db.warehouse.findFirst({
      where: { id: dto.fromWarehouseId, organizationId, status: 'ACTIVE' },
    });
    if (!fromWarehouse) {
      throw new NotFoundException('Gudang sumber (Distribution Center) tidak ditemukan.');
    }
    if (fromWarehouse.id === resolvedToWarehouseId) {
      throw new BadRequestException('Gudang sumber dan gudang tujuan tidak boleh sama.');
    }

    // Validate line items
    const lineInserts: any[] = [];
    for (const item of dto.lines) {
      const product = await this.db.product.findFirst({
        where: { id: item.productId, organizationId },
      });
      if (!product) {
        throw new NotFoundException(`Produk ID '${item.productId}' tidak ditemukan.`);
      }

      if (product.hasVariants && !item.variantId) {
        throw new BadRequestException(
          `Produk '${product.name}' memiliki varian. Pemilihan varian wajib dilakukan.`,
        );
      }

      if (item.variantId) {
        const variant = await this.db.productVariant.findFirst({
          where: { id: item.variantId, productId: product.id },
        });
        if (!variant) {
          throw new NotFoundException(`Varian produk '${product.name}' tidak valid.`);
        }
      }

      lineInserts.push({
        productId: product.id,
        variantId: item.variantId || null,
        uomId: item.uomId || product.baseUomId,
        qtyRequested: Number(item.qtyRequested),
        qtyApproved: 0,
        notes: item.notes || null,
      });
    }

    // Generate Requisition Number: REQ-YYYYMM-XXXX
    // Bulan nomor dokumen mengikuti zona waktu outlet (bukan jam server/UTC).
    const ym = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { outletId: resolvedOutletId, warehouseId: resolvedToWarehouseId }));
    const count = await this.db.stockRequisition.count({
      where: { organizationId },
    });
    const requisitionNumber = `REQ-${ym}-${String(count + 1).padStart(4, '0')}`;

    const initialStatus = dto.isDraft ? 'DRAFT' : 'WAITING_REQUESTER_APPROVAL';

    const requisition = await this.db.stockRequisition.create({
      data: {
        organizationId,
        requisitionNumber,
        fromWarehouseId: fromWarehouse.id,
        toWarehouseId: resolvedToWarehouseId,
        toOutletId: resolvedOutletId,
        requestDate: new Date(),
        neededDate: dto.neededDate ? new Date(dto.neededDate) : null,
        status: initialStatus as any,
        notes: dto.notes || null,
        createdById,
        lines: {
          create: lineInserts,
        },
      },
      include: {
        fromWarehouse: true,
        toWarehouse: true,
        toOutlet: true,
        createdBy: { select: { id: true, displayName: true, email: true } },
        lines: {
          include: {
            product: true,
            variant: true,
            uom: true,
          },
        },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: createdById,
      action: 'stock_requisition.create',
      entityType: 'StockRequisition',
      entityId: requisition.id,
      metadata: {
        requisitionNumber,
        fromWarehouse: fromWarehouse.name,
        toWarehouseId: resolvedToWarehouseId,
        itemCount: lineInserts.length,
        status: initialStatus,
      },
    });

    return requisition;
  }

  async getRequisitions(
    organizationId: string,
    query: {
      status?: string;
      outletId?: string;
      warehouseId?: string;
      fromWarehouseId?: string;
      search?: string;
      limit?: number;
      page?: number;
    },
    allowedOutletIds?: string[],
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(200, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = { organizationId };

    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.toOutletId = { in: allowedOutletIds };
    }

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }

    if (query.outletId && query.outletId !== 'ALL') {
      where.toOutletId = query.outletId;
    }

    if (query.warehouseId && query.warehouseId !== 'ALL') {
      where.toWarehouseId = query.warehouseId;
    }

    if (query.fromWarehouseId && query.fromWarehouseId !== 'ALL') {
      where.fromWarehouseId = query.fromWarehouseId;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { requisitionNumber: { contains: q } },
        { notes: { contains: q } },
        { toOutlet: { name: { contains: q } } },
        { fromWarehouse: { name: { contains: q } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.db.stockRequisition.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          fromWarehouse: true,
          toWarehouse: true,
          toOutlet: true,
          createdBy: { select: { id: true, displayName: true, email: true } },
          approvedRequesterBy: { select: { id: true, displayName: true } },
          approvedSenderBy: { select: { id: true, displayName: true } },
          lines: {
            include: {
              product: { select: { id: true, name: true, sku: true, barcode: true } },
              variant: { select: { id: true, variantName: true, sku: true, barcode: true } },
              uom: { select: { id: true, name: true, code: true } },
            },
          },
          transfers: {
            select: {
              id: true,
              transferNumber: true,
              direction: true,
              status: true,
              deliveryFailed: true,
            },
          },
        },
      }),
      this.db.stockRequisition.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getRequisitionById(organizationId: string, id: string) {
    const requisition = await this.db.stockRequisition.findFirst({
      where: {
        organizationId,
        OR: [{ id }, { requisitionNumber: id }],
      },
      include: {
        fromWarehouse: true,
        toWarehouse: true,
        toOutlet: true,
        createdBy: { select: { id: true, displayName: true, email: true } },
        approvedRequesterBy: { select: { id: true, displayName: true } },
        approvedSenderBy: { select: { id: true, displayName: true } },
        rejectedBy: { select: { id: true, displayName: true } },
        lines: {
          include: {
            product: true,
            variant: true,
            uom: true,
          },
        },
        transfers: {
          include: {
            fromWarehouse: true,
            toWarehouse: true,
            deliveryBatch: true,
            lines: {
              include: {
                product: { include: { baseUom: true } },
                variant: true,
                lot: true,
                uom: true,
              },
            },
          },
        },
      },
    });

    if (!requisition) {
      throw new NotFoundException(`Permintaan barang '${id}' tidak ditemukan.`);
    }

    return requisition;
  }

  async updateRequisition(
    organizationId: string,
    id: string,
    dto: UpdateStockRequisitionDto,
  ) {
    const existing = await this.db.stockRequisition.findFirst({
      where: { id, organizationId },
      include: { lines: true },
    });

    if (!existing) {
      throw new NotFoundException('Permintaan barang tidak ditemukan.');
    }

    if (!['DRAFT', 'WAITING_REQUESTER_APPROVAL'].includes(existing.status)) {
      throw new BadRequestException(
        `Permintaan barang berstatus '${existing.status}' tidak dapat diedit.`,
      );
    }

    return this.db.$transaction(async (tx) => {
      if (dto.lines && dto.lines.length > 0) {
        await tx.stockRequisitionLine.deleteMany({
          where: { requisitionId: id },
        });

        const lineInserts: any[] = [];
        for (const item of dto.lines) {
          const product = await tx.product.findFirst({
            where: { id: item.productId, organizationId },
          });
          if (!product) continue;

          lineInserts.push({
            requisitionId: id,
            productId: product.id,
            variantId: item.variantId || null,
            uomId: item.uomId || product.baseUomId,
            qtyRequested: Number(item.qtyRequested),
            qtyApproved: 0,
            notes: item.notes || null,
          });
        }
        await tx.stockRequisitionLine.createMany({ data: lineInserts });
      }

      const nextStatus = dto.submitForApproval
        ? 'WAITING_REQUESTER_APPROVAL'
        : existing.status;

      return tx.stockRequisition.update({
        where: { id },
        data: {
          fromWarehouseId: dto.fromWarehouseId || existing.fromWarehouseId,
          neededDate: dto.neededDate ? new Date(dto.neededDate) : existing.neededDate,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          status: nextStatus as any,
        },
        include: {
          lines: {
            include: { product: true, variant: true, uom: true },
          },
        },
      });
    });
  }

  async approveRequisitionRequester(
    organizationId: string,
    requisitionId: string,
    userId: string,
    dto?: ApproveRequisitionRequesterDto,
  ) {
    const requisition = await this.db.stockRequisition.findFirst({
      where: { id: requisitionId, organizationId },
    });

    if (!requisition) {
      throw new NotFoundException('Permintaan barang tidak ditemukan.');
    }

    if (!['DRAFT', 'WAITING_REQUESTER_APPROVAL'].includes(requisition.status)) {
      throw new BadRequestException(
        `Permintaan barang tidak dalam status persetujuan toko peminta (status saat ini: ${requisition.status}).`,
      );
    }

    // Check requester approval policy from Company & System Settings (kebijakan outlet peminta)
    const policy = await this.companyService.getApprovalSettingsPolicy(organizationId, requisition.toOutletId);
    const reqApproval = (policy as any).stockRequisition?.requesterApproval;
    const allowedRoles = reqApproval?.allowedRoleCodes && reqApproval.allowedRoleCodes.length > 0
      ? reqApproval.allowedRoleCodes
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'STORE_MANAGER', 'SUPERVISOR'];

    if (reqApproval?.required !== false) {
      if (reqApproval?.requirePin && !dto?.supervisorPin) {
        throw new BadRequestException('PIN Supervisor toko wajib diisi sesuai kebijakan approval sistem.');
      }
      if (dto?.supervisorPin) {
        const authResult = await this.companyService.verifyRolePin(
          organizationId,
          dto.supervisorPin,
          allowedRoles,
          dto.supervisorUserId,
          { outletId: requisition.toOutletId },
        );
        if (!authResult.authorized) {
          throw new ForbiddenException('PIN Supervisor toko tidak valid atau tidak memiliki hak otorisasi.');
        }
      } else {
        const allowed = await this.companyService.actorHasApproverRole(organizationId, userId, allowedRoles, { outletId: requisition.toOutletId });
        if (!allowed) {
          throw new ForbiddenException('Pengguna tidak memiliki role yang diizinkan untuk menyetujui permintaan toko.');
        }
      }
    }

    const updated = await this.db.stockRequisition.update({
      where: { id: requisitionId },
      data: {
        status: 'WAITING_SENDER_APPROVAL',
        approvedRequesterById: userId,
        approvedRequesterAt: new Date(),
        notes: dto?.notes ? `${requisition.notes || ''}\n[Catatan Toko]: ${dto.notes}`.trim() : requisition.notes,
      },
      include: {
        toOutlet: true,
        fromWarehouse: true,
        lines: { include: { product: true, variant: true, uom: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'stock_requisition.approve_requester',
      entityType: 'StockRequisition',
      entityId: requisitionId,
      metadata: {
        requisitionNumber: requisition.requisitionNumber,
        newStatus: 'WAITING_SENDER_APPROVAL',
      },
    });

    return updated;
  }

  async approveRequisitionSender(
    organizationId: string,
    requisitionId: string,
    userId: string,
    dto?: ApproveRequisitionSenderDto,
  ) {
    const requisition = await this.db.stockRequisition.findFirst({
      where: { id: requisitionId, organizationId },
      include: {
        lines: {
          include: { product: true, variant: true, uom: true },
        },
      },
    });

    if (!requisition) {
      throw new NotFoundException('Permintaan barang tidak ditemukan.');
    }

    if (requisition.status !== 'WAITING_SENDER_APPROVAL') {
      throw new BadRequestException(
        `Permintaan barang harus berstatus 'Menunggu Persetujuan Pengirim' (status saat ini: ${requisition.status}).`,
      );
    }

    // Check DC sender approval policy from Company & System Settings (kebijakan outlet gudang pengirim)
    const policy = await this.companyService.getApprovalSettingsPolicy(
      organizationId,
      await this.companyService.outletIdOfWarehouse(organizationId, requisition.fromWarehouseId),
    );
    const sndApproval = (policy as any).stockRequisition?.senderApproval;
    if (sndApproval?.required !== false) {
      const allowedRoles = sndApproval?.allowedRoleCodes && sndApproval.allowedRoleCodes.length > 0
        ? sndApproval.allowedRoleCodes
        : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'SUPERVISOR'];
      const allowed = await this.companyService.actorHasApproverRole(organizationId, userId, allowedRoles, { warehouseId: requisition.fromWarehouseId });
      if (!allowed) {
        throw new ForbiddenException('Pengguna tidak memiliki role yang diizinkan untuk menyetujui pengiriman DC.');
      }
    }

    // ATOMIC TRANSACTION: Dual Document Generation
    return this.db.$transaction(async (tx) => {
      // 1. Update line approved quantities
      const approvedLinesMap = new Map<string, number>();
      if (dto?.lines && dto.lines.length > 0) {
        for (const l of dto.lines) {
          approvedLinesMap.set(l.lineId, Number(l.qtyApproved));
        }
      }

      for (const line of requisition.lines) {
        const approvedQty = approvedLinesMap.has(line.id)
          ? approvedLinesMap.get(line.id)!
          : line.qtyRequested;

        await tx.stockRequisitionLine.update({
          where: { id: line.id },
          data: { qtyApproved: approvedQty },
        });
        line.qtyApproved = approvedQty;
      }

      // 2. Update requisition status to APPROVED
      await tx.stockRequisition.update({
        where: { id: requisitionId },
        data: {
          status: 'APPROVED',
          approvedSenderById: userId,
          approvedSenderAt: new Date(),
          notes: dto?.notes ? `${requisition.notes || ''}\n[Catatan DC]: ${dto.notes}`.trim() : requisition.notes,
        },
      });

      // 3. Generate sequential numbers for Dual Documents
      // Bulan nomor dokumen mengikuti zona waktu outlet (bukan jam server/UTC).
      const ym = yearMonthInTimezone(await resolveDocumentTimezone(tx, organizationId, { warehouseId: requisition.fromWarehouseId }));
      const countTransfers = await tx.stockTransfer.count({ where: { organizationId } });
      const trfOutNum = `TRF-OUT-${ym}-${String(countTransfers + 1).padStart(4, '0')}`;
      const trfInNum = `TRF-IN-${ym}-${String(countTransfers + 2).padStart(4, '0')}`;

      // Lines to transfer (only items with approvedQty > 0)
      const validLines = requisition.lines.filter((l) => l.qtyApproved > 0);
      if (validLines.length === 0) {
        throw new BadRequestException('Kuantitas disetujui (Approved Qty) minimal pada 1 item harus lebih dari 0.');
      }

      // 4. Create Transfer OUT at DC
      const transferOut = await tx.stockTransfer.create({
        data: {
          organizationId,
          transferNumber: trfOutNum,
          fromWarehouseId: requisition.fromWarehouseId,
          toWarehouseId: requisition.toWarehouseId,
          direction: 'OUT',
          status: 'READY_TO_DISPATCH',
          requisitionId: requisition.id,
          createdById: userId,
          notes: `Transfer Keluar atas Permintaan ${requisition.requisitionNumber}`,
          lines: {
            create: validLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId,
              uomId: l.uomId || null,
              qtySent: l.qtyApproved,
              qtyReceived: 0,
              unitCost: l.product.basePurchasePrice || 0,
            })),
          },
        },
      });

      // 5. Create Transfer IN at Store
      const transferIn = await tx.stockTransfer.create({
        data: {
          organizationId,
          transferNumber: trfInNum,
          fromWarehouseId: requisition.fromWarehouseId,
          toWarehouseId: requisition.toWarehouseId,
          direction: 'IN',
          status: 'DRAFT',
          requisitionId: requisition.id,
          linkedTransferId: transferOut.id,
          createdById: userId,
          notes: `Transfer Masuk atas Permintaan ${requisition.requisitionNumber}`,
          lines: {
            create: validLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId,
              uomId: l.uomId || null,
              qtySent: l.qtyApproved,
              qtyReceived: 0,
              unitCost: l.product.basePurchasePrice || 0,
            })),
          },
        },
      });

      // 6. Link Transfer OUT to Transfer IN
      await tx.stockTransfer.update({
        where: { id: transferOut.id },
        data: { linkedTransferId: transferIn.id },
      });

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_requisition.approve_sender_dual_document',
        entityType: 'StockRequisition',
        entityId: requisitionId,
        metadata: {
          requisitionNumber: requisition.requisitionNumber,
          transferOutId: transferOut.id,
          transferOutNumber: trfOutNum,
          transferInId: transferIn.id,
          transferInNumber: trfInNum,
          approvedItems: validLines.length,
        },
      });

      return {
        success: true,
        message: `Permintaan ${requisition.requisitionNumber} berhasil disetujui. Dokumen Transfer OUT (${trfOutNum}) dan Transfer IN (${trfInNum}) telah diterbitkan.`,
        transferOut,
        transferIn,
      };
    });
  }

  async rejectRequisition(
    organizationId: string,
    requisitionId: string,
    userId: string,
    dto: RejectStockRequisitionDto,
  ) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Alasan penolakan permintaan wajib diisi.');
    }

    const requisition = await this.db.stockRequisition.findFirst({
      where: { id: requisitionId, organizationId },
    });

    if (!requisition) {
      throw new NotFoundException('Permintaan barang tidak ditemukan.');
    }

    if (['FULFILLED', 'REJECTED', 'CANCELLED'].includes(requisition.status)) {
      throw new BadRequestException(
        `Permintaan berstatus '${requisition.status}' tidak dapat ditolak.`,
      );
    }

    const updated = await this.db.stockRequisition.update({
      where: { id: requisitionId },
      data: {
        status: 'REJECTED',
        rejectedById: userId,
        rejectedAt: new Date(),
        rejectionReason: dto.reason.trim(),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'stock_requisition.reject',
      entityType: 'StockRequisition',
      entityId: requisitionId,
      metadata: {
        requisitionNumber: requisition.requisitionNumber,
        reason: dto.reason.trim(),
      },
    });

    return updated;
  }

  async cancelRequisition(
    organizationId: string,
    requisitionId: string,
    userId: string,
    reason?: string,
  ) {
    const requisition = await this.db.stockRequisition.findFirst({
      where: { id: requisitionId, organizationId },
      include: { transfers: true },
    });

    if (!requisition) {
      throw new NotFoundException('Permintaan barang tidak ditemukan.');
    }

    const hasDispatched = requisition.transfers.some(
      (t) => t.status === 'IN_TRANSIT' || t.status === 'RECEIVED',
    );
    if (hasDispatched) {
      throw new BadRequestException(
        'Permintaan tidak dapat dibatalkan karena barang sudah dalam perjalanan atau telah diterima.',
      );
    }

    return this.db.$transaction(async (tx) => {
      // Cancel draft transfers
      for (const t of requisition.transfers) {
        await tx.stockTransfer.update({
          where: { id: t.id },
          data: { status: 'CANCELLED', notes: `Dibatalkan otomatis karena permintaan ${requisition.requisitionNumber} dibatalkan.` },
        });
      }

      const updated = await tx.stockRequisition.update({
        where: { id: requisitionId },
        data: {
          status: 'CANCELLED',
          rejectionReason: reason || 'Dibatalkan oleh peminta.',
        },
      });

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_requisition.cancel',
        entityType: 'StockRequisition',
        entityId: requisitionId,
        metadata: { requisitionNumber: requisition.requisitionNumber, reason },
      });

      return updated;
    });
  }

  // =========================================================================
  // 2. STOCK TRANSFERS (DUAL DOCUMENT, DISPATCH, RECEIVE, FAILURE & RETURN)
  // =========================================================================

  async getTransfers(
    organizationId: string,
    query: {
      direction?: string;
      status?: string;
      warehouseId?: string;
      requisitionId?: string;
      deliveryBatchId?: string;
      isReturn?: boolean;
      search?: string;
      limit?: number;
      page?: number;
    },
    allowedOutletIds?: string[],
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(200, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = { organizationId };
    const andConditions: any[] = [];

    if (allowedOutletIds && allowedOutletIds.length > 0) {
      andConditions.push({
        OR: [
          { toWarehouse: { outletId: { in: allowedOutletIds } } },
          { fromWarehouse: { outletId: { in: allowedOutletIds } } },
        ],
      });
    }

    if (query.direction && query.direction !== 'ALL') {
      where.direction = query.direction;
    }

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }

    if (query.warehouseId && query.warehouseId !== 'ALL') {
      andConditions.push({
        OR: [
          { fromWarehouseId: query.warehouseId },
          { toWarehouseId: query.warehouseId },
        ],
      });
    }

    if (query.requisitionId) {
      where.requisitionId = query.requisitionId;
    }

    if (query.deliveryBatchId) {
      where.deliveryBatchId = query.deliveryBatchId;
    }

    if (query.isReturn !== undefined) {
      where.isReturnTransfer = String(query.isReturn) === 'true';
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      andConditions.push({
        OR: [
          { transferNumber: { contains: q } },
          { notes: { contains: q } },
          { fromWarehouse: { name: { contains: q } } },
          { toWarehouse: { name: { contains: q } } },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [items, total] = await Promise.all([
      this.db.stockTransfer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          fromWarehouse: true,
          toWarehouse: true,
          deliveryBatch: true,
          requisition: { select: { id: true, requisitionNumber: true, status: true } },
          linkedTransfer: { select: { id: true, transferNumber: true, status: true, direction: true } },
          createdBy: { select: { id: true, displayName: true, email: true } },
          lines: {
            include: {
              product: { select: { id: true, name: true, sku: true, barcode: true, baseUom: { select: { id: true, name: true, code: true } } } },
              variant: { select: { id: true, variantName: true, sku: true, barcode: true } },
              lot: { select: { id: true, lotNumber: true, expiryDate: true } },
              uom: { select: { id: true, name: true, code: true } },
            },
          },
        },
      }),
      this.db.stockTransfer.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getTransferById(organizationId: string, id: string) {
    const transfer = await this.db.stockTransfer.findFirst({
      where: {
        organizationId,
        OR: [{ id }, { transferNumber: id }],
      },
      include: {
        fromWarehouse: true,
        toWarehouse: true,
        deliveryBatch: true,
        requisition: {
          include: {
            toOutlet: true,
            createdBy: { select: { id: true, displayName: true } },
          },
        },
        linkedTransfer: {
          include: {
            fromWarehouse: true,
            toWarehouse: true,
            lines: {
              include: {
                product: { include: { baseUom: true } },
                variant: true,
                lot: true,
                uom: true,
              },
            },
          },
        },
        createdBy: { select: { id: true, displayName: true, email: true } },
        failedBy: { select: { id: true, displayName: true } },
        lines: {
          include: {
            product: { include: { baseUom: true } },
            variant: true,
            lot: true,
            uom: true,
          },
        },
      },
    });

    if (!transfer) {
      throw new NotFoundException(`Dokumen transfer '${id}' tidak ditemukan.`);
    }

    return transfer;
  }

  async createManualTransfer(
    organizationId: string,
    userId: string,
    dto: CreateStockTransferDto,
  ) {
    if (!dto.lines || dto.lines.length === 0) {
      throw new BadRequestException('Transfer stok wajib memiliki minimal 1 item.');
    }
    const fromWh = await this.db.warehouse.findFirst({
      where: { id: dto.fromWarehouseId, organizationId },
    });
    const toWh = await this.db.warehouse.findFirst({
      where: { id: dto.toWarehouseId, organizationId },
    });
    if (!fromWh || !toWh) {
      throw new NotFoundException('Gudang sumber atau gudang tujuan tidak ditemukan.');
    }
    if (fromWh.id === toWh.id) {
      throw new BadRequestException('Gudang sumber dan gudang tujuan tidak boleh sama.');
    }

    // Bulan nomor dokumen mengikuti zona waktu outlet (bukan jam server/UTC).
    const ym = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { warehouseId: fromWh.id }));
    const count = await this.db.stockTransfer.count({ where: { organizationId } });
    const trfOutNum = `TRF-OUT-${ym}-${String(count + 1).padStart(4, '0')}`;
    const trfInNum = `TRF-IN-${ym}-${String(count + 2).padStart(4, '0')}`;

    // Resolve lots (if newLotNumber provided, create or find lot)
    const resolvedLines: Array<{
      productId: string;
      variantId?: string | null;
      lotId?: string | null;
      uomId?: string | null;
      qtySent: number;
    }> = [];

    for (const l of dto.lines) {
      let lotId = l.lotId || null;
      if (!lotId && l.newLotNumber?.trim()) {
        const newLot = await this.inventoryService.createLot(organizationId, userId, {
          productId: l.productId,
          variantId: l.variantId || undefined,
          lotNumber: l.newLotNumber.trim(),
          expiryDate: l.newLotExpiryDate?.trim() || undefined,
        });
        lotId = newLot.id;
      }
      resolvedLines.push({
        productId: l.productId,
        variantId: l.variantId || null,
        lotId,
        uomId: l.uomId || null,
        qtySent: Number(l.qtySent),
      });
    }

    return this.db.$transaction(async (tx) => {
      const transferOut = await tx.stockTransfer.create({
        data: {
          organizationId,
          transferNumber: trfOutNum,
          fromWarehouseId: fromWh.id,
          toWarehouseId: toWh.id,
          direction: 'OUT',
          status: 'READY_TO_DISPATCH',
          createdById: userId,
          notes: dto.notes || `Transfer Manual ${fromWh.name} ke ${toWh.name}`,
          lines: {
            create: resolvedLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId || null,
              lotId: l.lotId || null,
              uomId: l.uomId || null,
              qtySent: l.qtySent,
              qtyReceived: 0,
            })),
          },
        },
      });

      const transferIn = await tx.stockTransfer.create({
        data: {
          organizationId,
          transferNumber: trfInNum,
          fromWarehouseId: fromWh.id,
          toWarehouseId: toWh.id,
          direction: 'IN',
          status: 'DRAFT',
          linkedTransferId: transferOut.id,
          createdById: userId,
          notes: dto.notes || `Transfer Masuk Manual dari ${fromWh.name}`,
          lines: {
            create: resolvedLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId || null,
              lotId: l.lotId || null,
              uomId: l.uomId || null,
              qtySent: l.qtySent,
              qtyReceived: 0,
            })),
          },
        },
      });

      await tx.stockTransfer.update({
        where: { id: transferOut.id },
        data: { linkedTransferId: transferIn.id },
      });

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_transfer.create_manual',
        entityType: 'StockTransfer',
        entityId: transferOut.id,
        metadata: {
          transferOutNumber: trfOutNum,
          transferInNumber: trfInNum,
        },
      });

      return {
        transferOut,
        transferIn,
        message: `Transfer manual ${trfOutNum} berhasil dibuat.`,
      };
    });
  }

  async dispatchTransfer(organizationId: string, transferId: string, userId: string) {
    const transfer = await this.db.stockTransfer.findFirst({
      where: { id: transferId, organizationId },
      include: {
        lines: { include: { product: true, variant: true } },
      },
    });

    if (!transfer) {
      throw new NotFoundException('Dokumen transfer tidak ditemukan.');
    }

    if (transfer.direction !== 'OUT') {
      throw new BadRequestException('Hanya dokumen Transfer OUT yang dapat dilakukan pengiriman (Dispatch).');
    }

    if (!['DRAFT', 'READY_TO_DISPATCH'].includes(transfer.status)) {
      throw new BadRequestException(`Transfer tidak dalam status siap kirim (status: ${transfer.status}).`);
    }

    return this.db.$transaction(async (tx) => {
      // 1. Deduct stock from source DC warehouse for each line
      for (const line of transfer.lines) {
        // ANM-05: rasio dikunci saat dispatch dan disimpan di baris (dipakai saat receive)
        const lineRatio = await this.inventoryService.lineUomRatio(tx, line.product, line.uomId, (line as any).uomRatio);
        const qtyToAllocate = line.qtySent * lineRatio;
        if (!((line as any).uomRatio > 0)) {
          await tx.stockTransferLine.update({ where: { id: line.id }, data: { uomRatio: lineRatio } });
          (line as any).uomRatio = lineRatio;
          if (transfer.linkedTransferId) {
            await tx.stockTransferLine.updateMany({
              where: {
                transferId: transfer.linkedTransferId,
                productId: line.productId,
                variantId: line.variantId || null,
                uomId: line.uomId,
                uomRatio: null,
              },
              data: { uomRatio: lineRatio },
            });
          }
        }

        if (!line.lotId && line.product.isLotTracked) {
          // Automatic FEFO / FIFO / LIFO allocation if lot was not selected
          const allocs = await this.inventoryService.allocateStock(
            organizationId,
            transfer.fromWarehouseId,
            line.productId,
            qtyToAllocate,
            line.variantId,
            tx,
          );
          for (const alloc of allocs) {
            await this.inventoryService.recordMovement(
              organizationId,
              userId,
              {
                warehouseId: transfer.fromWarehouseId,
                productId: line.productId,
                variantId: line.variantId || undefined,
                lotId: alloc.lotId || undefined,
                movementType: StockMovementTypeEnum.TRANSFER_OUT,
                quantity: alloc.qtyAllocated,
                referenceType: 'STOCK_TRANSFER',
                referenceId: transfer.transferNumber,
                notes: `Dispatch Transfer OUT ${transfer.transferNumber} ke gudang tujuan`,
              },
              tx as any,
            );
          }
          // ANM-12: ikat baris transfer (dan pasangannya) ke lot yang benar-benar dikirim
          await this.bindTransferLineLots(tx, line, transfer.linkedTransferId, allocs, lineRatio);
        } else {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: transfer.fromWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_OUT,
              quantity: line.qtySent,
              referenceType: 'STOCK_TRANSFER',
              referenceId: transfer.transferNumber,
              notes: `Dispatch Transfer OUT ${transfer.transferNumber} ke gudang tujuan`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );
        }
      }

      // 2. Update Transfer OUT status
      const now = new Date();
      const updatedOut = await tx.stockTransfer.update({
        where: { id: transferId },
        data: {
          status: 'IN_TRANSIT',
          dispatchDate: now,
        },
      });

      // 3. Update paired Transfer IN to IN_TRANSIT
      if (transfer.linkedTransferId) {
        await tx.stockTransfer.update({
          where: { id: transfer.linkedTransferId },
          data: {
            status: 'IN_TRANSIT',
            dispatchDate: now,
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_transfer.dispatch',
        entityType: 'StockTransfer',
        entityId: transferId,
        metadata: {
          transferNumber: transfer.transferNumber,
          fromWarehouseId: transfer.fromWarehouseId,
          toWarehouseId: transfer.toWarehouseId,
          itemCount: transfer.lines.length,
        },
      });

      return updatedOut;
    });
  }

  async receiveTransfer(
    organizationId: string,
    transferId: string,
    userId: string,
    dto?: ReceiveTransferDto,
  ) {
    const transfer = await this.db.stockTransfer.findFirst({
      where: { id: transferId, organizationId },
      include: {
        lines: { include: { product: true, variant: true } },
        linkedTransfer: true,
        requisition: { include: { lines: true } },
      },
    });

    if (!transfer) {
      throw new NotFoundException('Dokumen transfer tidak ditemukan.');
    }

    if (transfer.direction !== 'IN') {
      throw new BadRequestException('Hanya dokumen Transfer IN yang dapat divalidasi penerimaannya oleh toko.');
    }

    if (!['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status)) {
      throw new BadRequestException(
        `Transfer tidak dalam status dalam perjalanan (status saat ini: ${transfer.status}).`,
      );
    }

    return this.db.$transaction(async (tx) => {
      const now = new Date();
      let totalReceived = 0;
      let totalFailed = 0;
      let hasAnyFailure = false;
      let failureSummaryReason = '';

      // 1. Process each line
      for (const line of transfer.lines) {
        const inputLine = dto?.lines?.find((dl) => dl.lineId === line.id);

        let qtyReceived = line.qtySent;
        let qtyFailed = 0;
        let lineReason: string | undefined = undefined;

        if (inputLine) {
          qtyReceived = Math.max(0, Math.min(line.qtySent, Number(inputLine.qtyReceived)));
          qtyFailed = inputLine.qtyFailed !== undefined
            ? Math.max(0, Number(inputLine.qtyFailed))
            : Math.max(0, line.qtySent - qtyReceived);
          lineReason = inputLine.failureReason?.trim();
        } else {
          qtyFailed = line.qtyFailed || 0;
          qtyReceived = Math.max(0, line.qtySent - qtyFailed);
          lineReason = line.failureReason || undefined;
        }

        totalReceived += qtyReceived;
        totalFailed += qtyFailed;
        if (qtyFailed > 0) {
          hasAnyFailure = true;
          if (!failureSummaryReason && lineReason) {
            failureSummaryReason = lineReason;
          }
        }

        // Add received portion to destination store warehouse
        if (qtyReceived > 0) {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: transfer.toWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_IN,
              quantity: qtyReceived,
              referenceType: 'STOCK_TRANSFER',
              referenceId: transfer.transferNumber,
              notes: `Penerimaan Transfer IN ${transfer.transferNumber} dari DC`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );
        }

        // If some quantity failed / was not received, return the failed portion back to DC warehouse
        if (qtyFailed > 0) {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: transfer.fromWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_IN,
              quantity: qtyFailed,
              referenceType: 'STOCK_TRANSFER',
              referenceId: `FAIL-RET-${transfer.transferNumber}`,
              notes: `Retur otomatis stok gagal kirim/rusak (${transfer.transferNumber}): ${lineReason || 'Barang tidak diterima toko'}`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );
        }

        // Update Transfer IN line
        await tx.stockTransferLine.update({
          where: { id: line.id },
          data: {
            qtyReceived,
            qtyFailed,
            failureReason: lineReason || null,
          },
        });

        // 2. SINKRONISASI KE PENGIRIM (Paired Transfer OUT Line)
        if (transfer.linkedTransferId) {
          const pairedLine = await tx.stockTransferLine.findFirst({
            where: {
              transferId: transfer.linkedTransferId,
              productId: line.productId,
              variantId: line.variantId || null,
              lotId: line.lotId || null,
            },
          });
          if (pairedLine) {
            await tx.stockTransferLine.update({
              where: { id: pairedLine.id },
              data: {
                qtyReceived,
                qtyFailed,
                failureReason: lineReason || null,
              },
            });
          }
        }
      }

      // Determine final status
      let finalStatus: 'RECEIVED' | 'PARTIALLY_RECEIVED' | 'CANCELLED' = 'RECEIVED';
      if (totalReceived === 0 && totalFailed > 0) {
        finalStatus = 'CANCELLED';
      } else if (hasAnyFailure) {
        finalStatus = 'PARTIALLY_RECEIVED';
      }

      const receivingNotes = dto?.notes?.trim();
      const updatedNotes = receivingNotes
        ? `${transfer.notes || ''}\n[Penerima]: ${receivingNotes}`.trim()
        : transfer.notes;

      // 3. Update Transfer IN header
      const updatedIn = await tx.stockTransfer.update({
        where: { id: transferId },
        data: {
          status: finalStatus,
          receiveDate: now,
          deliveryFailed: hasAnyFailure,
          failureReason: hasAnyFailure ? (failureSummaryReason || 'Sebagian barang tidak diterima toko') : null,
          failedAt: hasAnyFailure ? now : null,
          failedById: hasAnyFailure ? userId : null,
          notes: updatedNotes,
        },
      });

      // 4. Update Paired Transfer OUT header
      if (transfer.linkedTransferId) {
        await tx.stockTransfer.update({
          where: { id: transfer.linkedTransferId },
          data: {
            status: finalStatus,
            receiveDate: now,
            deliveryFailed: hasAnyFailure,
            failureReason: hasAnyFailure ? (failureSummaryReason || 'Sebagian barang tidak diterima toko') : null,
            failedAt: hasAnyFailure ? now : null,
            failedById: hasAnyFailure ? userId : null,
          },
        });
      }

      // 5. Update Requisition status
      if (transfer.requisitionId) {
        await tx.stockRequisition.update({
          where: { id: transfer.requisitionId },
          data: { status: finalStatus === 'CANCELLED' ? 'CANCELLED' : 'FULFILLED' },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_transfer.receive',
        entityType: 'StockTransfer',
        entityId: transferId,
        metadata: {
          transferNumber: transfer.transferNumber,
          receivedAt: now,
          totalReceived,
          totalFailed,
          status: finalStatus,
          notes: dto?.notes,
        },
      });

      return updatedIn;
    });
  }

  async reportDeliveryFailure(
    organizationId: string,
    transferId: string,
    userId: string,
    dto: ReportDeliveryFailureDto,
  ) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Alasan gagal kirim wajib diisi.');
    }

    const transfer = await this.db.stockTransfer.findFirst({
      where: { id: transferId, organizationId },
      include: {
        lines: { include: { product: true, variant: true } },
      },
    });

    if (!transfer) {
      throw new NotFoundException('Dokumen transfer tidak ditemukan.');
    }

    if (transfer.direction !== 'OUT') {
      throw new BadRequestException('Laporan gagal kirim hanya dapat dilakukan pada dokumen Transfer OUT.');
    }

    if (transfer.status !== 'IN_TRANSIT') {
      throw new BadRequestException('Laporan gagal kirim hanya berlaku saat barang dalam perjalanan (IN_TRANSIT).');
    }

    // Check delivery failure reporting policy from Company & System Settings (kebijakan outlet gudang pengirim)
    const policy = await this.companyService.getApprovalSettingsPolicy(
      organizationId,
      await this.companyService.outletIdOfWarehouse(organizationId, transfer.fromWarehouseId),
    );
    const failVal = (policy as any).deliveryFailure?.reportFailure;
    if (failVal?.required !== false) {
      const allowedRoles = failVal?.allowedRoleCodes && failVal.allowedRoleCodes.length > 0
        ? failVal.allowedRoleCodes
        : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'SUPERVISOR'];
      const allowed = await this.companyService.actorHasApproverRole(organizationId, userId, allowedRoles, {
        warehouseIds: [transfer.fromWarehouseId, transfer.toWarehouseId],
      });
      if (!allowed) {
        throw new ForbiddenException('Pengguna tidak memiliki hak role untuk melaporkan kendala gagal kirim.');
      }
    }

    return this.db.$transaction(async (tx) => {
      const now = new Date();

      if (dto.isFullFailure) {
        // FULL SHIPMENT FAILURE
        // Reverse all deducted stock back to DC warehouse
        for (const line of transfer.lines) {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: transfer.fromWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_IN,
              quantity: line.qtySent,
              referenceType: 'STOCK_TRANSFER',
              referenceId: `FAIL-REV-${transfer.transferNumber}`,
              notes: `Pengembalian stok gagal kirim total (${transfer.transferNumber}): ${dto.reason.trim()}`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );

          await tx.stockTransferLine.update({
            where: { id: line.id },
            data: {
              qtyFailed: line.qtySent,
              failureReason: dto.reason.trim(),
            },
          });
        }

        // Update Transfer OUT
        await tx.stockTransfer.update({
          where: { id: transferId },
          data: {
            deliveryFailed: true,
            failureReason: dto.reason.trim(),
            failedAt: now,
            failedById: userId,
            status: 'CANCELLED',
          },
        });

        // Update paired Transfer IN to CANCELLED
        if (transfer.linkedTransferId) {
          await tx.stockTransfer.update({
            where: { id: transfer.linkedTransferId },
            data: {
              status: 'CANCELLED',
              deliveryFailed: true,
              failureReason: dto.reason.trim(),
              failedAt: now,
              failedById: userId,
            },
          });
        }
      } else {
        // PARTIAL FAILURE (Per QTY / Per Line)
        if (!dto.lines || dto.lines.length === 0) {
          throw new BadRequestException('Rincian item gagal kirim wajib dilampirkan jika gagal kirim parsial.');
        }

        for (const item of dto.lines) {
          const targetLine = transfer.lines.find((l) => l.id === item.lineId);
          if (!targetLine) continue;

          const failedQty = Math.min(targetLine.qtySent, Number(item.qtyFailed));
          if (failedQty <= 0) continue;

          // Return failed portion back to DC
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: transfer.fromWarehouseId,
              productId: targetLine.productId,
              variantId: targetLine.variantId || undefined,
              lotId: targetLine.lotId || undefined,
              uomId: targetLine.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_IN,
              quantity: failedQty,
              referenceType: 'STOCK_TRANSFER',
              referenceId: `FAIL-PART-${transfer.transferNumber}`,
              notes: `Pengembalian stok gagal kirim parsial: ${item.reason || dto.reason.trim()}`,
            },
            tx as any,
            { uomRatio: (targetLine as any).uomRatio },
          );

          await tx.stockTransferLine.update({
            where: { id: targetLine.id },
            data: {
              qtyFailed: failedQty,
              failureReason: item.reason || dto.reason.trim(),
            },
          });
        }

        await tx.stockTransfer.update({
          where: { id: transferId },
          data: {
            deliveryFailed: true,
            failureReason: dto.reason.trim(),
            failedAt: now,
            failedById: userId,
          },
        });

        if (transfer.linkedTransferId) {
          await tx.stockTransfer.update({
            where: { id: transfer.linkedTransferId },
            data: {
              deliveryFailed: true,
              failureReason: dto.reason.trim(),
              failedAt: now,
              failedById: userId,
            },
          });
        }
      }

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_transfer.report_failure',
        entityType: 'StockTransfer',
        entityId: transferId,
        metadata: {
          transferNumber: transfer.transferNumber,
          isFullFailure: dto.isFullFailure,
          reason: dto.reason,
        },
      });

      return {
        success: true,
        message: `Laporan kendala pengiriman pada ${transfer.transferNumber} berhasil dicatat dan saldo DC telah dikembalikan.`,
      };
    });
  }

  // =========================================================================
  // 3. RETUR STOK ANTAR-CABANG (INTER-BRANCH RETURN DUAL VALIDATION)
  // =========================================================================

  async createReturnTransfer(
    organizationId: string,
    userId: string,
    dto: CreateReturnTransferDto,
  ) {
    if (!dto.lines || dto.lines.length === 0) {
      throw new BadRequestException('Retur barang cabang wajib memilih minimal 1 item.');
    }

    const fromWh = await this.db.warehouse.findFirst({
      where: { id: dto.fromWarehouseId, organizationId },
    });
    const toWh = await this.db.warehouse.findFirst({
      where: { id: dto.toWarehouseId, organizationId },
    });

    if (!fromWh || !toWh) {
      throw new NotFoundException('Gudang asal atau tujuan retur tidak ditemukan.');
    }

    // Resolve lots (if newLotNumber provided, create or find lot)
    const resolvedLines: Array<{
      productId: string;
      variantId?: string | null;
      lotId?: string | null;
      uomId?: string | null;
      qtySent: number;
    }> = [];

    for (const l of dto.lines) {
      let lotId = l.lotId || null;
      if (!lotId && l.newLotNumber?.trim()) {
        const newLot = await this.inventoryService.createLot(organizationId, userId, {
          productId: l.productId,
          variantId: l.variantId || undefined,
          lotNumber: l.newLotNumber.trim(),
          expiryDate: l.newLotExpiryDate?.trim() || undefined,
        });
        lotId = newLot.id;
      }
      resolvedLines.push({
        productId: l.productId,
        variantId: l.variantId || null,
        lotId,
        uomId: l.uomId || null,
        qtySent: Number(l.qtySent),
      });
    }

    return this.db.$transaction(async (tx) => {
      // Bulan nomor dokumen mengikuti zona waktu outlet (bukan jam server/UTC).
      const ym = yearMonthInTimezone(await resolveDocumentTimezone(tx, organizationId, { warehouseId: dto.fromWarehouseId }));
      const count = await tx.stockTransfer.count({ where: { organizationId } });
      const retOutNum = `RET-OUT-${ym}-${String(count + 1).padStart(4, '0')}`;
      const retInNum = `RET-IN-${ym}-${String(count + 2).padStart(4, '0')}`;

      // 1. Create Return Transfer OUT at Store
      const returnOut = await tx.stockTransfer.create({
        data: {
          organizationId,
          transferNumber: retOutNum,
          fromWarehouseId: fromWh.id,
          toWarehouseId: toWh.id,
          direction: 'OUT',
          status: 'WAITING_APPROVAL',
          isReturnTransfer: true,
          createdById: userId,
          notes: dto.notes ? `Retur Cabang: ${dto.notes}` : 'Retur Barang Cabang ke DC',
          lines: {
            create: resolvedLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId || null,
              lotId: l.lotId || null,
              uomId: l.uomId || null,
              qtySent: l.qtySent,
              qtyReceived: 0,
            })),
          },
        },
      });

      // 2. Create Return Transfer IN at DC
      const returnIn = await tx.stockTransfer.create({
        data: {
          organizationId,
          transferNumber: retInNum,
          fromWarehouseId: fromWh.id,
          toWarehouseId: toWh.id,
          direction: 'IN',
          status: 'WAITING_APPROVAL',
          isReturnTransfer: true,
          linkedTransferId: returnOut.id,
          createdById: userId,
          notes: dto.notes ? `Retur Masuk Cabang: ${dto.notes}` : 'Retur Masuk Barang Cabang dari Toko',
          lines: {
            create: resolvedLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId || null,
              lotId: l.lotId || null,
              uomId: l.uomId || null,
              qtySent: l.qtySent,
              qtyReceived: 0,
            })),
          },
        },
      });

      await tx.stockTransfer.update({
        where: { id: returnOut.id },
        data: { linkedTransferId: returnIn.id },
      });

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_return.create',
        entityType: 'StockTransfer',
        entityId: returnOut.id,
        metadata: {
          returnOutNumber: retOutNum,
          returnInNumber: retInNum,
          fromWarehouse: fromWh.name,
          toWarehouse: toWh.name,
        },
      });

      return {
        returnOut,
        returnIn,
        message: `Pengajuan retur barang cabang berhasil dibuat. Menunggu validasi pengeluaran dari toko.`,
      };
    });
  }

  async validateReturnOut(
    organizationId: string,
    returnTransferId: string,
    userId: string,
    _dto?: ValidateReturnDto,
  ) {
    const returnTransfer = await this.db.stockTransfer.findFirst({
      where: { id: returnTransferId, organizationId, isReturnTransfer: true },
      include: { lines: { include: { product: true, variant: true } } },
    });

    if (!returnTransfer) {
      throw new NotFoundException('Dokumen retur cabang tidak ditemukan.');
    }

    if (returnTransfer.direction !== 'OUT') {
      throw new BadRequestException('Validasi pengeluaran retur hanya dapat dilakukan pada dokumen Return OUT.');
    }

    if (returnTransfer.status !== 'WAITING_APPROVAL') {
      throw new BadRequestException(`Retur tidak dalam status menunggu validasi (status: ${returnTransfer.status}).`);
    }

    // Check store return sender validation policy from Company & System Settings (kebijakan outlet toko)
    const policy = await this.companyService.getApprovalSettingsPolicy(
      organizationId,
      await this.companyService.outletIdOfWarehouse(organizationId, returnTransfer.fromWarehouseId),
    );
    const storeVal = (policy as any).interBranchReturn?.storeValidation;
    if (storeVal?.required !== false) {
      const allowedRoles = storeVal?.allowedRoleCodes && storeVal.allowedRoleCodes.length > 0
        ? storeVal.allowedRoleCodes
        : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'STORE_MANAGER', 'SUPERVISOR'];
      const allowed = await this.companyService.actorHasApproverRole(organizationId, userId, allowedRoles, { warehouseId: returnTransfer.fromWarehouseId });
      if (!allowed) {
        throw new ForbiddenException('Pengguna tidak memiliki hak role untuk memvalidasi pengeluaran retur toko.');
      }
    }

    return this.db.$transaction(async (tx) => {
      // 1. Deduct stock from store
      for (const line of returnTransfer.lines) {
        // ANM-05: rasio dikunci saat dispatch dan disimpan di baris (dipakai saat receive)
        const lineRatio = await this.inventoryService.lineUomRatio(tx, line.product, line.uomId, (line as any).uomRatio);
        const qtyToAllocate = line.qtySent * lineRatio;
        if (!((line as any).uomRatio > 0)) {
          await tx.stockTransferLine.update({ where: { id: line.id }, data: { uomRatio: lineRatio } });
          (line as any).uomRatio = lineRatio;
          if (returnTransfer.linkedTransferId) {
            await tx.stockTransferLine.updateMany({
              where: {
                transferId: returnTransfer.linkedTransferId,
                productId: line.productId,
                variantId: line.variantId || null,
                uomId: line.uomId,
                uomRatio: null,
              },
              data: { uomRatio: lineRatio },
            });
          }
        }

        if (!line.lotId && line.product.isLotTracked) {
          const allocs = await this.inventoryService.allocateStock(
            organizationId,
            returnTransfer.fromWarehouseId,
            line.productId,
            qtyToAllocate,
            line.variantId,
            tx,
          );
          for (const alloc of allocs) {
            await this.inventoryService.recordMovement(
              organizationId,
              userId,
              {
                warehouseId: returnTransfer.fromWarehouseId,
                productId: line.productId,
                variantId: line.variantId || undefined,
                lotId: alloc.lotId || undefined,
                movementType: StockMovementTypeEnum.TRANSFER_OUT,
                quantity: alloc.qtyAllocated,
                referenceType: 'STOCK_TRANSFER',
                referenceId: returnTransfer.transferNumber,
                notes: `Validasi Keluar Retur Cabang ${returnTransfer.transferNumber}`,
              },
              tx as any,
            );
          }
          // ANM-12: ikat baris retur (dan pasangannya) ke lot yang benar-benar dikirim
          await this.bindTransferLineLots(tx, line, returnTransfer.linkedTransferId, allocs, lineRatio);
        } else {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: returnTransfer.fromWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_OUT,
              quantity: line.qtySent,
              referenceType: 'STOCK_TRANSFER',
              referenceId: returnTransfer.transferNumber,
              notes: `Validasi Keluar Retur Cabang ${returnTransfer.transferNumber}`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );
        }
      }

      const now = new Date();
      await tx.stockTransfer.update({
        where: { id: returnTransferId },
        data: {
          status: 'IN_TRANSIT',
          dispatchDate: now,
        },
      });

      if (returnTransfer.linkedTransferId) {
        await tx.stockTransfer.update({
          where: { id: returnTransfer.linkedTransferId },
          data: {
            status: 'IN_TRANSIT',
            dispatchDate: now,
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_return.validate_out',
        entityType: 'StockTransfer',
        entityId: returnTransferId,
        metadata: { returnNumber: returnTransfer.transferNumber },
      });

      return {
        success: true,
        message: `Fisik retur barang toko berhasil divalidasi keluar dan stok toko telah dipotong. Menunggu validasi penerimaan DC.`,
      };
    });
  }

  async validateReturnIn(
    organizationId: string,
    returnTransferId: string,
    userId: string,
    _dto?: ValidateReturnDto,
  ) {
    const returnTransfer = await this.db.stockTransfer.findFirst({
      where: { id: returnTransferId, organizationId, isReturnTransfer: true },
      include: { lines: true },
    });

    if (!returnTransfer) {
      throw new NotFoundException('Dokumen retur cabang tidak ditemukan.');
    }

    if (returnTransfer.direction !== 'IN') {
      throw new BadRequestException('Validasi penerimaan retur hanya dapat dilakukan pada dokumen Return IN.');
    }

    if (returnTransfer.status !== 'IN_TRANSIT') {
      throw new BadRequestException(`Retur belum divalidasi keluar oleh toko (status: ${returnTransfer.status}).`);
    }

    // Check DC return receiver validation policy from Company & System Settings (kebijakan outlet gudang DC)
    const policy = await this.companyService.getApprovalSettingsPolicy(
      organizationId,
      await this.companyService.outletIdOfWarehouse(organizationId, returnTransfer.toWarehouseId),
    );
    const dcVal = (policy as any).interBranchReturn?.dcValidation;
    if (dcVal?.required !== false) {
      const allowedRoles = dcVal?.allowedRoleCodes && dcVal.allowedRoleCodes.length > 0
        ? dcVal.allowedRoleCodes
        : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'SUPERVISOR'];
      const allowed = await this.companyService.actorHasApproverRole(organizationId, userId, allowedRoles, { warehouseId: returnTransfer.toWarehouseId });
      if (!allowed) {
        throw new ForbiddenException('Pengguna tidak memiliki hak role untuk memvalidasi penerimaan retur DC.');
      }
    }

    return this.db.$transaction(async (tx) => {
      const now = new Date();
      let totalReceived = 0;
      let totalFailed = 0;
      let hasAnyFailure = false;
      let failureSummaryReason = '';

      // 1. Add stock back to DC for received quantity
      for (const line of returnTransfer.lines) {
        const inputLine = _dto?.lines?.find((dl) => dl.lineId === line.id);

        let qtyReceived = line.qtySent;
        let qtyFailed = 0;
        let lineReason: string | undefined = undefined;

        if (inputLine) {
          qtyReceived = Math.max(0, Math.min(line.qtySent, Number(inputLine.qtyReceived)));
          qtyFailed = inputLine.qtyFailed !== undefined
            ? Math.max(0, Number(inputLine.qtyFailed))
            : Math.max(0, line.qtySent - qtyReceived);
          lineReason = inputLine.failureReason?.trim();
        } else {
          qtyFailed = line.qtyFailed || 0;
          qtyReceived = Math.max(0, line.qtySent - qtyFailed);
          lineReason = line.failureReason || undefined;
        }

        totalReceived += qtyReceived;
        totalFailed += qtyFailed;
        if (qtyFailed > 0) {
          hasAnyFailure = true;
          if (!failureSummaryReason && lineReason) {
            failureSummaryReason = lineReason;
          }
        }

        if (qtyReceived > 0) {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: returnTransfer.toWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_IN,
              quantity: qtyReceived,
              referenceType: 'STOCK_TRANSFER',
              referenceId: returnTransfer.transferNumber,
              notes: `Validasi Terima Retur Cabang ${returnTransfer.transferNumber} di DC`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );
        }

        // If some quantity failed to reach DC, return failed portion back to Store
        if (qtyFailed > 0) {
          await this.inventoryService.recordMovement(
            organizationId,
            userId,
            {
              warehouseId: returnTransfer.fromWarehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: line.lotId || undefined,
              uomId: line.uomId || undefined,
              movementType: StockMovementTypeEnum.TRANSFER_IN,
              quantity: qtyFailed,
              referenceType: 'STOCK_TRANSFER',
              referenceId: `FAIL-RETIN-${returnTransfer.transferNumber}`,
              notes: `Pengembalian fisik retur cabang gagal diterima di DC (${returnTransfer.transferNumber}): ${lineReason || 'Ditolak/rusak di jalan'}`,
            },
            tx as any,
            { uomRatio: (line as any).uomRatio },
          );
        }

        await tx.stockTransferLine.update({
          where: { id: line.id },
          data: {
            qtyReceived,
            qtyFailed,
            failureReason: lineReason || null,
          },
        });

        // Sync to Store Return OUT line
        if (returnTransfer.linkedTransferId) {
          const pairedLine = await tx.stockTransferLine.findFirst({
            where: {
              transferId: returnTransfer.linkedTransferId,
              productId: line.productId,
              variantId: line.variantId || null,
              lotId: line.lotId || null,
            },
          });
          if (pairedLine) {
            await tx.stockTransferLine.update({
              where: { id: pairedLine.id },
              data: {
                qtyReceived,
                qtyFailed,
                failureReason: lineReason || null,
              },
            });
          }
        }
      }

      let finalStatus: 'RECEIVED' | 'PARTIALLY_RECEIVED' | 'CANCELLED' = 'RECEIVED';
      if (totalReceived === 0 && totalFailed > 0) {
        finalStatus = 'CANCELLED';
      } else if (hasAnyFailure) {
        finalStatus = 'PARTIALLY_RECEIVED';
      }

      await tx.stockTransfer.update({
        where: { id: returnTransferId },
        data: {
          status: finalStatus,
          receiveDate: now,
          deliveryFailed: hasAnyFailure,
          failureReason: hasAnyFailure ? (failureSummaryReason || 'Sebagian retur cabang tidak diterima di DC') : null,
          failedAt: hasAnyFailure ? now : null,
          failedById: hasAnyFailure ? userId : null,
          notes: _dto?.notes ? `${returnTransfer.notes || ''}\n[Penerima DC]: ${_dto.notes}`.trim() : returnTransfer.notes,
        },
      });

      if (returnTransfer.linkedTransferId) {
        await tx.stockTransfer.update({
          where: { id: returnTransfer.linkedTransferId },
          data: {
            status: finalStatus,
            receiveDate: now,
            deliveryFailed: hasAnyFailure,
            failureReason: hasAnyFailure ? (failureSummaryReason || 'Sebagian retur cabang tidak diterima di DC') : null,
            failedAt: hasAnyFailure ? now : null,
            failedById: hasAnyFailure ? userId : null,
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'stock_return.validate_in',
        entityType: 'StockTransfer',
        entityId: returnTransferId,
        metadata: {
          returnNumber: returnTransfer.transferNumber,
          totalReceived,
          totalFailed,
          status: finalStatus,
        },
      });

      return {
        success: true,
        message: `Fisik retur cabang berhasil diterima (${totalReceived} pcs) dan saldo inventaris gudang pusat telah bertambah.${hasAnyFailure ? ` (${totalFailed} pcs gagal/ditolak).` : ''}`,
      };
    });
  }

  // =========================================================================
  // 4. DELIVERY BATCH & FLEET/DRIVER MANAGEMENT
  // =========================================================================

  async createDeliveryBatch(
    organizationId: string,
    userId: string,
    dto: CreateDeliveryBatchDto,
  ) {
    const warehouse = await this.db.warehouse.findFirst({
      where: { id: dto.sourceWarehouseId, organizationId },
    });
    if (!warehouse) {
      throw new NotFoundException('Gudang sumber DC tidak ditemukan.');
    }

    // Bulan nomor dokumen mengikuti zona waktu outlet (bukan jam server/UTC).
    const ym = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { warehouseId: warehouse.id }));
    const count = await this.db.deliveryBatch.count({ where: { organizationId } });
    const batchNumber = `BATCH-${ym}-${String(count + 1).padStart(4, '0')}`;

    return this.db.$transaction(async (tx) => {
      const batch = await tx.deliveryBatch.create({
        data: {
          organizationId,
          sourceWarehouseId: dto.sourceWarehouseId,
          batchNumber,
          vehicleType: dto.vehicleType.trim(),
          vehicleNumber: dto.vehicleNumber.trim().toUpperCase(),
          driverName: dto.driverName.trim(),
          driverPhone: dto.driverPhone?.trim() || null,
          helperName: dto.helperName?.trim() || null,
          status: 'DRAFT',
          estimatedArrival: dto.estimatedArrival ? new Date(dto.estimatedArrival) : null,
          notes: dto.notes?.trim() || null,
          createdById: userId,
        },
      });

      // Assign initial transfers if specified
      if (dto.transferIds && dto.transferIds.length > 0) {
        await tx.stockTransfer.updateMany({
          where: {
            id: { in: dto.transferIds },
            organizationId,
            direction: 'OUT',
            status: { in: ['DRAFT', 'READY_TO_DISPATCH'] },
          },
          data: { deliveryBatchId: batch.id },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'delivery_batch.create',
        entityType: 'DeliveryBatch',
        entityId: batch.id,
        metadata: {
          batchNumber,
          vehicleNumber: dto.vehicleNumber,
          driverName: dto.driverName,
          assignedTransfers: dto.transferIds?.length || 0,
        },
      });

      return tx.deliveryBatch.findUnique({
        where: { id: batch.id },
        include: {
          sourceWarehouse: true,
          transfers: {
            include: {
              toWarehouse: true,
              lines: { include: { product: true } },
            },
          },
        },
      });
    });
  }

  async getDeliveryBatches(
    organizationId: string,
    query: {
      status?: string;
      sourceWarehouseId?: string;
      search?: string;
      limit?: number;
      page?: number;
    },
    allowedOutletIds?: string[],
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(200, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = { organizationId };
    const andConditions: any[] = [];

    if (allowedOutletIds && allowedOutletIds.length > 0) {
      andConditions.push({
        OR: [
          { sourceWarehouse: { outletId: { in: allowedOutletIds } } },
          { transfers: { some: { toWarehouse: { outletId: { in: allowedOutletIds } } } } },
        ],
      });
    }

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }

    if (query.sourceWarehouseId && query.sourceWarehouseId !== 'ALL') {
      where.sourceWarehouseId = query.sourceWarehouseId;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      andConditions.push({
        OR: [
          { batchNumber: { contains: q } },
          { vehicleNumber: { contains: q } },
          { driverName: { contains: q } },
          { vehicleType: { contains: q } },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [items, total] = await Promise.all([
      this.db.deliveryBatch.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          sourceWarehouse: true,
          createdBy: { select: { id: true, displayName: true } },
          dispatchedBy: { select: { id: true, displayName: true } },
          transfers: {
            include: {
              toWarehouse: true,
              requisition: { select: { id: true, requisitionNumber: true, toOutlet: { select: { name: true } } } },
              lines: { select: { id: true, qtySent: true, qtyReceived: true, qtyFailed: true } },
            },
          },
        },
      }),
      this.db.deliveryBatch.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getDeliveryBatchById(organizationId: string, id: string) {
    const batch = await this.db.deliveryBatch.findFirst({
      where: {
        organizationId,
        OR: [{ id }, { batchNumber: id }],
      },
      include: {
        sourceWarehouse: true,
        createdBy: { select: { id: true, displayName: true } },
        dispatchedBy: { select: { id: true, displayName: true } },
        transfers: {
          include: {
            fromWarehouse: true,
            toWarehouse: true,
            requisition: {
              include: {
                toOutlet: true,
              },
            },
            lines: {
              include: {
                product: { include: { baseUom: true } },
                variant: true,
                lot: true,
                uom: true,
              },
            },
          },
        },
      },
    });

    if (!batch) {
      throw new NotFoundException(`Batch pengiriman '${id}' tidak ditemukan.`);
    }

    return batch;
  }

  async updateDeliveryBatch(
    organizationId: string,
    id: string,
    dto: UpdateDeliveryBatchDto,
  ) {
    const batch = await this.db.deliveryBatch.findFirst({
      where: { id, organizationId },
    });

    if (!batch) {
      throw new NotFoundException('Batch pengiriman tidak ditemukan.');
    }

    if (batch.status === 'COMPLETED' || batch.status === 'CANCELLED') {
      throw new BadRequestException(`Batch pengiriman berstatus '${batch.status}' tidak dapat diedit.`);
    }

    return this.db.deliveryBatch.update({
      where: { id },
      data: {
        vehicleType: dto.vehicleType?.trim() || batch.vehicleType,
        vehicleNumber: dto.vehicleNumber?.trim().toUpperCase() || batch.vehicleNumber,
        driverName: dto.driverName?.trim() || batch.driverName,
        driverPhone: dto.driverPhone !== undefined ? dto.driverPhone?.trim() : batch.driverPhone,
        helperName: dto.helperName !== undefined ? dto.helperName?.trim() : batch.helperName,
        estimatedArrival: dto.estimatedArrival ? new Date(dto.estimatedArrival) : batch.estimatedArrival,
        notes: dto.notes !== undefined ? dto.notes?.trim() : batch.notes,
      },
      include: {
        transfers: {
          include: { toWarehouse: true },
        },
      },
    });
  }

  async assignTransfersToBatch(
    organizationId: string,
    batchId: string,
    dto: AssignTransfersToBatchDto,
  ) {
    const batch = await this.db.deliveryBatch.findFirst({
      where: { id: batchId, organizationId },
    });

    if (!batch) {
      throw new NotFoundException('Batch pengiriman tidak ditemukan.');
    }

    if (['COMPLETED', 'CANCELLED'].includes(batch.status)) {
      throw new BadRequestException('Tidak dapat menambahkan dokumen transfer ke batch yang sudah selesai/dibatalkan.');
    }

    await this.db.stockTransfer.updateMany({
      where: {
        id: { in: dto.transferIds },
        organizationId,
        direction: 'OUT',
        fromWarehouseId: batch.sourceWarehouseId,
        status: { in: ['DRAFT', 'READY_TO_DISPATCH'] },
      },
      data: { deliveryBatchId: batch.id },
    });

    return this.getDeliveryBatchById(organizationId, batchId);
  }

  async removeTransferFromBatch(
    organizationId: string,
    batchId: string,
    transferId: string,
  ) {
    const transfer = await this.db.stockTransfer.findFirst({
      where: { id: transferId, deliveryBatchId: batchId, organizationId },
    });

    if (!transfer) {
      throw new NotFoundException('Transfer tidak ditemukan di dalam batch ini.');
    }

    if (transfer.status === 'IN_TRANSIT' || transfer.status === 'RECEIVED') {
      throw new BadRequestException('Transfer yang sudah dikirim atau diterima tidak dapat dikeluarkan dari batch.');
    }

    await this.db.stockTransfer.update({
      where: { id: transferId },
      data: { deliveryBatchId: null },
    });

    return { success: true, message: 'Dokumen transfer berhasil dikeluarkan dari batch pengiriman.' };
  }

  async dispatchDeliveryBatch(
    organizationId: string,
    batchId: string,
    userId: string,
    dto?: DispatchDeliveryBatchDto,
  ) {
    const batch = await this.db.deliveryBatch.findFirst({
      where: { id: batchId, organizationId },
      include: {
        transfers: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch pengiriman tidak ditemukan.');
    }

    if (batch.status !== 'DRAFT' && batch.status !== 'READY_TO_DISPATCH') {
      throw new BadRequestException(`Batch pengiriman tidak dalam status siap kirim (status: ${batch.status}).`);
    }

    if (!batch.transfers || batch.transfers.length === 0) {
      throw new BadRequestException('Batch pengiriman wajib berisi minimal 1 dokumen Transfer OUT sebelum dikirim.');
    }

    const now = dto?.departureTime ? new Date(dto.departureTime) : new Date();

    // Dispatch every Transfer OUT enclosed in the batch
    for (const transfer of batch.transfers) {
      if (['DRAFT', 'READY_TO_DISPATCH'].includes(transfer.status)) {
        await this.dispatchTransfer(organizationId, transfer.id, userId);
      }
    }

    const updated = await this.db.deliveryBatch.update({
      where: { id: batchId },
      data: {
        status: 'IN_TRANSIT',
        departureTime: now,
        dispatchedById: userId,
        notes: dto?.notes ? `${batch.notes || ''}\n[Dispatch]: ${dto.notes}`.trim() : batch.notes,
      },
      include: {
        transfers: {
          include: { toWarehouse: true },
        },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'delivery_batch.dispatch',
      entityType: 'DeliveryBatch',
      entityId: batchId,
      metadata: {
        batchNumber: batch.batchNumber,
        dispatchedTransfers: batch.transfers.length,
      },
    });

    return updated;
  }

  async completeDeliveryBatch(
    organizationId: string,
    batchId: string,
    userId: string,
    dto?: CompleteDeliveryBatchDto,
  ) {
    const batch = await this.db.deliveryBatch.findFirst({
      where: { id: batchId, organizationId },
      include: { transfers: true },
    });

    if (!batch) {
      throw new NotFoundException('Batch pengiriman tidak ditemukan.');
    }

    if (batch.status !== 'IN_TRANSIT') {
      throw new BadRequestException('Hanya batch yang sedang dalam perjalanan (IN_TRANSIT) yang dapat diselesaikan.');
    }

    const now = dto?.completedTime ? new Date(dto.completedTime) : new Date();

    const updated = await this.db.deliveryBatch.update({
      where: { id: batchId },
      data: {
        status: 'COMPLETED',
        completedTime: now,
        notes: dto?.notes ? `${batch.notes || ''}\n[Selesai]: ${dto.notes}`.trim() : batch.notes,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'delivery_batch.complete',
      entityType: 'DeliveryBatch',
      entityId: batchId,
      metadata: {
        batchNumber: batch.batchNumber,
        completedAt: now,
      },
    });

    return updated;
  }

  /**
   * ANM-12: ikat baris transfer ke lot hasil alokasi. Bila lebih dari satu lot, baris (dan pasangannya
   * di dokumen tertaut) dipecah per lot dalam satuan dasar agar penerimaan masuk ke lot asal masing-masing.
   */
  private async bindTransferLineLots(
    tx: any,
    line: any,
    linkedTransferId: string | null | undefined,
    allocs: Array<{ lotId: string | null; qtyAllocated: number }>,
    lineRatio: number,
  ) {
    const lotAllocs = allocs.filter((a) => a.qtyAllocated > 0 && a.lotId);
    if (lotAllocs.length === 0) return;

    const pairedLine = linkedTransferId
      ? await tx.stockTransferLine.findFirst({
          where: {
            transferId: linkedTransferId,
            productId: line.productId,
            variantId: line.variantId || null,
            qtySent: line.qtySent,
            lotId: null,
          },
        })
      : null;

    if (lotAllocs.length === 1) {
      await tx.stockTransferLine.update({ where: { id: line.id }, data: { lotId: lotAllocs[0]!.lotId } });
      if (pairedLine) {
        await tx.stockTransferLine.update({ where: { id: pairedLine.id }, data: { lotId: lotAllocs[0]!.lotId, uomRatio: lineRatio } });
      }
      return;
    }

    const baseUomId = line.product?.baseUomId || line.uomId;
    const unitCostBase = lineRatio > 0 ? Number(line.unitCost || 0) / lineRatio : Number(line.unitCost || 0);
    const splitLine = async (target: any) => {
      const [first, ...rest] = lotAllocs as [typeof lotAllocs[number], ...typeof lotAllocs];
      await tx.stockTransferLine.update({
        where: { id: target.id },
        data: { lotId: first.lotId, uomId: baseUomId, uomRatio: 1, qtySent: first.qtyAllocated, unitCost: unitCostBase },
      });
      for (const alloc of rest) {
        await tx.stockTransferLine.create({
          data: {
            transferId: target.transferId,
            productId: target.productId,
            variantId: target.variantId ?? null,
            lotId: alloc.lotId,
            uomId: baseUomId,
            uomRatio: 1,
            qtySent: alloc.qtyAllocated,
            unitCost: unitCostBase,
          },
        });
      }
    };
    await splitLine(line);
    if (pairedLine) await splitLine(pairedLine);
  }
}
