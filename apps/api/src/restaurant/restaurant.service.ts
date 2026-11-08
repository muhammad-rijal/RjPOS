import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { StockMovementTypeEnum } from '../inventory/inventory.dto';
import {
  sendEscPosToNetworkPrinter,
  pingNetworkPrinter,
  buildTestSlipEscPos,
} from '../common/network-printer.util';
import {
  BatchUpdateTableLayoutDto,
  BumpKdsTicketDto,
  CheckInReservationDto,
  CreateKitchenStationDto,
  CreateRestaurantReservationDto,
  CreateRestaurantSectionDto,
  CreateRestaurantTableDto,
  FoodWasteLogQueryDto,
  KdsTicketQueryDto,
  KitchenItemStatusEnum,
  KitchenStationQueryDto,
  KitchenStationTypeEnum,
  MergeTablesDto,
  RestaurantReservationQueryDto,
  RestaurantSectionQueryDto,
  RestaurantTableQueryDto,
  SplitBillDto,
  SplitModeEnum,
  StockDeductTriggerEnum,
  TableReservationStatusEnum,
  TableShapeEnum,
  TableStatusEnum,
  ToggleMenuSoldOutDto,
  TransferTableDto,
  UpdateKdsItemStatusDto,
  UpdateKitchenStationDto,
  UpdateReservationStatusDto,
  UpdateRestaurantReservationDto,
  UpdateRestaurantSectionDto,
  UpdateRestaurantTableDto,
  UpdateTableStatusDto,
  VoidKdsItemDto,
} from './restaurant.dto';
import { getStartAndEndOfDayInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';

@Injectable()
export class RestaurantService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
  ) {}

  private normalizeStringArray(val: unknown): string[] {
    if (!val) return [];
    if (Array.isArray(val)) {
      return val.map((x) => String(x).trim()).filter(Boolean);
    }
    if (typeof val === 'string') {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x).trim()).filter(Boolean);
        }
      } catch {
        return [];
      }
    }
    return [];
  }

  private async verifyOutlet(organizationId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId },
      include: {
        warehouses: {
          where: { status: 'ACTIVE' },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
          select: { id: true, code: true, name: true, isDefault: true },
        },
      },
    });
    if (!outlet) {
      throw new NotFoundException('Cabang / Outlet tidak ditemukan');
    }
    return outlet;
  }

  // =========================================================================
  // 1. RESTAURANT SECTIONS (AREA / LANTAI)
  // =========================================================================

  async listSections(organizationId: string, query: RestaurantSectionQueryDto) {
    const includeInactive = query.includeInactive === 'true';

    const sections = await this.prisma.restaurantSection.findMany({
      where: {
        organizationId,
        ...(query.outletId ? { outletId: query.outletId } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        outlet: {
          select: { id: true, code: true, name: true, outletType: true },
        },
        tables: {
          where: includeInactive ? {} : { isActive: true },
          orderBy: [{ code: 'asc' }],
        },
        _count: {
          select: { tables: true },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return sections;
  }

  async createSection(
    organizationId: string,
    userId: string,
    dto: CreateRestaurantSectionDto,
  ) {
    await this.verifyOutlet(organizationId, dto.outletId);

    const existing = await this.prisma.restaurantSection.findFirst({
      where: {
        organizationId,
        outletId: dto.outletId,
        name: dto.name.trim(),
      },
    });
    if (existing) {
      throw new ConflictException(
        `Area "${dto.name.trim()}" sudah terdaftar di cabang ini`,
      );
    }

    const section = await this.prisma.restaurantSection.create({
      data: {
        organizationId,
        outletId: dto.outletId,
        name: dto.name.trim(),
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
      },
      include: {
        outlet: { select: { id: true, code: true, name: true } },
        _count: { select: { tables: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CREATE',
      entityType: 'RestaurantSection',
      entityId: section.id,
      metadata: { outletId: section.outletId, name: section.name },
    });

    return section;
  }

  async updateSection(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateRestaurantSectionDto,
  ) {
    const existing = await this.prisma.restaurantSection.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Area / Section tidak ditemukan');
    }

    if (dto.name && dto.name.trim() !== existing.name) {
      const dup = await this.prisma.restaurantSection.findFirst({
        where: {
          organizationId,
          outletId: existing.outletId,
          name: dto.name.trim(),
          id: { not: id },
        },
      });
      if (dup) {
        throw new ConflictException(
          `Area "${dto.name.trim()}" sudah digunakan di cabang ini`,
        );
      }
    }

    const updated = await this.prisma.restaurantSection.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        outlet: { select: { id: true, code: true, name: true } },
        _count: { select: { tables: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE',
      entityType: 'RestaurantSection',
      entityId: id,
      metadata: { changes: dto },
    });

    return updated;
  }

  async deleteSection(organizationId: string, userId: string, id: string) {
    const existing = await this.prisma.restaurantSection.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { tables: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Area / Section tidak ditemukan');
    }

    if (existing._count.tables > 0) {
      throw new BadRequestException(
        `Area "${existing.name}" masih memiliki ${existing._count.tables} meja terdaftar. Pindahkan atau hapus meja terlebih dahulu.`,
      );
    }

    await this.prisma.restaurantSection.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'DELETE',
      entityType: 'RestaurantSection',
      entityId: id,
      metadata: { name: existing.name, outletId: existing.outletId },
    });

    return { deleted: true, id };
  }

  // =========================================================================
  // 2. RESTAURANT TABLES & FLOOR PLAN EDITOR
  // =========================================================================

  async listTables(organizationId: string, query: RestaurantTableQueryDto) {
    const includeInactive = query.includeInactive === 'true';

    const tables = await this.prisma.restaurantTable.findMany({
      where: {
        organizationId,
        ...(query.outletId ? { outletId: query.outletId } : {}),
        ...(query.sectionId ? { sectionId: query.sectionId } : {}),
        ...(query.status ? { status: query.status as any } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        section: {
          select: { id: true, name: true, sortOrder: true, isActive: true },
        },
        outlet: {
          select: { id: true, code: true, name: true, outletType: true },
        },
      },
      orderBy: [
        { section: { sortOrder: 'asc' } },
        { code: 'asc' },
      ],
    });

    // Enrich with active order summaries if any table has currentOrderId or open sales order
    const activeTableIds = tables.filter((t) => t.status === 'OCCUPIED').map((t) => t.id);
    const activeOrderIds = tables
      .map((t) => t.currentOrderId)
      .filter((id): id is string => Boolean(id));

    const orderMapById = new Map<string, any>();
    const orderMapByTableId = new Map<string, any>();

    const conditions: any[] = [];
    if (activeOrderIds.length > 0) {
      conditions.push({ id: { in: activeOrderIds } });
    }
    if (activeTableIds.length > 0) {
      conditions.push({
        tableId: { in: activeTableIds },
        status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
      });
    }

    if (conditions.length > 0) {
      const orders = await this.prisma.salesOrder.findMany({
        where: {
          organizationId,
          OR: conditions,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          tableId: true,
          tableOrderStatus: true,
          guestCount: true,
          totalAmount: true,
          createdAt: true,
          waiter: { select: { id: true, displayName: true } },
          customer: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      for (const o of orders) {
        const enriched = {
          ...o,
          grandTotal: o.totalAmount,
          waiter: o.waiter ? { id: o.waiter.id, fullName: o.waiter.displayName } : null,
        };
        orderMapById.set(o.id, enriched);
        if (o.tableId && !orderMapByTableId.has(o.tableId)) {
          orderMapByTableId.set(o.tableId, enriched);
        }
      }
    }

    return tables.map((t) => ({
      ...t,
      currentOrder: t.currentOrderId
        ? orderMapById.get(t.currentOrderId) ?? orderMapByTableId.get(t.id) ?? null
        : orderMapByTableId.get(t.id) ?? null,
    }));
  }

  async createTable(
    organizationId: string,
    userId: string,
    dto: CreateRestaurantTableDto,
  ) {
    await this.verifyOutlet(organizationId, dto.outletId);

    const section = await this.prisma.restaurantSection.findFirst({
      where: { id: dto.sectionId, organizationId, outletId: dto.outletId },
    });
    if (!section) {
      throw new BadRequestException(
        'Area / Section meja tidak ditemukan pada cabang yang dipilih',
      );
    }

    const code = dto.code.trim().toUpperCase();
    const dup = await this.prisma.restaurantTable.findFirst({
      where: { outletId: dto.outletId, code },
    });
    if (dup) {
      throw new ConflictException(
        `Kode meja "${code}" sudah terdaftar di cabang ini`,
      );
    }

    // Calculate smart default grid coordinates if posX/posY not explicitly provided
    let posX = dto.posX;
    let posY = dto.posY;
    if (posX === undefined || posY === undefined) {
      const existingCount = await this.prisma.restaurantTable.count({
        where: { outletId: dto.outletId, sectionId: dto.sectionId },
      });
      const col = existingCount % 5;
      const row = Math.floor(existingCount / 5);
      posX = posX ?? 32 + col * 140;
      posY = posY ?? 32 + row * 140;
    }

    const shape = dto.shape ?? TableShapeEnum.SQUARE;
    const defaultWidth = shape === TableShapeEnum.RECTANGLE ? 128 : 92;
    const defaultHeight = 92;

    const table = await this.prisma.restaurantTable.create({
      data: {
        organizationId,
        outletId: dto.outletId,
        sectionId: dto.sectionId,
        code,
        name: dto.name?.trim() || code,
        capacity: dto.capacity ?? 4,
        shape: shape as any,
        posX,
        posY,
        width: dto.width ?? defaultWidth,
        height: dto.height ?? defaultHeight,
        status: (dto.status ?? TableStatusEnum.AVAILABLE) as any,
        isActive: dto.isActive ?? true,
      },
      include: {
        section: { select: { id: true, name: true, sortOrder: true } },
        outlet: { select: { id: true, code: true, name: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CREATE',
      entityType: 'RestaurantTable',
      entityId: table.id,
      metadata: {
        outletId: table.outletId,
        sectionId: table.sectionId,
        code: table.code,
        capacity: table.capacity,
      },
    });

    return table;
  }

  async updateTable(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateRestaurantTableDto,
  ) {
    const existing = await this.prisma.restaurantTable.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Meja tidak ditemukan');
    }

    if (dto.code && dto.code.trim().toUpperCase() !== existing.code) {
      const code = dto.code.trim().toUpperCase();
      const dup = await this.prisma.restaurantTable.findFirst({
        where: { outletId: existing.outletId, code, id: { not: id } },
      });
      if (dup) {
        throw new ConflictException(
          `Kode meja "${code}" sudah digunakan di cabang ini`,
        );
      }
    }

    if (dto.sectionId && dto.sectionId !== existing.sectionId) {
      const section = await this.prisma.restaurantSection.findFirst({
        where: {
          id: dto.sectionId,
          organizationId,
          outletId: existing.outletId,
        },
      });
      if (!section) {
        throw new BadRequestException('Area / Section tujuan tidak valid');
      }
    }

    const updated = await this.prisma.restaurantTable.update({
      where: { id },
      data: {
        ...(dto.sectionId !== undefined ? { sectionId: dto.sectionId } : {}),
        ...(dto.code !== undefined ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() || null } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.shape !== undefined ? { shape: dto.shape as any } : {}),
        ...(dto.posX !== undefined ? { posX: dto.posX } : {}),
        ...(dto.posY !== undefined ? { posY: dto.posY } : {}),
        ...(dto.width !== undefined ? { width: dto.width } : {}),
        ...(dto.height !== undefined ? { height: dto.height } : {}),
        ...(dto.status !== undefined ? { status: dto.status as any } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        section: { select: { id: true, name: true, sortOrder: true } },
        outlet: { select: { id: true, code: true, name: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE',
      entityType: 'RestaurantTable',
      entityId: id,
      metadata: { code: updated.code, changes: dto },
    });

    return updated;
  }

  async batchUpdateTableLayout(
    organizationId: string,
    userId: string,
    dto: BatchUpdateTableLayoutDto,
  ) {
    if (!dto.items || dto.items.length === 0) {
      return { updatedCount: 0 };
    }

    const ids = dto.items.map((item) => item.id);
    const existingTables = await this.prisma.restaurantTable.findMany({
      where: {
        organizationId,
        id: { in: ids },
        ...(dto.outletId ? { outletId: dto.outletId } : {}),
      },
      select: { id: true, outletId: true },
    });

    const validIds = new Set(existingTables.map((t) => t.id));

    await this.prisma.$transaction(
      dto.items
        .filter((item) => validIds.has(item.id))
        .map((item) =>
          this.prisma.restaurantTable.update({
            where: { id: item.id },
            data: {
              posX: Math.max(0, Math.round(item.posX)),
              posY: Math.max(0, Math.round(item.posY)),
              ...(item.width !== undefined ? { width: Math.max(40, Math.round(item.width)) } : {}),
              ...(item.height !== undefined ? { height: Math.max(40, Math.round(item.height)) } : {}),
              ...(item.shape !== undefined ? { shape: item.shape as any } : {}),
              ...(item.sectionId !== undefined ? { sectionId: item.sectionId } : {}),
            },
          }),
        ),
    );

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE',
      entityType: 'RestaurantTableLayout',
      entityId: dto.outletId || 'batch',
      metadata: { updatedCount: validIds.size },
    });

    return { updatedCount: validIds.size };
  }

  async updateTableStatus(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateTableStatusDto,
  ) {
    const existing = await this.prisma.restaurantTable.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Meja tidak ditemukan');
    }

    if (dto.status === TableStatusEnum.AVAILABLE && existing.currentOrderId) {
      const activeOrder = await this.prisma.salesOrder.findFirst({
        where: {
          id: existing.currentOrderId,
          organizationId,
          status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
        },
        include: { lines: true },
      });
      if (activeOrder) {
        if (activeOrder.lines.length === 0) {
          await this.prisma.salesOrder.delete({ where: { id: activeOrder.id } }).catch(() => {});
        } else if (activeOrder.status === 'DRAFT') {
          // Void the abandoned/stuck draft order so the table is fully freed
          await this.prisma.salesOrder.update({
            where: { id: activeOrder.id },
            data: {
              status: 'VOIDED',
              tableOrderStatus: 'CANCELLED',
              voidReason: 'Meja dikosongkan manual oleh Kasir dari POS',
              voidedById: userId,
            },
          }).catch(() => {});
        }
      }
    }

    if (dto.status === TableStatusEnum.AVAILABLE) {
      const attachedCarts = await this.prisma.posCart.findMany({
        where: { tableId: id, organizationId, status: { in: ['ACTIVE', 'HOLD'] } },
        include: { lines: true },
      });

      for (const ac of attachedCarts) {
        if (ac.lines.length === 0) {
          await this.prisma.posCart.delete({ where: { id: ac.id } }).catch(() => {});
        } else {
          await this.prisma.posCart.update({
            where: { id: ac.id },
            data: { tableId: null },
          }).catch(() => {});
        }
      }
    }

    const updated = await this.prisma.restaurantTable.update({
      where: { id },
      data: {
        status: dto.status as any,
        ...(dto.status === TableStatusEnum.AVAILABLE
          ? { currentOrderId: null, occupiedSince: null }
          : {}),
        ...(dto.status === TableStatusEnum.OCCUPIED && !existing.occupiedSince
          ? { occupiedSince: new Date() }
          : {}),
      },
      include: {
        section: { select: { id: true, name: true, sortOrder: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE',
      entityType: 'RestaurantTable',
      entityId: id,
      metadata: {
        code: existing.code,
        fromStatus: existing.status,
        toStatus: dto.status,
        notes: dto.notes,
      },
    });

    return updated;
  }

  async deleteTable(organizationId: string, userId: string, id: string) {
    const existing = await this.prisma.restaurantTable.findFirst({
      where: { id, organizationId },
      include: {
        _count: { select: { orders: true, posCarts: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Meja tidak ditemukan');
    }

    if (existing.status === 'OCCUPIED' || existing.currentOrderId) {
      throw new BadRequestException(
        `Meja ${existing.code} sedang terisi (OCCUPIED). Tidak dapat menghapus meja yang sedang aktif.`,
      );
    }

    if (existing._count.orders > 0 || existing._count.posCarts > 0) {
      const deactivated = await this.prisma.restaurantTable.update({
        where: { id },
        data: { isActive: false },
      });
      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'DEACTIVATE',
        entityType: 'RestaurantTable',
        entityId: id,
        metadata: { code: existing.code, reason: 'Has historical transactions' },
      });
      return {
        deleted: false,
        deactivated: true,
        table: deactivated,
        message: `Meja ${existing.code} memiliki riwayat transaksi sehingga dinonaktifkan (diarsipkan).`,
      };
    }

    await this.prisma.restaurantTable.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'DELETE',
      entityType: 'RestaurantTable',
      entityId: id,
      metadata: { code: existing.code, outletId: existing.outletId },
    });

    return { deleted: true, id };
  }

  // =========================================================================
  // M12-020: PINDAH MEJA (TRANSFER TABLE)
  // =========================================================================

  async transferTable(
    organizationId: string,
    actorUserId: string,
    dto: TransferTableDto,
  ) {
    const { sourceTableId, targetTableId, reason } = dto;

    if (sourceTableId === targetTableId) {
      throw new BadRequestException('Meja asal dan meja tujuan tidak boleh sama.');
    }

    const sourceTable = await this.prisma.restaurantTable.findFirst({
      where: { id: sourceTableId, organizationId },
      include: { section: true },
    });
    if (!sourceTable) {
      throw new NotFoundException('Meja asal tidak ditemukan.');
    }

    const targetTable = await this.prisma.restaurantTable.findFirst({
      where: { id: targetTableId, organizationId },
      include: { section: true },
    });
    if (!targetTable) {
      throw new NotFoundException('Meja tujuan tidak ditemukan.');
    }

    if (sourceTable.outletId !== targetTable.outletId) {
      throw new BadRequestException('Meja asal dan meja tujuan harus berada di outlet yang sama.');
    }

    if (targetTable.status !== TableStatusEnum.AVAILABLE && targetTable.status !== TableStatusEnum.CLEANING) {
      throw new BadRequestException(
        `Meja tujuan ${targetTable.code} saat ini tidak tersedia (Status: ${targetTable.status}). Silakan pilih meja yang kosong (AVAILABLE).`,
      );
    }

    // Cari pesanan aktif dan keranjang aktif di meja sumber
    const activeOrder = await this.prisma.salesOrder.findFirst({
      where: {
        organizationId,
        tableId: sourceTable.id,
        status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
      },
      include: {
        lines: true,
        kitchenTickets: true,
      },
    });

    const activeCarts = await this.prisma.posCart.findMany({
      where: {
        organizationId,
        tableId: sourceTable.id,
        status: { in: ['ACTIVE', 'HOLD'] },
      },
    });

    if (!activeOrder && activeCarts.length === 0 && !sourceTable.currentOrderId) {
      throw new BadRequestException(
        `Meja ${sourceTable.code} tidak memiliki pesanan atau keranjang aktif untuk dipindahkan.`,
      );
    }

    return await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const transferAuditNote = `[Pindah Meja dari ${sourceTable.code} ke ${targetTable.code}${reason ? `: ${reason}` : ''}]`;

      // 1. Update SalesOrder jika ada
      if (activeOrder) {
        await tx.salesOrder.update({
          where: { id: activeOrder.id },
          data: {
            tableId: targetTable.id,
            notes: activeOrder.notes
              ? `${activeOrder.notes} | ${transferAuditNote}`
              : transferAuditNote,
          },
        });
      }

      // 2. Update PosCart jika ada
      if (activeCarts.length > 0) {
        await tx.posCart.updateMany({
          where: { id: { in: activeCarts.map((c) => c.id) } },
          data: { tableId: targetTable.id },
        });
      }

      // 3. Reset status meja sumber menjadi AVAILABLE
      await tx.restaurantTable.update({
        where: { id: sourceTable.id },
        data: {
          status: TableStatusEnum.AVAILABLE as any,
          currentOrderId: null,
          occupiedSince: null,
        },
      });

      // 4. Update status meja tujuan menjadi OCCUPIED
      const updatedTarget = await tx.restaurantTable.update({
        where: { id: targetTable.id },
        data: {
          status: TableStatusEnum.OCCUPIED as any,
          currentOrderId: activeOrder?.id ?? sourceTable.currentOrderId ?? null,
          occupiedSince: sourceTable.occupiedSince ?? now,
        },
        include: {
          section: { select: { id: true, name: true, sortOrder: true } },
        },
      });

      // 5. Audit Log
      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'TRANSFER_TABLE',
        entityType: 'RestaurantTable',
        entityId: targetTable.id,
        metadata: {
          sourceTableId: sourceTable.id,
          sourceTableCode: sourceTable.code,
          targetTableId: targetTable.id,
          targetTableCode: targetTable.code,
          salesOrderId: activeOrder?.id ?? null,
          orderNumber: activeOrder?.orderNumber ?? null,
          reason,
        },
      });

      return {
        message: `Berhasil memindahkan tagihan dari Meja ${sourceTable.code} ke Meja ${targetTable.code}.`,
        sourceTable: {
          id: sourceTable.id,
          code: sourceTable.code,
          status: TableStatusEnum.AVAILABLE,
        },
        targetTable: updatedTarget,
        salesOrder: activeOrder
          ? {
              id: activeOrder.id,
              orderNumber: activeOrder.orderNumber,
              totalAmount: activeOrder.totalAmount,
            }
          : null,
      };
    });
  }

  // =========================================================================
  // M12-021: GABUNG MEJA (MERGE TABLES)
  // =========================================================================

  async mergeTables(
    organizationId: string,
    actorUserId: string,
    dto: MergeTablesDto,
  ) {
    const { sourceTableIds, targetTableId, reason } = dto;

    if (sourceTableIds.includes(targetTableId)) {
      throw new BadRequestException('Meja tujuan tidak boleh termasuk dalam daftar meja sumber yang digabung.');
    }

    const uniqueSourceIds = Array.from(new Set(sourceTableIds));
    if (uniqueSourceIds.length === 0) {
      throw new BadRequestException('Pilih minimal 1 meja sumber untuk digabungkan.');
    }

    const targetTable = await this.prisma.restaurantTable.findFirst({
      where: { id: targetTableId, organizationId },
      include: { section: true },
    });
    if (!targetTable) {
      throw new NotFoundException('Meja tujuan tidak ditemukan.');
    }

    const sourceTables = await this.prisma.restaurantTable.findMany({
      where: { id: { in: uniqueSourceIds }, organizationId },
      include: { section: true },
    });

    if (sourceTables.length !== uniqueSourceIds.length) {
      throw new NotFoundException('Satu atau lebih meja sumber tidak ditemukan.');
    }

    for (const st of sourceTables) {
      if (st.outletId !== targetTable.outletId) {
        throw new BadRequestException(
          `Meja ${st.code} dan Meja ${targetTable.code} berada di outlet berbeda. Semua meja harus di outlet yang sama.`,
        );
      }
    }

    // Cari open order pada meja target dan meja sumber
    let targetOrder = await this.prisma.salesOrder.findFirst({
      where: {
        organizationId,
        tableId: targetTable.id,
        status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
      },
      include: {
        lines: true,
      },
    });

    const sourceOrders = await this.prisma.salesOrder.findMany({
      where: {
        organizationId,
        tableId: { in: uniqueSourceIds },
        status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
      },
      include: {
        lines: true,
        kitchenTickets: true,
      },
    });

    if (!targetOrder && sourceOrders.length === 0) {
      // Coba periksa apakah ada keranjang POS Cart aktif
      const sourceCarts = await this.prisma.posCart.findMany({
        where: {
          organizationId,
          tableId: { in: uniqueSourceIds },
          status: { in: ['ACTIVE', 'HOLD'] },
        },
        include: { lines: true },
      });

      if (sourceCarts.length === 0) {
        throw new BadRequestException('Tidak ada pesanan atau keranjang aktif pada meja-meja sumber untuk digabungkan.');
      }

      // Pindahkan keranjang sumber ke meja target
      return await this.prisma.$transaction(async (tx) => {
        await tx.posCart.updateMany({
          where: { id: { in: sourceCarts.map((c) => c.id) } },
          data: { tableId: targetTable.id },
        });

        await tx.restaurantTable.updateMany({
          where: { id: { in: uniqueSourceIds } },
          data: { status: TableStatusEnum.AVAILABLE as any, currentOrderId: null, occupiedSince: null },
        });

        await tx.restaurantTable.update({
          where: { id: targetTable.id },
          data: { status: TableStatusEnum.OCCUPIED as any, occupiedSince: new Date() },
        });

        return {
          message: `Berhasil menggabungkan ${sourceCarts.length} keranjang aktif ke Meja ${targetTable.code}.`,
        };
      });
    }

    return await this.prisma.$transaction(async (tx) => {
      // Jika meja target belum punya order tapi sumber punya, jadikan order sumber pertama sebagai targetOrder
      let primaryOrder = targetOrder;
      const ordersToMerge = [...sourceOrders];

      if (!primaryOrder) {
        const firstSourceOrder = ordersToMerge.shift();
        if (!firstSourceOrder) {
          throw new BadRequestException('Tidak ditemukan pesanan aktif untuk digabungkan.');
        }

        primaryOrder = await tx.salesOrder.update({
          where: { id: firstSourceOrder.id },
          data: {
            tableId: targetTable.id,
            notes: firstSourceOrder.notes
              ? `${firstSourceOrder.notes} | [Dipindahkan ke Meja ${targetTable.code}]`
              : `[Dipindahkan ke Meja ${targetTable.code}]`,
          },
          include: { lines: true },
        });
      }

      // Pindahkan seluruh baris dan tiket dapur dari sisa sourceOrders ke primaryOrder
      for (const so of ordersToMerge) {
        // Pindahkan SalesOrderLine
        await tx.salesOrderLine.updateMany({
          where: { salesOrderId: so.id },
          data: { salesOrderId: primaryOrder.id },
        });

        // Pindahkan KitchenTickets
        await tx.kitchenTicket.updateMany({
          where: { salesOrderId: so.id },
          data: { salesOrderId: primaryOrder.id },
        });

        // Void source order dengan riwayat penggabungan
        const mergeVoidReason = `[GABUNG MEJA] Digabungkan ke Meja ${targetTable.code} (Order #${primaryOrder.orderNumber})${reason ? `: ${reason}` : ''}`;
        await tx.salesOrder.update({
          where: { id: so.id },
          data: {
            status: 'VOIDED',
            notes: so.notes ? `${so.notes} | ${mergeVoidReason}` : mergeVoidReason,
            voidReason: mergeVoidReason,
          },
        });
      }

      // Pindahkan PosCart jika ada di meja sumber
      await tx.posCart.updateMany({
        where: {
          organizationId,
          tableId: { in: uniqueSourceIds },
          status: { in: ['ACTIVE', 'HOLD'] },
        },
        data: { tableId: targetTable.id },
      });

      // Hitung ulang kalkulasi keuangan pada primaryOrder
      const allLines = await tx.salesOrderLine.findMany({
        where: { salesOrderId: primaryOrder.id },
      });

      const newSubtotal = allLines.reduce((sum, l) => sum + Number(l.subtotal || 0), 0);
      const newPackagingFee = allLines.reduce((sum, l) => sum + Number(l.packagingFee || 0), 0);
      const newTax = allLines.reduce((sum, l) => sum + Number(l.taxAmount || 0), 0);
      const newDiscount = allLines.reduce((sum, l) => sum + Number(l.discountAmount || 0), 0);

      // Hitung service charge jika proporsional
      let newServiceCharge = 0;
      if (primaryOrder.serviceChargeAmount > 0 && primaryOrder.subtotal > 0) {
        const serviceChargeRate = primaryOrder.serviceChargeAmount / primaryOrder.subtotal;
        newServiceCharge = Math.round(newSubtotal * serviceChargeRate);
      }

      const newTotalAmount = Math.max(
        0,
        newSubtotal - newDiscount + newServiceCharge + newPackagingFee + newTax + (primaryOrder.roundingAmount || 0),
      );

      const updatedPrimaryOrder = await tx.salesOrder.update({
        where: { id: primaryOrder.id },
        data: {
          subtotal: newSubtotal,
          discountAmount: newDiscount,
          serviceChargeAmount: newServiceCharge,
          packagingFeeAmount: newPackagingFee,
          taxAmount: newTax,
          totalAmount: newTotalAmount,
          notes: primaryOrder.notes
            ? `${primaryOrder.notes} | [Digabung dengan ${uniqueSourceIds.length} meja lain]`
            : `[Digabung dengan ${uniqueSourceIds.length} meja lain]`,
        },
      });

      // Reset seluruh meja sumber menjadi AVAILABLE
      await tx.restaurantTable.updateMany({
        where: { id: { in: uniqueSourceIds } },
        data: {
          status: TableStatusEnum.AVAILABLE as any,
          currentOrderId: null,
          occupiedSince: null,
        },
      });

      // Pastikan meja tujuan berstatus OCCUPIED
      const updatedTargetTable = await tx.restaurantTable.update({
        where: { id: targetTable.id },
        data: {
          status: TableStatusEnum.OCCUPIED as any,
          currentOrderId: updatedPrimaryOrder.id,
          occupiedSince: targetTable.occupiedSince ?? new Date(),
        },
        include: { section: true },
      });

      // Audit Log
      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'MERGE_TABLES',
        entityType: 'RestaurantTable',
        entityId: targetTable.id,
        metadata: {
          targetTableId: targetTable.id,
          targetTableCode: targetTable.code,
          sourceTableIds: uniqueSourceIds,
          primaryOrderId: updatedPrimaryOrder.id,
          orderNumber: updatedPrimaryOrder.orderNumber,
          mergedOrdersCount: ordersToMerge.length,
          newTotalAmount,
          reason,
        },
      });

      return {
        message: `Berhasil menggabungkan ${uniqueSourceIds.length} meja ke Meja ${targetTable.code}.`,
        targetTable: updatedTargetTable,
        order: {
          id: updatedPrimaryOrder.id,
          orderNumber: updatedPrimaryOrder.orderNumber,
          totalAmount: updatedPrimaryOrder.totalAmount,
          lineCount: allLines.length,
        },
      };
    });
  }

  // =========================================================================
  // M12-022: PISAH BON (SPLIT BILL)
  // =========================================================================

  async splitBill(
    organizationId: string,
    actorUserId: string,
    dto: SplitBillDto,
  ) {
    const { sourceOrderId, sourceTableId, splitMode, splitCount, items, targetTableId, guestNote } = dto;

    // Cari pesanan aktif
    const sourceOrder = await this.prisma.salesOrder.findFirst({
      where: {
        organizationId,
        ...(sourceOrderId
          ? { id: sourceOrderId }
          : { tableId: sourceTableId }),
        status: { notIn: ['COMPLETED', 'VOIDED', 'REFUNDED'] as any },
      },
      include: {
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            uom: { select: { id: true, name: true, code: true } },
          },
        },
        table: true,
      },
    });

    if (!sourceOrder) {
      throw new NotFoundException('Pesanan aktif untuk dipisahkan tidak ditemukan.');
    }

    // MODE 1: SPLIT EVENLY (Bagi Rata Nominal)
    if (splitMode === SplitModeEnum.EVENLY) {
      const parts = Math.max(2, splitCount || 2);
      const total = Number(sourceOrder.totalAmount || 0);
      const baseShare = Math.floor(total / parts);
      const remainder = total - (baseShare * parts);

      const splitBreakdown = Array.from({ length: parts }).map((_, idx) => ({
        partNumber: idx + 1,
        totalParts: parts,
        amount: idx === parts - 1 ? baseShare + remainder : baseShare,
        orderNumber: sourceOrder.orderNumber,
        customerName: sourceOrder.customerName || `Tamu ${idx + 1}`,
      }));

      return {
        mode: SplitModeEnum.EVENLY,
        totalAmount: total,
        splitParts: parts,
        splits: splitBreakdown,
        message: `Total tagihan Rp ${total.toLocaleString('id-ID')} dibagi rata untuk ${parts} pembayaran.`,
      };
    }

    // MODE 2: SPLIT BY ITEM (Pisah Berdasarkan Item Menu)
    if (!items || items.length === 0) {
      throw new BadRequestException('Pilih minimal 1 item menu yang ingin dipisahkan ke tagihan baru.');
    }

    const lineMap = new Map(sourceOrder.lines.map((l) => [l.id, l]));
    let totalItemsInOrder = 0;
    let totalItemsToSplit = 0;

    for (const l of sourceOrder.lines) {
      totalItemsInOrder += l.quantity;
    }

    for (const splitItem of items) {
      const origLine = lineMap.get(splitItem.lineId);
      if (!origLine) {
        throw new BadRequestException(`Baris pesanan ${splitItem.lineId} tidak ditemukan pada tagihan ini.`);
      }
      if (splitItem.quantity <= 0) {
        throw new BadRequestException(`Kuantitas untuk produk ${origLine.product?.name || ''} harus lebih dari 0.`);
      }
      if (splitItem.quantity > origLine.quantity) {
        throw new BadRequestException(
          `Kuantitas split (${splitItem.quantity}) melebihi kuantitas yang dipesan (${origLine.quantity}) untuk ${origLine.product?.name || ''}.`,
        );
      }
      totalItemsToSplit += splitItem.quantity;
    }

    if (totalItemsToSplit >= totalItemsInOrder) {
      throw new BadRequestException(
        'Tidak dapat memisahkan seluruh item ke tagihan baru. Untuk memindahkan seluruh meja, gunakan fitur Pindah Meja.',
      );
    }

    // Validasi target table jika disediakan
    let resolvedTargetTable: any = null;
    if (targetTableId) {
      resolvedTargetTable = await this.prisma.restaurantTable.findFirst({
        where: { id: targetTableId, organizationId },
      });
      if (!resolvedTargetTable) {
        throw new NotFoundException('Meja tujuan untuk tagihan baru tidak ditemukan.');
      }
      if (resolvedTargetTable.outletId !== sourceOrder.outletId) {
        throw new BadRequestException('Meja tujuan harus berada di outlet yang sama.');
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      // 1. Generate orderNumber untuk bill baru using outlet timezone
      const outlet = await tx.outlet.findFirst({
        where: { id: sourceOrder.outletId, organizationId },
        select: { timezone: true },
      });
      const { startOfDay, dateStr } = getStartAndEndOfDayInTimezone(new Date(), outlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
      const orderCount = await tx.salesOrder.count({
        where: {
          organizationId,
          createdAt: { gte: startOfDay },
        },
      });
      const newOrderNumber = `ORD-${dateStr}-${(orderCount + 1).toString().padStart(4, '0')}`;

      // 2. Buat SalesOrder baru untuk pecahan tagihan
      const newOrder = await tx.salesOrder.create({
        data: {
          organizationId,
          outletId: sourceOrder.outletId,
          warehouseId: sourceOrder.warehouseId,
          registerId: sourceOrder.registerId,
          posSessionId: sourceOrder.posSessionId,
          cashierUserId: actorUserId,
          customerId: sourceOrder.customerId,
          salesChannelId: sourceOrder.salesChannelId,
          orderNumber: newOrderNumber,
          status: 'DRAFT',
          orderType: sourceOrder.orderType,
          diningType: sourceOrder.diningType,
          tableId: resolvedTargetTable ? resolvedTargetTable.id : sourceOrder.tableId,
          waiterUserId: sourceOrder.waiterUserId,
          guestCount: 1,
          customerName: guestNote ? guestNote : `Pecahan #${sourceOrder.orderNumber}`,
          tableOrderStatus: 'ORDERED',
          notes: `[SPLIT BILL dari #${sourceOrder.orderNumber}] ${guestNote || ''}`.trim(),
        },
      });

      // 3. Pindahkan / Pecah baris pesanan
      for (const item of items) {
        const origLine = lineMap.get(item.lineId)!;
        const splitQty = item.quantity;

        if (splitQty === origLine.quantity) {
          // Pindahkan seluruh baris ke newOrder
          await tx.salesOrderLine.update({
            where: { id: origLine.id },
            data: { salesOrderId: newOrder.id },
          });
        } else {
          // Kurangi kuantitas pada line asal
          const remainingQty = origLine.quantity - splitQty;
          const unitPrice = origLine.unitPrice;
          const origTaxRate = origLine.taxRate || 0;
          const origPkgUnit = origLine.quantity > 0 ? (origLine.packagingFee || 0) / origLine.quantity : 0;
          const origDiscUnit = origLine.quantity > 0 ? (origLine.discountAmount || 0) / origLine.quantity : 0;

          const remSubtotal = remainingQty * unitPrice;
          const remPkg = remainingQty * origPkgUnit;
          const remDisc = remainingQty * origDiscUnit;
          const remTax = (remSubtotal - remDisc) * origTaxRate;

          await tx.salesOrderLine.update({
            where: { id: origLine.id },
            data: {
              quantity: remainingQty,
              subtotal: remSubtotal,
              packagingFee: remPkg,
              discountAmount: remDisc,
              taxAmount: remTax,
            },
          });

          // Buat baris baru di newOrder dengan kuantitas split
          const splitSubtotal = splitQty * unitPrice;
          const splitPkg = splitQty * origPkgUnit;
          const splitDisc = splitQty * origDiscUnit;
          const splitTax = (splitSubtotal - splitDisc) * origTaxRate;

          await tx.salesOrderLine.create({
            data: {
              salesOrderId: newOrder.id,
              productId: origLine.productId,
              variantId: origLine.variantId,
              lotId: origLine.lotId,
              uomId: origLine.uomId,
              parentLineId: origLine.parentLineId,
              quantity: splitQty,
              unitPrice: origLine.unitPrice,
              packagingFee: splitPkg,
              unitCost: origLine.unitCost,
              discountAmount: splitDisc,
              taxRate: origLine.taxRate,
              taxAmount: splitTax,
              subtotal: splitSubtotal,
              kitchenStatus: origLine.kitchenStatus,
              kitchenNotes: origLine.kitchenNotes,
              batchRound: origLine.batchRound,
              notes: origLine.notes,
            },
          });
        }
      }

      // 4. Hitung ulang order asal (sourceOrder)
      const remainingSourceLines = await tx.salesOrderLine.findMany({
        where: { salesOrderId: sourceOrder.id },
      });

      const srcSubtotal = remainingSourceLines.reduce((s, l) => s + Number(l.subtotal || 0), 0);
      const srcPackagingFee = remainingSourceLines.reduce((s, l) => s + Number(l.packagingFee || 0), 0);
      const srcDiscount = remainingSourceLines.reduce((s, l) => s + Number(l.discountAmount || 0), 0);
      const srcTax = remainingSourceLines.reduce((s, l) => s + Number(l.taxAmount || 0), 0);

      let srcServiceCharge = 0;
      if (sourceOrder.serviceChargeAmount > 0 && sourceOrder.subtotal > 0) {
        const scRate = sourceOrder.serviceChargeAmount / sourceOrder.subtotal;
        srcServiceCharge = Math.round(srcSubtotal * scRate);
      }

      const srcTotalAmount = Math.max(
        0,
        srcSubtotal - srcDiscount + srcServiceCharge + srcPackagingFee + srcTax,
      );

      const updatedSourceOrder = await tx.salesOrder.update({
        where: { id: sourceOrder.id },
        data: {
          subtotal: srcSubtotal,
          discountAmount: srcDiscount,
          serviceChargeAmount: srcServiceCharge,
          packagingFeeAmount: srcPackagingFee,
          taxAmount: srcTax,
          totalAmount: srcTotalAmount,
        },
      });

      // 5. Hitung ulang order baru (newOrder)
      const newLines = await tx.salesOrderLine.findMany({
        where: { salesOrderId: newOrder.id },
      });

      const newSubtotal = newLines.reduce((s, l) => s + Number(l.subtotal || 0), 0);
      const newPackagingFee = newLines.reduce((s, l) => s + Number(l.packagingFee || 0), 0);
      const newDiscount = newLines.reduce((sum, l) => sum + Number(l.discountAmount || 0), 0);
      const newTax = newLines.reduce((s, l) => s + Number(l.taxAmount || 0), 0);

      let newServiceCharge = 0;
      if (sourceOrder.serviceChargeAmount > 0 && sourceOrder.subtotal > 0) {
        const scRate = sourceOrder.serviceChargeAmount / sourceOrder.subtotal;
        newServiceCharge = Math.round(newSubtotal * scRate);
      }

      const newTotalAmount = Math.max(
        0,
        newSubtotal - newDiscount + newServiceCharge + newPackagingFee + newTax,
      );

      const updatedNewOrder = await tx.salesOrder.update({
        where: { id: newOrder.id },
        data: {
          subtotal: newSubtotal,
          discountAmount: newDiscount,
          serviceChargeAmount: newServiceCharge,
          packagingFeeAmount: newPackagingFee,
          taxAmount: newTax,
          totalAmount: newTotalAmount,
        },
      });

      // 6. Jika targetTable ditentukan dan berbeda, update status targetTable
      if (resolvedTargetTable && resolvedTargetTable.id !== sourceOrder.tableId) {
        await tx.restaurantTable.update({
          where: { id: resolvedTargetTable.id },
          data: {
            status: TableStatusEnum.OCCUPIED as any,
            currentOrderId: updatedNewOrder.id,
            occupiedSince: new Date(),
          },
        });
      }

      // 7. Audit Log
      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'SPLIT_BILL',
        entityType: 'SalesOrder',
        entityId: updatedNewOrder.id,
        metadata: {
          sourceOrderId: sourceOrder.id,
          sourceOrderNumber: sourceOrder.orderNumber,
          newOrderId: updatedNewOrder.id,
          newOrderNumber: updatedNewOrder.orderNumber,
          splitItemsCount: items.length,
          newOrderTotal: newTotalAmount,
          sourceOrderRemainingTotal: srcTotalAmount,
        },
      });

      return {
        message: `Berhasil memisahkan tagihan ke faktur baru #${updatedNewOrder.orderNumber}.`,
        sourceOrder: {
          id: updatedSourceOrder.id,
          orderNumber: updatedSourceOrder.orderNumber,
          totalAmount: updatedSourceOrder.totalAmount,
        },
        newOrder: {
          id: updatedNewOrder.id,
          orderNumber: updatedNewOrder.orderNumber,
          totalAmount: updatedNewOrder.totalAmount,
          targetTable: resolvedTargetTable ? { id: resolvedTargetTable.id, code: resolvedTargetTable.code } : null,
        },
      };
    });
  }


  async seedStarterFloorPlan(
    organizationId: string,
    userId: string,
    outletId: string,
  ) {
    const outlet = await this.verifyOutlet(organizationId, outletId);

    const existingSections = await this.prisma.restaurantSection.count({
      where: { organizationId, outletId },
    });
    if (existingSections > 0) {
      throw new BadRequestException(
        'Cabang ini sudah memiliki area/meja. Tambahkan area atau meja secara manual.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const indoor = await tx.restaurantSection.create({
        data: {
          organizationId,
          outletId,
          name: 'Lantai 1 - Indoor AC',
          sortOrder: 1,
          isActive: true,
        },
      });

      const outdoor = await tx.restaurantSection.create({
        data: {
          organizationId,
          outletId,
          name: 'Teras / Outdoor Area',
          sortOrder: 2,
          isActive: true,
        },
      });

      const vip = await tx.restaurantSection.create({
        data: {
          organizationId,
          outletId,
          name: 'VIP Room',
          sortOrder: 3,
          isActive: true,
        },
      });

      const starterTables = [
        // Indoor
        { sectionId: indoor.id, code: 'M-01', name: 'Meja 01', capacity: 2, shape: 'SQUARE', posX: 40, posY: 40, width: 84, height: 84 },
        { sectionId: indoor.id, code: 'M-02', name: 'Meja 02', capacity: 2, shape: 'SQUARE', posX: 160, posY: 40, width: 84, height: 84 },
        { sectionId: indoor.id, code: 'M-03', name: 'Meja 03', capacity: 4, shape: 'SQUARE', posX: 280, posY: 40, width: 96, height: 96 },
        { sectionId: indoor.id, code: 'M-04', name: 'Meja 04', capacity: 4, shape: 'SQUARE', posX: 410, posY: 40, width: 96, height: 96 },
        { sectionId: indoor.id, code: 'M-05', name: 'Meja Keluarga 05', capacity: 6, shape: 'RECTANGLE', posX: 40, posY: 170, width: 150, height: 92 },
        { sectionId: indoor.id, code: 'M-06', name: 'Meja Keluarga 06', capacity: 6, shape: 'RECTANGLE', posX: 230, posY: 170, width: 150, height: 92 },
        { sectionId: indoor.id, code: 'M-07', name: 'Meja Bundar 07', capacity: 4, shape: 'ROUND', posX: 420, posY: 170, width: 96, height: 96 },
        // Outdoor
        { sectionId: outdoor.id, code: 'OUT-01', name: 'Teras 01', capacity: 2, shape: 'ROUND', posX: 40, posY: 40, width: 88, height: 88 },
        { sectionId: outdoor.id, code: 'OUT-02', name: 'Teras 02', capacity: 2, shape: 'ROUND', posX: 170, posY: 40, width: 88, height: 88 },
        { sectionId: outdoor.id, code: 'OUT-03', name: 'Teras 03', capacity: 4, shape: 'SQUARE', posX: 300, posY: 40, width: 96, height: 96 },
        // VIP
        { sectionId: vip.id, code: 'VIP-01', name: 'VIP Long Table 01', capacity: 10, shape: 'RECTANGLE', posX: 60, posY: 60, width: 200, height: 104 },
      ];

      for (const t of starterTables) {
        await tx.restaurantTable.create({
          data: {
            organizationId,
            outletId,
            sectionId: t.sectionId,
            code: t.code,
            name: t.name,
            capacity: t.capacity,
            shape: t.shape as any,
            posX: t.posX,
            posY: t.posY,
            width: t.width,
            height: t.height,
            status: 'AVAILABLE',
            isActive: true,
          },
        });
      }

      return { sectionsCreated: 3, tablesCreated: starterTables.length };
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CREATE',
      entityType: 'RestaurantFloorPlanStarter',
      entityId: outlet.id,
      metadata: result,
    });

    return result;
  }

  // =========================================================================
  // 3. KITCHEN STATIONS & MENU ROUTING ENGINE (M12-016, M12-017)
  // =========================================================================

  private enrichStation(station: any, defaultWarehouse?: { id: string; code: string; name: string } | null) {
    const includedCategoryIds = this.normalizeStringArray(station.includedCategoryIds);
    const excludedCategoryIds = this.normalizeStringArray(station.excludedCategoryIds);
    const includedProductIds = this.normalizeStringArray(station.includedProductIds);
    const excludedProductIds = this.normalizeStringArray(station.excludedProductIds);

    const effectiveWarehouse = station.warehouse ?? defaultWarehouse ?? null;
    const isCatchAll =
      includedCategoryIds.length === 0 && includedProductIds.length === 0;

    return {
      ...station,
      includedCategoryIds,
      excludedCategoryIds,
      includedProductIds,
      excludedProductIds,
      effectiveWarehouse,
      usesDefaultOutletWarehouse: !station.warehouseId,
      isCatchAll,
    };
  }

  async listStations(organizationId: string, query: KitchenStationQueryDto) {
    const includeInactive = query.includeInactive === 'true';

    const stations = await this.prisma.kitchenStation.findMany({
      where: {
        organizationId,
        ...(query.outletId ? { outletId: query.outletId } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        outlet: {
          select: {
            id: true,
            code: true,
            name: true,
            outletType: true,
            warehouses: {
              where: { status: 'ACTIVE' },
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
              select: { id: true, code: true, name: true, isDefault: true },
            },
          },
        },
        warehouse: {
          select: { id: true, code: true, name: true, isDefault: true },
        },
        _count: {
          select: { tickets: true },
        },
      },
      orderBy: [{ code: 'asc' }],
    });

    return stations.map((s: any) => {
      const defaultWh = s.outlet?.warehouses?.[0] ?? null;
      return this.enrichStation(s, defaultWh);
    });
  }

  async getStation(organizationId: string, id: string) {
    const station: any = await this.prisma.kitchenStation.findFirst({
      where: { id, organizationId },
      include: {
        outlet: {
          select: {
            id: true,
            code: true,
            name: true,
            outletType: true,
            warehouses: {
              where: { status: 'ACTIVE' },
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
              select: { id: true, code: true, name: true, isDefault: true },
            },
          },
        },
        warehouse: {
          select: { id: true, code: true, name: true, isDefault: true },
        },
        _count: {
          select: { tickets: true },
        },
      },
    });

    if (!station) {
      throw new NotFoundException('Stasiun dapur tidak ditemukan');
    }

    const defaultWh = station.outlet?.warehouses?.[0] ?? null;
    return this.enrichStation(station, defaultWh);
  }

  async createStation(
    organizationId: string,
    userId: string,
    dto: CreateKitchenStationDto,
  ) {
    const outlet = await this.verifyOutlet(organizationId, dto.outletId);

    const code = dto.code.trim().toUpperCase();
    const dup = await this.prisma.kitchenStation.findFirst({
      where: { outletId: dto.outletId, code },
    });
    if (dup) {
      throw new ConflictException(
        `Kode stasiun "${code}" sudah terdaftar di cabang ini`,
      );
    }

    if (dto.warehouseId) {
      const wh = await this.prisma.warehouse.findFirst({
        where: {
          id: dto.warehouseId,
          organizationId,
          outletId: dto.outletId,
          status: 'ACTIVE',
        },
      });
      if (!wh) {
        throw new BadRequestException(
          'Gudang pemotongan yang dipilih tidak ditemukan pada cabang ini',
        );
      }
    }

    const stationType = dto.stationType ?? KitchenStationTypeEnum.KITCHEN;
    let deductTrigger: StockDeductTriggerEnum;
    if (stationType === KitchenStationTypeEnum.KITCHEN) {
      deductTrigger = StockDeductTriggerEnum.ON_START_COOKING;
    } else {
      deductTrigger =
        dto.deductTrigger && dto.deductTrigger !== StockDeductTriggerEnum.ON_START_COOKING
          ? dto.deductTrigger
          : StockDeductTriggerEnum.ON_SEND_ORDER;
    }

    const created = await this.prisma.kitchenStation.create({
      data: {
        organizationId,
        outletId: dto.outletId,
        warehouseId: dto.warehouseId || null,
        code,
        name: dto.name.trim(),
        stationType: stationType as any,
        deductTrigger: deductTrigger as any,
        isChecker: Boolean(dto.isChecker),
        printerInterface: dto.printerInterface || 'NETWORK_WIFI',
        printerDeviceName: dto.printerDeviceName?.trim() || null,
        printerIp: dto.printerIp?.trim() || null,
        printerPort: dto.printerPort ?? 9100,
        printerPaperWidth: dto.printerPaperWidth ?? 80,
        printerAutoCut: dto.printerAutoCut ?? true,
        printerBeep: dto.printerBeep ?? true,
        printerFeedLines: dto.printerFeedLines ?? 3,
        printKitchenNotes: dto.printKitchenNotes ?? true,
        includedCategoryIds: dto.includedCategoryIds ?? [],
        excludedCategoryIds: dto.excludedCategoryIds ?? [],
        includedProductIds: dto.includedProductIds ?? [],
        excludedProductIds: dto.excludedProductIds ?? [],
        isActive: dto.isActive ?? true,
      },
      include: {
        outlet: { select: { id: true, code: true, name: true, outletType: true } },
        warehouse: { select: { id: true, code: true, name: true, isDefault: true } },
        _count: { select: { tickets: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CREATE',
      entityType: 'KitchenStation',
      entityId: created.id,
      metadata: {
        outletId: created.outletId,
        code: created.code,
        name: created.name,
        stationType: created.stationType,
        warehouseId: created.warehouseId,
      },
    });

    const defaultWh = outlet.warehouses?.[0] ?? null;
    return this.enrichStation(created, defaultWh);
  }

  async updateStation(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateKitchenStationDto,
  ) {
    const existing = await this.prisma.kitchenStation.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Stasiun dapur tidak ditemukan');
    }

    const outlet = await this.verifyOutlet(organizationId, existing.outletId);

    if (dto.code && dto.code.trim().toUpperCase() !== existing.code) {
      const code = dto.code.trim().toUpperCase();
      const dup = await this.prisma.kitchenStation.findFirst({
        where: { outletId: existing.outletId, code, id: { not: id } },
      });
      if (dup) {
        throw new ConflictException(
          `Kode stasiun "${code}" sudah digunakan di cabang ini`,
        );
      }
    }

    if (dto.warehouseId) {
      const wh = await this.prisma.warehouse.findFirst({
        where: {
          id: dto.warehouseId,
          organizationId,
          outletId: existing.outletId,
          status: 'ACTIVE',
        },
      });
      if (!wh) {
        throw new BadRequestException(
          'Gudang pemotongan yang dipilih tidak ditemukan pada cabang ini',
        );
      }
    }

    const effectiveStationType = (dto.stationType ?? existing.stationType) as KitchenStationTypeEnum;
    let resolvedDeductTrigger = dto.deductTrigger ?? existing.deductTrigger;
    if (effectiveStationType === KitchenStationTypeEnum.KITCHEN) {
      resolvedDeductTrigger = StockDeductTriggerEnum.ON_START_COOKING;
    } else if (resolvedDeductTrigger === StockDeductTriggerEnum.ON_START_COOKING) {
      resolvedDeductTrigger = StockDeductTriggerEnum.ON_SEND_ORDER;
    }

    const updated = await this.prisma.kitchenStation.update({
      where: { id },
      data: {
        ...(dto.warehouseId !== undefined
          ? { warehouseId: dto.warehouseId || null }
          : {}),
        ...(dto.code !== undefined ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        stationType: effectiveStationType as any,
        deductTrigger: resolvedDeductTrigger as any,
        ...(dto.isChecker !== undefined ? { isChecker: dto.isChecker } : {}),
        ...(dto.printerInterface !== undefined ? { printerInterface: dto.printerInterface } : {}),
        ...(dto.printerDeviceName !== undefined ? { printerDeviceName: dto.printerDeviceName?.trim() || null } : {}),
        ...(dto.printerIp !== undefined ? { printerIp: dto.printerIp?.trim() || null } : {}),
        ...(dto.printerPort !== undefined ? { printerPort: dto.printerPort ?? 9100 } : {}),
        ...(dto.printerPaperWidth !== undefined ? { printerPaperWidth: dto.printerPaperWidth } : {}),
        ...(dto.printerAutoCut !== undefined ? { printerAutoCut: dto.printerAutoCut } : {}),
        ...(dto.printerBeep !== undefined ? { printerBeep: dto.printerBeep } : {}),
        ...(dto.printerFeedLines !== undefined ? { printerFeedLines: dto.printerFeedLines } : {}),
        ...(dto.printKitchenNotes !== undefined ? { printKitchenNotes: dto.printKitchenNotes } : {}),
        ...(dto.includedCategoryIds !== undefined
          ? { includedCategoryIds: dto.includedCategoryIds }
          : {}),
        ...(dto.excludedCategoryIds !== undefined
          ? { excludedCategoryIds: dto.excludedCategoryIds }
          : {}),
        ...(dto.includedProductIds !== undefined
          ? { includedProductIds: dto.includedProductIds }
          : {}),
        ...(dto.excludedProductIds !== undefined
          ? { excludedProductIds: dto.excludedProductIds }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: {
        outlet: { select: { id: true, code: true, name: true, outletType: true } },
        warehouse: { select: { id: true, code: true, name: true, isDefault: true } },
        _count: { select: { tickets: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE',
      entityType: 'KitchenStation',
      entityId: id,
      metadata: { code: updated.code, changes: dto },
    });

    const defaultWh = outlet.warehouses?.[0] ?? null;
    return this.enrichStation(updated, defaultWh);
  }

  async deleteStation(organizationId: string, userId: string, id: string) {
    const existing = await this.prisma.kitchenStation.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { tickets: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Stasiun dapur tidak ditemukan');
    }

    if (existing._count.tickets > 0) {
      const deactivated = await this.prisma.kitchenStation.update({
        where: { id },
        data: { isActive: false },
      });
      await this.audit.record({
        organizationId,
        actorUserId: userId,
        action: 'DEACTIVATE',
        entityType: 'KitchenStation',
        entityId: id,
        metadata: { code: existing.code, reason: 'Has historical kitchen tickets' },
      });
      return {
        deleted: false,
        deactivated: true,
        station: deactivated,
        message: `Stasiun "${existing.name}" memiliki histori tiket dapur sehingga dinonaktifkan.`,
      };
    }

    await this.prisma.kitchenStation.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'DELETE',
      entityType: 'KitchenStation',
      entityId: id,
      metadata: { code: existing.code, name: existing.name },
    });

    return { deleted: true, id };
  }

  doesProductMatchStation(
    product: { id: string; categoryId?: string | null },
    station: {
      isChecker?: boolean;
      includedCategoryIds: unknown;
      excludedCategoryIds: unknown;
      includedProductIds: unknown;
      excludedProductIds: unknown;
    },
    categoryAncestorsMap?: Map<string, string[]>,
  ): { matched: boolean; reason: string } {
    const incCats = new Set(this.normalizeStringArray(station.includedCategoryIds));
    const excCats = new Set(this.normalizeStringArray(station.excludedCategoryIds));
    const incProds = new Set(this.normalizeStringArray(station.includedProductIds));
    const excProds = new Set(this.normalizeStringArray(station.excludedProductIds));

    const hasFilters = incCats.size > 0 || incProds.size > 0 || excCats.size > 0 || excProds.size > 0;

    if (station.isChecker && !hasFilters) {
      return { matched: true, reason: 'Stasiun Checker (Semua Menu / Global)' };
    }

    if (excProds.has(product.id)) {
      return { matched: false, reason: 'Dikecualikan spesifik (Excluded Product)' };
    }

    if (incProds.has(product.id)) {
      return {
        matched: true,
        reason: station.isChecker
          ? 'Diawasi Checker (Included Product)'
          : 'Dipilih spesifik (Included Product)',
      };
    }

    const catChain = product.categoryId
      ? categoryAncestorsMap?.get(product.categoryId) ?? [product.categoryId]
      : [];

    if (catChain.some((catId) => excCats.has(catId))) {
      return { matched: false, reason: 'Kategori dikecualikan (Excluded Category)' };
    }

    if (incCats.size > 0) {
      if (catChain.some((catId) => incCats.has(catId))) {
        return {
          matched: true,
          reason: station.isChecker
            ? 'Diawasi Checker (Included Category)'
            : 'Sesuai Kategori (Included Category)',
        };
      }
      return { matched: false, reason: 'Di luar kategori stasiun' };
    }

    if (incProds.size > 0) {
      return { matched: false, reason: 'Tidak termasuk daftar produk spesifik' };
    }

    return {
      matched: true,
      reason: station.isChecker ? 'Stasiun Checker (Semua Menu)' : 'Semua Menu (Catch-All)',
    };
  }

  async buildCategoryAncestorsMap(organizationId: string): Promise<Map<string, string[]>> {
    const categories = await this.prisma.category.findMany({
      where: { organizationId },
      select: { id: true, parentId: true },
    });
    const parentById = new Map<string, string | null>();
    for (const c of categories) {
      parentById.set(c.id, c.parentId);
    }

    const ancestorsMap = new Map<string, string[]>();
    for (const c of categories) {
      const chain: string[] = [c.id];
      let curr = c.parentId;
      let guard = 0;
      while (curr && guard < 10) {
        chain.push(curr);
        curr = parentById.get(curr) ?? null;
        guard++;
      }
      ancestorsMap.set(c.id, chain);
    }
    return ancestorsMap;
  }

  async previewOutletRouting(organizationId: string, outletId: string) {
    await this.verifyOutlet(organizationId, outletId);

    const [stations, products, ancestorsMap] = await Promise.all([
      this.listStations(organizationId, { outletId }),
      this.prisma.product.findMany({
        where: { organizationId, isArchived: false },
        select: {
          id: true,
          sku: true,
          name: true,
          type: true,
          isAddon: true,
          categoryId: true,
          category: { select: { id: true, name: true } },
        },
        orderBy: [{ name: 'asc' }],
      }),
      this.buildCategoryAncestorsMap(organizationId),
    ]);

    const productRoutings = products.map((product) => {
      const matchedStations = stations
        .map((st) => {
          const check = this.doesProductMatchStation(product, st, ancestorsMap);
          return check.matched
            ? {
                stationId: st.id,
                code: st.code,
                name: st.name,
                stationType: st.stationType,
                deductTrigger: st.deductTrigger,
                effectiveWarehouseName: st.effectiveWarehouse?.name ?? '-',
                reason: check.reason,
              }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        itemType: product.type,
        isAddon: product.isAddon,
        categoryName: product.category?.name ?? 'Tanpa Kategori',
        matchedStations,
      };
    });

    return {
      outletId,
      totalActiveStations: stations.length,
      totalProducts: products.length,
      unroutedCount: productRoutings.filter((p) => p.matchedStations.length === 0).length,
      products: productRoutings,
    };
  }

  async seedStarterStations(
    organizationId: string,
    userId: string,
    outletId: string,
  ) {
    const outlet = await this.verifyOutlet(organizationId, outletId);
    const defaultWh = outlet.warehouses?.[0] ?? null;

    const existingCount = await this.prisma.kitchenStation.count({
      where: { organizationId, outletId },
    });
    if (existingCount > 0) {
      throw new BadRequestException(
        'Cabang ini sudah memiliki stasiun dapur terdaftar.',
      );
    }

    const starterStations = [
      {
        code: 'ST-HOT',
        name: 'Dapur Utama (Hot Kitchen)',
        stationType: KitchenStationTypeEnum.KITCHEN,
        deductTrigger: StockDeductTriggerEnum.ON_START_COOKING,
        isChecker: false,
      },
      {
        code: 'ST-BAR',
        name: 'Bar & Minuman (Beverage)',
        stationType: KitchenStationTypeEnum.KITCHEN,
        deductTrigger: StockDeductTriggerEnum.ON_START_COOKING,
        isChecker: false,
      },
      {
        code: 'ST-CHK',
        name: 'Meja Checker & Print (Expediter)',
        stationType: KitchenStationTypeEnum.KITCHEN_PRINT,
        deductTrigger: StockDeductTriggerEnum.ON_SEND_ORDER,
        isChecker: true,
      },
    ];

    await this.prisma.$transaction(
      starterStations.map((st) =>
        this.prisma.kitchenStation.create({
          data: {
            organizationId,
            outletId,
            warehouseId: defaultWh?.id ?? null,
            code: st.code,
            name: st.name,
            stationType: st.stationType as any,
            deductTrigger: st.deductTrigger as any,
            isChecker: st.isChecker,
            printerPort: 9100,
            printerPaperWidth: 80,
            printerAutoCut: true,
            printerBeep: true,
            printerFeedLines: 3,
            printKitchenNotes: true,
            includedCategoryIds: [],
            excludedCategoryIds: [],
            includedProductIds: [],
            excludedProductIds: [],
            isActive: true,
          },
        }),
      ),
    );

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CREATE',
      entityType: 'KitchenStationStarter',
      entityId: outletId,
      metadata: { stationsCreated: starterStations.length },
    });

    return { stationsCreated: starterStations.length };
  }

  async pingStation(organizationId: string, id: string) {
    const station = await this.prisma.kitchenStation.findFirst({
      where: { id, organizationId },
      include: { outlet: true },
    });
    if (!station) {
      throw new NotFoundException('Stasiun dapur tidak ditemukan');
    }
    if (!station.printerIp) {
      throw new BadRequestException(
        'Stasiun ini belum memiliki alamat IP Printer Thermal.',
      );
    }

    const result = await pingNetworkPrinter({
      ip: station.printerIp,
      port: station.printerPort || 9100,
      timeoutMs: 2500,
    });

    if (!result.success) {
      throw new BadRequestException(
        result.error || `Printer offline atau tidak dapat dihubungi di ${station.printerIp}:${station.printerPort || 9100}`,
      );
    }

    return {
      success: true,
      message: `Printer stasiun ${station.name} (${station.printerIp}:${station.printerPort || 9100}) terhubung normal (${result.durationMs}ms)`,
      durationMs: result.durationMs,
    };
  }

  async testPrintStation(organizationId: string, id: string) {
    const station = await this.prisma.kitchenStation.findFirst({
      where: { id, organizationId },
      include: { outlet: true },
    });
    if (!station) {
      throw new NotFoundException('Stasiun dapur tidak ditemukan');
    }
    if (!station.printerIp) {
      throw new BadRequestException(
        'Stasiun ini belum memiliki alamat IP Printer Thermal.',
      );
    }

    const slipBuffer = buildTestSlipEscPos({
      title: `TEST PRINTER [${station.code}]`,
      sourceLabel: `${station.name} (${station.outlet?.name || 'Restoran'})`,
      ip: station.printerIp,
      port: station.printerPort || 9100,
      paperWidth: station.printerPaperWidth || 80,
      autoCut: station.printerAutoCut ?? true,
      beep: station.printerBeep ?? true,
      feedLines: station.printerFeedLines ?? 3,
    });

    const result = await sendEscPosToNetworkPrinter(
      { ip: station.printerIp, port: station.printerPort || 9100, timeoutMs: 3500 },
      slipBuffer,
    );

    if (!result.success) {
      throw new BadRequestException(
        result.error || 'Gagal mengirim sinyal ke printer thermal.',
      );
    }

    return {
      success: true,
      message: `Uji cetak berhasil dikirim ke printer ${station.printerIp}:${station.printerPort || 9100} (${result.durationMs}ms)`,
      bytesWritten: result.bytesWritten,
      durationMs: result.durationMs,
    };
  }

  // =========================================================================
  // 4. KITCHEN DISPLAY SYSTEM (KDS), BoM KiT DEDUCTION, MENU "86" & FOOD WASTE (M12-018, M12-019)
  // =========================================================================

  /**
   * Helper: Deduct active KIT BoM raw ingredients for a SalesOrderLine using FIFO/FEFO allocation.
   * Guarded by referenceType='KITCHEN_CONSUME' & referenceId=salesOrderLineId so a line is never deducted twice.
   */
  async deductKitBomForOrderLineTx(
    tx: any,
    params: {
      organizationId: string;
      actorUserId: string;
      salesOrderLineId: string;
      productId: string;
      orderQuantity: number;
      targetWarehouseId: string;
      triggerSource: string;
      ticketNumber?: string;
    },
  ): Promise<{ deducted: boolean; componentsDeducted: number; totalMaterialCost: number }> {
    const existingMovement = await tx.stockMovement.findFirst({
      where: {
        organizationId: params.organizationId,
        referenceType: 'KITCHEN_CONSUME',
        referenceId: params.salesOrderLineId,
      },
    });
    if (existingMovement) {
      return { deducted: false, componentsDeducted: 0, totalMaterialCost: 0 };
    }

    const product = await tx.product.findFirst({
      where: { id: params.productId, organizationId: params.organizationId },
      include: {
        bomParent: {
          include: {
            items: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    });

    const rawBom = product?.bomParent;
    const kitBom = rawBom && rawBom.bomType === 'KIT' && rawBom.isActive ? rawBom : null;
    if (!kitBom || !kitBom.items || kitBom.items.length === 0) {
      if (product?.type === 'STORABLE') {
        const orderQty = Number(params.orderQuantity || 1);
        let allocations: Array<{ lotId: string | null; qtyAllocated: number }> = [];
        try {
          const allocResult = await this.inventoryService.allocateStock(
            params.organizationId,
            params.targetWarehouseId,
            params.productId,
            orderQty,
            tx,
          );
          if (Array.isArray(allocResult) && allocResult.length > 0) {
            allocations = allocResult.map((a) => ({
              lotId: a.lotId ?? null,
              qtyAllocated: Number(a.qtyAllocated || orderQty),
            }));
          }
        } catch {
          allocations = [];
        }

        if (allocations.length === 0) {
          allocations = [{ lotId: null, qtyAllocated: orderQty }];
        }

        let totalItemCost = 0;
        const defaultUnitCost = Number(product.basePurchasePrice || 0);

        for (const alloc of allocations) {
          if (alloc.qtyAllocated <= 0) continue;

          const balance = await tx.stockBalance.findFirst({
            where: {
              organizationId: params.organizationId,
              warehouseId: params.targetWarehouseId,
              productId: params.productId,
              ...(alloc.lotId ? { lotId: alloc.lotId } : {}),
            },
            orderBy: { qtyOnHand: 'desc' },
          });

          const unitCost = Number(balance?.avgCost || defaultUnitCost || 0);
          totalItemCost += alloc.qtyAllocated * unitCost;

          if (balance) {
            const newOnHand = balance.qtyOnHand - alloc.qtyAllocated;
            await tx.stockBalance.update({
              where: { id: balance.id },
              data: {
                qtyOnHand: newOnHand,
                qtyAvailable: newOnHand - balance.qtyReserved,
              },
            });
          } else {
            await tx.stockBalance.create({
              data: {
                organizationId: params.organizationId,
                warehouseId: params.targetWarehouseId,
                productId: params.productId,
                lotId: alloc.lotId ?? null,
                qtyOnHand: -alloc.qtyAllocated,
                qtyReserved: 0,
                qtyAvailable: -alloc.qtyAllocated,
                avgCost: unitCost,
              },
            });
          }

          await tx.stockMovement.create({
            data: {
              organizationId: params.organizationId,
              warehouseId: params.targetWarehouseId,
              productId: params.productId,
              lotId: alloc.lotId ?? null,
              movementType: StockMovementTypeEnum.KITCHEN_CONSUME as any,
              quantity: -Math.abs(alloc.qtyAllocated),
              unitCost,
              totalCost: alloc.qtyAllocated * unitCost,
              referenceType: 'KITCHEN_CONSUME',
              referenceId: params.salesOrderLineId,
              notes: `Potong Stok Menu (ON_START_COOKING) ${product.name} x${params.orderQuantity} [${params.ticketNumber ?? ''}]`,
              actorUserId: params.actorUserId,
            },
          });
        }

        return { deducted: true, componentsDeducted: 1, totalMaterialCost: totalItemCost };
      }

      return { deducted: false, componentsDeducted: 0, totalMaterialCost: 0 };
    }

    const yieldQty = Math.max(0.0001, Number(kitBom.yieldQuantity || 1));
    let componentsDeducted = 0;
    let totalMaterialCost = 0;

    for (const bomItem of kitBom.items) {
      const rawQtyNeeded = (Number(bomItem.quantity || 0) / yieldQty) * Number(params.orderQuantity || 1);
      if (rawQtyNeeded <= 0) continue;

      const compProduct = bomItem.product;
      const defaultUnitCost = Number(compProduct?.basePurchasePrice || 0);

      // Try FIFO/FEFO allocation via InventoryService when lot/balance exists
      let allocations: Array<{ lotId: string | null; qtyAllocated: number }> = [];
      try {
        const allocResult = await this.inventoryService.allocateStock(
          params.organizationId,
          params.targetWarehouseId,
          bomItem.productId,
          rawQtyNeeded,
          tx,
        );
        if (Array.isArray(allocResult) && allocResult.length > 0) {
          allocations = allocResult.map((a) => ({
            lotId: a.lotId ?? null,
            qtyAllocated: Number(a.qtyAllocated || rawQtyNeeded),
          }));
        }
      } catch {
        allocations = [];
      }

      if (allocations.length === 0) {
        allocations = [{ lotId: null, qtyAllocated: rawQtyNeeded }];
      }

      for (const alloc of allocations) {
        if (alloc.qtyAllocated <= 0) continue;

        const balance = await tx.stockBalance.findFirst({
          where: {
            organizationId: params.organizationId,
            warehouseId: params.targetWarehouseId,
            productId: bomItem.productId,
            variantId: bomItem.variantId ?? null,
            ...(alloc.lotId ? { lotId: alloc.lotId } : {}),
          },
          orderBy: { qtyOnHand: 'desc' },
        });

        const unitCost = Number(balance?.avgCost || defaultUnitCost || 0);
        const lineCost = alloc.qtyAllocated * unitCost;
        totalMaterialCost += lineCost;

        if (balance) {
          const newOnHand = balance.qtyOnHand - alloc.qtyAllocated;
          await tx.stockBalance.update({
            where: { id: balance.id },
            data: {
              qtyOnHand: newOnHand,
              qtyAvailable: newOnHand - balance.qtyReserved,
            },
          });
        } else {
          await tx.stockBalance.create({
            data: {
              organizationId: params.organizationId,
              warehouseId: params.targetWarehouseId,
              productId: bomItem.productId,
              variantId: bomItem.variantId ?? null,
              lotId: alloc.lotId ?? null,
              qtyOnHand: -alloc.qtyAllocated,
              qtyReserved: 0,
              qtyAvailable: -alloc.qtyAllocated,
              avgCost: unitCost,
            },
          });
        }

        await tx.stockMovement.create({
          data: {
            organizationId: params.organizationId,
            warehouseId: params.targetWarehouseId,
            productId: bomItem.productId,
            variantId: bomItem.variantId ?? null,
            lotId: alloc.lotId ?? null,
            movementType: StockMovementTypeEnum.KITCHEN_CONSUME as any,
            quantity: -Math.abs(alloc.qtyAllocated),
            unitCost,
            totalCost: lineCost,
            referenceType: 'KITCHEN_CONSUME',
            referenceId: params.salesOrderLineId,
            notes: `Potong Resep BoM KiT (${params.triggerSource}) ${product.name} x${params.orderQuantity}${params.ticketNumber ? ` [${params.ticketNumber}]` : ''}`,
            actorUserId: params.actorUserId,
          },
        });
        componentsDeducted += 1;
      }
    }

    return { deducted: componentsDeducted > 0, componentsDeducted, totalMaterialCost };
  }

  async listKdsTickets(organizationId: string, query: KdsTicketQueryDto) {
    const viewMode = query.viewMode || 'ACTIVE';

    let targetStation: any = null;
    if (query.stationId && query.stationId !== 'ALL') {
      targetStation = await this.prisma.kitchenStation.findFirst({
        where: { id: query.stationId, organizationId },
      });
    }

    const isCheckerQuery = targetStation?.isChecker === true;

    const tickets = await this.prisma.kitchenTicket.findMany({
      where: {
        station: {
          organizationId,
          ...(query.outletId ? { outletId: query.outletId } : {}),
          ...(isCheckerQuery
            ? { stationType: { not: 'PRINT' } }
            : query.stationId && query.stationId !== 'ALL'
            ? { id: query.stationId }
            : { stationType: { not: 'PRINT' } }),
        },
        salesOrder: {
          organizationId,
          status: { notIn: ['VOIDED', 'REFUNDED'] as any },
        },
      },
      include: {
        station: {
          select: {
            id: true,
            code: true,
            name: true,
            stationType: true,
            deductTrigger: true,
            isChecker: true,
            warehouseId: true,
            warehouse: { select: { id: true, code: true, name: true } },
          },
        },
        salesOrder: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            tableOrderStatus: true,
            diningType: true,
            guestCount: true,
            customerName: true,
            outletId: true,
            warehouseId: true,
            createdAt: true,
            table: {
              select: {
                id: true,
                code: true,
                name: true,
                section: { select: { id: true, name: true } },
              },
            },
            waiter: { select: { id: true, displayName: true } },
            customer: { select: { id: true, name: true } },
          },
        },
        items: {
          include: {
            salesOrderLine: {
              include: {
                product: {
                  select: {
                    id: true,
                    sku: true,
                    name: true,
                    isAddon: true,
                    categoryId: true,
                    baseUom: { select: { id: true, name: true, code: true } },
                    bomParent: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        bomType: true,
                        isActive: true,
                        yieldQuantity: true,
                        items: {
                          select: {
                            id: true,
                            quantity: true,
                            product: { select: { id: true, name: true, sku: true } },
                            uom: { select: { id: true, code: true, name: true } },
                          },
                        },
                      },
                    },
                  },
                },
                variant: { select: { id: true, sku: true, variantName: true } },
                uom: { select: { id: true, code: true, name: true } },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: [{ createdAt: 'asc' }],
      take: 150,
    });

    const nowMs = Date.now();
    const searchLower = query.search?.trim().toLowerCase() || '';

    // If checker has selective category/product filters, evaluate matching
    let ancestorsMap: any = null;
    if (
      isCheckerQuery &&
      targetStation &&
      (targetStation.includedCategoryIds?.length > 0 ||
        targetStation.includedProductIds?.length > 0 ||
        targetStation.excludedCategoryIds?.length > 0 ||
        targetStation.excludedProductIds?.length > 0)
    ) {
      ancestorsMap = await this.buildCategoryAncestorsMap(organizationId);
    }

    const enrichedTickets = tickets
      .map((t) => {
        const candidateItems =
          isCheckerQuery && ancestorsMap
            ? t.items.filter((item) => {
                const prod = item.salesOrderLine?.product;
                if (!prod) return false;
                return this.doesProductMatchStation(prod, targetStation, ancestorsMap).matched;
              })
            : t.items;

        const nonVoidItems = candidateItems.filter((i) => i.status !== 'VOIDED');
        const allTerminal =
          candidateItems.length > 0 &&
          candidateItems.every((i) => i.status === 'CHECKED' || i.status === 'VOIDED');

        const hasNew = nonVoidItems.some((i) => i.status === 'NEW');
        const hasCooking = nonVoidItems.some((i) => i.status === 'COOKING');
        const allDoneUnchecked =
          nonVoidItems.length > 0 &&
          nonVoidItems.every((i) => i.status === 'DONE' || i.status === 'CHECKED');

        let ticketStatus: 'NEW' | 'COOKING' | 'DONE' | 'COMPLETED' = 'NEW';
        if (allTerminal) {
          ticketStatus = 'COMPLETED';
        } else if (allDoneUnchecked) {
          ticketStatus = 'DONE';
        } else if (hasCooking || (!hasNew && nonVoidItems.some((i) => i.status === 'DONE'))) {
          ticketStatus = 'COOKING';
        }

        const elapsedMinutes = Math.max(
          0,
          Math.floor((nowMs - new Date(t.createdAt).getTime()) / 60000),
        );

        // Organize items into Main Dishes + attached Child Add-ons (via salesOrderLine.parentLineId or item.parentLineId)
        const formattedItems = candidateItems.map((item) => {
          const sol = item.salesOrderLine;
          return {
            id: item.id,
            ticketId: item.ticketId,
            salesOrderLineId: item.salesOrderLineId,
            productId: item.productId,
            productName: sol?.product?.name ?? 'Menu Item',
            productSku: sol?.product?.sku ?? '-',
            variantName: sol?.variant?.variantName ?? null,
            uomName: sol?.uom?.code ?? sol?.product?.baseUom?.code ?? 'Porsi',
            isAddon: Boolean(sol?.product?.isAddon || item.parentLineId || sol?.parentLineId),
            parentLineId: item.parentLineId ?? sol?.parentLineId ?? null,
            quantity: item.quantity,
            notes: item.notes ?? sol?.kitchenNotes ?? sol?.notes ?? null,
            status: item.status,
            cookingStartedAt: item.cookingStartedAt,
            doneAt: item.doneAt,
            checkedAt: item.checkedAt,
            stationName: t.station?.name ?? null,
            stationCode: t.station?.code ?? null,
            isCheckerScreen: isCheckerQuery,
            hasKitBom: Boolean(
              sol?.product?.bomParent &&
                sol.product.bomParent.bomType === 'KIT' &&
                sol.product.bomParent.isActive,
            ),
            kitBom: sol?.product?.bomParent ?? null,
          };
        });

        return {
          id: t.id,
          ticketNumber: t.ticketNumber,
          roundNumber: t.roundNumber,
          isAdditional: t.isAdditional,
          createdAt: t.createdAt,
          elapsedMinutes,
          isOverdue: !allTerminal && elapsedMinutes >= 15,
          isWarning: !allTerminal && elapsedMinutes >= 8 && elapsedMinutes < 15,
          ticketStatus,
          isCheckerScreen: isCheckerQuery,
          station: t.station,
          order: {
            id: t.salesOrder.id,
            orderNumber: t.salesOrder.orderNumber,
            diningType: t.salesOrder.diningType,
            tableCode: t.salesOrder.table?.code ?? null,
            tableName: t.salesOrder.table?.name ?? t.salesOrder.table?.code ?? null,
            sectionName: t.salesOrder.table?.section?.name ?? null,
            guestCount: t.salesOrder.guestCount ?? 1,
            customerName:
              t.salesOrder.customerName ||
              t.salesOrder.customer?.name ||
              'Tamu Umum',
            waiterName: t.salesOrder.waiter?.displayName ?? 'Kasir / Waiter',
          },
          items: formattedItems,
        };
      })
      .filter((t) => t.items.length > 0)
      .filter((t) => {
        if (viewMode === 'ACTIVE' && t.ticketStatus === 'COMPLETED') return false;
        if (viewMode === 'COMPLETED' && t.ticketStatus !== 'COMPLETED') return false;
        if (searchLower) {
          const matchTicket = t.ticketNumber.toLowerCase().includes(searchLower);
          const matchOrder = t.order.orderNumber.toLowerCase().includes(searchLower);
          const matchTable = (t.order.tableName || '').toLowerCase().includes(searchLower);
          const matchCustomer = (t.order.customerName || '').toLowerCase().includes(searchLower);
          const matchItem = t.items.some((i) =>
            i.productName.toLowerCase().includes(searchLower),
          );
          if (!matchTicket && !matchOrder && !matchTable && !matchCustomer && !matchItem) {
            return false;
          }
        }
        return true;
      });

    // Sort Completed newest first, Active oldest first (FIFO)
    if (viewMode === 'COMPLETED') {
      enrichedTickets.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    }

    const summary = {
      totalTickets: enrichedTickets.length,
      newTickets: enrichedTickets.filter((t) => t.ticketStatus === 'NEW').length,
      cookingTickets: enrichedTickets.filter((t) => t.ticketStatus === 'COOKING').length,
      doneTickets: enrichedTickets.filter((t) => t.ticketStatus === 'DONE').length,
      overdueTickets: enrichedTickets.filter((t) => t.isOverdue).length,
      additionalRoundTickets: enrichedTickets.filter((t) => t.isAdditional).length,
    };

    return {
      summary,
      tickets: enrichedTickets,
    };
  }

  async updateKdsItemStatus(
    organizationId: string,
    actorUserId: string,
    itemId: string,
    dto: UpdateKdsItemStatusDto,
  ) {
    const item = await this.prisma.kitchenTicketItem.findFirst({
      where: {
        id: itemId,
        ticket: {
          station: { organizationId },
        },
      },
      include: {
        ticket: {
          include: {
            station: true,
            salesOrder: true,
          },
        },
        salesOrderLine: {
          include: {
            product: true,
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Item tiket KDS tidak ditemukan');
    }

    if (item.status === 'VOIDED') {
      throw new BadRequestException('Item yang sudah di-VOID tidak dapat diubah status masaknya.');
    }

    const targetStatus = dto.status;
    if (targetStatus === KitchenItemStatusEnum.VOIDED) {
      throw new BadRequestException(
        'Gunakan endpoint Void KDS Item dengan alasan wajib untuk membatalkan item dapur.',
      );
    }

    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      let bomDeductResult = { deducted: false, componentsDeducted: 0, totalMaterialCost: 0 };

      // Update timestamps & trigger BoM KiT deduction when moving to COOKING (or directly to DONE/CHECKED if skipped)
      const updateData: any = {
        status: targetStatus as any,
      };

      if (targetStatus === KitchenItemStatusEnum.COOKING && !item.cookingStartedAt) {
        updateData.cookingStartedAt = now;
      } else if (targetStatus === KitchenItemStatusEnum.DONE) {
        if (!item.cookingStartedAt) updateData.cookingStartedAt = now;
        updateData.doneAt = now;
      } else if (targetStatus === KitchenItemStatusEnum.CHECKED) {
        if (!item.cookingStartedAt) updateData.cookingStartedAt = now;
        if (!item.doneAt) updateData.doneAt = now;
        updateData.checkedAt = now;
      }

      const updatedItem = await tx.kitchenTicketItem.update({
        where: { id: item.id },
        data: updateData,
      });

      // Trigger BoM KiT deduction if station trigger is ON_START_COOKING and item reaches COOKING/DONE/CHECKED
      if (
        (targetStatus === KitchenItemStatusEnum.COOKING ||
          targetStatus === KitchenItemStatusEnum.DONE ||
          targetStatus === KitchenItemStatusEnum.CHECKED) &&
        item.ticket.station.deductTrigger === 'ON_START_COOKING'
      ) {
        const targetWhId =
          item.ticket.station.warehouseId || item.ticket.salesOrder.warehouseId;
        bomDeductResult = await this.deductKitBomForOrderLineTx(tx, {
          organizationId,
          actorUserId,
          salesOrderLineId: item.salesOrderLineId,
          productId: item.productId,
          orderQuantity: item.quantity,
          targetWarehouseId: targetWhId,
          triggerSource: 'ON_START_COOKING',
          ticketNumber: item.ticket.ticketNumber,
        });

        // Also deduct for any attached child Add-ons on the same ticket that share parentLineId
        const childAddonItems = await tx.kitchenTicketItem.findMany({
          where: {
            ticketId: item.ticketId,
            parentLineId: item.salesOrderLineId,
            status: { not: 'VOIDED' },
          },
        });
        for (const child of childAddonItems) {
          await tx.kitchenTicketItem.update({
            where: { id: child.id },
            data: updateData,
          });
          await this.deductKitBomForOrderLineTx(tx, {
            organizationId,
            actorUserId,
            salesOrderLineId: child.salesOrderLineId,
            productId: child.productId,
            orderQuantity: child.quantity,
            targetWarehouseId: targetWhId,
            triggerSource: 'ON_START_COOKING',
            ticketNumber: item.ticket.ticketNumber,
          });
        }
      }

      // Sync SalesOrderLine.kitchenStatus
      let lineKitchenStatus: 'SENT' | 'COOKING' | 'SERVED' = 'SENT';
      if (targetStatus === KitchenItemStatusEnum.COOKING || targetStatus === KitchenItemStatusEnum.DONE) {
        lineKitchenStatus = 'COOKING';
      } else if (targetStatus === KitchenItemStatusEnum.CHECKED) {
        lineKitchenStatus = 'SERVED';
      }

      await tx.salesOrderLine.update({
        where: { id: item.salesOrderLineId },
        data: { kitchenStatus: lineKitchenStatus as any },
      });

      // Also sync active PosCartLine.kitchenStatus if table still has an active cart
      await tx.posCartLine.updateMany({
        where: {
          cart: {
            organizationId,
            outletId: item.ticket.salesOrder.outletId,
            status: 'ACTIVE',
            ...(item.ticket.salesOrder.tableId
              ? { tableId: item.ticket.salesOrder.tableId }
              : {}),
          },
          productId: item.productId,
          batchRound: item.ticket.roundNumber,
          kitchenStatus: { not: 'VOIDED' as any },
        },
        data: { kitchenStatus: lineKitchenStatus as any },
      });

      // Check if all non-voided lines of the SalesOrder are now SERVED -> update tableOrderStatus = 'SERVED'
      if (targetStatus === KitchenItemStatusEnum.CHECKED) {
        const allOrderLines = await tx.salesOrderLine.findMany({
          where: { salesOrderId: item.ticket.salesOrderId },
          select: { kitchenStatus: true },
        });
        const nonVoidLines = allOrderLines.filter((l) => l.kitchenStatus !== 'VOIDED');
        if (nonVoidLines.length > 0 && nonVoidLines.every((l) => l.kitchenStatus === 'SERVED')) {
          await tx.salesOrder.update({
            where: { id: item.ticket.salesOrderId },
            data: {
              tableOrderStatus:
                item.ticket.salesOrder.status === 'COMPLETED' ? 'COMPLETED' : 'SERVED',
            },
          });
        }
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'kds.item.status_change',
        entityType: 'KitchenTicketItem',
        entityId: item.id,
        metadata: {
          ticketNumber: item.ticket.ticketNumber,
          productName: item.salesOrderLine?.product?.name,
          fromStatus: item.status,
          toStatus: targetStatus,
          bomDeducted: bomDeductResult.deducted,
          componentsDeducted: bomDeductResult.componentsDeducted,
        },
      });

      return {
        item: updatedItem,
        bomDeducted: bomDeductResult.deducted,
        componentsDeducted: bomDeductResult.componentsDeducted,
      };
    });
  }

  async bumpKdsTicket(
    organizationId: string,
    actorUserId: string,
    ticketId: string,
    dto: BumpKdsTicketDto,
  ) {
    const ticket = await this.prisma.kitchenTicket.findFirst({
      where: {
        id: ticketId,
        station: { organizationId },
      },
      include: {
        items: true,
      },
    });

    if (!ticket) {
      throw new NotFoundException('Tiket KDS tidak ditemukan');
    }

    const activeItems = ticket.items.filter(
      (i) => i.status !== 'VOIDED' && i.status !== 'CHECKED',
    );

    let updatedCount = 0;
    let totalComponentsDeducted = 0;

    for (const item of activeItems) {
      // Only transition items that haven't reached or passed dto.targetStatus
      const statusOrder: Record<string, number> = {
        NEW: 1,
        COOKING: 2,
        DONE: 3,
        CHECKED: 4,
      };
      if ((statusOrder[item.status] || 0) < (statusOrder[dto.targetStatus] || 0)) {
        const res = await this.updateKdsItemStatus(organizationId, actorUserId, item.id, {
          status: dto.targetStatus,
        });
        updatedCount += 1;
        totalComponentsDeducted += res.componentsDeducted;
      }
    }

    return {
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      targetStatus: dto.targetStatus,
      updatedCount,
      totalComponentsDeducted,
    };
  }

  /**
   * Void KDS Item (M12-019):
   * - If item was NEW and NOT yet deducted (i.e. station trigger is ON_START_COOKING), void without waste log.
   * - If item was already in COOKING / DONE / CHECKED (or raw materials were already deducted via ON_SEND_ORDER),
   *   enforce NO AUTO-RESTOCK and record a mandatory FoodWasteLog entry!
   */
  async voidKdsItem(
    organizationId: string,
    actorUserId: string,
    itemId: string,
    dto: VoidKdsItemDto,
  ) {
    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Alasan pembatalan (void) wajib diisi.');
    }

    const item = await this.prisma.kitchenTicketItem.findFirst({
      where: {
        id: itemId,
        ticket: {
          station: { organizationId },
        },
      },
      include: {
        ticket: {
          include: {
            station: true,
            salesOrder: true,
          },
        },
        salesOrderLine: {
          include: {
            product: {
              include: {
                bomParent: {
                  include: {
                    items: { include: { product: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Item tiket KDS tidak ditemukan');
    }

    if (item.status === 'VOIDED') {
      throw new BadRequestException('Item ini sudah berstatus VOIDED.');
    }

    return this.prisma.$transaction(async (tx) => {
      const wasCookingOrBeyond =
        item.status === 'COOKING' ||
        item.status === 'DONE' ||
        item.status === 'CHECKED' ||
        item.ticket.station.deductTrigger === 'ON_SEND_ORDER';

      // 1. Mark all KitchenTicketItems for this salesOrderLineId (and child addons) as VOIDED
      await tx.kitchenTicketItem.updateMany({
        where: {
          OR: [
            { id: item.id },
            { salesOrderLineId: item.salesOrderLineId },
            { parentLineId: item.salesOrderLineId },
          ],
        },
        data: { status: 'VOIDED' },
      });

      // 2. Mark SalesOrderLine (and child addons) as VOIDED and zero out subtotal if order is still DRAFT
      const isOrderDraft = item.ticket.salesOrder.status === 'DRAFT';
      await tx.salesOrderLine.updateMany({
        where: {
          OR: [
            { id: item.salesOrderLineId },
            { parentLineId: item.salesOrderLineId },
          ],
        },
        data: {
          kitchenStatus: 'VOIDED',
          notes: `${item.salesOrderLine?.notes || ''} [VOID KDS: ${reason}]`.trim(),
          ...(isOrderDraft ? { quantity: 0, subtotal: 0, taxAmount: 0, packagingFee: 0 } : {}),
        },
      });

      // 3. Remove corresponding line from active PosCart so the customer is not billed for voided kitchen item
      if (isOrderDraft) {
        const activeCart = await tx.posCart.findFirst({
          where: {
            organizationId,
            outletId: item.ticket.salesOrder.outletId,
            status: 'ACTIVE',
            ...(item.ticket.salesOrder.tableId
              ? { tableId: item.ticket.salesOrder.tableId }
              : {}),
          },
          include: { lines: true },
        });

        if (activeCart) {
          const matchingCartLine = activeCart.lines.find(
            (cl) =>
              cl.productId === item.productId &&
              (cl.batchRound || 1) === item.ticket.roundNumber &&
              cl.kitchenStatus !== 'UNSENT',
          );
          if (matchingCartLine) {
            await tx.posCartLine.deleteMany({
              where: {
                OR: [
                  { id: matchingCartLine.id },
                  { parentLineId: matchingCartLine.id },
                ],
              },
            });
          }
        }
      }

      // 4. If item was already in COOKING / DONE / CHECKED or raw stock already deducted:
      //    NO AUTO-RESTOCK! Record in FoodWasteLog instead.
      let wasteLog: any = null;
      if (wasCookingOrBeyond) {
        const targetWhId =
          item.ticket.station.warehouseId || item.ticket.salesOrder.warehouseId;

        // Calculate unit cost from BoM KiT components or product basePurchasePrice
        let unitCost = Number(item.salesOrderLine?.unitCost || item.salesOrderLine?.product?.basePurchasePrice || 0);
        const rawBom = item.salesOrderLine?.product?.bomParent;
        if (rawBom && rawBom.bomType === 'KIT' && rawBom.items?.length) {
          const yieldQty = Math.max(0.0001, Number(rawBom.yieldQuantity || 1));
          const bomCost = rawBom.items.reduce(
            (sum, bi) => sum + (Number(bi.quantity || 0) / yieldQty) * Number(bi.product?.basePurchasePrice || 0),
            0,
          );
          if (bomCost > 0) unitCost = bomCost;
        }

        wasteLog = await tx.foodWasteLog.create({
          data: {
            organizationId,
            outletId: item.ticket.salesOrder.outletId,
            warehouseId: targetWhId,
            salesOrderId: item.ticket.salesOrder.orderNumber,
            productId: item.productId,
            variantId: item.variantId ?? null,
            quantity: item.quantity,
            unitCost,
            totalCost: item.quantity * unitCost,
            reason: `[VOID KDS - ${item.status}] ${reason}`,
            loggedByUserId: actorUserId,
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'kds.item.void',
        entityType: 'KitchenTicketItem',
        entityId: item.id,
        metadata: {
          ticketNumber: item.ticket.ticketNumber,
          orderNumber: item.ticket.salesOrder.orderNumber,
          productName: item.salesOrderLine?.product?.name,
          previousStatus: item.status,
          reason,
          recordedAsFoodWaste: Boolean(wasteLog),
          foodWasteLogId: wasteLog?.id ?? null,
        },
      });

      return {
        voided: true,
        itemId: item.id,
        previousStatus: item.status,
        noAutoRestockApplied: wasCookingOrBeyond,
        foodWasteLog: wasteLog,
        message: wasCookingOrBeyond
          ? `Item dibatalkan tanpa pengembalian stok otomatis (No Auto-Restock) dan dicatat ke Food Waste Log karena sudah masuk tahap ${item.status}.`
          : `Item dibatalkan sebelum dimasak (belum ada pemotongan bahan baku).`,
      };
    });
  }

  async listMenuAvailability(
    organizationId: string,
    outletId: string,
    search?: string,
  ) {
    await this.verifyOutlet(organizationId, outletId);

    const searchTrimmed = search?.trim() || '';

    const products = await this.prisma.product.findMany({
      where: {
        organizationId,
        isArchived: false,
        ...(searchTrimmed
          ? {
              OR: [
                { name: { contains: searchTrimmed } },
                { sku: { contains: searchTrimmed } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        sku: true,
        name: true,
        type: true,
        isAddon: true,
        baseSellingPrice: true,
        takeawayPackagingFee: true,
        category: { select: { id: true, name: true } },
        outletPrices: {
          where: { outletId },
          select: {
            id: true,
            sellingPrice: true,
            isActive: true,
            isSoldOut: true,
          },
        },
      },
      orderBy: [{ name: 'asc' }],
      take: 250,
    });

    const items = products.map((p) => {
      const op = p.outletPrices?.[0] ?? null;
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        type: p.type,
        isAddon: p.isAddon,
        categoryName: p.category?.name ?? 'Tanpa Kategori',
        sellingPrice: op?.sellingPrice ?? p.baseSellingPrice,
        takeawayPackagingFee: p.takeawayPackagingFee ?? 0,
        isSoldOut: Boolean(op?.isSoldOut),
        isActiveInOutlet: op?.isActive ?? true,
      };
    });

    return {
      outletId,
      totalItems: items.length,
      soldOutCount: items.filter((i) => i.isSoldOut).length,
      availableCount: items.filter((i) => !i.isSoldOut).length,
      items,
    };
  }

  async toggleMenuSoldOut(
    organizationId: string,
    actorUserId: string,
    productId: string,
    dto: ToggleMenuSoldOutDto,
  ) {
    await this.verifyOutlet(organizationId, dto.outletId);

    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId },
      select: { id: true, sku: true, name: true, baseSellingPrice: true },
    });
    if (!product) {
      throw new NotFoundException('Menu / Produk tidak ditemukan');
    }

    const updated = await this.prisma.productOutletPrice.upsert({
      where: {
        productId_outletId: {
          productId,
          outletId: dto.outletId,
        },
      },
      update: {
        isSoldOut: dto.isSoldOut,
      },
      create: {
        productId,
        outletId: dto.outletId,
        sellingPrice: product.baseSellingPrice,
        isActive: true,
        isSoldOut: dto.isSoldOut,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: dto.isSoldOut ? 'kds.menu.mark_sold_out_86' : 'kds.menu.mark_available',
      entityType: 'ProductOutletPrice',
      entityId: updated.id,
      metadata: {
        outletId: dto.outletId,
        productId: product.id,
        productName: product.name,
        isSoldOut: dto.isSoldOut,
      },
    });

    return {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      outletId: dto.outletId,
      isSoldOut: updated.isSoldOut,
    };
  }

  async listFoodWasteLogs(organizationId: string, query: FoodWasteLogQueryDto) {
    const logs = await this.prisma.foodWasteLog.findMany({
      where: {
        organizationId,
        ...(query.outletId ? { outletId: query.outletId } : {}),
        ...(query.search?.trim()
          ? {
              OR: [
                { reason: { contains: query.search.trim() } },
                { salesOrderId: { contains: query.search.trim() } },
                { product: { name: { contains: query.search.trim() } } },
              ],
            }
          : {}),
      },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            baseUom: { select: { id: true, code: true, name: true } },
          },
        },
        outlet: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        loggedBy: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const totalWasteCost = logs.reduce((sum, l) => sum + Number(l.totalCost || 0), 0);
    const totalWasteQty = logs.reduce((sum, l) => sum + Number(l.quantity || 0), 0);

    return {
      summary: {
        totalRecords: logs.length,
        totalWasteQty,
        totalWasteCost,
      },
      items: logs,
    };
  }

  // =========================================================================
  // M12-RESERVATIONS: RESTAURANT TABLE RESERVATIONS
  // =========================================================================

  async listReservations(organizationId: string, query: RestaurantReservationQueryDto) {
    let dateFilter: any = {};
    if (query.date) {
      const startOfDay = new Date(`${query.date}T00:00:00.000Z`);
      const endOfDay = new Date(`${query.date}T23:59:59.999Z`);
      dateFilter = {
        reservationTime: {
          gte: startOfDay,
          lte: endOfDay,
        },
      };
    }

    const where: any = {
      organizationId,
      ...(query.outletId ? { outletId: query.outletId } : {}),
      ...(query.status ? { status: query.status as any } : {}),
      ...(query.tableId ? { tableId: query.tableId } : {}),
      ...dateFilter,
      ...(query.search?.trim()
        ? {
            OR: [
              { reservationNo: { contains: query.search.trim() } },
              { customerName: { contains: query.search.trim() } },
              { customerPhone: { contains: query.search.trim() } },
              { customerEmail: { contains: query.search.trim() } },
              { table: { code: { contains: query.search.trim() } } },
            ],
          }
        : {}),
    };

    return this.prisma.restaurantReservation.findMany({
      where,
      include: {
        table: {
          select: {
            id: true,
            code: true,
            name: true,
            capacity: true,
            status: true,
            section: { select: { id: true, name: true } },
          },
        },
        customer: { select: { id: true, name: true, phone: true, email: true } },
        createdBy: { select: { id: true, displayName: true } },
      },
      orderBy: { reservationTime: 'asc' },
    });
  }

  async createReservation(
    organizationId: string,
    userId: string,
    dto: CreateRestaurantReservationDto,
  ) {
    const outlet = await this.verifyOutlet(organizationId, dto.outletId);
    if (outlet.outletType !== 'RESTAURANT') {
      throw new BadRequestException('Fitur reservasi meja hanya didukung untuk outlet bertipe Restoran.');
    }

    let table: any = null;
    if (dto.tableId) {
      table = await this.prisma.restaurantTable.findFirst({
        where: { id: dto.tableId, organizationId, outletId: dto.outletId, isActive: true },
        include: { section: true },
      });
      if (!table) {
        throw new NotFoundException('Meja yang dipilih tidak ditemukan di outlet ini.');
      }
    }

    const rsvDate = new Date(dto.reservationTime);
    if (isNaN(rsvDate.getTime())) {
      throw new BadRequestException('Format waktu reservasi tidak valid.');
    }

    const duration = dto.durationMinutes || 120;
    const rsvEnd = new Date(rsvDate.getTime() + duration * 60000);

    // Cek conflict meja jika tableId ditentukan
    if (table) {
      const conflict = await this.prisma.restaurantReservation.findFirst({
        where: {
          organizationId,
          tableId: table.id,
          status: { in: ['CONFIRMED', 'PENDING', 'SEATED'] as any },
          reservationTime: {
            gte: new Date(rsvDate.getTime() - 90 * 60000),
            lte: rsvEnd,
          },
        },
      });

      if (conflict) {
        throw new BadRequestException(
          `Meja ${table.code} telah memiliki reservasi aktif (#${conflict.reservationNo} a/n ${conflict.customerName}) pada waktu berdekatan.`,
        );
      }
    }

    const { startOfDay, dateStr } = getStartAndEndOfDayInTimezone(rsvDate, outlet.timezone || DEFAULT_OUTLET_TIMEZONE);
    const count = await this.prisma.restaurantReservation.count({
      where: {
        organizationId,
        createdAt: { gte: startOfDay },
      },
    });
    const reservationNo = `RSV-${dateStr}-${(count + 1).toString().padStart(4, '0')}`;

    const reservation = await this.prisma.restaurantReservation.create({
      data: {
        organizationId,
        outletId: dto.outletId,
        tableId: dto.tableId || null,
        customerId: dto.customerId || null,
        reservationNo,
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        customerEmail: dto.customerEmail || null,
        reservationTime: rsvDate,
        durationMinutes: duration,
        guestCount: dto.guestCount,
        status: TableReservationStatusEnum.CONFIRMED as any,
        depositAmount: dto.depositAmount || 0,
        depositPaid: dto.depositPaid ?? false,
        specialRequests: dto.specialRequests || null,
        notes: dto.notes || null,
        createdById: userId,
      },
      include: {
        table: {
          select: {
            id: true,
            code: true,
            name: true,
            capacity: true,
            section: { select: { id: true, name: true } },
          },
        },
      },
    });

    // Jika reservasi untuk hari ini dan meja dipilih, tandai meja RESERVED jika AVAILABLE
    const now = new Date();
    const isToday = rsvDate.toDateString() === now.toDateString();
    if (table && isToday && table.status === 'AVAILABLE') {
      await this.prisma.restaurantTable.update({
        where: { id: table.id },
        data: { status: 'RESERVED' },
      });
    }

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CREATE',
      entityType: 'RestaurantReservation',
      entityId: reservation.id,
      metadata: {
        reservationNo,
        customerName: dto.customerName,
        tableCode: table?.code,
        guestCount: dto.guestCount,
      },
    });

    return reservation;
  }

  async getReservationById(organizationId: string, id: string) {
    const reservation = await this.prisma.restaurantReservation.findFirst({
      where: { id, organizationId },
      include: {
        table: {
          select: {
            id: true,
            code: true,
            name: true,
            capacity: true,
            status: true,
            section: { select: { id: true, name: true } },
          },
        },
        customer: true,
        createdBy: { select: { id: true, displayName: true } },
      },
    });
    if (!reservation) {
      throw new NotFoundException('Data reservasi tidak ditemukan.');
    }
    return reservation;
  }

  async updateReservation(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateRestaurantReservationDto,
  ) {
    const existing = await this.prisma.restaurantReservation.findFirst({
      where: { id, organizationId },
      include: { table: true },
    });
    if (!existing) {
      throw new NotFoundException('Data reservasi tidak ditemukan.');
    }

    const updated = await this.prisma.restaurantReservation.update({
      where: { id },
      data: {
        ...(dto.tableId !== undefined ? { tableId: dto.tableId || null } : {}),
        ...(dto.customerId !== undefined ? { customerId: dto.customerId || null } : {}),
        ...(dto.customerName ? { customerName: dto.customerName } : {}),
        ...(dto.customerPhone ? { customerPhone: dto.customerPhone } : {}),
        ...(dto.customerEmail !== undefined ? { customerEmail: dto.customerEmail } : {}),
        ...(dto.reservationTime ? { reservationTime: new Date(dto.reservationTime) } : {}),
        ...(dto.durationMinutes ? { durationMinutes: dto.durationMinutes } : {}),
        ...(dto.guestCount ? { guestCount: dto.guestCount } : {}),
        ...(dto.depositAmount !== undefined ? { depositAmount: dto.depositAmount } : {}),
        ...(dto.depositPaid !== undefined ? { depositPaid: dto.depositPaid } : {}),
        ...(dto.specialRequests !== undefined ? { specialRequests: dto.specialRequests } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
      include: {
        table: { select: { id: true, code: true, name: true, capacity: true } },
        customer: { select: { id: true, name: true, phone: true, email: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE',
      entityType: 'RestaurantReservation',
      entityId: id,
      metadata: { reservationNo: existing.reservationNo },
    });

    return updated;
  }

  async updateReservationStatus(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateReservationStatusDto,
  ) {
    const existing = await this.prisma.restaurantReservation.findFirst({
      where: { id, organizationId },
      include: { table: true },
    });
    if (!existing) {
      throw new NotFoundException('Data reservasi tidak ditemukan.');
    }

    const updated = await this.prisma.restaurantReservation.update({
      where: { id },
      data: {
        status: dto.status as any,
        notes: dto.notes
          ? existing.notes
            ? `${existing.notes} | ${dto.notes}`
            : dto.notes
          : existing.notes,
      },
      include: { table: true },
    });

    // Otomatisasi status meja terkait
    if (existing.tableId) {
      if (
        (dto.status === TableReservationStatusEnum.CANCELLED ||
          dto.status === TableReservationStatusEnum.NO_SHOW) &&
        existing.table?.status === 'RESERVED'
      ) {
        await this.prisma.restaurantTable.update({
          where: { id: existing.tableId },
          data: { status: 'AVAILABLE' },
        });
      } else if (
        dto.status === TableReservationStatusEnum.CONFIRMED &&
        existing.table?.status === 'AVAILABLE'
      ) {
        const isToday =
          new Date(existing.reservationTime).toDateString() === new Date().toDateString();
        if (isToday) {
          await this.prisma.restaurantTable.update({
            where: { id: existing.tableId },
            data: { status: 'RESERVED' },
          });
        }
      }
    }

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'UPDATE_STATUS',
      entityType: 'RestaurantReservation',
      entityId: id,
      metadata: {
        fromStatus: existing.status,
        toStatus: dto.status,
        reservationNo: existing.reservationNo,
      },
    });

    return updated;
  }

  async checkInReservation(
    organizationId: string,
    userId: string,
    id: string,
    dto: CheckInReservationDto,
  ) {
    const existing = await this.prisma.restaurantReservation.findFirst({
      where: { id, organizationId },
      include: { table: true, outlet: true },
    });
    if (!existing) {
      throw new NotFoundException('Data reservasi tidak ditemukan.');
    }

    const targetTableId = dto.tableId || existing.tableId;
    if (!targetTableId) {
      throw new BadRequestException('Pilih meja yang akan ditempati oleh tamu sebelum check-in.');
    }

    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: targetTableId, organizationId },
    });
    if (!table) {
      throw new NotFoundException('Meja tidak ditemukan.');
    }

    // Update reservasi menjadi SEATED
    const updatedReservation = await this.prisma.restaurantReservation.update({
      where: { id },
      data: {
        tableId: targetTableId,
        status: TableReservationStatusEnum.SEATED as any,
      },
      include: { table: true },
    });

    // Update meja menjadi OCCUPIED
    await this.prisma.restaurantTable.update({
      where: { id: targetTableId },
      data: {
        status: 'OCCUPIED',
        occupiedSince: new Date(),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: userId,
      action: 'CHECK_IN',
      entityType: 'RestaurantReservation',
      entityId: id,
      metadata: {
        reservationNo: existing.reservationNo,
        tableCode: table.code,
        customerName: existing.customerName,
      },
    });

    return {
      message: `Tamu a/n ${existing.customerName} berhasil check-in di Meja ${table.code}.`,
      reservation: updatedReservation,
      table: { id: table.id, code: table.code, status: 'OCCUPIED' },
    };
  }
}


