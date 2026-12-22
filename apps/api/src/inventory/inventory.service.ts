import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { getStartAndEndOfDayInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';
import { AuditService } from '../audit/audit.service';
import { CompanyService } from '../company/company.service';
import {
  BulkStockAdjustmentDto,
  CreateProductLotDto,
  CreateStockOpnameDto,
  ImportStockOpnameDto,
  UpdateStockOpnameDto,
  ReconcileStockOpnameDto,
  RecordStockMovementDto,
  ReleaseReservationDto,
  ReserveStockDto,
  StockMovementTypeEnum,
} from './inventory.dto';

function parseSafeExpiryDate(dateVal: string | Date | null | undefined): Date | null {
  if (!dateVal) return null;
  if (dateVal instanceof Date) return dateVal;
  const str = String(dateVal).trim();
  if (!str) return null;
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, y, m, d] = match;
    return new Date(`${y}-${m}-${d}T12:00:00.000Z`);
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

@Injectable()
export class InventoryService {
  /** ANM-49: tipe mutasi yang boleh dicatat manual (semuanya tunduk pada kebijakan stockAdjustment). */
  static readonly MANUAL_MOVEMENT_TYPES = ['ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'IN', 'OUT'];

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
  ) {}

  // -------------------------------------------------------------------------
  // PRODUCT LOTS
  // -------------------------------------------------------------------------

  async createLot(organizationId: string, actorUserId: string, dto: CreateProductLotDto) {
    const product = await this.db.product.findFirst({
      where: { id: dto.productId, organizationId },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const existing = await this.db.productLot.findFirst({
      where: {
        organizationId,
        productId: dto.productId,
        lotNumber: dto.lotNumber,
      },
    });
    if (existing) {
      return existing;
    }

    const lot = await this.db.productLot.create({
      data: {
        organizationId,
        productId: dto.productId,
        variantId: dto.variantId ?? null,
        lotNumber: dto.lotNumber,
        manufactureDate: dto.manufactureDate ? new Date(dto.manufactureDate) : null,
        expiryDate: parseSafeExpiryDate(dto.expiryDate),
        supplierId: dto.supplierId ?? null,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'product_lot.create',
      entityType: 'ProductLot',
      entityId: lot.id,
      metadata: { ...dto },
    });

    return lot;
  }

  async listLots(organizationId: string, productId: string, warehouseId?: string, variantId?: string) {
    const where: any = { organizationId, productId };
    if (variantId) {
      if (variantId === '__PARENT__') {
        where.variantId = null;
      } else {
        where.variantId = variantId;
      }
    }

    const lots = await this.db.productLot.findMany({
      where,
      include: {
        stockBalances: warehouseId ? { where: { warehouseId } } : true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return lots.map((lot) => {
      const balance = lot.stockBalances?.[0];
      return {
        id: lot.id,
        organizationId: lot.organizationId,
        productId: lot.productId,
        variantId: lot.variantId || null,
        lotNumber: lot.lotNumber,
        manufactureDate: lot.manufactureDate,
        expiryDate: lot.expiryDate,
        supplierId: lot.supplierId,
        createdAt: lot.createdAt,
        qtyOnHand: balance?.qtyOnHand ?? 0,
        qtyAvailable: balance?.qtyAvailable ?? 0,
        qtyReserved: balance?.qtyReserved ?? 0,
      };
    });
  }

  // -------------------------------------------------------------------------
  // STOCK MOVEMENT LEDGER (IMMUTABLE APPEND-ONLY)
  // -------------------------------------------------------------------------

  async recordMovement(
    organizationId: string,
    actorUserId: string,
    dto: RecordStockMovementDto,
    tx?: any,
    opts?: { uomRatio?: number | null; manualEntry?: boolean },
  ) {
    const client = tx || this.db;
    // ANM-49: entri manual (menu Mutasi Stok / impor) hanya boleh tipe penyesuaian; tipe dokumen sistem
    // (POS_SALE, PO_RECEIPT, TRANSFER_*, dll.) wajib lewat dokumen sumbernya.
    if (opts?.manualEntry && !InventoryService.MANUAL_MOVEMENT_TYPES.includes(String(dto.movementType))) {
      throw new BadRequestException(
        `Tipe mutasi ${dto.movementType} tidak dapat dicatat manual. Gunakan dokumen sumbernya (penjualan, penerimaan, transfer, dll.).`,
      );
    }
    const product = await client.product.findFirst({
      where: { id: dto.productId, organizationId },
      include: { category: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // STORABLE only: Skip stock movement for CONSUMABLE and SERVICE items
    if (product.type !== 'STORABLE') {
      return {
        skipped: true,
        reason: `Product type ${product.type} is not storable`,
      };
    }

    // Produk non-lot: jangan buat lot baru dari nomor lot yang dikirim
    // (lotId lama tetap dihormati agar saldo ber-lot warisan tetap rekonsiliasi)
    if (!product.isLotTracked) {
      dto.lotNumber = undefined;
    }

    // Handle new lot creation if lotNumber is provided
    if (dto.lotNumber && dto.lotNumber.trim()) {
      const trimmedLotNumber = dto.lotNumber.trim();
      let lot = await client.productLot.findFirst({
        where: {
          organizationId,
          productId: product.id,
          lotNumber: trimmedLotNumber,
        },
      });
      if (lot) {
        dto.lotId = lot.id;
        if (dto.expiryDate && !lot.expiryDate) {
          await client.productLot.update({
            where: { id: lot.id },
            data: { expiryDate: parseSafeExpiryDate(dto.expiryDate) },
          });
        }
      } else {
        const newLot = await client.productLot.create({
          data: {
            organizationId,
            productId: product.id,
            variantId: dto.variantId || null,
            lotNumber: trimmedLotNumber,
            expiryDate: parseSafeExpiryDate(dto.expiryDate),
          },
        });
        dto.lotId = newLot.id;
      }
    }

    // Variant tracking invariant validation
    if (product.hasVariants && !dto.variantId) {
      const activeVariantsCount = await client.productVariant.count({
        where: { productId: product.id, organizationId, isActive: true },
      });
      if (activeVariantsCount > 0) {
        // Allow reconciliation / adjustment on existing legacy parent stock (e.g. stock opname or manual adjustment)
        const parentBalance = await client.stockBalance.findFirst({
          where: {
            organizationId,
            warehouseId: dto.warehouseId,
            productId: product.id,
            variantId: null,
          },
        });
        const hasExistingParentStock = parentBalance && Math.abs(parentBalance.qtyOnHand) > 0.0001;
        const isLegacyParentReconciliation =
          hasExistingParentStock &&
          (dto.referenceType === 'STOCK_OPNAME' ||
            dto.movementType === 'OPNAME_ADJUSTMENT' ||
            dto.movementType === 'ADJUSTMENT_IN' ||
            dto.movementType === 'ADJUSTMENT_OUT' ||
            dto.referenceType === 'MANUAL_ADJUSTMENT');

        if (!isLegacyParentReconciliation) {
          throw new BadRequestException(
            `Produk "${product.name}" memiliki varian. Pemilihan varian wajib dilakukan sebelum mutasi stok.`,
          );
        }
      }
    }

    // Lot tracking invariant validation
    if (product.isLotTracked && !dto.lotId) {
      if (dto.referenceType === 'STOCK_OPNAME') {
        let lot = await client.productLot.findFirst({
          where: { productId: product.id, organizationId, ...(dto.variantId ? { variantId: dto.variantId } : {}) },
          orderBy: [{ createdAt: 'desc' }],
        });
        if (!lot) {
          const varSku = dto.variantId
            ? (await client.productVariant.findUnique({ where: { id: dto.variantId } }))?.sku
            : null;
          const cleanCode = (varSku || product.sku || product.code || 'OPN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
          lot = await client.productLot.create({
            data: {
              organizationId,
              productId: product.id,
              variantId: dto.variantId || null,
              lotNumber: `LOT-${cleanCode}-${Date.now().toString().slice(-4)}`,
              expiryDate: this.resolveAutoLotExpiry(product, dto.expiryDate),
            },
          });
        }
        dto.lotId = lot.id;
      } else {
        throw new BadRequestException(`Produk ${product.name} wajib memilih nomor lot yang ada atau memasukkan nomor lot baru.`);
      }
    }

    // Expiry tracking invariant validation
    if (product.isExpiryTracked && dto.lotId) {
      const lot = await client.productLot.findFirst({
        where: { id: dto.lotId, organizationId },
      });
      const isOutflow = ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN', 'MANUFACTURE_OUT', 'KITCHEN_CONSUME', 'FOOD_WASTE'].includes(dto.movementType);
      if (!isOutflow && lot?.expiryDate && new Date(lot.expiryDate) < new Date()) {
        throw new BadRequestException(`Lot ${lot.lotNumber} sudah kedaluwarsa pada ${lot.expiryDate.toISOString().slice(0, 10)}`);
      }
    }

    // Resolve negative stock policy: Outlet setting override > Product setting > Organization setting
    const blockNegativeStock = await this.resolveBlockNegativeStock(organizationId, dto.warehouseId, product);

    // Get current balance
    const currentBalance = await client.stockBalance.findFirst({
      where: {
        organizationId,
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        variantId: dto.variantId ?? null,
        lotId: dto.lotId ?? null,
      },
    });

    // Resolve UoM Conversion to Base UoM (Stock ledger and balances are ALWAYS recorded in Base UOM)
    let qtyInBase = dto.quantity;
    let unitCostInBase = dto.unitCost ?? product.basePurchasePrice;

    if (dto.uomId && dto.uomId !== product.baseUomId) {
      // ANM-05: snapshot rasio baris dokumen (bila dikirim) diutamakan daripada master
      const ratio = await this.lineUomRatio(client, product, dto.uomId, opts?.uomRatio);
      qtyInBase = dto.quantity * ratio;
      unitCostInBase = unitCostInBase / ratio;
    }

    const isOutType = ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN', 'MANUFACTURE_OUT', 'KITCHEN_CONSUME', 'FOOD_WASTE'].includes(dto.movementType);
    const signedQuantity = isOutType ? -Math.abs(qtyInBase) : qtyInBase;

    const currentQtyOnHand = currentBalance?.qtyOnHand ?? 0;
    const currentQtyReserved = currentBalance?.qtyReserved ?? 0;
    const newQtyOnHand = currentQtyOnHand + signedQuantity;

    // Negative stock policy check
    if (blockNegativeStock && newQtyOnHand < 0) {
      throw new BadRequestException(
        `Insufficient stock for product ${product.name} (Current: ${currentQtyOnHand}, Requested: ${dto.quantity}${dto.uomId && dto.uomId !== product.baseUomId ? ` [Base: ${qtyInBase}]` : ''}, Resulting: ${newQtyOnHand})`,
      );
    }

    // Stock adjustment supervisor PIN and role check
    // ANM-49: mutasi manual IN/OUT juga penyesuaian stok → ikut kebijakan stockAdjustment yang sama.
    if (dto.movementType?.includes('ADJUSTMENT') || opts?.manualEntry) {
      const warehouse = await client.warehouse.findUnique({ where: { id: dto.warehouseId } });
      const policy = await this.companyService.getApprovalSettingsPolicy(organizationId, warehouse?.outletId || undefined);
      const adjConfig = policy?.stockAdjustment;

      if (adjConfig?.required) {
        const allowedRoles: string[] = (adjConfig.allowedRoleCodes && adjConfig.allowedRoleCodes.length > 0)
          ? adjConfig.allowedRoleCodes.map((r: string) => r.toUpperCase())
          : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SUPERVISOR', 'STORE_MANAGER'];

        const authResult = await this.companyService.verifyRolePin(
          organizationId,
          dto.supervisorPin,
          allowedRoles,
          dto.supervisorUserId,
          { warehouseId: dto.warehouseId },
        );

        if (!authResult.authorized) {
          throw new ForbiddenException(
            `Penyesuaian stok memerlukan PIN Supervisor dari jabatan/role terpilih: ${allowedRoles.join(', ')}`,
          );
        }
      }
    }

    const unitCost = unitCostInBase;
    const totalCost = Math.abs(signedQuantity) * unitCost;

    const supervisorNote = dto.supervisorUserId ? ` [Disetujui Supervisor: ${dto.supervisorUserId}]` : '';
    const fullNotes = dto.notes ? `${dto.notes}${supervisorNote}` : (supervisorNote ? supervisorNote.trim() : null);

    // Append to immutable ledger
    const movement = await client.stockMovement.create({
      data: {
        organizationId,
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        variantId: dto.variantId ?? null,
        lotId: dto.lotId ?? null,
        movementType: dto.movementType,
        quantity: signedQuantity,
        unitCost,
        totalCost,
        referenceType: dto.referenceType ?? 'MANUAL',
        referenceId: dto.referenceId ?? null,
        notes: fullNotes,
        actorUserId,
      },
    });

    // Update aggregated StockBalance (Moving Average Cost calculation)
    let newAvgCost = currentBalance?.avgCost ?? unitCost;
    if (signedQuantity > 0) {
      if (currentQtyOnHand <= 0) {
        newAvgCost = unitCost;
      } else {
        const currentValuation = currentQtyOnHand * (currentBalance?.avgCost ?? 0);
        const addedValuation = signedQuantity * unitCost;
        newAvgCost = newQtyOnHand > 0 ? (currentValuation + addedValuation) / newQtyOnHand : unitCost;
      }
    }

    const newQtyAvailable = newQtyOnHand - currentQtyReserved;

    if (currentBalance) {
      await client.stockBalance.update({
        where: { id: currentBalance.id },
        data: {
          qtyOnHand: newQtyOnHand,
          qtyAvailable: newQtyAvailable,
          avgCost: newAvgCost,
        },
      });
    } else {
      await client.stockBalance.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          productId: dto.productId,
          variantId: dto.variantId ?? null,
          lotId: dto.lotId ?? null,
          qtyOnHand: newQtyOnHand,
          qtyReserved: currentQtyReserved,
          qtyAvailable: newQtyAvailable,
          avgCost: newAvgCost,
        },
      });
    }

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'stock_movement.record',
      entityType: 'StockMovement',
      entityId: movement.id,
      metadata: {
        ...dto,
        authorizedByUserId: dto.supervisorUserId || actorUserId,
      },
    });

    return movement;
  }

  // -------------------------------------------------------------------------
  // BULK STOCK ADJUSTMENT (IMPORT)
  // -------------------------------------------------------------------------

  async bulkAdjustMovements(
    organizationId: string,
    actorUserId: string,
    dto: BulkStockAdjustmentDto,
    canAccessWarehouse?: (wh: { outletId: string | null }) => boolean,
  ) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Daftar baris penyesuaian stok tidak boleh kosong.');
    }

    // ANM-49: PIN & peran diverifikasi per baris oleh recordMovement sesuai kebijakan stockAdjustment outlet
    // gudang masing-masing (dulu ada pra-cek dengan daftar peran tetap tanpa cakupan outlet).

    // Preload warehouses and products for quick lookup
    const [warehouses, products] = await Promise.all([
      this.db.warehouse.findMany({ where: { organizationId } }),
      this.db.product.findMany({ where: { organizationId } }),
    ]);

    const warehouseMap = new Map<string, any>();
    warehouses.forEach((w) => {
      warehouseMap.set(w.id, w);
      warehouseMap.set(w.code.toLowerCase(), w);
      warehouseMap.set(w.name.toLowerCase(), w);
    });

    const productMap = new Map<string, any>();
    products.forEach((p) => {
      productMap.set(p.id, p);
      if (p.sku) productMap.set(p.sku.toLowerCase(), p);
      if (p.code) productMap.set(p.code.toLowerCase(), p);
      if (p.barcode) productMap.set(p.barcode.toLowerCase(), p);
    });

    const results: any[] = [];
    const errors: string[] = [];

    for (let i = 0; i < dto.items.length; i++) {
      const item = dto.items[i];
      if (!item) continue;
      const rowNum = i + 1;

      // Resolve warehouse
      let wh = null;
      if (item.warehouseId && warehouseMap.has(item.warehouseId)) {
        wh = warehouseMap.get(item.warehouseId);
      } else if (item.warehouseCode && warehouseMap.has(item.warehouseCode.toLowerCase())) {
        wh = warehouseMap.get(item.warehouseCode.toLowerCase());
      }
      if (!wh) {
        errors.push(`Baris ${rowNum}: Gudang tidak ditemukan (${item.warehouseCode || item.warehouseId || 'kosong'})`);
        continue;
      }
      // ANM-49: gudang wajib termasuk akses user
      if (canAccessWarehouse && !canAccessWarehouse(wh)) {
        errors.push(`Baris ${rowNum}: Anda tidak memiliki akses ke gudang ${wh.name}`);
        continue;
      }

      // Resolve product
      let prd = null;
      if (item.productId && productMap.has(item.productId)) {
        prd = productMap.get(item.productId);
      } else if (item.sku && productMap.has(item.sku.toLowerCase())) {
        prd = productMap.get(item.sku.toLowerCase());
      } else if (item.barcode && productMap.has(item.barcode.toLowerCase())) {
        prd = productMap.get(item.barcode.toLowerCase());
      }
      if (!prd) {
        errors.push(`Baris ${rowNum}: Produk tidak ditemukan (${item.sku || item.barcode || item.productId || 'kosong'})`);
        continue;
      }

      try {
        const movementType = (item.movementType === StockMovementTypeEnum.ADJUSTMENT_OUT || (item.movementType as string) === 'OUT' || (item.movementType as string) === 'ADJUSTMENT_OUT')
          ? StockMovementTypeEnum.ADJUSTMENT_OUT
          : StockMovementTypeEnum.ADJUSTMENT_IN;

        const recordDto: RecordStockMovementDto = {
          warehouseId: wh.id,
          productId: prd.id,
          variantId: item.variantId,
          movementType,
          quantity: Math.abs(item.quantity),
          unitCost: item.unitCost !== undefined && item.unitCost !== null && item.unitCost >= 0 ? item.unitCost : prd.basePurchasePrice,
          referenceType: 'MANUAL_ADJUSTMENT',
          referenceId: item.referenceId || `ADJ-IMP-${Date.now().toString().slice(-6)}`,
          notes: item.notes || 'Import Penyesuaian Stok Massal',
          lotId: item.lotId,
          lotNumber: item.lotNumber,
          expiryDate: item.expiryDate,
          supervisorUserId: dto.supervisorUserId,
          supervisorPin: dto.supervisorPin,
        };

        const res = await this.recordMovement(organizationId, actorUserId, recordDto, undefined, { manualEntry: true });
        results.push(res);
      } catch (err: any) {
        errors.push(`Baris ${rowNum} (${prd.name}): ${err.message || 'Gagal memproses penyesuaian'}`);
      }
    }

    if (results.length === 0 && errors.length > 0) {
      throw new BadRequestException({
        message: 'Gagal meng-import penyesuaian stok. Periksa kesalahan berikut:',
        errors,
      });
    }

    return {
      success: true,
      count: results.length,
      errors: errors.length > 0 ? errors : undefined,
      message: `Berhasil mencatat ${results.length} penyesuaian stok.${errors.length > 0 ? ` (${errors.length} baris gagal)` : ''}`,
    };
  }

  // -------------------------------------------------------------------------
  // RECALCULATE STOCK BALANCE FROM LEDGER
  // -------------------------------------------------------------------------

  async recalculateBalance(
    organizationId: string,
    warehouseId: string,
    productId: string,
    lotId?: string,
    variantId?: string | null,
  ) {
    const movements = await this.db.stockMovement.findMany({
      where: {
        organizationId,
        warehouseId,
        productId,
        variantId: variantId ?? null,
        lotId: lotId ?? null,
      },
      orderBy: { createdAt: 'asc' },
    });

    let qtyOnHand = 0;
    let avgCost = 0;

    for (const m of movements) {
      const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN', 'MANUFACTURE_OUT', 'KITCHEN_CONSUME', 'FOOD_WASTE'].includes(m.movementType);
      const absQty = Math.abs(m.quantity);
      const delta = isOut ? -absQty : absQty;
      const unitCost = m.unitCost || 0;

      if (delta > 0) {
        const currentValuation = qtyOnHand > 0 ? qtyOnHand * avgCost : 0;
        const addedValuation = delta * unitCost;
        qtyOnHand += delta;
        avgCost = qtyOnHand > 0 ? (currentValuation + addedValuation) / qtyOnHand : unitCost;
      } else {
        qtyOnHand += delta;
        if (qtyOnHand <= 0 && avgCost === 0) {
          avgCost = unitCost;
        }
      }
    }

    // Get active reservations
    const reservations = await this.db.stockReservation.findMany({
      where: {
        organizationId,
        warehouseId,
        productId,
        variantId: variantId ?? null,
        lotId: lotId ?? null,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
    });

    const qtyReserved = reservations.reduce((sum: number, r: { qtyReserved: number }) => sum + r.qtyReserved, 0);
    const qtyAvailable = qtyOnHand - qtyReserved;

    const existingBalance = await this.db.stockBalance.findFirst({
      where: {
        organizationId,
        warehouseId,
        productId,
        variantId: variantId ?? null,
        lotId: lotId ?? null,
      },
    });

    if (existingBalance) {
      return this.db.stockBalance.update({
        where: { id: existingBalance.id },
        data: {
          qtyOnHand,
          qtyReserved,
          qtyAvailable,
          avgCost,
        },
      });
    } else {
      return this.db.stockBalance.create({
        data: {
          organizationId,
          warehouseId,
          productId,
          variantId: variantId ?? null,
          lotId: lotId ?? null,
          qtyOnHand,
          qtyReserved,
          qtyAvailable,
          avgCost,
        },
      });
    }
  }

  // -------------------------------------------------------------------------
  // STOCK ALLOCATION POLICY ENGINE (FIFO / FEFO / LIFO)
  // -------------------------------------------------------------------------

  async allocateStock(
    organizationId: string,
    warehouseId: string,
    productId: string,
    qtyNeeded: number,
    variantId?: string | null,
    tx?: any,
  ) {
    const client = tx || this.db;
    const product = await client.product.findFirst({
      where: { id: productId, organizationId },
      include: { category: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product.type !== 'STORABLE') {
      return [{ lotId: null, qtyAllocated: qtyNeeded, avgCost: product.basePurchasePrice }];
    }

    // -------------------------------------------------------------------------
    // Determine allocation policy using correct specificity hierarchy:
    //   Level 1 — Product      (most specific, overrides everything — optional)
    //   Level 2 — Category     (overrides outlet — optional)
    //   Level 3 — Outlet       (always set, guaranteed fallback)
    //
    // NOTE: isExpiryTracked does NOT force FEFO — the configured policy wins.
    //       Administrators should set FEFO explicitly on expiry-tracked products/categories.
    // -------------------------------------------------------------------------

    // Load warehouse → outlet in a single round-trip (outlet.allocationPolicy is always set)
    const warehouse = await client.warehouse.findUnique({
      where: { id: warehouseId },
      include: { outlet: true },
    });

    let policy: string;
    if (product.allocationPolicy) {
      // Level 1: Product-specific override (most specific)
      policy = product.allocationPolicy;
    } else if (product.category?.allocationPolicy) {
      // Level 2: Category-wide override
      policy = product.category.allocationPolicy;
    } else {
      // Level 3: Outlet default — always set, guaranteed fallback
      policy = warehouse?.outlet?.allocationPolicy ?? 'FIFO';
    }

    // Fetch available stock balances per lot
    const rawBalances = await client.stockBalance.findMany({
      where: {
        organizationId,
        warehouseId,
        productId,
        ...(variantId ? { variantId } : {}),
        qtyAvailable: { gt: 0 },
      },
      include: { lot: true },
    });

    // Lot kedaluwarsa tidak dialokasikan otomatis (keluarkan lewat waste/adjustment)
    const now = Date.now();
    const balances = rawBalances.filter(
      (b: any) => !(b.lot?.expiryDate && new Date(b.lot.expiryDate).getTime() < now),
    );
    const expiredLotCount = rawBalances.length - balances.length;

    // Sort balances according to policy
    if (policy === 'FEFO') {
      balances.sort((a: any, b: any) => {
        const dateA = a.lot?.expiryDate ? new Date(a.lot.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
        const dateB = b.lot?.expiryDate ? new Date(b.lot.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
        return dateA - dateB;
      });
    } else if (policy === 'FIFO') {
      balances.sort((a: any, b: any) => {
        const dateA = a.lot?.createdAt ? new Date(a.lot.createdAt).getTime() : 0;
        const dateB = b.lot?.createdAt ? new Date(b.lot.createdAt).getTime() : 0;
        return dateA - dateB;
      });
    } else if (policy === 'LIFO') {
      balances.sort((a: any, b: any) => {
        const dateA = a.lot?.createdAt ? new Date(a.lot.createdAt).getTime() : 0;
        const dateB = b.lot?.createdAt ? new Date(b.lot.createdAt).getTime() : 0;
        return dateB - dateA;
      });
    }

    let remaining = qtyNeeded;
    const allocations: Array<{ lotId: string | null; qtyAllocated: number; avgCost: number }> = [];

    for (const b of balances) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, b.qtyAvailable);
      allocations.push({
        lotId: b.lotId,
        qtyAllocated: take,
        avgCost: b.avgCost,
      });
      remaining -= take;
    }

    if (remaining > 0) {
      const blockNegativeStock = await this.resolveBlockNegativeStock(organizationId, warehouseId, product);
      if (blockNegativeStock) {
        throw new BadRequestException(
          `Stok ${product.name} tidak cukup. Dibutuhkan: ${qtyNeeded}, tersedia: ${qtyNeeded - remaining}` +
            (expiredLotCount > 0 ? ` (${expiredLotCount} lot kedaluwarsa tidak dialokasikan)` : ''),
        );
      }
      // If negative stock allowed, allocate remaining from default
      allocations.push({
        lotId: null,
        qtyAllocated: remaining,
        avgCost: product.basePurchasePrice,
      });
    }

    return allocations;
  }

  /**
   * ANM-05: rasio UoM sebuah baris transaksi. Snapshot di baris (uomRatio) diutamakan agar
   * perubahan master tidak mengubah histori; baris lama tanpa snapshot memakai master.
   */
  async lineUomRatio(
    client: any,
    product: { id: string; name: string; baseUomId: string | null },
    uomId: string | null | undefined,
    snapshot?: number | null,
  ): Promise<number> {
    if (snapshot !== null && snapshot !== undefined && Number(snapshot) > 0) return Number(snapshot);
    return this.resolveUomRatio(client, product, uomId);
  }

  /**
   * Expiry untuk lot yang dibuat otomatis (opname/penyesuaian), ANM-13:
   * tanggal input pengguna > hari ini + masa simpan produk (shelfLifeDays).
   * Produk ber-expiry tanpa keduanya ditolak; produk tanpa expiry tidak diberi tanggal fiktif.
   */
  resolveAutoLotExpiry(
    product: { name: string; isExpiryTracked?: boolean | null; shelfLifeDays?: number | null },
    explicitExpiry?: string | Date | null,
  ): Date | null {
    const parsed = explicitExpiry ? parseSafeExpiryDate(explicitExpiry as any) : null;
    if (parsed) return parsed;
    if (product.shelfLifeDays && product.shelfLifeDays > 0) {
      const exp = new Date();
      exp.setDate(exp.getDate() + product.shelfLifeDays);
      return exp;
    }
    if (product.isExpiryTracked) {
      throw new BadRequestException(
        `Produk ${product.name} wajib memiliki tanggal kedaluwarsa. Isi tanggal kedaluwarsa lot atau atur masa simpan di master produk.`,
      );
    }
    return null;
  }

  /**
   * Lot yang terpakai untuk sebuah baris pesanan (traceability food waste):
   * lotId baris bila ada, jika tidak dari mutasi keluar (KITCHEN_CONSUME/POS_SALE) baris tersebut.
   */
  async resolveConsumedLotId(
    client: any,
    organizationId: string,
    salesOrderLineId: string | null | undefined,
    productId: string,
    lineLotId?: string | null,
  ): Promise<string | null> {
    if (lineLotId) return lineLotId;
    if (!salesOrderLineId) return null;
    const mv = await (client || this.db).stockMovement.findFirst({
      where: {
        organizationId,
        productId,
        referenceId: salesOrderLineId,
        lotId: { not: null },
        quantity: { lt: 0 },
      },
      orderBy: { createdAt: 'desc' },
      select: { lotId: true },
    });
    return mv?.lotId ?? null;
  }

  /**
   * Rasio konversi dari `uomId` ke UoM dasar produk, diambil dari master ProductUomConversion.
   * Mendukung rantai konversi (mis. BOX -> PACK -> PCS). Melempar error bila konversi tidak terdaftar.
   */
  async resolveUomRatio(
    client: any,
    product: { id: string; name: string; baseUomId: string | null },
    uomId?: string | null,
  ): Promise<number> {
    if (!uomId || !product.baseUomId || uomId === product.baseUomId) return 1;

    const conversions = await (client || this.db).productUomConversion.findMany({
      where: { productId: product.id },
    });

    // Telusuri rantai fromUom -> toUom sampai UoM dasar (maks. 5 tingkat, cegah siklus)
    let ratio = 1;
    let current: string = uomId;
    const visited = new Set<string>();
    for (let depth = 0; depth < 5 && current !== product.baseUomId; depth++) {
      visited.add(current);
      const candidates = conversions.filter(
        (c: any) => c.fromUomId === current && Number(c.conversionRatio) > 0 && !visited.has(c.toUomId),
      );
      const step = candidates.find((c: any) => c.toUomId === product.baseUomId) ?? candidates[0];
      if (!step) break;
      ratio *= Number(step.conversionRatio);
      current = step.toUomId;
    }

    if (current !== product.baseUomId) {
      throw new BadRequestException(
        `Satuan yang dipilih belum memiliki konversi ke satuan dasar untuk produk '${product.name}'. Daftarkan konversinya di master produk.`,
      );
    }
    return ratio;
  }

  /**
   * Estimasi HPP 1 porsi menu dari resep BoM KIT (untuk FoodWasteLog): qty bahan dikonversi ke UoM dasar
   * sebelum dikalikan basePurchasePrice (harga per UoM dasar). Konversi yang tidak ada tidak memblokir void/retur.
   */
  async kitBomUnitCost(
    client: any,
    bom: { yieldQuantity?: number | null; items?: Array<{ quantity: number; uomId?: string | null; product?: any }> },
  ): Promise<number> {
    const yieldQty = Math.max(0.0001, Number(bom.yieldQuantity || 1));
    let total = 0;
    for (const bi of bom.items || []) {
      if (!bi.product) continue;
      let ratio = 1;
      try {
        ratio = await this.resolveUomRatio(client, bi.product, bi.uomId);
      } catch {
        ratio = 1;
      }
      total += (Number(bi.quantity || 0) * ratio / yieldQty) * Number(bi.product.basePurchasePrice || 0);
    }
    return total;
  }

  /**
   * Shared core: potong stok keluar (dipakai jalur restoran KITCHEN_CONSUME dan SO TOP back-office OUT):
   * konversi UoM master -> alokasi lot FEFO/FIFO (lewati lot kedaluwarsa) -> kebijakan stok minus -> recordMovement.
   * Hanya produk STORABLE yang dipotong (konsisten dengan recordMovement).
   */
  async consumeStock(
    tx: any,
    organizationId: string,
    actorUserId: string,
    params: {
      warehouseId: string;
      productId: string;
      variantId?: string | null;
      uomId?: string | null;
      quantity: number;
      /** Lot pilihan pengguna. Bila diisi, alokasi otomatis dilewati. */
      lotId?: string | null;
      /** Wajib eksplisit: KITCHEN_CONSUME (jalur restoran) atau OUT (penjualan back-office) */
      movementType: string;
      referenceType: string;
      referenceId: string;
      notes?: string;
    },
  ): Promise<{
    totalCost: number;
    movements: number;
    qtyInBase: number;
    allocations: Array<{ lotId: string | null; qty: number; unitCost: number }>;
  }> {
    const client = tx || this.db;
    const product = await client.product.findFirst({
      where: { id: params.productId, organizationId },
    });
    if (!product || product.type !== 'STORABLE') {
      return { totalCost: 0, movements: 0, qtyInBase: 0, allocations: [] };
    }

    const ratio = await this.resolveUomRatio(client, product, params.uomId);
    const qtyInBase = Number(params.quantity || 0) * ratio;
    if (qtyInBase <= 0) return { totalCost: 0, movements: 0, qtyInBase: 0, allocations: [] };

    let allocations: Array<{ lotId: string | null; qtyAllocated: number; avgCost: number }>;
    if (params.lotId && product.isLotTracked) {
      // Lot dipilih pengguna: validasi kepemilikan & kedaluwarsa, kecukupan dicek recordMovement
      const lot = await client.productLot.findFirst({
        where: { id: params.lotId, organizationId, productId: product.id },
      });
      if (!lot) {
        throw new BadRequestException(`Lot yang dipilih bukan milik produk ${product.name}.`);
      }
      if (lot.expiryDate && new Date(lot.expiryDate).getTime() < Date.now()) {
        throw new BadRequestException(`Lot ${lot.lotNumber} produk ${product.name} sudah kedaluwarsa.`);
      }
      const bal = await client.stockBalance.findFirst({
        where: {
          organizationId,
          warehouseId: params.warehouseId,
          productId: product.id,
          variantId: params.variantId ?? null,
          lotId: lot.id,
        },
      });
      allocations = [{ lotId: lot.id, qtyAllocated: qtyInBase, avgCost: Number(bal?.avgCost ?? product.basePurchasePrice ?? 0) }];
    } else {
      allocations = await this.allocateStock(
        organizationId,
        params.warehouseId,
        product.id,
        qtyInBase,
        params.variantId ?? null,
        client,
      );
    }

    const result: Array<{ lotId: string | null; qty: number; unitCost: number }> = [];
    let totalCost = 0;
    let movements = 0;
    let lastLotId: string | null = null;
    for (const alloc of allocations) {
      const qty = Number(alloc.qtyAllocated || 0);
      if (qty <= 0) continue;

      let lotId: string | null = alloc.lotId ?? null;
      if (!lotId && product.isLotTracked) {
        // Sisa minus (bila stok minus diizinkan) tetap diikat ke lot agar ledger per lot konsisten
        lotId = lastLotId;
        if (!lotId) {
          const latestLot = await client.productLot.findFirst({
            where: {
              organizationId,
              productId: product.id,
              ...(params.variantId ? { variantId: params.variantId } : {}),
            },
            orderBy: { createdAt: 'desc' },
          });
          lotId = latestLot?.id ?? null;
        }
        if (!lotId) {
          throw new BadRequestException(
            `Produk ${product.name} wajib lot, tetapi belum memiliki lot. Lakukan penerimaan barang terlebih dahulu.`,
          );
        }
      }
      lastLotId = lotId;

      const unitCost = Number(alloc.avgCost ?? product.basePurchasePrice ?? 0);
      await this.recordMovement(
        organizationId,
        actorUserId,
        {
          warehouseId: params.warehouseId,
          productId: product.id,
          variantId: params.variantId ?? undefined,
          lotId: lotId ?? undefined,
          movementType: params.movementType,
          quantity: qty,
          unitCost,
          referenceType: params.referenceType,
          referenceId: params.referenceId,
          notes: params.notes,
        } as any,
        client,
      );
      totalCost += qty * unitCost;
      movements += 1;
      result.push({ lotId, qty, unitCost });
    }

    return { totalCost, movements, qtyInBase, allocations: result };
  }

  /**
   * ANM-38: Membalik (restock) seluruh mutasi keluar yang benar-benar tercatat untuk satu dokumen,
   * per produk/varian/lot persis seperti saat dipotong (termasuk alokasi FEFO yang terpecah ke beberapa lot
   * dan komponen KIT). Idempoten: pembalikan sebelumnya (reversalReferenceType + referenceId yang sama)
   * dikurangkan, sehingga dokumen yang sudah dibalik tidak di-restock dua kali.
   * Saldo dibuat bila belum ada & HPP rata-rata dihitung ulang lewat recordMovement (tipe IN).
   */
  async reverseDocumentOutflows(
    tx: any,
    organizationId: string,
    actorUserId: string,
    params: {
      warehouseId: string;
      referenceId: string;
      sourceReferenceTypes: string[];
      reversalReferenceType: string;
      notes: string;
    },
  ): Promise<{ movements: number; qty: number }> {
    const client = tx || this.db;
    const base = { organizationId, warehouseId: params.warehouseId, referenceId: params.referenceId };
    const [outflows, reversals] = await Promise.all([
      client.stockMovement.findMany({
        where: { ...base, referenceType: { in: params.sourceReferenceTypes }, quantity: { lt: 0 } },
        select: { productId: true, variantId: true, lotId: true, quantity: true, unitCost: true },
      }),
      client.stockMovement.findMany({
        where: { ...base, referenceType: params.reversalReferenceType, quantity: { gt: 0 } },
        select: { productId: true, variantId: true, lotId: true, quantity: true },
      }),
    ]);

    const groups = new Map<string, { productId: string; variantId: string | null; lotId: string | null; qty: number; cost: number }>();
    const keyOf = (m: { productId: string; variantId: string | null; lotId: string | null }) =>
      `${m.productId}|${m.variantId ?? ''}|${m.lotId ?? ''}`;
    for (const m of outflows) {
      const k = keyOf(m);
      const g = groups.get(k) || { productId: m.productId, variantId: m.variantId ?? null, lotId: m.lotId ?? null, qty: 0, cost: 0 };
      const q = Math.abs(Number(m.quantity));
      g.qty += q;
      g.cost += q * Number(m.unitCost || 0);
      groups.set(k, g);
    }
    for (const m of reversals) {
      const g = groups.get(keyOf(m));
      if (g) g.qty -= Number(m.quantity);
    }

    let movements = 0;
    let qty = 0;
    for (const g of groups.values()) {
      if (g.qty <= 1e-9) continue;
      const totalOutQty = outflows
        .filter((m: any) => keyOf(m) === keyOf(g))
        .reduce((s: number, m: any) => s + Math.abs(Number(m.quantity)), 0);
      const unitCost = totalOutQty > 0 ? g.cost / totalOutQty : 0;
      await this.recordMovement(
        organizationId,
        actorUserId,
        {
          warehouseId: params.warehouseId,
          productId: g.productId,
          variantId: g.variantId ?? undefined,
          lotId: g.lotId ?? undefined,
          movementType: 'IN',
          quantity: g.qty,
          unitCost,
          referenceType: params.reversalReferenceType,
          referenceId: params.referenceId,
          notes: params.notes,
        } as any,
        client,
      );
      movements += 1;
      qty += g.qty;
    }
    return { movements, qty };
  }

  // -------------------------------------------------------------------------
  // MULTI-CASHIER STOCK RESERVATION (ON-HAND VS AVAILABLE)
  // -------------------------------------------------------------------------

  async reserveStock(organizationId: string, cashierUserId: string, dto: ReserveStockDto): Promise<any> {
    const product = await this.db.product.findFirst({
      where: { id: dto.productId, organizationId },
      include: {
        comboItems: {
          include: {
            componentProduct: true,
          },
        },
      },
    });
    if (!product || (product.type !== 'STORABLE' && product.type !== 'COMBO')) {
      return { reserved: false, reason: 'Product not storable or combo' };
    }

    const blockNegativeStock = await this.resolveBlockNegativeStock(organizationId, dto.warehouseId, product);
    const ttlMinutes = dto.ttlMinutes ?? 15;
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    // If COMBO, reserve component products
    if (product.type === 'COMBO' && product.comboItems && product.comboItems.length > 0) {
      const reservations = [];
      for (const ci of product.comboItems) {
        const requiredQty = dto.qtyReserved * ci.quantity;
        const res = await this.reserveStock(organizationId, cashierUserId, {
          warehouseId: dto.warehouseId,
          productId: ci.componentProductId,
          cartId: dto.cartId,
          qtyReserved: requiredQty,
          ttlMinutes,
        });
        reservations.push(res);
      }
      return { reserved: true, type: 'COMBO', componentReservations: reservations };
    }

    // For STORABLE product:
    // If a specific lotId is specified:
    if (dto.lotId) {
      const balance = await this.db.stockBalance.findFirst({
        where: {
          organizationId,
          warehouseId: dto.warehouseId,
          productId: dto.productId,
          variantId: dto.variantId || null,
          lotId: dto.lotId,
        },
      });

      const currentQtyAvailable = balance?.qtyAvailable ?? 0;
      if (blockNegativeStock && currentQtyAvailable < dto.qtyReserved) {
        throw new BadRequestException(
          `Insufficient available stock for reservation (Available: ${currentQtyAvailable}, Requested: ${dto.qtyReserved})`,
        );
      }

      const reservation = await this.db.stockReservation.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          productId: dto.productId,
          variantId: dto.variantId || null,
          lotId: dto.lotId,
          cartId: dto.cartId,
          cashierUserId,
          qtyReserved: dto.qtyReserved,
          expiresAt,
          status: 'ACTIVE',
        },
      });

      if (balance) {
        const newQtyReserved = balance.qtyReserved + dto.qtyReserved;
        const newQtyAvailable = balance.qtyOnHand - newQtyReserved;
        await this.db.stockBalance.update({
          where: { id: balance.id },
          data: {
            qtyReserved: newQtyReserved,
            qtyAvailable: newQtyAvailable,
          },
        });
      }

      return reservation;
    }

    // If NO specific lotId is specified: sum all balances for (warehouseId, productId, [variantId])
    const balances = await this.db.stockBalance.findMany({
      where: {
        organizationId,
        warehouseId: dto.warehouseId,
        productId: dto.productId,
        ...(dto.variantId ? { variantId: dto.variantId } : {}),
      },
      orderBy: [{ qtyAvailable: 'desc' }],
    });

    const totalAvailable = balances.reduce((sum, b) => sum + b.qtyAvailable, 0);

    if (blockNegativeStock && totalAvailable < dto.qtyReserved) {
      throw new BadRequestException(
        `Insufficient available stock for reservation (Available: ${totalAvailable}, Requested: ${dto.qtyReserved})`,
      );
    }

    // If no balance row exists at all yet
    if (balances.length === 0) {
      await this.db.stockBalance.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          productId: dto.productId,
          variantId: dto.variantId || null,
          lotId: null,
          qtyOnHand: 0,
          qtyReserved: dto.qtyReserved,
          qtyAvailable: -dto.qtyReserved,
          avgCost: product.basePurchasePrice || 0,
        },
      });

      return this.db.stockReservation.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          productId: dto.productId,
          variantId: dto.variantId || null,
          lotId: null,
          cartId: dto.cartId,
          cashierUserId,
          qtyReserved: dto.qtyReserved,
          expiresAt,
          status: 'ACTIVE',
        },
      });
    }

    // Allocate reservation across balances
    let remainingToReserve = dto.qtyReserved;
    const createdReservations = [];

    for (const b of balances) {
      if (remainingToReserve <= 0) break;
      const allocQty = Math.min(remainingToReserve, Math.max(0, b.qtyAvailable));
      if (allocQty > 0) {
        const res = await this.db.stockReservation.create({
          data: {
            organizationId,
            warehouseId: dto.warehouseId,
            productId: dto.productId,
            variantId: dto.variantId || b.variantId || null,
            lotId: b.lotId,
            cartId: dto.cartId,
            cashierUserId,
            qtyReserved: allocQty,
            expiresAt,
            status: 'ACTIVE',
          },
        });
        createdReservations.push(res);

        const newQtyReserved = b.qtyReserved + allocQty;
        const newQtyAvailable = b.qtyOnHand - newQtyReserved;
        await this.db.stockBalance.update({
          where: { id: b.id },
          data: {
            qtyReserved: newQtyReserved,
            qtyAvailable: newQtyAvailable,
          },
        });

        remainingToReserve -= allocQty;
      }
    }

    // If negative stock is allowed and remainingToReserve > 0, assign remainder to first balance
    if (remainingToReserve > 0 && balances.length > 0) {
      const primaryBalance = balances[0]!;
      const res = await this.db.stockReservation.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          productId: dto.productId,
          lotId: primaryBalance.lotId,
          cartId: dto.cartId,
          cashierUserId,
          qtyReserved: remainingToReserve,
          expiresAt,
          status: 'ACTIVE',
        },
      });
      createdReservations.push(res);

      const newQtyReserved = primaryBalance.qtyReserved + remainingToReserve;
      const newQtyAvailable = primaryBalance.qtyOnHand - newQtyReserved;
      await this.db.stockBalance.update({
        where: { id: primaryBalance.id },
        data: {
          qtyReserved: newQtyReserved,
          qtyAvailable: newQtyAvailable,
        },
      });
    }

    return createdReservations.length === 1 ? createdReservations[0] : createdReservations;
  }

  async releaseReservation(organizationId: string, dto: ReleaseReservationDto) {
    let productIdsToRelease: string[] | undefined = undefined;
    if (dto.productId) {
      const prod = await this.db.product.findUnique({
        where: { id: dto.productId },
        include: { comboItems: true },
      });
      if (prod?.type === 'COMBO' && prod.comboItems && prod.comboItems.length > 0) {
        productIdsToRelease = [dto.productId, ...prod.comboItems.map((ci) => ci.componentProductId)];
      } else {
        productIdsToRelease = [dto.productId];
      }
    }

    const activeReservations = await this.db.stockReservation.findMany({
      where: {
        organizationId,
        cartId: dto.cartId,
        status: 'ACTIVE',
        ...(productIdsToRelease ? { productId: { in: productIdsToRelease } } : {}),
      },
    });

    for (const r of activeReservations) {
      await this.db.stockReservation.update({
        where: { id: r.id },
        data: { status: 'RELEASED' },
      });

      const balance = await this.db.stockBalance.findFirst({
        where: {
          organizationId,
          warehouseId: r.warehouseId,
          productId: r.productId,
          lotId: r.lotId,
        },
      });

      if (balance) {
        const newQtyReserved = Math.max(0, balance.qtyReserved - r.qtyReserved);
        const newQtyAvailable = balance.qtyOnHand - newQtyReserved;
        await this.db.stockBalance.update({
          where: { id: balance.id },
          data: {
            qtyReserved: newQtyReserved,
            qtyAvailable: newQtyAvailable,
          },
        });
      }
    }

    return { releasedCount: activeReservations.length };
  }

  async listReservations(organizationId: string, filters?: { warehouseId?: string; productId?: string }) {
    const where: any = { organizationId, status: 'ACTIVE' };
    if (filters?.warehouseId) where.warehouseId = filters.warehouseId;
    if (filters?.productId) where.productId = filters.productId;

    const reservations = await this.db.stockReservation.findMany({
      where,
      include: {
        product: { include: { baseUom: true, category: true } },
        warehouse: { include: { outlet: true } },
        lot: true,
        cashier: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      reservations.map(async (r) => {
        let cartInfo: any = null;
        if (r.cartId) {
          const cart = await this.db.posCart.findUnique({
            where: { id: r.cartId },
            include: { posSession: { select: { sessionNumber: true, status: true } }, register: true },
          });
          if (cart) {
            cartInfo = {
              cartId: cart.id,
              cartStatus: cart.status,
              sessionNumber: cart.posSession?.sessionNumber,
              registerName: cart.register?.name,
            };
          }
        }
        return {
          ...r,
          cartInfo,
        };
      }),
    );
  }

  async releaseReservationById(organizationId: string, reservationId: string) {
    const reservation = await this.db.stockReservation.findFirst({
      where: { id: reservationId, organizationId, status: 'ACTIVE' },
    });

    if (!reservation) {
      throw new NotFoundException('Active reservation not found');
    }

    await this.db.stockReservation.update({
      where: { id: reservation.id },
      data: { status: 'RELEASED' },
    });

    const balance = await this.db.stockBalance.findFirst({
      where: {
        organizationId,
        warehouseId: reservation.warehouseId,
        productId: reservation.productId,
        lotId: reservation.lotId,
      },
    });

    if (balance) {
      const newQtyReserved = Math.max(0, balance.qtyReserved - reservation.qtyReserved);
      await this.db.stockBalance.update({
        where: { id: balance.id },
        data: {
          qtyReserved: newQtyReserved,
          qtyAvailable: balance.qtyOnHand - newQtyReserved,
        },
      });
    }

    return { success: true, releasedId: reservation.id };
  }


  // -------------------------------------------------------------------------
  // INVENTORY REPORTING & BALANCES
  // -------------------------------------------------------------------------

  async listStockBalances(organizationId: string, warehouseId?: string, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (warehouseId) {
      where.warehouseId = warehouseId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.warehouse = { outletId: { in: allowedOutletIds } };
    }

    return this.db.stockBalance.findMany({
      where,
      include: {
        product: {
          include: {
            category: true,
            baseUom: true,
          },
        },
        warehouse: { include: { outlet: true } },
        lot: true,
        variant: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async listStockMovements(
    organizationId: string,
    filters: {
      warehouseId?: string;
      allowedOutletIds?: string[];
      productId?: string;
      variantId?: string;
      movementType?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 50;
    const skip = (page - 1) * limit;

    const where: any = {
      organizationId,
      ...(filters.warehouseId
        ? { warehouseId: filters.warehouseId }
        : filters.allowedOutletIds && filters.allowedOutletIds.length > 0
        ? { warehouse: { outletId: { in: filters.allowedOutletIds } } }
        : {}),
      ...(filters.productId ? { productId: filters.productId } : {}),
      ...(filters.variantId ? { variantId: filters.variantId } : {}),
      ...(filters.movementType ? { movementType: filters.movementType } : {}),
    };


    if (filters.startDate || filters.endDate) {
      where.createdAt = {};
      if (filters.startDate) where.createdAt.gte = new Date(filters.startDate);
      if (filters.endDate) {
        const end = new Date(filters.endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [items, total] = await Promise.all([
      this.db.stockMovement.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true, code: true, baseUom: true } },
          variant: { select: { id: true, variantName: true, sku: true, barcode: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          lot: { select: { id: true, lotNumber: true, expiryDate: true } },
          actor: { select: { id: true, displayName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.db.stockMovement.count({ where }),
    ]);

    return {
      items: items.map((m: any) => ({
        id: m.id,
        createdAt: m.createdAt,
        movementType: m.movementType,
        quantity: m.quantity,
        unitCost: m.unitCost,
        totalCost: m.totalCost,
        referenceType: m.referenceType,
        referenceId: m.referenceId,
        notes: m.notes,
        product: m.product,
        variant: m.variant,
        warehouse: m.warehouse,
        lot: m.lot,
        actor: m.actor?.displayName ?? m.actor?.email ?? 'System',
      })),
      total,
      page,
      limit,
    };
  }

  async getStockSummaryByProduct(
    organizationId: string,
    filters: {
      warehouseId?: string;
      allowedOutletIds?: string[];
      startDate?: string;
      endDate?: string;
      categoryId?: string;
      search?: string;
    },
  ) {
    const stockBalancesWhere: any = {};
    if (filters.warehouseId) {
      stockBalancesWhere.warehouseId = filters.warehouseId;
    } else if (filters.allowedOutletIds && filters.allowedOutletIds.length > 0) {
      stockBalancesWhere.warehouse = { outletId: { in: filters.allowedOutletIds } };
    }

    const products = await this.db.product.findMany({
      where: {
        organizationId,
        isArchived: false,
        type: 'STORABLE',
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.search
          ? {
              OR: [
                { name: { contains: filters.search } },
                { sku: { contains: filters.search } },
                { barcode: { contains: filters.search } },
              ],
            }
          : {}),
      },
      include: {
        category: true,
        baseUom: true,
        stockBalances: {
          where: stockBalancesWhere,
          include: {
            lot: true,
            warehouse: { include: { outlet: true } },
          },
        },
        variants: {
          include: {
            _count: {
              select: {
                stockMovements: true,
              },
            },
            combinations: {
              include: {
                attributeValue: {
                  include: { attribute: true },
                },
              },
            },
            stockBalances: {
              where: stockBalancesWhere,
              include: {
                lot: true,
                warehouse: { include: { outlet: true } },
              },
            },
          },
          orderBy: { sku: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    const startDate = filters.startDate ? new Date(filters.startDate) : null;
    const endDate = filters.endDate ? new Date(filters.endDate) : null;
    if (endDate) endDate.setHours(23, 59, 59, 999);

    const summary = await Promise.all(
      products.map(async (p: any) => {
        const movementWhere: any = {
          organizationId,
          productId: p.id,
          ...(filters.warehouseId
            ? { warehouseId: filters.warehouseId }
            : filters.allowedOutletIds && filters.allowedOutletIds.length > 0
            ? { warehouse: { outletId: { in: filters.allowedOutletIds } } }
            : {}),
        };

        // All movements for this product in the warehouse(s)
        const allMovements = await this.db.stockMovement.findMany({
          where: movementWhere,
          orderBy: { createdAt: 'asc' },
        });

        let beginningStock = 0;
        let totalIn = 0;
        let totalOut = 0;
        let totalAdjustment = 0;

        for (const m of allMovements) {
          const mDate = new Date(m.createdAt);
          const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType);
          const absQty = Math.abs(m.quantity);
          const signedQty = isOut ? -absQty : absQty;

          if (startDate && mDate < startDate) {
            beginningStock += signedQty;
          } else if ((!startDate || mDate >= startDate) && (!endDate || mDate <= endDate)) {
            if (isOut) {
              totalOut += absQty;
            } else {
              totalIn += absQty;
            }
            if (
              m.movementType === 'ADJUSTMENT_IN' ||
              m.movementType === 'ADJUSTMENT_OUT' ||
              m.movementType === 'OPNAME_ADJUSTMENT'
            ) {
              totalAdjustment += signedQty;
            }
          }
        }

        const endingStock = beginningStock + totalIn - totalOut;

        // Current real-time balances from immutable ledger (Single Source of Truth)
        const ledgerTotalOnHand = allMovements.reduce(
          (sum: number, m: any) =>
            sum +
            (m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType)
              ? -Math.abs(m.quantity)
              : Math.abs(m.quantity)),
          0,
        );
        const variantItems = p.hasVariants && p.variants && p.variants.length > 0
          ? p.variants
              .filter((v: any) => {
                const vMovements = allMovements.filter((m: any) => m.variantId === v.id);
                const hasBalances = (v.stockBalances || []).some((b: any) => Math.abs(b.qtyOnHand) > 0.0001);
                const lifetimeMovementCount = v._count?.stockMovements || 0;
                // Invariant:
                // Active variants are always included.
                // Inactive variants are only included if they have transaction/movement history or non-zero stock.
                return v.isActive || lifetimeMovementCount > 0 || vMovements.length > 0 || hasBalances;
              })
              .map((v: any) => {
                const vMovements = allMovements.filter((m: any) => m.variantId === v.id);

                let vBeginningStock = 0;
                let vTotalIn = 0;
                let vTotalOut = 0;
                let vTotalAdjustment = 0;

                for (const m of vMovements) {
                  const mDate = new Date(m.createdAt);
                  const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType);
                  const absQty = Math.abs(m.quantity);
                  const signedQty = isOut ? -absQty : absQty;

                  if (startDate && mDate < startDate) {
                    vBeginningStock += signedQty;
                  } else if ((!startDate || mDate >= startDate) && (!endDate || mDate <= endDate)) {
                    if (isOut) {
                      vTotalOut += absQty;
                    } else {
                      vTotalIn += absQty;
                    }
                    if (
                      m.movementType === 'ADJUSTMENT_IN' ||
                      m.movementType === 'ADJUSTMENT_OUT' ||
                      m.movementType === 'OPNAME_ADJUSTMENT'
                    ) {
                      vTotalAdjustment += signedQty;
                    }
                  }
                }

                const vEndingStock = vBeginningStock + vTotalIn - vTotalOut;

                const vLedgerOnHand = vMovements.reduce(
                  (sum: number, m: any) =>
                    sum +
                    (m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType)
                      ? -Math.abs(m.quantity)
                      : Math.abs(m.quantity)),
                  0,
                );
                const vOnHand = vMovements.length > 0 ? vLedgerOnHand : (v.stockBalances?.reduce((sum: number, b: any) => sum + (b.qtyOnHand || 0), 0) ?? 0);
                const vReserved = v.stockBalances?.reduce((sum: number, b: any) => sum + (b.qtyReserved || 0), 0) ?? 0;
                const vAvailable = Math.max(0, vOnHand - vReserved);
                const vCost = v.costPrice || p.basePurchasePrice || 0;
                const vValuationQty = startDate || endDate ? vEndingStock : vOnHand;
                const vLots = (v.stockBalances || [])
                  .filter((b: any) => b.lotId && b.lot)
                  .map((b: any) => ({
                    lotId: b.lot.id,
                    lotNumber: b.lot.lotNumber,
                    expiryDate: b.lot.expiryDate,
                    qtyOnHand: b.qtyOnHand,
                    qtyReserved: b.qtyReserved,
                    qtyAvailable: b.qtyAvailable,
                    avgCost: b.avgCost,
                    warehouseId: b.warehouseId,
                    warehouseName: b.warehouse?.name || '-',
                    outletName: b.warehouse?.outlet?.name || '-',
                    variantId: v.id,
                  }));
                return {
                  id: v.id,
                  variantId: v.id,
                  sku: v.sku,
                  barcode: v.barcode,
                  variantName: v.variantName || v.sku,
                  isActive: v.isActive,
                  beginningStock: vBeginningStock,
                  totalIn: vTotalIn,
                  totalOut: vTotalOut,
                  totalAdjustment: vTotalAdjustment,
                  endingStock: startDate || endDate ? vEndingStock : vOnHand,
                  currentOnHand: vOnHand,
                  currentReserved: vReserved,
                  currentAvailable: vAvailable,
                  costPrice: vCost,
                  avgCost: vCost,
                  totalValuation: vValuationQty * vCost,
                  lots: vLots,
                };
              })
          : [];

        const variantsTotalOnHand = variantItems.reduce((s: number, v: any) => s + v.currentOnHand, 0);
        const variantsTotalReserved = variantItems.reduce((s: number, v: any) => s + v.currentReserved, 0);

        const parentMovements = allMovements.filter((m: any) => !m.variantId);
        let parentBeginningStock = 0;
        let parentTotalIn = 0;
        let parentTotalOut = 0;
        let parentTotalAdjustment = 0;

        for (const m of parentMovements) {
          const mDate = new Date(m.createdAt);
          const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType);
          const absQty = Math.abs(m.quantity);
          const signedQty = isOut ? -absQty : absQty;

          if (startDate && mDate < startDate) {
            parentBeginningStock += signedQty;
          } else if ((!startDate || mDate >= startDate) && (!endDate || mDate <= endDate)) {
            if (isOut) {
              parentTotalOut += absQty;
            } else {
              parentTotalIn += absQty;
            }
            if (
              m.movementType === 'ADJUSTMENT_IN' ||
              m.movementType === 'ADJUSTMENT_OUT' ||
              m.movementType === 'OPNAME_ADJUSTMENT'
            ) {
              parentTotalAdjustment += signedQty;
            }
          }
        }
        const parentEndingStock = parentBeginningStock + parentTotalIn - parentTotalOut;

        const parentLedgerOnHand = parentMovements.reduce(
          (sum: number, m: any) =>
            sum +
            (m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType)
              ? -Math.abs(m.quantity)
              : Math.abs(m.quantity)),
          0,
        );
        const parentBalances = p.stockBalances ? p.stockBalances.filter((b: any) => !b.variantId) : [];
        const parentBalanceOnHand = parentBalances.reduce((s: number, b: any) => s + (b.qtyOnHand || 0), 0);
        const parentBalanceReserved = parentBalances.reduce((s: number, b: any) => s + (b.qtyReserved || 0), 0);
        const parentOnHand = parentMovements.length > 0 ? parentLedgerOnHand : parentBalanceOnHand;

        const rawOnHand = allMovements.length > 0 ? ledgerTotalOnHand : p.stockBalances.reduce((s: number, b: any) => s + b.qtyOnHand, 0);
        const totalOnHand = p.hasVariants ? (variantsTotalOnHand + Math.max(0, parentOnHand)) : rawOnHand;
        const totalReserved = p.hasVariants ? (variantsTotalReserved + parentBalanceReserved) : p.stockBalances.reduce((s: number, b: any) => s + b.qtyReserved, 0);
        const totalAvailable = Math.max(0, totalOnHand - totalReserved);
        const positiveOnHandBalances = p.stockBalances.filter((b: any) => b.qtyOnHand > 0);
        const totalPositiveOnHand = positiveOnHandBalances.reduce((s: number, b: any) => s + b.qtyOnHand, 0);
        const avgCost = totalPositiveOnHand > 0
          ? positiveOnHandBalances.reduce((s: number, b: any) => s + b.avgCost * b.qtyOnHand, 0) / totalPositiveOnHand
          : p.basePurchasePrice || 0;

        const parentValuationQty = startDate || endDate ? parentEndingStock : Math.max(0, parentOnHand);
        const parentValuation = parentValuationQty * avgCost;

        return {
          productId: p.id,
          sku: p.sku,
          barcode: p.barcode,
          name: p.name,
          categoryName: p.category?.name ?? '-',
          uomName: p.baseUom?.name ?? p.baseUom?.code ?? 'Pcs',
          isLotTracked: p.isLotTracked,
          hasVariants: Boolean(p.hasVariants),
          variants: variantItems,
          variantItems,
          parentOnHand: Math.max(0, parentOnHand),
          parentSummary: {
            beginningStock: parentBeginningStock,
            totalIn: parentTotalIn,
            totalOut: parentTotalOut,
            totalAdjustment: parentTotalAdjustment,
            endingStock: startDate || endDate ? parentEndingStock : Math.max(0, parentOnHand),
            currentOnHand: Math.max(0, parentOnHand),
            avgCost,
            totalValuation: parentValuation,
            hasMovements: parentMovements.length > 0 || Math.abs(parentEndingStock) > 0.0001 || Math.abs(parentOnHand) > 0.0001,
          },
          beginningStock,
          totalIn,
          totalOut,
          totalAdjustment,
          endingStock: startDate || endDate ? endingStock : totalOnHand,
          currentOnHand: totalOnHand,
          currentReserved: totalReserved,
          currentAvailable: totalAvailable,
          avgCost,
          totalValuation: p.hasVariants
            ? variantItems.reduce((sum: number, v: any) => sum + v.totalValuation, 0) + parentValuation
            : (startDate || endDate ? endingStock : totalOnHand) * avgCost,
          lots: (() => {
            const existingLotBalances = p.stockBalances
              .filter((b: any) => b.lotId && b.lot)
              .filter((b: any) => {
                if (!b.variantId) return true;
                return variantItems.some((v: any) => v.id === b.variantId);
              })
              .map((b: any) => ({
                lotId: b.lot.id,
                lotNumber: b.lot.lotNumber,
                expiryDate: b.lot.expiryDate,
                qtyOnHand: b.qtyOnHand,
                qtyReserved: b.qtyReserved,
                qtyAvailable: b.qtyAvailable,
                avgCost: b.avgCost,
                warehouseId: b.warehouseId,
                warehouseName: b.warehouse?.name || '-',
                outletName: b.warehouse?.outlet?.name || '-',
                variantId: b.variantId || null,
              }));

            return existingLotBalances;
          })(),
        };
      }),
    );

    return summary;
  }

  async getProductWarehouseStockBreakdown(organizationId: string, productId: string, allowedOutletIds?: string[], variantId?: string) {
    const product = await this.db.product.findFirst({
      where: { id: productId, organizationId },
      include: {
        category: true,
        baseUom: true,
        lots: true,
      },
    });
    if (!product) {
      throw new NotFoundException(`Product with ID ${productId} not found`);
    }

    const warehouseWhere: any = { organizationId, status: 'ACTIVE' };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      warehouseWhere.outletId = { in: allowedOutletIds };
    }

    const warehouses = await this.db.warehouse.findMany({
      where: warehouseWhere,
      include: { outlet: true },
      orderBy: { name: 'asc' },
    });


    const balances = await this.db.stockBalance.findMany({
      where: {
        organizationId,
        productId,
        ...(variantId ? { variantId } : {}),
      },
      include: { lot: true, warehouse: true, variant: true },
    });

    const productMovements = await this.db.stockMovement.findMany({
      where: {
        organizationId,
        productId,
        ...(variantId ? { variantId } : {}),
      },
    });

    const warehouseBreakdown = warehouses.map((wh: any) => {
      const whBalances = balances.filter((b: any) => b.warehouseId === wh.id);
      const whMovements = productMovements.filter((m: any) => m.warehouseId === wh.id);
      const whLedgerOnHand = whMovements.reduce(
        (sum: number, m: any) =>
          sum +
          (m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType)
            ? -Math.abs(m.quantity)
            : Math.abs(m.quantity)),
        0,
      );
      const onHand = whMovements.length > 0 ? whLedgerOnHand : whBalances.reduce((sum: number, b: any) => sum + b.qtyOnHand, 0);
      const reserved = whBalances.reduce((sum: number, b: any) => sum + b.qtyReserved, 0);
      const available = Math.max(0, onHand - reserved);
      const avgCost = whBalances.length > 0 && onHand > 0
        ? whBalances.reduce((sum: number, b: any) => sum + b.avgCost * b.qtyOnHand, 0) / onHand
        : product.basePurchasePrice;

      // ---------------------------------------------------------------
      // Resolve effective allocation policy for lot ordering:
      //   Product (most specific) > Category > Outlet
      // ---------------------------------------------------------------
      let allocationPolicy: string = wh.outlet?.allocationPolicy ?? 'FIFO';
      if (product.allocationPolicy) {
        allocationPolicy = product.allocationPolicy;
      } else if (product.category?.allocationPolicy) {
        allocationPolicy = product.category.allocationPolicy;
      }

      const lots = whBalances
        .filter((b: any) => b.lotId && b.lot)
        .map((b: any) => ({
          lotId: b.lot.id,
          lotNumber: b.lot.lotNumber,
          expiryDate: b.lot.expiryDate,
          manufactureDate: b.lot.manufactureDate,
          createdAt: b.lot.createdAt,
          qtyOnHand: b.qtyOnHand,
          qtyReserved: b.qtyReserved,
          qtyAvailable: b.qtyAvailable,
          avgCost: b.avgCost,
          variantId: b.variantId || null,
        }));

      // Sort lots according to effective allocation policy
      if (allocationPolicy === 'FEFO') {
        lots.sort((a: any, b: any) => {
          const da = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
          return da - db; // earliest expiry first
        });
      } else if (allocationPolicy === 'FIFO') {
        lots.sort((a: any, b: any) => {
          const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return da - db; // oldest lot first
        });
      } else if (allocationPolicy === 'LIFO') {
        lots.sort((a: any, b: any) => {
          const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return db - da; // newest lot first
        });
      }

      return {
        id: wh.id,
        warehouseId: wh.id,
        warehouseCode: wh.code,
        warehouseName: wh.name,
        outletName: wh.outlet?.name ?? '-',
        isDefault: wh.isDefault,
        isSalesWarehouse: wh.isSalesWarehouse,
        qtyOnHand: onHand,
        onHand,
        qtyReserved: reserved,
        reserved,
        qtyAvailable: available,
        available,
        avgCost,
        totalValuation: onHand * avgCost,
        allocationPolicy,
        lots,
      };
    });

    // Sort: warehouses with stock first, then alphabetically by warehouse name
    warehouseBreakdown.sort((a: any, b: any) => {
      if (b.qtyOnHand !== a.qtyOnHand) return b.qtyOnHand - a.qtyOnHand;
      return a.warehouseName.localeCompare(b.warehouseName);
    });

    const totalOnHand = warehouseBreakdown.reduce((sum: number, w: any) => sum + w.qtyOnHand, 0);
    const totalReserved = warehouseBreakdown.reduce((sum: number, w: any) => sum + w.qtyReserved, 0);
    const totalAvailable = warehouseBreakdown.reduce((sum: number, w: any) => sum + w.qtyAvailable, 0);

    return {
      product: {
        id: product.id,
        sku: product.sku,
        code: product.code,
        name: product.name,
        barcode: product.barcode,
        imageUrl: product.imageUrl,
        categoryName: product.category?.name ?? '-',
        uomName: product.baseUom?.name ?? product.baseUom?.code ?? 'Pcs',
        isLotTracked: product.isLotTracked,
        isExpiryTracked: product.isExpiryTracked,
        baseSellingPrice: product.baseSellingPrice,
        basePurchasePrice: product.basePurchasePrice,
      },
      totals: {
        qtyOnHand: totalOnHand,
        qtyReserved: totalReserved,
        qtyAvailable: totalAvailable,
        totalValuation: warehouseBreakdown.reduce((sum: number, w: any) => sum + w.totalValuation, 0),
      },
      warehouses: warehouseBreakdown,
    };
  }

  async getStockCard(
    organizationId: string,
    productId: string,
    warehouseId?: string,
    startDate?: string,
    endDate?: string,
    allowedOutletIds?: string[],
    variantId?: string,
  ) {
    const product = await this.db.product.findFirst({
      where: { id: productId, organizationId },
      include: { baseUom: true, category: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const where: any = {
      organizationId,
      productId,
    };

    if (variantId === 'PARENT_ONLY') {
      where.variantId = null;
    } else if (variantId) {
      where.variantId = variantId;
    }

    if (warehouseId) {
      where.warehouseId = warehouseId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.warehouse = { outletId: { in: allowedOutletIds } };
    }

    const allMovements = await this.db.stockMovement.findMany({
      where,
      include: { lot: true, actor: true, warehouse: true, variant: true },
      orderBy: { createdAt: 'asc' },
    });

    const start = startDate ? new Date(startDate) : null;
    const end = endDate ? new Date(endDate) : null;
    if (end) end.setHours(23, 59, 59, 999);

    let beginningStock = 0;
    let totalIn = 0;
    let totalOut = 0;
    let runningBalance = 0;

    const filteredEntries: any[] = [];

    for (const m of allMovements) {
      const mDate = new Date(m.createdAt);
      const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType);
      const absQty = Math.abs(m.quantity);
      const signedQty = isOut ? -absQty : absQty;

      if (start && mDate < start) {
        beginningStock += signedQty;
        runningBalance += signedQty;
      } else if ((!start || mDate >= start) && (!end || mDate <= end)) {
        if (filteredEntries.length === 0 && start) {
          runningBalance = beginningStock;
        }
        runningBalance += signedQty;
        if (isOut) {
          totalOut += absQty;
        } else {
          totalIn += absQty;
        }

        filteredEntries.push({
          id: m.id,
          date: m.createdAt,
          movementType: m.movementType,
          quantity: signedQty,
          unitCost: m.unitCost,
          totalCost: m.totalCost,
          runningBalance,
          referenceType: m.referenceType,
          referenceId: m.referenceId,
          notes: m.notes,
          actor: m.actor?.displayName ?? m.actor?.email ?? 'System',
          lotNumber: m.lot?.lotNumber ?? null,
          variantId: m.variantId ?? null,
          variantName: m.variant?.variantName ?? null,
          variantSku: m.variant?.sku ?? null,
          warehouseName: m.warehouse?.name || '-',
        });
      }
    }

    const endingStock = start || end ? (beginningStock + totalIn - totalOut) : runningBalance;

    const balances = await this.db.stockBalance.findMany({
      where,
      include: {
        warehouse: { select: { id: true, name: true, code: true } },
        lot: true,
        variant: true,
      },
    });

    return {
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        uomName: product.baseUom?.name || product.baseUom?.code || 'Pcs',
        categoryName: product.category?.name || '-',
      },
      beginningStock,
      totalIn,
      totalOut,
      endingStock,
      movements: filteredEntries,
      balances,
    };
  }

  async recalculateAllBalances(organizationId: string) {
    const movements = await this.db.stockMovement.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });

    const balanceMap = new Map<string, {
      warehouseId: string;
      productId: string;
      variantId: string | null;
      lotId: string | null;
      qtyOnHand: number;
      avgCost: number;
    }>();

    for (const m of movements) {
      const key = `${m.warehouseId}_${m.productId}_${m.variantId || 'null'}_${m.lotId || 'null'}`;
      let item = balanceMap.get(key);
      if (!item) {
        item = {
          warehouseId: m.warehouseId,
          productId: m.productId,
          variantId: m.variantId || null,
          lotId: m.lotId,
          qtyOnHand: 0,
          avgCost: m.unitCost || 0,
        };
        balanceMap.set(key, item);
      }

      const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType);
      const absQty = Math.abs(m.quantity);
      const delta = isOut ? -absQty : absQty;
      const unitCost = m.unitCost || 0;

      if (delta > 0) {
        const currentValuation = item.qtyOnHand > 0 ? item.qtyOnHand * item.avgCost : 0;
        const addedValuation = delta * unitCost;
        item.qtyOnHand += delta;
        item.avgCost = item.qtyOnHand > 0 ? (currentValuation + addedValuation) / item.qtyOnHand : unitCost;
      } else {
        item.qtyOnHand += delta;
        if (item.qtyOnHand <= 0 && item.avgCost === 0) {
          item.avgCost = unitCost;
        }
      }
    }


    // Auto-reconcile unallocated deductions (lotId: null) into earliest expiring lots (FEFO)
    const productIdsWithLots = new Set<string>();
    for (const item of balanceMap.values()) {
      if (item.lotId) productIdsWithLots.add(item.productId);
    }

    if (productIdsWithLots.size > 0) {
      const lotsData = await this.db.productLot.findMany({
        where: { productId: { in: Array.from(productIdsWithLots) } },
        orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
      });
      const lotOrderMap = new Map<string, number>();
      lotsData.forEach((l, idx) => lotOrderMap.set(l.id, idx));

      // Group balances by warehouse, product, and variant
      const whProdMap = new Map<string, typeof balanceMap extends Map<string, infer V> ? V[] : never>();
      for (const [_, item] of balanceMap.entries()) {
        const wpKey = `${item.warehouseId}_${item.productId}_${item.variantId || 'null'}`;
        if (!whProdMap.has(wpKey)) whProdMap.set(wpKey, []);
        whProdMap.get(wpKey)!.push(item);
      }

      for (const [_, items] of whProdMap.entries()) {
        const nullItem = items.find((i) => !i.lotId);
        const lotItems = items.filter((i) => !!i.lotId);

        if (nullItem && nullItem.qtyOnHand < 0 && lotItems.length > 0) {
          // Sort lot items by FEFO
          lotItems.sort((a, b) => (lotOrderMap.get(a.lotId!) ?? 9999) - (lotOrderMap.get(b.lotId!) ?? 9999));
          let deficit = Math.abs(nullItem.qtyOnHand);

          for (const li of lotItems) {
            if (deficit <= 0) break;
            const deduct = Math.min(li.qtyOnHand, deficit);
            li.qtyOnHand -= deduct;
            deficit -= deduct;
          }
          nullItem.qtyOnHand = deficit > 0 ? -deficit : 0;
        }
      }
    }


    const reservations = await this.db.stockReservation.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
      },
    });

    const resMap = new Map<string, number>();
    for (const r of reservations) {
      const key = `${r.warehouseId}_${r.productId}_${r.variantId || 'null'}_${r.lotId || 'null'}`;
      resMap.set(key, (resMap.get(key) || 0) + r.qtyReserved);
    }

    const existingBalances = await this.db.stockBalance.findMany({
      where: { organizationId },
    });

    const processedKeys = new Set<string>();

    for (const [key, bData] of balanceMap.entries()) {
      processedKeys.add(key);
      const reserved = resMap.get(key) || 0;
      const available = bData.qtyOnHand - reserved;

      const existing = existingBalances.find(
        (eb) => eb.warehouseId === bData.warehouseId &&
                eb.productId === bData.productId &&
                (eb.variantId || 'null') === (bData.variantId || 'null') &&
                (eb.lotId || 'null') === (bData.lotId || 'null'),
      );

      if (existing) {
        await this.db.stockBalance.update({
          where: { id: existing.id },
          data: {
            qtyOnHand: bData.qtyOnHand,
            qtyReserved: reserved,
            qtyAvailable: available,
            avgCost: bData.avgCost,
          },
        });
      } else {
        await this.db.stockBalance.create({
          data: {
            organizationId,
            warehouseId: bData.warehouseId,
            productId: bData.productId,
            variantId: bData.variantId || null,
            lotId: bData.lotId,
            qtyOnHand: bData.qtyOnHand,
            qtyReserved: reserved,
            qtyAvailable: available,
            avgCost: bData.avgCost,
          },
        });
      }
    }

    for (const eb of existingBalances) {
      const key = `${eb.warehouseId}_${eb.productId}_${eb.variantId || 'null'}_${eb.lotId || 'null'}`;
      if (!processedKeys.has(key)) {
        await this.db.stockBalance.update({
          where: { id: eb.id },
          data: {
            qtyOnHand: 0,
            qtyReserved: 0,
            qtyAvailable: 0,
          },
        });
      }
    }

    return { success: true, reconciledCount: balanceMap.size };
  }

  // -------------------------------------------------------------------------
  // OUTLET NEGATIVE STOCK RESOLUTION HELPER
  // -------------------------------------------------------------------------

  async resolveBlockNegativeStock(
    organizationId: string,
    warehouseId: string,
    product: { blockNegativeStock?: boolean | null },
  ): Promise<boolean> {
    const warehouse = await this.db.warehouse.findUnique({
      where: { id: warehouseId },
      include: { outlet: true },
    });
    const org = await this.db.organization.findUnique({
      where: { id: organizationId },
    });

    // 1. Outlet allowNegativeStockMode setting (ALLOW / BLOCK)
    if (warehouse?.outlet?.allowNegativeStockMode === 'ALLOW') {
      return false;
    }
    if (warehouse?.outlet?.allowNegativeStockMode === 'BLOCK') {
      return true;
    }

    // 2. Product-level override (if explicitly set)
    if (product.blockNegativeStock !== null && product.blockNegativeStock !== undefined) {
      return product.blockNegativeStock;
    }

    // 3. Organization global setting (fallback default true)
    return org?.blockNegativeStock ?? true;
  }

  // -------------------------------------------------------------------------
  // STOCK OPNAME & PHYSICAL COUNT
  // -------------------------------------------------------------------------

  async listStockOpnames(
    organizationId: string,
    query: {
      warehouseId?: string;
      status?: string;
      search?: string;
      page?: number;
      limit?: number;
      allowedOutletIds?: string[];
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = { organizationId };

    if (query.warehouseId) {
      where.warehouseId = query.warehouseId;
    } else if (query.allowedOutletIds && query.allowedOutletIds.length > 0) {
      where.warehouse = { outletId: { in: query.allowedOutletIds } };
    }

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { opnameNumber: { contains: q } },
        { notes: { contains: q } },
        { warehouse: { name: { contains: q } } },
        { reconciledBySupervisor: { contains: q } },
      ];
    }

    const [total, items] = await Promise.all([
      this.db.stockOpname.count({ where }),
      this.db.stockOpname.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          warehouse: { include: { outlet: true } },
          createdBy: { select: { id: true, displayName: true, email: true } },
          lines: {
            include: {
              product: { select: { id: true, name: true, sku: true, barcode: true } },
              variant: { select: { id: true, variantName: true, sku: true, barcode: true } },
              lot: { select: { id: true, lotNumber: true, expiryDate: true } },
            },
          },
        },
      }),
    ]);

    const mapped = items.map((opn) => {
      let totalVarianceQty = 0;
      let totalVarianceValue = 0;
      for (const l of opn.lines) {
        totalVarianceQty += l.varianceQty;
        totalVarianceValue += l.varianceQty * l.unitCost;
      }
      return {
        id: opn.id,
        opnameNumber: opn.opnameNumber,
        warehouseId: opn.warehouseId,
        warehouseName: opn.warehouse?.name || '-',
        outletId: opn.warehouse?.outletId || '-',
        outletName: opn.warehouse?.outlet?.name || '-',
        status: opn.status,
        opnameDate: opn.opnameDate,
        createdAt: opn.createdAt,
        reconciledAt: opn.reconciledAt,
        reconciledBy: opn.reconciledBySupervisor || (opn.status === 'COMPLETED' ? 'Supervisor (PIN Verified)' : undefined),
        totalItems: opn.lines.length,
        totalVarianceQty,
        totalVarianceValue,
        notes: opn.notes,
        lines: opn.lines.map((l) => ({
          id: l.id,
          productId: l.productId,
          variantId: l.variantId || undefined,
          variantName: l.variant?.variantName || undefined,
          productName: l.product?.name || '-',
          sku: l.variant?.sku || l.product?.sku || '-',
          barcode: l.variant?.barcode || l.product?.barcode || '-',
          lotId: l.lotId,
          lotNumber: l.lot?.lotNumber || undefined,
          expiryDate: l.lot?.expiryDate ? l.lot.expiryDate.toISOString() : undefined,
          expectedQty: l.expectedQty,
          actualQty: l.actualQty,
          varianceQty: l.varianceQty,
          unitCost: l.unitCost,
          notes: l.notes,
        })),
      };
    });

    return {
      items: mapped,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getStockOpname(organizationId: string, id: string) {
    const opn = await this.db.stockOpname.findFirst({
      where: { id, organizationId },
      include: {
        warehouse: { include: { outlet: true } },
        createdBy: { select: { id: true, displayName: true, email: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true, barcode: true, hasVariants: true } },
            variant: { select: { id: true, variantName: true, sku: true, barcode: true } },
            lot: { select: { id: true, lotNumber: true, expiryDate: true } },
          },
        },
      },
    });

    if (!opn) {
      throw new NotFoundException(`Stock opname with ID ${id} not found`);
    }

    let totalVarianceQty = 0;
    let totalVarianceValue = 0;
    for (const l of opn.lines) {
      totalVarianceQty += l.varianceQty;
      totalVarianceValue += l.varianceQty * l.unitCost;
    }

    return {
      id: opn.id,
      opnameNumber: opn.opnameNumber,
      warehouseId: opn.warehouseId,
      warehouseName: opn.warehouse?.name || '-',
      outletId: opn.warehouse?.outletId || '-',
      outletName: opn.warehouse?.outlet?.name || '-',
      status: opn.status,
      opnameDate: opn.opnameDate,
      createdAt: opn.createdAt,
      reconciledAt: opn.reconciledAt,
      reconciledBy: opn.reconciledBySupervisor || (opn.status === 'COMPLETED' ? 'Supervisor (PIN Verified)' : undefined),
      totalItems: opn.lines.length,
      totalVarianceQty,
      totalVarianceValue,
      notes: opn.notes,
      lines: opn.lines.map((l) => ({
        id: l.id,
        productId: l.productId,
        variantId: l.variantId || undefined,
        variantName: l.variant?.variantName || (!l.variantId && l.product?.hasVariants ? 'Saldo Induk (Non-Varian)' : undefined),
        productName: !l.variantId && l.product?.hasVariants ? `${l.product?.name} [Saldo Induk Non-Varian]` : (l.product?.name || '-'),
        sku: l.variant?.sku || l.product?.sku || '-',
        barcode: l.variant?.barcode || l.product?.barcode || '-',
        lotId: l.lotId,
        lotNumber: l.lot?.lotNumber || undefined,
        expiryDate: l.lot?.expiryDate ? l.lot.expiryDate.toISOString() : undefined,
        expectedQty: l.expectedQty,
        actualQty: l.actualQty,
        varianceQty: l.varianceQty,
        unitCost: l.unitCost,
        notes: l.notes,
      })),
    };
  }

  async createStockOpname(organizationId: string, actorUserId: string, dto: CreateStockOpnameDto) {
    const warehouse = await this.db.warehouse.findFirst({
      where: { id: dto.warehouseId, organizationId },
    });
    if (!warehouse) {
      throw new NotFoundException(`Warehouse with ID ${dto.warehouseId} not found`);
    }

    const opnameDate = new Date();
    // Tanggal nomor opname mengikuti zona waktu outlet gudang (bukan UTC).
    const opnameOutletTz = warehouse.outletId
      ? (await this.db.outlet.findFirst({ where: { id: warehouse.outletId, organizationId }, select: { timezone: true } }))?.timezone
      : null;
    const dateStr = getStartAndEndOfDayInTimezone(opnameDate, opnameOutletTz || DEFAULT_OUTLET_TIMEZONE).dateStr;
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const opnameNumber = `OPN-${dateStr}-${randomSuffix}`;

    const isReconciling = dto.status === 'COMPLETED' || dto.asReconciled === true;
    let reconciledSupervisorName: string | undefined = undefined;

    // Check if any lines have discrepancies
    const lineDiscrepancies = dto.lines.filter((l) => {
      const expected = l.expectedQty ?? 0;
      return l.actualQty !== expected;
    });

    if (isReconciling && lineDiscrepancies.length > 0) {
      if (!dto.supervisorPin || !dto.supervisorPin.trim()) {
        throw new BadRequestException('PIN Supervisor wajib diisi untuk otorisasi rekonsiliasi opname fisik yang memiliki selisih stok (BR-009).');
      }
      // Rekonsiliasi opname = penyesuaian stok: ikuti kebijakan stockAdjustment outlet gudang (ANM-32)
      const opnamePolicy = await this.companyService.getApprovalSettingsPolicy(organizationId, warehouse.outletId);
      const allowedRoles: string[] = opnamePolicy?.stockAdjustment?.allowedRoleCodes?.length
        ? opnamePolicy.stockAdjustment.allowedRoleCodes
        : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
      const auth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { warehouseId: dto.warehouseId },
      );
      if (!auth.authorized) {
        throw new ForbiddenException(
          `Penyesuaian selisih stock opname memerlukan otorisasi PIN Supervisor dari role yang berwenang: ${allowedRoles.join(', ')}`,
        );
      }
      reconciledSupervisorName = auth.supervisor?.displayName || 'Supervisor';
    }

    const opnameStatus = isReconciling ? 'COMPLETED' : ((dto.status as any) || 'IN_PROGRESS');

    // Prepare line data with accurate expectedQty, varianceQty, and unitCost
    const preparedLines = await Promise.all(
      dto.lines.map(async (line) => {
        const product = await this.db.product.findFirst({
          where: { id: line.productId, organizationId },
        });
        if (!product) {
          throw new NotFoundException(`Product ${line.productId} not found`);
        }

        if (product.hasVariants && !line.variantId) {
          const activeVariantsCount = await this.db.productVariant.count({
            where: { productId: product.id, organizationId, isActive: true },
          });
          if (activeVariantsCount > 0) {
            const parentBalance = await this.db.stockBalance.findFirst({
              where: {
                organizationId,
                warehouseId: dto.warehouseId,
                productId: product.id,
                variantId: null,
              },
            });
            const hasExistingParentStock =
              (parentBalance && parentBalance.qtyOnHand > 0.0001) ||
              (line.expectedQty !== undefined && Number(line.expectedQty) > 0.0001);
            if (!hasExistingParentStock) {
              throw new BadRequestException(
                `Produk "${product.name}" memiliki varian dan tidak memiliki sisa saldo stok induk. Pemilihan varian wajib dilakukan pada opname.`,
              );
            }
          }
        }

        let resolvedLotId = line.lotId || null;

        // In-line lot creation if newLotNumber or lotNumber without existing lotId
        const lotNumberToCreate = (line.newLotNumber || (!line.lotId ? line.lotNumber : null))?.trim();
        if (lotNumberToCreate) {
          let lot = await this.db.productLot.findFirst({
            where: { organizationId, productId: line.productId, lotNumber: lotNumberToCreate },
          });
          const expDate = parseSafeExpiryDate(line.newExpiryDate || line.expiryDate);
          if (!lot) {
            lot = await this.db.productLot.create({
              data: {
                organizationId,
                productId: line.productId,
                variantId: line.variantId || null,
                lotNumber: lotNumberToCreate,
                expiryDate: expDate,
              },
            });
          } else if (expDate && !lot.expiryDate) {
            await this.db.productLot.update({
              where: { id: lot.id },
              data: { expiryDate: expDate },
            });
          }
          resolvedLotId = lot.id;
        }

        // Auto-resolve lot for lot-tracked product if not explicitly specified
        if (product.isLotTracked && !resolvedLotId) {
          const matchingBal = await this.db.stockBalance.findFirst({
            where: {
              organizationId,
              warehouseId: dto.warehouseId,
              productId: line.productId,
              variantId: line.variantId || null,
              lotId: { not: null },
            },
            include: { lot: true },
            orderBy: [{ qtyOnHand: 'desc' }, { updatedAt: 'desc' }],
          });

          if (matchingBal?.lotId) {
            resolvedLotId = matchingBal.lotId;
          } else {
            const existingLot = await this.db.productLot.findFirst({
              where: {
                productId: product.id,
                organizationId,
                ...(line.variantId ? { variantId: line.variantId } : {}),
              },
              orderBy: [{ createdAt: 'desc' }],
            });

            if (existingLot) {
              resolvedLotId = existingLot.id;
            } else if (Math.abs(Number(line.actualQty)) > 0.0001 || (line.expectedQty !== undefined && Math.abs(Number(line.expectedQty)) > 0.0001)) {
              const varSku = line.variantId
                ? (await this.db.productVariant.findUnique({ where: { id: line.variantId } }))?.sku
                : null;
              const cleanCode = (varSku || product.sku || product.code || 'OPN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
              const expDate = this.resolveAutoLotExpiry(product, line.newExpiryDate || line.expiryDate);
              const newLot = await this.db.productLot.create({
                data: {
                  organizationId,
                  productId: product.id,
                  variantId: line.variantId || null,
                  lotNumber: `LOT-${cleanCode}-${Date.now().toString().slice(-4)}`,
                  expiryDate: expDate,
                },
              });
              resolvedLotId = newLot.id;
            }
          }
        }

        const balance = await this.db.stockBalance.findFirst({
          where: {
            organizationId,
            warehouseId: dto.warehouseId,
            productId: line.productId,
            variantId: line.variantId || null,
            lotId: resolvedLotId,
          },
        });

        const expectedQty = line.expectedQty !== undefined ? Number(line.expectedQty) : (balance?.qtyOnHand ?? 0);
        const actualQty = Number(line.actualQty);
        const varianceQty = actualQty - expectedQty;
        const unitCost = line.unitCost !== undefined && line.unitCost > 0
          ? Number(line.unitCost)
          : (balance?.avgCost ?? product.basePurchasePrice ?? 0);

        // Enforce lot tracking invariant: lot-tracked products MUST have a resolved lot if there is quantity
        if (product.isLotTracked && !resolvedLotId) {
          if (Math.abs(actualQty) > 0.0001 || Math.abs(expectedQty) > 0.0001) {
            throw new BadRequestException(
              `Produk "${product.name}" memiliki pelacakan lot/batch. Nomor lot wajib dipilih atau dibuat baru pada opname jika memiliki kuantitas fisik atau saldo sistem.`,
            );
          }
        }

        return {
          productId: line.productId,
          variantId: line.variantId || null,
          lotId: resolvedLotId,
          expectedQty,
          actualQty,
          varianceQty,
          unitCost,
          notes: line.notes || null,
          productName: product.name,
          lotNumber: line.lotNumber || line.newLotNumber,
        };
      }),
    );

    const stockOpname = await this.db.$transaction(async (tx) => {
      const created = await tx.stockOpname.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          opnameNumber,
          opnameDate,
          status: opnameStatus,
          notes: dto.notes,
          createdById: actorUserId,
          reconciledById: isReconciling ? actorUserId : null,
          reconciledBySupervisor: reconciledSupervisorName || (isReconciling ? 'Supervisor' : null),
          reconciledAt: isReconciling ? new Date() : null,
          lines: {
            create: preparedLines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId || null,
              lotId: l.lotId,
              expectedQty: l.expectedQty,
              actualQty: l.actualQty,
              varianceQty: l.varianceQty,
              unitCost: l.unitCost,
              notes: l.notes,
            })),
          },
        },
        include: {
          lines: true,
          warehouse: true,
        },
      });

      // If reconciled, record stock movements to adjust ledger and balances INSIDE THE TRANSACTION
      if (isReconciling) {
        for (const line of preparedLines) {
          if (line.varianceQty !== 0) {
            let targetLotId = line.lotId || undefined;
            const prod = await tx.product.findUnique({ where: { id: line.productId } });
            if (prod?.isLotTracked && !targetLotId) {
              let lot = await tx.productLot.findFirst({
                where: {
                  productId: prod.id,
                  organizationId,
                  ...(line.variantId ? { variantId: line.variantId } : {}),
                },
                orderBy: [{ createdAt: 'desc' }],
              });
              if (!lot) {
                const varSku = line.variantId
                  ? (await tx.productVariant.findUnique({ where: { id: line.variantId } }))?.sku
                  : null;
                const cleanCode = (varSku || prod.sku || prod.code || 'OPN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                lot = await tx.productLot.create({
                  data: {
                    organizationId,
                    productId: prod.id,
                    variantId: line.variantId || null,
                    lotNumber: `LOT-${cleanCode}-${Date.now().toString().slice(-4)}`,
                    expiryDate: this.resolveAutoLotExpiry(prod, (line as any).newExpiryDate || (line as any).expiryDate),
                  },
                });
              }
              targetLotId = lot.id;
              await tx.stockOpnameLine.updateMany({
                where: { opnameId: created.id, productId: prod.id, variantId: line.variantId || null, lotId: null },
                data: { lotId: lot.id },
              });
            }

            await this.recordMovement(organizationId, actorUserId, {
              warehouseId: dto.warehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: targetLotId,
              movementType: line.varianceQty > 0 ? ('ADJUSTMENT_IN' as any) : ('ADJUSTMENT_OUT' as any),
              quantity: Math.abs(line.varianceQty),
              unitCost: line.unitCost,
              referenceType: 'STOCK_OPNAME',
              referenceId: opnameNumber,
              notes: `Stock opname adjustment ${line.lotNumber ? `(Lot: ${line.lotNumber})` : ''}: ${line.varianceQty > 0 ? '+' : ''}${line.varianceQty} units. (Otorisasi: ${reconciledSupervisorName || 'Supervisor'}) ${dto.notes || ''}`.trim(),
              supervisorUserId: dto.supervisorUserId,
              supervisorPin: dto.supervisorPin,
            }, tx);
          }
        }
      }

      return created;
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: isReconciling ? 'inventory.opname.reconcile' : 'inventory.opname.create',
      entityType: 'StockOpname',
      entityId: stockOpname.id,
      metadata: { opnameNumber, totalLines: preparedLines.length, status: opnameStatus },
    });

    return this.getStockOpname(organizationId, stockOpname.id);
  }

  async importStockOpname(
    organizationId: string,
    actorUserId: string,
    dto: ImportStockOpnameDto,
  ) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Daftar item import opname tidak boleh kosong.');
    }

    const warehouse = await this.db.warehouse.findFirst({
      where: { id: dto.warehouseId, organizationId },
    });
    if (!warehouse) {
      throw new NotFoundException(`Gudang dengan ID ${dto.warehouseId} tidak ditemukan.`);
    }

    const opnameDate = new Date();
    // Tanggal nomor opname mengikuti zona waktu outlet gudang (bukan UTC).
    const opnameOutletTz = warehouse.outletId
      ? (await this.db.outlet.findFirst({ where: { id: warehouse.outletId, organizationId }, select: { timezone: true } }))?.timezone
      : null;
    const dateStr = getStartAndEndOfDayInTimezone(opnameDate, opnameOutletTz || DEFAULT_OUTLET_TIMEZONE).dateStr;
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const opnameNumber = `OPN-${dateStr}-${randomSuffix}`;

    // Preload products
    const products = await this.db.product.findMany({
      where: { organizationId },
      include: { lots: true },
    });
    const productBySku = new Map<string, typeof products[0]>();
    for (const p of products) {
      if (p.sku) productBySku.set(p.sku.toLowerCase(), p);
      if (p.code) productBySku.set(p.code.toLowerCase(), p);
      if (p.barcode) productBySku.set(p.barcode.toLowerCase(), p);
    }

    // Preload stock balances for this warehouse
    const balances = await this.db.stockBalance.findMany({
      where: { organizationId, warehouseId: dto.warehouseId },
    });
    const balanceMap = new Map<string, typeof balances[0]>();
    for (const b of balances) {
      const key = `${b.productId}_${b.lotId || 'null'}`;
      balanceMap.set(key, b);
    }

    const preparedLines: Array<{
      productId: string;
      lotId: string | null;
      lotNumber?: string;
      expectedQty: number;
      actualQty: number;
      varianceQty: number;
      unitCost: number;
      notes: string | null;
    }> = [];

    for (const item of dto.items) {
      const skuKey = (item.sku || '').trim().toLowerCase();
      const barcodeKey = (item.barcode || '').trim().toLowerCase();
      const prod = productBySku.get(skuKey) || (barcodeKey ? productBySku.get(barcodeKey) : undefined);
      if (!prod) {
        throw new BadRequestException(`Produk dengan SKU / Barcode '${item.sku}' tidak ditemukan.`);
      }

      let targetLotId: string | null = null;
      const cleanLotNum = item.lotNumber?.trim();
      if (cleanLotNum) {
        let lot = prod.lots.find((l) => l.lotNumber.toLowerCase() === cleanLotNum.toLowerCase());
        if (!lot) {
          lot = await this.db.productLot.create({
            data: {
              organizationId,
              productId: prod.id,
              lotNumber: cleanLotNum,
              expiryDate: parseSafeExpiryDate(item.expiryDate),
            },
          });
          prod.lots.push(lot);
        }
        targetLotId = lot.id;
      }

      const balKey = `${prod.id}_${targetLotId || 'null'}`;
      const balance = balanceMap.get(balKey);
      const expectedQty = balance ? Number(balance.qtyOnHand) : 0;

      let actualQty: number;
      const isAdj = item.countMode === 'ADJUSTMENT_QTY' || !!item.adjustmentType;
      if (isAdj) {
        const adjType = (item.adjustmentType || '').toUpperCase();
        if (
          adjType.includes('OUT') ||
          adjType.includes('KELUAR') ||
          adjType.includes('KURANG') ||
          item.quantity < 0
        ) {
          actualQty = Math.max(0, expectedQty - Math.abs(item.quantity));
        } else {
          actualQty = expectedQty + Math.abs(item.quantity);
        }
      } else {
        actualQty = Math.max(0, Number(item.quantity));
      }

      const varianceQty = actualQty - expectedQty;
      const unitCost =
        item.unitCost !== undefined && item.unitCost > 0
          ? Number(item.unitCost)
          : balance?.avgCost ?? prod.basePurchasePrice ?? 0;

      preparedLines.push({
        productId: prod.id,
        lotId: targetLotId,
        lotNumber: cleanLotNum || undefined,
        expectedQty,
        actualQty,
        varianceQty,
        unitCost,
        notes: item.notes || 'Hasil Import Penyesuaian / Opname',
      });
    }

    const stockOpname = await this.db.$transaction(async (tx) => {
      const created = await tx.stockOpname.create({
        data: {
          organizationId,
          warehouseId: dto.warehouseId,
          opnameNumber,
          opnameDate,
          status: 'IN_PROGRESS',
          notes: dto.notes || 'Import Hasil Stock Opname / Penyesuaian',
          createdById: actorUserId,
          lines: {
            create: preparedLines.map((l) => ({
              productId: l.productId,
              lotId: l.lotId,
              expectedQty: l.expectedQty,
              actualQty: l.actualQty,
              varianceQty: l.varianceQty,
              unitCost: l.unitCost,
              notes: l.notes,
            })),
          },
        },
        include: {
          lines: true,
          warehouse: true,
        },
      });
      return created;
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'inventory.opname.import',
      entityType: 'StockOpname',
      entityId: stockOpname.id,
      metadata: {
        opnameNumber,
        totalLines: preparedLines.length,
        status: 'IN_PROGRESS',
      },
    });

    return this.getStockOpname(organizationId, stockOpname.id);
  }

  async updateStockOpname(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: UpdateStockOpnameDto,
  ) {
    const opn = await this.db.stockOpname.findFirst({
      where: { id, organizationId },
      include: { lines: true, warehouse: true },
    });
    if (!opn) {
      throw new NotFoundException(`Stock opname with ID ${id} not found`);
    }
    if (opn.status === 'COMPLETED') {
      throw new BadRequestException('Sesi stock opname telah selesai direkonsiliasi dan tidak dapat diubah.');
    }

    const isReconciling = dto.status === 'COMPLETED' || dto.asReconciled === true;

    // Update or insert lines if provided
    if (dto.lines && dto.lines.length > 0) {
      for (const lineDto of dto.lines) {
        let resolvedLotId = lineDto.lotId || null;

        // In-line new lot creation if provided
        const lotNumberToCreate = (lineDto.newLotNumber || (!lineDto.lotId ? lineDto.lotNumber : null))?.trim();
        if (lotNumberToCreate) {
          let lot = await this.db.productLot.findFirst({
            where: { organizationId, productId: lineDto.productId, lotNumber: lotNumberToCreate },
          });
          const expDate = parseSafeExpiryDate(lineDto.newExpiryDate || lineDto.expiryDate);
          if (!lot) {
            lot = await this.db.productLot.create({
              data: {
                organizationId,
                productId: lineDto.productId,
                variantId: lineDto.variantId || null,
                lotNumber: lotNumberToCreate,
                expiryDate: expDate,
              },
            });
          } else if (expDate && !lot.expiryDate) {
            await this.db.productLot.update({
              where: { id: lot.id },
              data: { expiryDate: expDate },
            });
          }
          resolvedLotId = lot.id;
        }

        const product = await this.db.product.findUnique({ where: { id: lineDto.productId } });

        // Auto-resolve lot for lot-tracked product if not explicitly specified
        if (product?.isLotTracked && !resolvedLotId) {
          const matchingBal = await this.db.stockBalance.findFirst({
            where: {
              organizationId,
              warehouseId: opn.warehouseId,
              productId: lineDto.productId,
              variantId: lineDto.variantId || null,
              lotId: { not: null },
            },
            include: { lot: true },
            orderBy: [{ qtyOnHand: 'desc' }, { updatedAt: 'desc' }],
          });

          if (matchingBal?.lotId) {
            resolvedLotId = matchingBal.lotId;
          } else {
            const existingLot = await this.db.productLot.findFirst({
              where: {
                productId: product.id,
                organizationId,
                ...(lineDto.variantId ? { variantId: lineDto.variantId } : {}),
              },
              orderBy: [{ createdAt: 'desc' }],
            });

            if (existingLot) {
              resolvedLotId = existingLot.id;
            } else if (Math.abs(Number(lineDto.actualQty)) > 0.0001 || (lineDto.expectedQty !== undefined && Math.abs(Number(lineDto.expectedQty)) > 0.0001)) {
              const newLot = await this.db.productLot.create({
                data: {
                  organizationId,
                  productId: product.id,
                  variantId: lineDto.variantId || null,
                  lotNumber: `LOT-${product.sku || product.code || 'OPN'}-01`,
                },
              });
              resolvedLotId = newLot.id;
            }
          }
        }
        const existingLine = opn.lines.find(
          (l) => ((lineDto as any).id && l.id === (lineDto as any).id) ||
                 (l.productId === lineDto.productId &&
                  (lineDto.variantId ? l.variantId === lineDto.variantId : !l.variantId) &&
                  (resolvedLotId ? l.lotId === resolvedLotId : !l.lotId)),
        );
        const actualQty = Number(lineDto.actualQty);
        const expectedQty = Number(lineDto.expectedQty ?? existingLine?.expectedQty ?? 0);

        if (product?.isLotTracked && !resolvedLotId) {
          if (Math.abs(actualQty) > 0.0001 || Math.abs(expectedQty) > 0.0001) {
            throw new BadRequestException(
              `Produk "${product.name}" memiliki pelacakan lot/batch. Nomor lot wajib dipilih atau dibuat baru pada opname jika memiliki kuantitas fisik atau saldo sistem.`,
            );
          }
        }

        if (existingLine) {
          const varianceQty = actualQty - existingLine.expectedQty;
          await this.db.stockOpnameLine.update({
            where: { id: existingLine.id },
            data: {
              lotId: resolvedLotId,
              actualQty,
              varianceQty,
              notes: lineDto.notes !== undefined ? lineDto.notes : existingLine.notes,
              unitCost: lineDto.unitCost !== undefined && lineDto.unitCost > 0 ? Number(lineDto.unitCost) : existingLine.unitCost,
            },
          });
        } else {
          // New line added during count
          const product = await this.db.product.findUnique({ where: { id: lineDto.productId } });
          if (product) {
            const expectedQty = lineDto.expectedQty !== undefined ? Number(lineDto.expectedQty) : 0;
            const varianceQty = actualQty - expectedQty;
            const unitCost = lineDto.unitCost !== undefined && lineDto.unitCost > 0
              ? Number(lineDto.unitCost)
              : (product.basePurchasePrice || 0);

            await this.db.stockOpnameLine.create({
              data: {
                opnameId: id,
                productId: lineDto.productId,
                variantId: lineDto.variantId || null,
                lotId: resolvedLotId,
                expectedQty,
                actualQty,
                varianceQty,
                unitCost,
                notes: lineDto.notes || null,
              },
            });
          }
        }
      }
    }

    // Refresh opname with updated lines
    const refreshed = await this.db.stockOpname.findFirstOrThrow({
      where: { id, organizationId },
      include: { lines: { include: { lot: true } } },
    });

    if (isReconciling) {
      const lineDiscrepancies = refreshed.lines.filter((l) => l.varianceQty !== 0);
      let reconciledSupervisorName = 'Supervisor';

      if (lineDiscrepancies.length > 0) {
        if (!dto.supervisorPin || !dto.supervisorPin.trim()) {
          throw new BadRequestException('PIN Supervisor wajib diisi untuk otorisasi rekonsiliasi opname fisik yang memiliki selisih stok (BR-009).');
        }
        // Rekonsiliasi opname = penyesuaian stok: ikuti kebijakan stockAdjustment outlet gudang (ANM-32)
        const opnamePolicy = await this.companyService.getApprovalSettingsPolicy(
          organizationId,
          await this.companyService.outletIdOfWarehouse(organizationId, opn.warehouseId),
        );
        const allowedRoles: string[] = opnamePolicy?.stockAdjustment?.allowedRoleCodes?.length
          ? opnamePolicy.stockAdjustment.allowedRoleCodes
          : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
        const auth = await this.companyService.verifyRolePin(
          organizationId,
          dto.supervisorPin,
          allowedRoles,
          dto.supervisorUserId,
          { warehouseId: opn.warehouseId },
        );
        if (!auth.authorized) {
          throw new ForbiddenException(
            `Penyesuaian selisih stock opname memerlukan otorisasi PIN Supervisor dari role yang berwenang: ${allowedRoles.join(', ')}`,
          );
        }
        reconciledSupervisorName = auth.supervisor?.displayName || 'Supervisor';
      }

      // Apply ledger stock movements inside atomic transaction
      await this.db.$transaction(async (tx) => {
        for (const line of refreshed.lines) {
          if (line.varianceQty !== 0) {
            let targetLotId = line.lotId || undefined;
            const prod = await tx.product.findUnique({ where: { id: line.productId } });
            if (prod?.isLotTracked && !targetLotId) {
              let lot = await tx.productLot.findFirst({
                where: {
                  productId: prod.id,
                  organizationId,
                  ...(line.variantId ? { variantId: line.variantId } : {}),
                },
                orderBy: [{ createdAt: 'desc' }],
              });
              if (!lot) {
                const varSku = line.variantId
                  ? (await tx.productVariant.findUnique({ where: { id: line.variantId } }))?.sku
                  : null;
                const cleanCode = (varSku || prod.sku || prod.code || 'OPN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                lot = await tx.productLot.create({
                  data: {
                    organizationId,
                    productId: prod.id,
                    variantId: line.variantId || null,
                    lotNumber: `LOT-${cleanCode}-${Date.now().toString().slice(-4)}`,
                    expiryDate: this.resolveAutoLotExpiry(prod),
                  },
                });
              }
              targetLotId = lot.id;
              await tx.stockOpnameLine.update({
                where: { id: line.id },
                data: { lotId: lot.id },
              });
            }

            await this.recordMovement(organizationId, actorUserId, {
              warehouseId: refreshed.warehouseId,
              productId: line.productId,
              variantId: line.variantId || undefined,
              lotId: targetLotId,
              movementType: line.varianceQty > 0 ? ('ADJUSTMENT_IN' as any) : ('ADJUSTMENT_OUT' as any),
              quantity: Math.abs(line.varianceQty),
              unitCost: line.unitCost,
              referenceType: 'STOCK_OPNAME',
              referenceId: refreshed.opnameNumber,
              notes: `Stock opname adjustment ${line.lot?.lotNumber ? `(Lot: ${line.lot.lotNumber})` : ''}: ${line.varianceQty > 0 ? '+' : ''}${line.varianceQty} units. (Otorisasi: ${reconciledSupervisorName}) ${dto.notes || ''}`.trim(),
              supervisorUserId: dto.supervisorUserId,
              supervisorPin: dto.supervisorPin,
            }, tx);
          }
        }

        await tx.stockOpname.update({
          where: { id },
          data: {
            status: 'COMPLETED',
            reconciledById: actorUserId,
            reconciledBySupervisor: reconciledSupervisorName,
            reconciledAt: new Date(),
            notes: dto.notes ? `${refreshed.notes || ''} | ${dto.notes}`.trim() : refreshed.notes,
          },
        });
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'inventory.opname.reconcile',
        entityType: 'StockOpname',
        entityId: id,
        metadata: { opnameNumber: refreshed.opnameNumber },
      });
    } else {
      // Just save notes and status as IN_PROGRESS
      await this.db.stockOpname.update({
        where: { id },
        data: {
          status: (dto.status as any) || 'IN_PROGRESS',
          notes: dto.notes !== undefined ? dto.notes : refreshed.notes,
        },
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'inventory.opname.update',
        entityType: 'StockOpname',
        entityId: id,
        metadata: { opnameNumber: refreshed.opnameNumber },
      });
    }

    return this.getStockOpname(organizationId, id);
  }

  async reconcileStockOpname(
    organizationId: string,
    actorUserId: string,
    id: string,
    dto: ReconcileStockOpnameDto,
  ) {
    return this.updateStockOpname(organizationId, actorUserId, id, {
      ...dto,
      asReconciled: true,
      status: 'COMPLETED' as any,
    });
  }

  async deleteStockOpname(organizationId: string, actorUserId: string, id: string) {
    const opn = await this.db.stockOpname.findFirst({
      where: { id, organizationId },
    });
    if (!opn) {
      throw new NotFoundException(`Stock opname with ID ${id} not found`);
    }
    if (opn.status === 'COMPLETED') {
      throw new BadRequestException('Tidak dapat menghapus sesi stock opname yang sudah direkonsiliasi dan diposting ke buku besar.');
    }

    await this.db.$transaction([
      this.db.stockOpnameLine.deleteMany({ where: { opnameId: id } }),
      this.db.stockOpname.delete({ where: { id } }),
    ]);

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'inventory.opname.delete',
      entityType: 'StockOpname',
      entityId: id,
      metadata: { opnameNumber: opn.opnameNumber },
    });
  }
}

