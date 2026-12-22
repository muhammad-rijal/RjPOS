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
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  CreatePurchaseReceiptDto,
  CreatePurchaseReturnDto,
  PayPurchaseInvoiceDto,
  StockMovementTypeEnum,
  VoidApPaymentDto,
  VoidPurchaseInvoiceDto,
} from './inventory.dto';

@Injectable()
export class ProcurementService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
  ) {}

  // -------------------------------------------------------------------------
  // PURCHASE ORDERS
  // -------------------------------------------------------------------------

  async createPurchaseOrder(
    organizationId: string,
    createdById: string,
    dto: CreatePurchaseOrderDto,
    activeOutletId?: string,
  ) {
    const supplier = await this.db.supplier.findFirst({
      where: { id: dto.supplierId, organizationId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
    if (supplier.isArchived) {
      throw new BadRequestException(
        `Pemasok '${supplier.name}' telah diarsipkan (soft delete). Tidak dapat membuat Purchase Order.`,
      );
    }

    const resolvedOutletId = dto.outletId || activeOutletId || null;
    let resolvedWarehouseId = dto.warehouseId || null;
    if (!resolvedWarehouseId && resolvedOutletId) {
      const defaultWh = (await this.db.warehouse.findFirst({
        where: { organizationId, outletId: resolvedOutletId, isDefault: true },
      })) || (await this.db.warehouse.findFirst({
        where: { organizationId, outletId: resolvedOutletId },
      }));
      resolvedWarehouseId = defaultWh?.id || null;
    }

    const count = await this.db.purchaseOrder.count({ where: { organizationId } });
    // Bulan nomor dokumen mengikuti zona waktu outlet (bukan jam server/UTC).
    const poYm = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { outletId: resolvedOutletId, warehouseId: resolvedWarehouseId }));
    const poNumber = dto.poNumber?.trim() || `PO-${poYm}-${(count + 1).toString().padStart(4, '0')}`;

    let totalAmount = 0;
    const lineData = await Promise.all(
      dto.lines.map(async (line) => {
        const product = await this.db.product.findUnique({
          where: { id: line.productId },
          select: { id: true, name: true, hasVariants: true, baseUomId: true, basePurchasePrice: true, canBePurchased: true },
        });

        // Master flag "Dapat Dibeli" ditegakkan di backend
        if (product && product.canBePurchased === false) {
          throw new BadRequestException(`Produk "${product.name}" tidak diatur sebagai produk yang dapat dibeli.`);
        }

        if (product?.hasVariants && !line.variantId) {
          const activeVariantsCount = await this.db.productVariant.count({
            where: { productId: product.id, organizationId, isActive: true },
          });
          if (activeVariantsCount > 0) {
            throw new BadRequestException(
              `Produk "${product.name}" memiliki varian. Pemilihan varian wajib dilakukan pada Purchase Order.`,
            );
          }
        }

        let uomId = line.uomId || product?.baseUomId;
        if (!uomId) {
          const firstUom = await this.db.uom.findFirst({
            where: { organizationId },
            select: { id: true },
          });
          uomId = firstUom?.id || '';
        }

        let qtyOrdered = Number(line.qtyOrdered ?? (line as any).qty ?? 1);
        let unitPrice = Number(line.unitPrice ?? product?.basePurchasePrice ?? 0);

        // Validasi UoM terhadap master + snapshot rasio di baris PO (ANM-05)
        const uomRatio = product
          ? await this.inventoryService.resolveUomRatio(this.db, product, uomId)
          : 1;

        let taxRate = Number(line.taxRate ?? 0);
        if ((!taxRate || isNaN(taxRate) || taxRate === 0) && Array.isArray(line.taxIds) && line.taxIds.length > 0) {
          const matchedTaxes = await this.db.tax.findMany({
            where: { id: { in: line.taxIds }, organizationId },
            select: { rate: true },
          });
          taxRate = matchedTaxes.reduce((sum, t) => sum + (Number(t.rate) || 0), 0);
        }

        const lineTax = (unitPrice * qtyOrdered * taxRate) / 100;
        const subtotal = unitPrice * qtyOrdered + lineTax;
        
        const safeSubtotal = isNaN(subtotal) ? 0 : subtotal;
        totalAmount += safeSubtotal;

        return {
          productId: line.productId,
          variantId: line.variantId || null,
          uomId,
          uomRatio,
          qtyOrdered: isNaN(qtyOrdered) ? 1 : qtyOrdered,
          unitPrice: isNaN(unitPrice) ? 0 : unitPrice,
          taxRate: isNaN(taxRate) ? 0 : taxRate,
          taxIds: (line.taxIds as any) ?? undefined,
          subtotal: safeSubtotal,
        };
      }),
    );

    const safeTotalAmount = isNaN(totalAmount) ? 0 : totalAmount;

    const po = await this.db.purchaseOrder.create({
      data: {
        organizationId,
        outletId: resolvedOutletId,
        warehouseId: resolvedWarehouseId,
        poNumber,
        supplierId: dto.supplierId,
        orderDate: new Date(),
        expectedDeliveryDate: dto.expectedDeliveryDate ? new Date(dto.expectedDeliveryDate) : null,
        status: 'DRAFT',
        notes: dto.notes ?? null,
        totalAmount: safeTotalAmount,
        createdById,
        lines: {
          create: lineData as any,
        },
      },
      include: {
        lines: { include: { product: true, uom: true } },
        supplier: true,
        outlet: true,
        warehouse: true,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: createdById,
      action: 'purchase_order.create',
      entityType: 'PurchaseOrder',
      entityId: po.id,
      metadata: { poNumber, totalAmount, supplierId: dto.supplierId, outletId: resolvedOutletId, warehouseId: resolvedWarehouseId },
    });

    return po;
  }

  async listPurchaseOrders(organizationId: string, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.OR = [
        { outletId: { in: allowedOutletIds } },
        {
          outletId: null,
          receipts: {
            some: {
              warehouse: {
                outletId: { in: allowedOutletIds },
              },
            },
          },
        },
      ];
    }

    return this.db.purchaseOrder.findMany({
      where,
      include: {
        supplier: true,
        createdBy: true,
        outlet: true,
        warehouse: true,
        lines: {
          include: {
            product: { include: { baseUom: true, uomConversions: { include: { fromUom: true, toUom: true } } } },
            variant: true,
            uom: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPurchaseOrder(organizationId: string, poId: string) {
    const po = await this.db.purchaseOrder.findFirst({
      where: { id: poId, organizationId },
      include: {
        supplier: true,
        createdBy: { select: { id: true, displayName: true, email: true } },
        approvedBy: { select: { id: true, displayName: true, email: true } },
        lines: {
          include: {
            product: {
              include: {
                baseUom: true,
                uomConversions: { include: { fromUom: true, toUom: true } },
              },
            },
            variant: {
              include: {
                combinations: {
                  include: {
                    attributeValue: {
                      include: { attribute: true },
                    },
                  },
                },
              },
            },
            uom: { select: { id: true, name: true, code: true } },
            receiptLines: { select: { id: true, qtyReceived: true, uomId: true, purchaseReceiptId: true } },
          },
        },
        receipts: {
          include: {
            warehouse: { select: { id: true, name: true, code: true } },
            lines: { include: { product: true, variant: true, lot: true } },
          },
        },
      },
    });

    if (!po) {
      throw new NotFoundException('Purchase Order not found');
    }

    // Query all returns associated with this PO's receipts
    const receiptNumbers = po.receipts.map((r) => r.receiptNumber);
    const returnMovements = await this.db.stockMovement.findMany({
      where: {
        organizationId,
        referenceType: 'PURCHASE_RETURN',
        OR: [
          ...receiptNumbers.map((rn) => ({ notes: { contains: rn } })),
          { notes: { contains: po.poNumber } },
        ],
      },
      include: {
        product: { select: { id: true, name: true, sku: true, code: true } },
        lot: true,
        warehouse: { select: { id: true, name: true, code: true } },
        actor: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Group returns by return number
    const returnsGroupMap = new Map<string, any>();
    for (const rm of returnMovements) {
      const retNum = rm.referenceId || 'UNKNOWN';
      if (!returnsGroupMap.has(retNum)) {
        returnsGroupMap.set(retNum, {
          returnNumber: retNum,
          warehouse: rm.warehouse,
          createdAt: rm.createdAt,
          actor: rm.actor,
          notes: rm.notes,
          poNumber: po.poNumber,
          purchaseOrderId: po.id,
          totalAmount: 0,
          lines: [],
        });
      }
      const grp = returnsGroupMap.get(retNum);
      const absQty = Math.abs(rm.quantity);
      grp.totalAmount += rm.totalCost || (rm.unitCost * absQty);
      grp.lines.push({
        id: rm.id,
        productId: rm.productId,
        product: rm.product,
        lot: rm.lot,
        quantity: absQty,
        unitCost: rm.unitCost,
        totalCost: rm.totalCost || (rm.unitCost * absQty),
      });
    }
    const returnsList = Array.from(returnsGroupMap.values());

    // Calculate aggregated quantities per PO line (normalized to PO line's UoM)
    const enrichedLines = po.lines.map((line) => {
      const qtyOrdered = line.qtyOrdered;
      const baseUomId = line.product?.baseUomId || line.product?.baseUom?.id;
      // ANM-05: snapshot rasio baris PO diutamakan; data lama memakai master
      let poRatio = Number((line as any).uomRatio) > 0 ? Number((line as any).uomRatio) : 1;
      if (!(Number((line as any).uomRatio) > 0) && line.uomId && baseUomId && line.uomId !== baseUomId) {
        const conv = (line.product?.uomConversions || []).find((c: any) => c.fromUomId === line.uomId);
        if (conv && Number(conv.conversionRatio) > 0) {
          poRatio = Number(conv.conversionRatio);
        }
      }

      // Normalize each receiptLine quantity into the PO line's UoM
      const normalizedReceiptLines = (line.receiptLines || []).map((r: any) => {
        let rQtyInPoUom = Number(r.qtyReceived || 0);
        if (poRatio > 1 && (!r.uomId || r.uomId === baseUomId)) {
          rQtyInPoUom = Number((rQtyInPoUom / poRatio).toFixed(4));
        } else if (r.uomId && line.uomId && r.uomId !== line.uomId) {
          const rConv = (line.product?.uomConversions || []).find((c: any) => c.fromUomId === r.uomId);
          const rRatio = Number(rConv?.conversionRatio) || 1;
          rQtyInPoUom = Number(((rQtyInPoUom * rRatio) / poRatio).toFixed(4));
        }
        return {
          ...r,
          qtyReceivedBase: r.qtyReceived,
          qtyReceived: rQtyInPoUom,
        };
      });

      const qtyReceived = normalizedReceiptLines.length > 0
        ? Number(normalizedReceiptLines.reduce((sum, r) => sum + (r.qtyReceived || 0), 0).toFixed(4))
        : Number(line.qtyReceived || 0);

      // Calculate returns for this product across all returns of this PO (StockMovements are in Base UoM)
      const rawReturnedBase = returnMovements
        .filter((rm) => rm.productId === line.productId && (!line.variantId || rm.variantId === line.variantId))
        .reduce((sum, rm) => sum + Math.abs(rm.quantity), 0);
      const qtyReturned = poRatio > 1
        ? Number((rawReturnedBase / poRatio).toFixed(4))
        : rawReturnedBase;

      const qtyNetReceived = Math.max(0, Number((qtyReceived - qtyReturned).toFixed(4)));

      return {
        ...line,
        receiptLines: normalizedReceiptLines,
        qtyOrdered,
        qtyReceived,
        qtyReturned,
        qtyNetReceived,
      };
    });

    return {
      ...po,
      lines: enrichedLines,
      returns: returnsList,
    };
  }

  async confirmPurchaseOrder(organizationId: string, actorUserId: string, poId: string) {
    const po = await this.db.purchaseOrder.findFirst({ where: { id: poId, organizationId } });
    if (!po) throw new NotFoundException('Purchase Order not found');
    if (po.status !== 'DRAFT') {
      throw new BadRequestException(`Cannot confirm PO in status: ${po.status}`);
    }
    // ANM-46: konfirmasi = persetujuan PO (DRAFT → SUBMITTED), wajib lewat kebijakan poApproval yang sama.
    // Dulu endpoint ini mengubah status tanpa cek peran/ambang/outlet sehingga approval PO bisa dilewati.
    return this.approvePurchaseOrder(organizationId, actorUserId, poId);
  }

  async approvePurchaseOrder(organizationId: string, actorUserId: string, poId: string) {
    const po = await this.db.purchaseOrder.findFirst({ where: { id: poId, organizationId } });
    if (!po) throw new NotFoundException('Purchase Order not found');
    if (!['DRAFT', 'SUBMITTED'].includes(po.status)) {
      throw new BadRequestException(`PO berstatus ${po.status} tidak dapat disetujui.`);
    }

    // Role-based PO approval check based on organization / outlet policy
    await this.companyService.ensureApprovalSettingsHydrated(organizationId);
    const policy = await this.companyService.getApprovalSettingsPolicy(organizationId, (po as any).outletId || undefined);
    const poConfig = policy?.poApproval;
    const isRequired = poConfig?.required !== false;
    const threshold = Number(poConfig?.thresholdAmount || 0);
    const poTotal = Number(po.totalAmount || 0);

    const allowedRoles: string[] = (poConfig?.allowedRoleCodes && poConfig.allowedRoleCodes.length > 0)
      ? poConfig.allowedRoleCodes.map((r: string) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'PROCUREMENT'];

    const userWithRoles = await this.db.user.findUnique({
      where: { id: actorUserId },
      include: { roles: { include: { role: true } } },
    });
    const userRoles = userWithRoles?.roles.map((r) => r.role.code.toUpperCase()) || [];

    if (isRequired && (threshold <= 0 || poTotal >= threshold)) {
      // ANM-32/33: peran dinormalisasi & wajib berhak atas outlet PO. Pembuat PO boleh menyetujui
      // PO-nya sendiri selama perannya termasuk approver (keputusan 15-12-2026).
      const isAuthorized = await this.companyService.actorHasApproverRole(organizationId, actorUserId, allowedRoles, {
        outletId: (po as any).outletId,
        warehouseId: (po as any).warehouseId,
      });

      if (!isAuthorized) {
        throw new ForbiddenException(
          `Approval Purchase Order hanya berhak disetujui oleh jabatan/role terpilih (${allowedRoles.join(', ')}) yang memiliki akses ke outlet PO.`,
        );
      }
    }

    const updated = await this.db.purchaseOrder.update({
      where: { id: poId },
      data: { status: 'SUBMITTED', approvedById: actorUserId },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'purchase_order.approve',
      entityType: 'PurchaseOrder',
      entityId: poId,
      metadata: { from: po.status, to: 'SUBMITTED', approvedById: actorUserId, approverRoles: userRoles },
    });

    return updated;
  }

  async cancelPurchaseOrder(organizationId: string, actorUserId: string, poId: string) {
    const po = await this.db.purchaseOrder.findFirst({ where: { id: poId, organizationId } });
    if (!po) throw new NotFoundException('Purchase Order not found');
    if (['RECEIVED', 'CLOSED'].includes(po.status)) {
      throw new BadRequestException(`Purchase Order tidak dapat dibatalkan karena berstatus: ${po.status}`);
    }

    const activeBills = await this.db.purchaseInvoice.findMany({
      where: {
        organizationId,
        OR: [
          { purchaseReceipt: { purchaseOrderId: po.id } },
          { supplierDebts: { some: { notes: { contains: po.poNumber } } } },
        ],
        status: { not: 'CANCELLED' as any },
      },
    });

    if (activeBills.length > 0) {
      throw new BadRequestException(
        `Purchase Order (${po.poNumber}) memiliki Tagihan Vendor / Bill aktif (${activeBills[0]?.invoiceNumber || 'BILL'}). Silakan batalkan Tagihan Vendor terlebih dahulu di menu Tagihan Pembelian sebelum membatalkan Purchase Order ini.`,
      );
    }

    const updated = await this.db.purchaseOrder.update({
      where: { id: poId },
      data: { status: 'CANCELLED' },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'purchase_order.cancel',
      entityType: 'PurchaseOrder',
      entityId: poId,
      metadata: { from: po.status, to: 'CANCELLED' },
    });

    return updated;
  }

  async closePurchaseOrder(organizationId: string, actorUserId: string, poId: string, notes?: string) {
    const po = await this.db.purchaseOrder.findFirst({ where: { id: poId, organizationId } });
    if (!po) throw new NotFoundException('Purchase Order not found');
    if (po.status === 'CANCELLED') {
      throw new Error('Cannot close cancelled purchase order');
    }

    const updated = await this.db.purchaseOrder.update({
      where: { id: poId },
      data: {
        status: 'CLOSED',
        notes: notes ? (po.notes ? `${po.notes}\n[Closed: ${notes}]` : `[Closed: ${notes}]`) : po.notes,
      },
      include: { lines: { include: { product: true } }, supplier: true },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'purchase_order.close',
      entityType: 'PurchaseOrder',
      entityId: poId,
      metadata: { from: po.status, to: 'CLOSED', notes },
    });

    return updated;
  }



  // -------------------------------------------------------------------------
  // PURCHASE RECEIPTS (GOODS RECEIVED NOTE - GRN)
  // -------------------------------------------------------------------------

  async createPurchaseReceipt(organizationId: string, receivedById: string, dto: CreatePurchaseReceiptDto) {
    const warehouse = await this.db.warehouse.findFirst({
      where: { id: dto.warehouseId, organizationId },
    });
    if (!warehouse) {
      throw new NotFoundException('Warehouse not found');
    }

    // ANM-47: GRN wajib berdasarkan PO yang sudah disetujui; tanpa PO, stok & HPP bisa masuk tanpa approval PO.
    if (!dto.purchaseOrderId) {
      throw new BadRequestException('Penerimaan barang (GRN) wajib berdasarkan Purchase Order (PO) yang sudah disetujui.');
    }

    if (dto.purchaseOrderId) {
      const po = await this.db.purchaseOrder.findFirst({
        where: { id: dto.purchaseOrderId, organizationId },
      });
      if (!po) {
        throw new NotFoundException('Purchase Order tidak ditemukan.');
      }
      if (po.status === 'DRAFT') {
        throw new BadRequestException(
          `Pesanan Pembelian (PO) ${po.poNumber} masih berstatus Draft dan harus disetujui (Approve) terlebih dahulu sebelum dapat menerima barang (GRN).`,
        );
      }
      if (['CANCELLED', 'CLOSED'].includes(po.status)) {
        throw new BadRequestException(
          `Pesanan Pembelian (PO) ${po.poNumber} tidak dapat diproses karena berstatus ${po.status}.`,
        );
      }
      if (warehouse.outletId && po.outletId && po.outletId !== warehouse.outletId) {
        throw new BadRequestException(
          `Pesanan Pembelian (PO) ${po.poNumber} dialokasikan untuk outlet lain. Penerimaan barang (GRN) harus dilakukan oleh outlet yang bersangkutan.`,
        );
      }
    }

    const count = await this.db.purchaseReceipt.count({ where: { organizationId } });
    const grnYm = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { warehouseId: dto.warehouseId }));
    const receiptNumber = `GRN-${grnYm}-${(count + 1).toString().padStart(4, '0')}`;

    const receiptLinesToCreate = [];

    // Validasi seluruh baris sebelum ada mutasi stok (hindari GRN tercatat sebagian):
    // UoM wajib punya konversi di master, expiry wajib untuk produk ber-expiry.
    const uomRatioByLine = new Map<number, number>();
    const expiryByLine = new Map<number, string | undefined>();
    for (const [idx, line] of dto.lines.entries()) {
      const product = await this.db.product.findFirst({
        where: { id: line.productId, organizationId },
      });
      if (!product) {
        throw new NotFoundException(`Product ${line.productId} not found`);
      }
      uomRatioByLine.set(idx, await this.inventoryService.resolveUomRatio(this.db, product, line.uomId));

      let expiryDate: string | undefined = line.expiryDate || undefined;
      if (product.isLotTracked && product.isExpiryTracked && !expiryDate) {
        if (product.shelfLifeDays && product.shelfLifeDays > 0) {
          const exp = new Date();
          exp.setDate(exp.getDate() + product.shelfLifeDays);
          expiryDate = exp.toISOString().slice(0, 10);
        } else {
          throw new BadRequestException(
            `Produk ${product.name} wajib mengisi tanggal kedaluwarsa (atau atur masa simpan di master produk).`,
          );
        }
      }
      expiryByLine.set(idx, expiryDate);
    }

    for (const [idx, line] of dto.lines.entries()) {
      const product = await this.db.product.findFirst({
        where: { id: line.productId, organizationId },
      });
      if (!product) {
        throw new NotFoundException(`Product ${line.productId} not found`);
      }

      // Lot hanya untuk produk lot-tracked (nomor lot pada produk non-lot diabaikan)
      let lotId: string | null = null;
      if (product.isLotTracked) {
        const lotNumber = line.lotNumber || `LOT-${Date.now()}`;
        const lot = await this.inventoryService.createLot(organizationId, receivedById, {
          productId: line.productId,
          lotNumber,
          expiryDate: expiryByLine.get(idx),
          supplierId: dto.supplierId,
        });
        lotId = lot.id;
      }

      let qtyReceived = Number(line.qtyReceived);
      let unitCost = Number(line.unitCost);
      let uomIdToUse = product.baseUomId || line.uomId;

      if ((!unitCost || isNaN(unitCost) || unitCost === 0)) {
        if (line.poLineId) {
          const poLine = await this.db.purchaseOrderLine.findUnique({ where: { id: line.poLineId } });
          if (poLine && poLine.unitPrice) {
            unitCost = Number(poLine.unitPrice);
          }
        } else if (dto.purchaseOrderId) {
          const poLine = await this.db.purchaseOrderLine.findFirst({
            where: { purchaseOrderId: dto.purchaseOrderId, productId: line.productId },
          });
          if (poLine && poLine.unitPrice) {
            unitCost = Number(poLine.unitPrice);
          }
        }
        if ((!unitCost || isNaN(unitCost) || unitCost === 0) && product.basePurchasePrice) {
          unitCost = Number(product.basePurchasePrice);
        }
      }

      if (line.uomId && product.baseUomId && line.uomId !== product.baseUomId) {
        // Rasio dari master (sudah divalidasi di atas; tidak ada fallback rasio 1)
        const ratio = uomRatioByLine.get(idx) ?? 1;
        qtyReceived = qtyReceived * ratio;
        unitCost = unitCost / ratio;
        uomIdToUse = product.baseUomId;
      }

      let resolvedVariantId = line.variantId;
      if (!resolvedVariantId && line.poLineId) {
        const linkedPoLine = await this.db.purchaseOrderLine.findUnique({ where: { id: line.poLineId } });
        if (linkedPoLine?.variantId) {
          resolvedVariantId = linkedPoLine.variantId;
        }
      }

      const subtotal = qtyReceived * unitCost;
      receiptLinesToCreate.push({
        poLineId: line.poLineId ?? null,
        productId: line.productId,
        variantId: resolvedVariantId || null,
        lotId,
        uomId: uomIdToUse,
        qtyReceived,
        unitCost,
        subtotal,
      });

      // Record immutable stock movement for each received line
      await this.inventoryService.recordMovement(organizationId, receivedById, {
        warehouseId: dto.warehouseId,
        productId: line.productId,
        variantId: resolvedVariantId || undefined,
        lotId: lotId ?? undefined,
        uomId: uomIdToUse,
        movementType: StockMovementTypeEnum.PO_RECEIPT,
        quantity: qtyReceived,
        unitCost,
        referenceType: 'PURCHASE_RECEIPT',
        referenceId: receiptNumber,
        notes: `PO Receipt ${receiptNumber}`,
      });

      // Update PO Line qtyReceived if linked to PO
      if (line.poLineId) {
        const poLine = await this.db.purchaseOrderLine.findUnique({ where: { id: line.poLineId } });
        if (poLine) {
          let qtyReceivedInPoUom = Number(line.qtyReceived ?? (line as any).qty ?? 1);
          if (line.uomId && poLine.uomId && line.uomId !== poLine.uomId) {
            const inputRatio = uomRatioByLine.get(idx) ?? 1;
            const inBase = qtyReceivedInPoUom * inputRatio;
            const poRatio = await this.inventoryService.lineUomRatio(this.db, product, poLine.uomId, poLine.uomRatio);
            qtyReceivedInPoUom = poRatio > 0 ? inBase / poRatio : inBase;
          }
          const newQtyReceived = poLine.qtyReceived + qtyReceivedInPoUom;
          await this.db.purchaseOrderLine.update({
            where: { id: line.poLineId },
            data: { qtyReceived: newQtyReceived },
          });
        }
      }
    }

    const receipt = await this.db.purchaseReceipt.create({
      data: {
        organizationId,
        receiptNumber,
        purchaseOrderId: dto.purchaseOrderId ?? null,
        supplierId: dto.supplierId,
        warehouseId: dto.warehouseId,
        receivedDate: new Date(),
        status: 'POSTED',
        notes: dto.notes ?? null,
        receivedById,
        lines: {
          create: receiptLinesToCreate,
        },
      },
      include: {
        lines: { include: { product: true, lot: true, uom: true } },
        supplier: true,
        warehouse: true,
        purchaseOrder: {
          select: {
            id: true,
            poNumber: true,
            orderDate: true,
            status: true,
            supplier: true,
          },
        },
        receivedBy: {
          select: {
            id: true,
            displayName: true,
            email: true,
          },
        },
      },
    });

    // Update parent PO status if linked
    if (dto.purchaseOrderId) {
      const po = await this.db.purchaseOrder.findUnique({
        where: { id: dto.purchaseOrderId },
        include: { lines: true },
      });
      if (po) {
        const allReceived = po.lines.every((l: { qtyReceived: number; qtyOrdered: number }) => l.qtyReceived >= l.qtyOrdered);
        const partiallyReceived = po.lines.some((l: { qtyReceived: number }) => l.qtyReceived > 0);
        const newStatus = allReceived
          ? 'RECEIVED'
          : partiallyReceived
            ? 'PARTIALLY_RECEIVED'
            : po.status;
        await this.db.purchaseOrder.update({
          where: { id: po.id },
          data: { status: newStatus },
        });
      }
    }

    await this.audit.record({
      organizationId,
      actorUserId: receivedById,
      action: 'purchase_receipt.create',
      entityType: 'PurchaseReceipt',
      entityId: receipt.id,
      metadata: { receiptNumber, supplierId: dto.supplierId, warehouseId: dto.warehouseId },
    });

    return receipt;
  }

  async listPurchaseReceipts(organizationId: string, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.warehouse = { outletId: { in: allowedOutletIds } };
    }

    return this.db.purchaseReceipt.findMany({
      where,
      include: {
        supplier: true,
        warehouse: true,
        purchaseOrder: {
          select: {
            id: true,
            poNumber: true,
            orderDate: true,
            status: true,
            supplier: true,
          },
        },
        receivedBy: {
          select: {
            id: true,
            displayName: true,
            email: true,
          },
        },
        lines: {
          include: {
            product: {
              include: {
                baseUom: true,
              },
            },
            lot: true,
            uom: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }


  // -------------------------------------------------------------------------
  // PURCHASE RETURNS (RETUR PEMBELIAN KE SUPPLIER DENGAN GUARD GRN & AP)
  // -------------------------------------------------------------------------

  async getReceiptReturnableInfo(organizationId: string, receiptId: string) {
    const receipt = await this.db.purchaseReceipt.findFirst({
      where: {
        organizationId,
        OR: [{ id: receiptId }, { receiptNumber: receiptId }],
      },
      include: {
        supplier: true,
        warehouse: true,
        purchaseOrder: {
          select: {
            id: true,
            poNumber: true,
            orderDate: true,
            status: true,
          },
        },
        lines: {
          include: {
            product: {
              include: {
                baseUom: true,
              },
            },
            lot: true,
            variant: { select: { id: true, variantName: true } },
            uom: true,
            poLine: true,
          },
        },
      },
    });

    if (!receipt) {
      throw new NotFoundException('Surat Penerimaan Barang (GRN) tidak ditemukan');
    }

    // Check if this receipt is already billed in a Purchase Invoice
    const existingInvoices = await this.db.purchaseInvoice.findMany({
      where: {
        organizationId,
        OR: [
          { purchaseReceiptId: receipt.id },
          ...(receipt.purchaseOrderId ? [{ purchaseReceipt: { purchaseOrderId: receipt.purchaseOrderId } }] : []),
        ],
        status: { not: 'CANCELLED' as any },
      },
      include: {
        supplierDebts: true,
      },
    });

    const isBilled = existingInvoices.length > 0;
    const activeDebt = existingInvoices[0]?.supplierDebts?.[0];

    // Calculate previous returns for this receipt
    const returnMovements = await this.db.stockMovement.findMany({
      where: {
        organizationId,
        referenceType: 'PURCHASE_RETURN',
        warehouseId: receipt.warehouseId,
      },
    });

    // Compute returnable & warehouse stock per line
    const linesWithStock = await Promise.all(
      receipt.lines.map(async (line) => {
        // Calculate how many of this product/lot have already been returned from this receipt
        const matchedReturns = returnMovements.filter((m) => {
          const notes = m.notes || '';
          return (
            m.productId === line.productId &&
            (m.variantId ?? null) === (line.variantId ?? null) &&
            (!line.lotId || m.lotId === line.lotId) &&
            (notes.includes(receipt.receiptNumber) || notes.includes(receipt.id))
          );
        });
        const alreadyReturnedQty = matchedReturns.reduce((sum, m) => sum + Math.abs(m.quantity), 0);
        const returnableQty = Math.max(0, line.qtyReceived - alreadyReturnedQty);

        // Check current physical stock on hand in the warehouse
        const stockBalance = await this.db.stockBalance.findFirst({
          where: {
            organizationId,
            warehouseId: receipt.warehouseId,
            productId: line.productId,
            variantId: line.variantId ?? null,
            lotId: line.lotId ?? null,
          },
        });
        const currentStockOnHand = stockBalance?.qtyOnHand ?? 0;

        let unitCost = Number(line.unitCost);
        let poLine = (line as any).poLine;
        if (!poLine && receipt.purchaseOrderId) {
          poLine = await this.db.purchaseOrderLine.findFirst({
            where: { purchaseOrderId: receipt.purchaseOrderId, productId: line.productId },
          });
        }
        if ((!unitCost || isNaN(unitCost) || unitCost === 0) && poLine?.unitPrice) {
          unitCost = Number(poLine.unitPrice);
        }
        if ((!unitCost || isNaN(unitCost) || unitCost === 0) && line.product?.basePurchasePrice) {
          unitCost = Number(line.product.basePurchasePrice);
        }
        const subtotal = (Number(line.qtyReceived) || 0) * unitCost;

        return {
          id: line.id,
          poLineId: line.poLineId,
          productId: line.productId,
          productName: line.product.name,
          variantId: line.variantId ?? null,
          variantName: (line as any).variant?.variantName ?? null,
          sku: line.product.sku,
          code: line.product.code,
          lotId: line.lotId,
          lotNumber: line.lot?.lotNumber ?? null,
          expiryDate: line.lot?.expiryDate ?? null,
          uomId: line.uomId,
          uomName: line.uom?.name ?? line.uom?.code ?? line.product?.baseUom?.name ?? line.product?.baseUom?.code ?? 'Unit',
          qtyReceived: line.qtyReceived,
          alreadyReturnedQty,
          returnableQty,
          currentStockOnHand,
          unitCost,
          subtotal,
          isStockSufficient: currentStockOnHand >= returnableQty,
        };
      }),
    );

    return {
      receipt: {
        id: receipt.id,
        receiptNumber: receipt.receiptNumber,
        receivedDate: receipt.receivedDate,
        status: receipt.status,
        notes: receipt.notes,
        supplier: receipt.supplier,
        warehouse: receipt.warehouse,
        purchaseOrder: receipt.purchaseOrder,
      },
      isBilled,
      billingInfo: isBilled && existingInvoices[0]
        ? {
            invoiceNumber: existingInvoices[0].invoiceNumber,
            invoiceStatus: existingInvoices[0].status,
            debtStatus: activeDebt?.status ?? 'UNKNOWN',
            debtRemaining: activeDebt?.remainingAmount ?? 0,
          }
        : null,
      lines: linesWithStock,
    };
  }

  async createPurchaseReturn(organizationId: string, actorUserId: string, dto: CreatePurchaseReturnDto, activeOutletId?: string) {
    // ANM-30/31: kebijakan & pemberi persetujuan mengikuti outlet gudang penerimaan yang diretur
    const returnReceipt = dto.purchaseReceiptId
      ? await this.db.purchaseReceipt.findFirst({ where: { id: dto.purchaseReceiptId, organizationId }, select: { warehouseId: true } })
      : null;
    const approvalPolicy = await this.companyService.getApprovalSettingsPolicy(
      organizationId,
      await this.companyService.outletIdOfWarehouse(organizationId, returnReceipt?.warehouseId),
    );
    if (approvalPolicy.purchaseReturn?.required || dto.supervisorPin) {
      const allowedRoles = approvalPolicy.purchaseReturn?.allowedRoleCodes || ['ADMIN', 'ADMIN_HEAD', 'SUPERVISOR', 'PROCUREMENT', 'OWNER'];
      const supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { warehouseId: returnReceipt?.warehouseId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Retur Pembelian Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
    }

    if (!dto.purchaseReceiptId) {
      throw new BadRequestException('Nomor / ID Surat Penerimaan Barang (GRN) wajib dipilih untuk melakukan retur pembelian.');
    }

    const receipt = await this.db.purchaseReceipt.findFirst({
      where: {
        organizationId,
        OR: [{ id: dto.purchaseReceiptId }, { receiptNumber: dto.purchaseReceiptId }],
      },
      include: {
        supplier: true,
        warehouse: true,
        purchaseOrder: true,
        lines: { include: { product: true, lot: true, uom: true, poLine: true } },
      },
    });

    if (!receipt) {
      throw new NotFoundException('Surat Penerimaan Barang (GRN) tidak ditemukan.');
    }

    if (activeOutletId && activeOutletId !== 'ALL' && receipt.warehouse?.outletId && receipt.warehouse.outletId !== activeOutletId) {
      throw new BadRequestException(
        `Surat Penerimaan Barang (GRN) ${receipt.receiptNumber} diproses di outlet lain. Retur pembelian hanya dapat diproses jika outlet aktif pada header sesuai dengan outlet penerimaan barang.`,
      );
    }

    if (receipt.status === 'CANCELLED') {
      throw new BadRequestException('Penerimaan barang (GRN) ini sudah dibatalkan dan tidak dapat diretur.');
    }

    const supplierId = dto.supplierId || receipt.supplierId;
    const warehouseId = dto.warehouseId || receipt.warehouseId;

    const supplier = await this.db.supplier.findFirst({
      where: { id: supplierId, organizationId },
    });
    if (!supplier) throw new NotFoundException('Supplier tidak ditemukan');

    const warehouse = await this.db.warehouse.findFirst({
      where: { id: warehouseId, organizationId },
    });
    if (!warehouse) throw new NotFoundException('Gudang tidak ditemukan');

    if (!dto.lines || dto.lines.length === 0) {
      throw new BadRequestException('Daftar barang yang akan diretur tidak boleh kosong.');
    }

    // Previous return movements for this receipt
    const existingReturns = await this.db.stockMovement.findMany({
      where: {
        organizationId,
        referenceType: 'PURCHASE_RETURN',
        warehouseId,
      },
    });

    const count = await this.db.stockMovement.count({
      where: { organizationId, referenceType: 'PURCHASE_RETURN' },
    });
    const pretYm = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { warehouseId }));
    const returnNumber = `PRET-${pretYm}-${(count + 1).toString().padStart(4, '0')}`;

    const movements = [];
    let totalReturnAmount = 0;

    // Validate each line against GRN received qty, existing returns, and warehouse physical stock
    for (const line of dto.lines) {
      const returnQty = Number(line.qty);
      if (!returnQty || returnQty <= 0) {
        throw new BadRequestException('Kuantitas retur per item harus lebih dari 0.');
      }

      // ANM-11: cocokkan baris GRN berdasarkan id baris; bila tidak ada, wajib sama produk + varian (+ lot bila dikirim)
      const receiptLine = line.receiptLineId
        ? receipt.lines.find((rl) => rl.id === line.receiptLineId && rl.productId === line.productId)
        : receipt.lines.find(
            (rl) =>
              rl.productId === line.productId &&
              ((rl as any).variantId ?? null) === (line.variantId ?? null) &&
              (!line.lotId || rl.lotId === line.lotId),
          );
      if (!receiptLine) {
        throw new BadRequestException(`Produk tidak ditemukan dalam surat penerimaan barang ${receipt.receiptNumber}.`);
      }

      // ANM-11: varian & lot retur mengikuti baris GRN
      const returnVariantId: string | null = (receiptLine as any).variantId ?? (line as any).variantId ?? null;
      const returnLotId: string | null = line.lotId ?? receiptLine.lotId ?? null;

      // Calculate previously returned qty (per produk + varian + lot baris GRN)
      const prevReturns = existingReturns.filter((m) => {
        const notes = m.notes || '';
        return (
          m.productId === line.productId &&
          (m.variantId ?? null) === returnVariantId &&
          (!receiptLine.lotId || m.lotId === receiptLine.lotId) &&
          (notes.includes(receipt.receiptNumber) || notes.includes(receipt.id))
        );
      });
      const alreadyReturned = prevReturns.reduce((sum, m) => sum + Math.abs(m.quantity), 0);
      const returnableQty = Math.max(0, receiptLine.qtyReceived - alreadyReturned);

      if (returnQty > returnableQty) {
        throw new BadRequestException(
          `Kuantitas retur (${returnQty}) melebihi sisa barang yang dapat diretur (${returnableQty}) untuk produk ${receiptLine.product.name} pada GRN ${receipt.receiptNumber}.`,
        );
      }

      // Validate physical stock in warehouse
      const stockBalance = await this.db.stockBalance.findFirst({
        where: {
          organizationId,
          warehouseId,
          productId: line.productId,
          variantId: returnVariantId,
          lotId: returnLotId,
        },
      });
      const availableStock = stockBalance?.qtyOnHand ?? 0;
      if (availableStock < returnQty) {
        throw new BadRequestException(
          `Stok fisik produk "${receiptLine.product.name}" di gudang "${warehouse.name}" tidak mencukupi untuk diretur. Stok fisik tersedia: ${availableStock}, Kuantitas retur diminta: ${returnQty}.`,
        );
      }

      let unitCost = Number(line.unitCost ?? receiptLine.unitCost);
      if ((!unitCost || isNaN(unitCost) || unitCost === 0) && (receiptLine as any).poLine?.unitPrice) {
        unitCost = Number((receiptLine as any).poLine.unitPrice);
      }
      if ((!unitCost || isNaN(unitCost) || unitCost === 0) && receipt.purchaseOrderId) {
        const poLine = await this.db.purchaseOrderLine.findFirst({
          where: { purchaseOrderId: receipt.purchaseOrderId, productId: line.productId },
        });
        if (poLine && poLine.unitPrice) {
          unitCost = Number(poLine.unitPrice);
        }
      }
      if ((!unitCost || isNaN(unitCost) || unitCost === 0) && receiptLine.product?.basePurchasePrice) {
        unitCost = Number(receiptLine.product.basePurchasePrice);
      }

      const lineCost = unitCost * returnQty;
      totalReturnAmount += lineCost;

      const grnTag = `[GRN: ${receipt.receiptNumber}]${receipt.purchaseOrder?.poNumber ? ` [PO: ${receipt.purchaseOrder.poNumber}]` : ''}`;
      const rawReason = line.reason || dto.notes || `Retur Pembelian ke ${supplier.name}`;
      const returnMovementNotes = rawReason.includes(receipt.receiptNumber) ? rawReason : `${rawReason} ${grnTag}`;

      // Record OUT stock movement (decrement stock)
      const movement = await this.inventoryService.recordMovement(organizationId, actorUserId, {
        warehouseId,
        productId: line.productId,
        variantId: returnVariantId ?? undefined,
        lotId: returnLotId ?? undefined,
        uomId: receiptLine.uomId,
        movementType: StockMovementTypeEnum.OUT,
        quantity: -Math.abs(returnQty),
        unitCost,
        referenceType: 'PURCHASE_RETURN',
        referenceId: returnNumber,
        notes: returnMovementNotes,
      });
      movements.push(movement);

      // Decrement PO Line qtyReceived if linked (convert returnQty in Base UOM to PO line's UOM)
      if (receiptLine.poLineId) {
        const poLine = await this.db.purchaseOrderLine.findUnique({ where: { id: receiptLine.poLineId } });
        if (poLine) {
          let poLineReturnDelta = returnQty;
          if (poLine.uomId && receiptLine.product?.baseUomId && poLine.uomId !== receiptLine.product.baseUomId) {
            const poRatio = await this.inventoryService.lineUomRatio(this.db, receiptLine.product, poLine.uomId, poLine.uomRatio);
            if (poRatio > 0) {
              poLineReturnDelta = returnQty / poRatio;
            }
          }
          await this.db.purchaseOrderLine.update({
            where: { id: receiptLine.poLineId },
            data: { qtyReceived: Math.max(0, poLine.qtyReceived - poLineReturnDelta) },
          });
        }
      }
    }

    // Check if this GRN or its PO is already billed in AP (Vendor Bill)
    const existingInvoices = await this.db.purchaseInvoice.findMany({
      where: {
        organizationId,
        OR: [
          { purchaseReceiptId: receipt.id },
          ...(receipt.purchaseOrderId ? [{ purchaseReceipt: { purchaseOrderId: receipt.purchaseOrderId } }] : []),
        ],
        status: { not: 'CANCELLED' as any },
      },
      include: {
        supplierDebts: true,
      },
    });

    const activeInvoice = existingInvoices[0];
    let apAdjusted = false;
    let apAdjustmentNotes = '';

    if (activeInvoice) {
      const supplierDebt = activeInvoice.supplierDebts?.[0];

      if (supplierDebt && ['OPEN', 'PARTIALLY_PAID', 'OVERDUE'].includes(supplierDebt.status)) {
        // Auto-adjust Supplier Debt (AP) by deducting the return amount
        const newDebtRemaining = Math.max(0, supplierDebt.remainingAmount - totalReturnAmount);
        const newDebtStatus = newDebtRemaining <= 0 ? 'PAID' : supplierDebt.status;
        const newInvoiceOutstanding = Math.max(0, activeInvoice.outstandingAmount - totalReturnAmount);
        const newInvoiceStatus = newInvoiceOutstanding <= 0 ? 'PAID' : activeInvoice.status;

        await this.db.supplierDebt.update({
          where: { id: supplierDebt.id },
          data: {
            remainingAmount: newDebtRemaining,
            status: newDebtStatus as any,
            notes: supplierDebt.notes
              ? `${supplierDebt.notes}\n[Retur ${returnNumber}: -Rp ${totalReturnAmount.toLocaleString('id-ID')}]`
              : `[Retur ${returnNumber}: -Rp ${totalReturnAmount.toLocaleString('id-ID')}]`,
          },
        });

        await this.db.purchaseInvoice.update({
          where: { id: activeInvoice.id },
          data: {
            outstandingAmount: newInvoiceOutstanding,
            status: newInvoiceStatus as any,
          },
        });

        apAdjusted = true;
        apAdjustmentNotes = `Hutang Dagang (Faktur ${activeInvoice.invoiceNumber}) otomatis dikurangi sebesar Rp ${totalReturnAmount.toLocaleString('id-ID')}. Sisa tagihan: Rp ${newDebtRemaining.toLocaleString('id-ID')}.`;
      } else if (supplierDebt && supplierDebt.status === 'PAID') {
        apAdjusted = false;
        apAdjustmentNotes = `Faktur ${activeInvoice.invoiceNumber} sudah lunas. Saldo kredit supplier / refund retur sebesar Rp ${totalReturnAmount.toLocaleString('id-ID')} dicatat untuk klaim ke supplier.`;
      }
    } else {
      apAdjustmentNotes = 'GRN belum difakturkan. Sisa barang diterima yang dapat difaktur telah disesuaikan secara otomatis.';
    }

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'purchase_return.create',
      entityType: 'StockMovement',
      entityId: returnNumber,
      metadata: {
        returnNumber,
        receiptNumber: receipt.receiptNumber,
        purchaseReceiptId: receipt.id,
        purchaseOrderId: receipt.purchaseOrderId,
        poNumber: receipt.purchaseOrder?.poNumber,
        supplierId,
        supplierName: supplier.name,
        warehouseId,
        warehouseName: warehouse.name,
        totalReturnAmount,
        itemCount: dto.lines.length,
        apAdjusted,
        apAdjustmentNotes,
      },
    });

    return {
      returnNumber,
      receiptNumber: receipt.receiptNumber,
      poNumber: receipt.purchaseOrder?.poNumber,
      purchaseOrderId: receipt.purchaseOrderId,
      supplierId,
      supplierName: supplier.name,
      warehouseId,
      warehouseName: warehouse.name,
      totalAmount: totalReturnAmount,
      apAdjusted,
      apAdjustmentNotes,
      movements,
    };
  }

  async listPurchaseReturns(organizationId: string, allowedOutletIds?: string[]) {
    const movementWhere: any = {
      organizationId,
      referenceType: 'PURCHASE_RETURN',
    };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      movementWhere.warehouse = { outletId: { in: allowedOutletIds } };
    }

    const [movements, auditLogs, receipts] = await Promise.all([
      this.db.stockMovement.findMany({
        where: movementWhere,
        include: {
          product: { select: { id: true, name: true, sku: true, code: true } },
          lot: true,
          warehouse: { select: { id: true, name: true, code: true } },
          actor: { select: { id: true, displayName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.db.auditLog.findMany({
        where: {
          organizationId,
          action: 'purchase_return.create',
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.db.purchaseReceipt.findMany({
        where: { organizationId },

        include: {
          supplier: { select: { id: true, name: true, code: true } },
          purchaseOrder: { select: { id: true, poNumber: true } },
        },
      }),
    ]);

    const receiptByNumMap = new Map<string, any>();
    for (const r of receipts) {
      receiptByNumMap.set(r.receiptNumber, r);
    }

    const auditMetaMap = new Map<string, any>();
    for (const a of auditLogs) {
      if (a.metadata && typeof a.metadata === 'object') {
        const meta = a.metadata as any;
        if (meta.returnNumber) {
          auditMetaMap.set(meta.returnNumber, meta);
        }
      }
    }

    const groupedMap = new Map<string, any>();
    for (const m of movements) {
      const retNum = m.referenceId || 'UNKNOWN';
      if (!groupedMap.has(retNum)) {
        const auditMeta = auditMetaMap.get(retNum);
        const receipt = auditMeta?.receiptNumber ? receiptByNumMap.get(auditMeta.receiptNumber) : null;

        groupedMap.set(retNum, {
          returnNumber: retNum,
          receiptNumber: auditMeta?.receiptNumber || receipt?.receiptNumber || '-',
          poNumber: auditMeta?.poNumber || receipt?.purchaseOrder?.poNumber || '-',
          purchaseOrderId: auditMeta?.purchaseOrderId || receipt?.purchaseOrderId || null,
          supplier: receipt?.supplier || (auditMeta?.supplierName ? { name: auditMeta.supplierName } : null),
          warehouse: m.warehouse,
          createdAt: m.createdAt,
          actor: m.actor,
          notes: m.notes,
          totalAmount: 0,
          lines: [],
        });
      }
      const group = groupedMap.get(retNum);
      const absQty = Math.abs(m.quantity);
      group.totalAmount += m.totalCost || (m.unitCost * absQty);
      group.lines.push({
        id: m.id,
        productId: m.productId,
        product: m.product,
        lot: m.lot,
        quantity: absQty,
        unitCost: m.unitCost,
        totalCost: m.totalCost || (m.unitCost * absQty),
      });
    }

    return Array.from(groupedMap.values());
  }

  // -------------------------------------------------------------------------
  // PURCHASE INVOICES (VENDOR BILLS & AP DENGAN INVOICE POLICY & PO GUARD)
  // -------------------------------------------------------------------------

  async getPurchaseOrderBillableInfo(organizationId: string, poId: string) {
    const po = await this.db.purchaseOrder.findFirst({
      where: {
        organizationId,
        OR: [{ id: poId }, { poNumber: poId }],
      },
      include: {
        supplier: true,
        lines: {
          include: {
            product: {
              include: {
                baseUom: true,
              },
            },
            uom: true,
            variant: { select: { id: true, variantName: true, sku: true } },
          },
        },
        receipts: {
          include: {
            lines: true,
          },
        },
      },
    });

    if (!po) {
      throw new NotFoundException('Purchase Order (PO) tidak ditemukan');
    }
    if (po.status === 'DRAFT') {
      throw new BadRequestException('Purchase Order (PO) masih berstatus Draft dan harus disetujui (Approve) terlebih dahulu sebelum penagihan/billing.');
    }
    if (['CANCELLED', 'CLOSED'].includes(po.status)) {
      throw new BadRequestException(`Purchase Order (PO) tidak dapat ditagih karena berstatus ${po.status}.`);
    }

    // Get existing invoices strictly belonging to this PO (never cross-contaminate from other POs)
    const existingInvoices = await this.db.purchaseInvoice.findMany({
      where: {
        organizationId,
        OR: [
          { purchaseReceipt: { purchaseOrderId: po.id } },
          { supplierDebts: { some: { notes: { contains: po.poNumber } } } },
        ],
        status: { not: 'CANCELLED' as any },
      },
      include: {
        lines: true,
      },
    });

    const linesWithBillable = po.lines.map((line) => {
      const invoicePolicy = line.product.invoicePolicy || 'RECEIVED_QTY';
      const qtyOrdered = line.qtyOrdered;
      const qtyReceived = line.qtyReceived;

      // Calculate already billed quantity for this product + variant in this PO (ANM-11)
      let alreadyBilledQty = 0;
      for (const inv of existingInvoices) {
        for (const invLine of inv.lines) {
          if (invLine.productId === line.productId && (invLine.variantId ?? null) === (line.variantId ?? null)) {
            alreadyBilledQty += invLine.qty;
          }
        }
      }

      let maxBillableQty = 0;
      let billableReason = '';

      if (invoicePolicy === 'ORDERED_QTY') {
        maxBillableQty = Math.max(0, qtyOrdered - alreadyBilledQty);
        billableReason = `Berdasarkan Pesanan (Ordered: ${qtyOrdered}, Billed: ${alreadyBilledQty})`;
      } else {
        // RECEIVED_QTY (by delivery)
        maxBillableQty = Math.max(0, qtyReceived - alreadyBilledQty);
        billableReason = `Berdasarkan Penerimaan GRN (Received: ${qtyReceived}, Billed: ${alreadyBilledQty})`;
      }

      const isFullyBilled = alreadyBilledQty >= (invoicePolicy === 'ORDERED_QTY' ? qtyOrdered : qtyReceived) && (invoicePolicy === 'ORDERED_QTY' ? qtyOrdered > 0 : qtyReceived > 0);

      return {
        poLineId: line.id,
        productId: line.productId,
        variantId: line.variantId ?? null,
        variantName: (line as any).variant?.variantName ?? null,
        productName: line.product.name,
        sku: line.product.sku,
        code: line.product.code,
        uomId: line.uomId,
        uomName: line.uom?.name ?? line.uom?.code ?? line.product?.baseUom?.name ?? line.product?.baseUom?.code ?? 'Unit',
        unitPrice: line.unitPrice,
        taxRate: line.taxRate,
        invoicePolicy,
        qtyOrdered,
        qtyReceived,
        alreadyBilledQty,
        billableQty: maxBillableQty,
        isFullyBilled,
        canBill: maxBillableQty > 0,
        billableReason,
      };
    });

    const isAllFullyBilled = linesWithBillable.every((l) => l.isFullyBilled || (!l.canBill && l.alreadyBilledQty > 0));

    return {
      po: {
        id: po.id,
        poNumber: po.poNumber,
        orderDate: po.orderDate,
        expectedDeliveryDate: po.expectedDeliveryDate,
        status: po.status,
        notes: po.notes,
        totalAmount: po.totalAmount,
        supplier: po.supplier,
      },
      isAllFullyBilled,
      lines: linesWithBillable,
    };
  }

  async createPurchaseInvoice(
    organizationId: string,
    actorUserId: string,
    dto: CreatePurchaseInvoiceDto,
    activeOutletId?: string,
  ) {
    if (!dto.purchaseOrderId && !dto.purchaseReceiptId) {
      throw new BadRequestException('Nomor Purchase Order (PO) atau Surat Penerimaan Barang (GRN) wajib dipilih untuk membuat Faktur Pembelian.');
    }

    let po: any = null;
    let receipt: any = null;

    if (dto.purchaseReceiptId) {
      receipt = await this.db.purchaseReceipt.findFirst({
        where: {
          organizationId,
          OR: [{ id: dto.purchaseReceiptId }, { receiptNumber: dto.purchaseReceiptId }],
        },
        include: {
          warehouse: true,
          purchaseOrder: { include: { lines: { include: { product: true } } } },
          lines: { include: { product: true } },
          supplier: true,
        },
      });
      if (!receipt) throw new NotFoundException('Surat Penerimaan Barang (GRN) tidak ditemukan.');
      if (receipt.purchaseOrder) po = receipt.purchaseOrder;
    }

    if (dto.purchaseOrderId && !po) {
      po = await this.db.purchaseOrder.findFirst({
        where: {
          organizationId,
          OR: [{ id: dto.purchaseOrderId }, { poNumber: dto.purchaseOrderId }],
        },
        include: {
          lines: { include: { product: true, uom: true } },
          supplier: true,
          receipts: { include: { lines: true } },
        },
      });
      if (!po) throw new NotFoundException('Purchase Order (PO) tidak ditemukan.');
    }

    if (po && (po.status === 'CANCELLED' || po.status === 'DRAFT')) {
      throw new BadRequestException(
        po.status === 'DRAFT'
          ? `Pesanan Pembelian (PO) ${po.poNumber} masih berstatus Draft dan harus disetujui (Approve) terlebih dahulu sebelum dibuatkan faktur.`
          : 'Purchase Order ini sudah dibatalkan dan tidak dapat dibuatkan faktur.',
      );
    }

    const supplierId = dto.supplierId || po?.supplierId || receipt?.supplierId;
    const resolvedOutletId = dto.outletId || activeOutletId || po?.outletId || receipt?.warehouse?.outletId || null;

    const supplier = await this.db.supplier.findFirst({
      where: { id: supplierId, organizationId },
    });
    if (!supplier) throw new NotFoundException('Supplier tidak ditemukan');

    // Get existing invoices to check already billed quantities
    const existingInvoices = await this.db.purchaseInvoice.findMany({
      where: {
        organizationId,
        OR: [
          ...(po
            ? [
                { purchaseReceipt: { purchaseOrderId: po.id } },
                { supplierDebts: { some: { notes: { contains: po.poNumber } } } },
              ]
            : []),
          ...(receipt ? [{ purchaseReceiptId: receipt.id }] : []),
        ],
        status: { not: 'CANCELLED' as any },
      },
      include: { lines: true },
    });

    const linesToCreate = [];
    let subtotal = 0;

    // Build lines to invoice
    const requestedLines = dto.lines && dto.lines.length > 0 ? dto.lines : null;

    if (requestedLines) {
      for (const line of requestedLines) {
        const product = await this.db.product.findUnique({
          where: { id: line.productId },
          select: { id: true, name: true, baseUomId: true, invoicePolicy: true, basePurchasePrice: true, hasVariants: true },
        });
        if (!product) throw new NotFoundException(`Produk ${line.productId} tidak ditemukan.`);

        const invoicePolicy = product.invoicePolicy || 'RECEIVED_QTY';

        // ANM-11: baris dicocokkan per produk + varian. Bila varian tidak dikirim dan PO hanya punya
        // satu baris untuk produk ini, varian diambil dari baris PO tersebut.
        const productPoLines = (po?.lines || []).filter((pl: any) => pl.productId === line.productId);
        let variantId: string | null = line.variantId || null;
        if (!variantId && productPoLines.length === 1) variantId = productPoLines[0].variantId ?? null;
        if (!variantId && product.hasVariants && productPoLines.length > 1) {
          throw new BadRequestException(`Produk "${product.name}" memiliki beberapa varian di PO. Pilih varian pada baris faktur.`);
        }
        const sameItem = (x: any) => x.productId === line.productId && (x.variantId ?? null) === variantId;
        const poLine = productPoLines.find(sameItem) ?? (variantId ? undefined : productPoLines[0]);

        // Compute already billed qty (per produk + varian)
        let alreadyBilled = 0;
        for (const inv of existingInvoices) {
          for (const invLine of inv.lines) {
            if (sameItem(invLine)) {
              alreadyBilled += invLine.qty;
            }
          }
        }

        const qtyRequested = Number(line.qty);
        if (qtyRequested <= 0) {
          throw new BadRequestException(`Kuantitas faktur untuk produk ${product.name} harus lebih dari 0.`);
        }

        // Domain Guard by Invoice Policy
        if (invoicePolicy === 'RECEIVED_QTY') {
          const qtyReceived = poLine
            ? poLine.qtyReceived
            : (receipt?.lines?.filter(sameItem).reduce((sum: number, rl: any) => sum + Number(rl.qtyReceived || 0), 0) ?? 0);
          const maxBillable = Math.max(0, qtyReceived - alreadyBilled);

          if (qtyReceived === 0) {
            throw new BadRequestException(
              `Produk "${product.name}" memiliki kebijakan Faktur Berdasarkan Penerimaan (RECEIVED_QTY). Barang belum diterima (GRN) sama sekali. Faktur belum dapat dibuat sebelum barang diterima.`,
            );
          }

          if (qtyRequested > maxBillable) {
            throw new BadRequestException(
              `Produk "${product.name}" memiliki kebijakan Faktur Berdasarkan Penerimaan (RECEIVED_QTY). Barang diterima: ${qtyReceived}, Sudah difaktur sebelumnya: ${alreadyBilled}, Maksimal dapat difaktur: ${maxBillable}. Kuantitas diminta: ${qtyRequested}.`,
            );
          }
        } else {
          // ORDERED_QTY
          const qtyOrdered = poLine ? poLine.qtyOrdered : qtyRequested;
          const maxBillable = Math.max(0, qtyOrdered - alreadyBilled);

          if (qtyRequested > maxBillable) {
            throw new BadRequestException(
              `Produk "${product.name}" memiliki kebijakan Faktur Berdasarkan Pesanan (ORDERED_QTY). Kuantitas pesanan PO: ${qtyOrdered}, Sudah difaktur: ${alreadyBilled}, Maksimal dapat difaktur: ${maxBillable}. Kuantitas diminta: ${qtyRequested}.`,
            );
          }
        }

        const unitPrice = Number(line.unitPrice ?? poLine?.unitPrice ?? product.basePurchasePrice ?? 0);
        const lineSubtotal = qtyRequested * unitPrice;
        subtotal += lineSubtotal;

        linesToCreate.push({
          productId: line.productId,
          variantId,
          uomId: line.uomId || poLine?.uomId || product.baseUomId || '',
          qty: qtyRequested,
          unitPrice,
          subtotal: lineSubtotal,
        });
      }
    } else if (po && po.lines?.length) {
      // Default: create bill from all available billable lines in PO
      for (const line of po.lines) {
        const invoicePolicy = line.product.invoicePolicy || 'RECEIVED_QTY';
        let alreadyBilled = 0;
        for (const inv of existingInvoices) {
          for (const invLine of inv.lines) {
            if (invLine.productId === line.productId && (invLine.variantId ?? null) === (line.variantId ?? null)) {
              alreadyBilled += invLine.qty;
            }
          }
        }

        const maxBillable = invoicePolicy === 'ORDERED_QTY'
          ? Math.max(0, line.qtyOrdered - alreadyBilled)
          : Math.max(0, line.qtyReceived - alreadyBilled);

        if (maxBillable > 0) {
          const lineSubtotal = maxBillable * line.unitPrice;
          subtotal += lineSubtotal;
          linesToCreate.push({
            productId: line.productId,
            variantId: line.variantId ?? null,
            uomId: line.uomId,
            qty: maxBillable,
            unitPrice: line.unitPrice,
            subtotal: lineSubtotal,
          });
        }
      }

      if (linesToCreate.length === 0) {
        throw new BadRequestException(
          'Tidak ada item yang dapat difakturkan pada PO ini. Pastikan barang sudah diterima (jika kebijakan Berdasarkan Penerimaan) atau periksa apakah seluruh pesanan sudah selesai difakturkan.',
        );
      }
    }

    const count = await this.db.purchaseInvoice.count({ where: { organizationId } });
    const pinvYm = yearMonthInTimezone(await resolveDocumentTimezone(this.db, organizationId, { outletId: po?.outletId, warehouseId: po?.warehouseId }));
    const invoiceNumber = `PINV-${pinvYm}-${(count + 1).toString().padStart(4, '0')}`;

    const taxAmount = Number(dto.taxAmount || 0);
    const totalAmount = subtotal + taxAmount;

    const resolvedReceiptId = receipt?.id ?? po?.receipts?.[0]?.id ?? null;
    const poNoteTag = po ? `[PO: ${po.poNumber}]` : '';
    const resolvedDebtNotes = dto.notes
      ? (poNoteTag && !dto.notes.includes(po.poNumber) ? `${dto.notes} ${poNoteTag}` : dto.notes)
      : (po ? `Faktur pembelian atas PO: ${po.poNumber}` : null);

    const invoice = await this.db.purchaseInvoice.create({
      data: {
        organizationId,
        outletId: resolvedOutletId,
        invoiceNumber,
        supplierId,
        purchaseReceiptId: resolvedReceiptId,
        invoiceDate: new Date(),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        status: 'UNPAID',
        subtotal,
        taxAmount,
        totalAmount,
        outstandingAmount: totalAmount,
        lines: {
          create: linesToCreate,
        },
      },
      include: {
        lines: { include: { product: true } },
        supplier: true,
        outlet: true,
      },
    });

    // Create corresponding SupplierDebt entry in Accounts Payable ledger
    await this.db.supplierDebt.create({
      data: {
        organizationId,
        supplierId,
        purchaseInvoiceId: invoice.id,
        invoiceNumber,
        totalAmount,
        paidAmount: 0,
        remainingAmount: totalAmount,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        status: 'OPEN',
        notes: resolvedDebtNotes,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'purchase_invoice.create',
      entityType: 'PurchaseInvoice',
      entityId: invoice.id,
      metadata: {
        invoiceNumber,
        poNumber: po?.poNumber,
        receiptNumber: receipt?.receiptNumber,
        totalAmount,
        supplierId,
        outletId: resolvedOutletId,
        itemCount: linesToCreate.length,
      },
    });

    return invoice;
  }


  async listPurchaseInvoices(organizationId: string, allowedOutletIds?: string[]) {
    const where: any = { organizationId };
    if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.OR = [
        { outletId: { in: allowedOutletIds } },
        {
          outletId: null,
          purchaseReceipt: {
            warehouse: {
              outletId: { in: allowedOutletIds },
            },
          },
        },
      ];
    }

    return this.db.purchaseInvoice.findMany({
      where,
      include: {
        supplier: true,
        outlet: true,
        purchaseReceipt: {
          select: {
            id: true,
            receiptNumber: true,
            warehouse: true,
            purchaseOrder: { select: { id: true, poNumber: true } },
          },
        },
        lines: { include: { product: true, uom: true } },
        supplierDebts: true,
        apAllocations: {
          include: {
            paymentMethod: true,
          },
          orderBy: { allocatedAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPurchaseInvoiceById(organizationId: string, id: string) {
    const invoice = await this.db.purchaseInvoice.findFirst({
      where: { id, organizationId },
      include: {
        supplier: true,
        purchaseReceipt: {
          include: {
            warehouse: true,
            purchaseOrder: true,
          },
        },
        lines: { include: { product: true, uom: true } },
        supplierDebts: {
          include: {
            allocations: true,
          },
        },
        apAllocations: {
          include: {
            paymentMethod: true,
          },
          orderBy: { allocatedAt: 'asc' },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException('Purchase invoice not found');
    }

    return invoice;
  }

  async payPurchaseInvoice(organizationId: string, actorUserId: string, invoiceId: string, dto: PayPurchaseInvoiceDto, activeOutletId?: string) {
    const invoice = await this.db.purchaseInvoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: {
        supplier: true,
        supplierDebts: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException('Purchase invoice not found');
    }

    if (activeOutletId && activeOutletId !== 'ALL' && invoice.outletId && invoice.outletId !== activeOutletId) {
      throw new BadRequestException(
        `Tagihan Faktur ${invoice.invoiceNumber} milik outlet lain. Pembayaran tagihan vendor hanya dapat diproses jika outlet aktif pada header sesuai dengan outlet faktur.`,
      );
    }

    if (invoice.outstandingAmount <= 0 || invoice.status === 'PAID') {
      throw new BadRequestException('Invoice is already fully paid');
    }

    const payAmount = Number(dto.amount);
    if (payAmount <= 0) {
      throw new BadRequestException('Payment amount must be greater than 0');
    }

    if (payAmount > invoice.outstandingAmount + 0.001) {
      throw new BadRequestException(
        `Payment amount (${payAmount}) exceeds outstanding balance (${invoice.outstandingAmount})`,
      );
    }

    // Ensure SupplierDebt exists
    let supplierDebt = invoice.supplierDebts?.[0];
    if (!supplierDebt) {
      supplierDebt = await this.db.supplierDebt.create({
        data: {
          organizationId,
          supplierId: invoice.supplierId,
          purchaseInvoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          totalAmount: invoice.totalAmount,
          paidAmount: 0,
          remainingAmount: invoice.outstandingAmount,
          status: 'OPEN',
        },
      });
    }

    // Create AP Payment Allocation
    const allocation = await this.db.apPaymentAllocation.create({
      data: {
        organizationId,
        supplierDebtId: supplierDebt.id,
        purchaseInvoiceId: invoice.id,
        paymentMethodId: dto.paymentMethodId || null,
        referenceNumber: dto.referenceNumber || null,
        allocationType: 'INVOICE_PAYMENT',
        amount: payAmount,
        allocatedAt: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
        notes: dto.notes || null,
      },
    });

    const newOutstanding = Math.max(0, invoice.outstandingAmount - payAmount);
    const newInvoiceStatus = newOutstanding <= 0 ? 'PAID' : 'PARTIALLY_PAID';

    const updatedInvoice = await this.db.purchaseInvoice.update({
      where: { id: invoiceId },
      data: {
        outstandingAmount: newOutstanding,
        status: newInvoiceStatus,
      },
      include: {
        supplier: true,
        lines: { include: { product: true } },
        apAllocations: {
          include: {
            paymentMethod: true,
          },
          orderBy: { allocatedAt: 'asc' },
        },
      },
    });

    // Update SupplierDebt
    const newDebtPaid = supplierDebt.paidAmount + payAmount;
    const newDebtRemaining = Math.max(0, supplierDebt.totalAmount - newDebtPaid);
    const newDebtStatus = newDebtRemaining <= 0 ? 'PAID' : 'PARTIALLY_PAID';

    await this.db.supplierDebt.update({
      where: { id: supplierDebt.id },
      data: {
        paidAmount: newDebtPaid,
        remainingAmount: newDebtRemaining,
        status: newDebtStatus,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'purchase_invoice.payment',
      entityType: 'PurchaseInvoice',
      entityId: invoice.id,
      metadata: {
        invoiceNumber: invoice.invoiceNumber,
        paidAmount: payAmount,
        newOutstanding,
        paymentMethodId: dto.paymentMethodId,
        referenceNumber: dto.referenceNumber,
      },
    });

    return {
      success: true,
      invoice: updatedInvoice,
      allocation,
    };
  }

  // =========================================================================
  // AP PAYMENT VOID (BATAL BAYAR VENDOR) WITH SUPERVISOR PIN (M7.4)
  // =========================================================================

  async voidApPayment(
    organizationId: string,
    actorUserId: string,
    allocationId: string,
    dto: VoidApPaymentDto,
  ) {
    // ANM-30/31: kebijakan & pemberi persetujuan mengikuti outlet faktur pemasok
    const apScope = await this.db.apPaymentAllocation.findFirst({
      where: { id: allocationId, organizationId },
      select: { purchaseInvoice: { select: { outletId: true } } },
    });
    const apOutletId = apScope?.purchaseInvoice?.outletId ?? null;
    const approvalPolicy = await this.companyService.getApprovalSettingsPolicy(organizationId, apOutletId);
    const allowedRoles: string[] = (approvalPolicy.poBillVoid?.allowedRoleCodes && approvalPolicy.poBillVoid.allowedRoleCodes.length > 0)
      ? approvalPolicy.poBillVoid.allowedRoleCodes.map((r: string) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'FINANCE', 'ACCOUNTING'];

    let authorizedByName = actorUserId;
    if (approvalPolicy.poBillVoid?.required !== false || dto.supervisorPin) {
      const supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { outletId: apOutletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Batal Bayar Tagihan Vendor (AP) Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
      authorizedByName = supervisorAuth.supervisor?.displayName || actorUserId;
    }

    return this.db.$transaction(async (tx) => {
      const allocation = await tx.apPaymentAllocation.findFirst({
        where: { id: allocationId, organizationId },
        include: {
          purchaseInvoice: true,
          supplierDebt: true,
        },
      });

      if (!allocation) {
        throw new NotFoundException(`Alokasi pembayaran vendor dengan ID ${allocationId} tidak ditemukan`);
      }

      const inv = allocation.purchaseInvoice;
      const debt = allocation.supplierDebt;

      // 1. Rollback purchase invoice outstanding amount
      if (inv) {
        const newOutstanding = Math.min(inv.totalAmount, inv.outstandingAmount + allocation.amount);
        const newStatus = newOutstanding >= inv.totalAmount ? 'UNPAID' : 'PARTIALLY_PAID';
        await tx.purchaseInvoice.update({
          where: { id: inv.id },
          data: {
            outstandingAmount: newOutstanding,
            status: newStatus as any,
          },
        });
      }

      // 2. Rollback supplier debt
      if (debt) {
        const newPaid = Math.max(0, debt.paidAmount - allocation.amount);
        const newRemaining = Math.min(debt.totalAmount, debt.remainingAmount + allocation.amount);
        const newStatus = newRemaining >= debt.totalAmount ? 'OPEN' : 'PARTIALLY_PAID';
        await tx.supplierDebt.update({
          where: { id: debt.id },
          data: {
            paidAmount: newPaid,
            remainingAmount: newRemaining,
            status: newStatus as any,
          },
        });
      }

      // 3. Delete the allocation
      await tx.apPaymentAllocation.delete({
        where: { id: allocation.id },
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'purchase_invoice.payment.void',
        entityType: 'ApPaymentAllocation',
        entityId: allocation.id,
        metadata: {
          invoiceId: inv?.id,
          invoiceNumber: inv?.invoiceNumber,
          amount: allocation.amount,
          reason: dto.reason,
          authorizedBy: authorizedByName,
        },
      });

      return {
        success: true,
        message: `Pembayaran vendor sebesar Rp ${allocation.amount.toLocaleString()} berhasil dibatalkan (VOID). Sisa tagihan faktur telah dikembalikan.`,
      };
    });
  }

  // =========================================================================
  // PURCHASE INVOICE VOID (BATAL BILL) WITH ZERO-PAYMENT SAFETY GUARD (M7.4)
  // =========================================================================

  async voidPurchaseInvoice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
    dto: VoidPurchaseInvoiceDto,
  ) {
    // ANM-30/31: kebijakan & pemberi persetujuan mengikuti outlet faktur pemasok
    const billScope = await this.db.purchaseInvoice.findFirst({ where: { id: invoiceId, organizationId }, select: { outletId: true } });
    const billOutletId = billScope?.outletId ?? null;
    const approvalPolicy = await this.companyService.getApprovalSettingsPolicy(organizationId, billOutletId);
    const allowedRoles: string[] = (approvalPolicy.poBillVoid?.allowedRoleCodes && approvalPolicy.poBillVoid.allowedRoleCodes.length > 0)
      ? approvalPolicy.poBillVoid.allowedRoleCodes.map((r: string) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'FINANCE', 'ACCOUNTING'];

    let authorizedByName = actorUserId;
    if (approvalPolicy.poBillVoid?.required !== false || dto.supervisorPin) {
      const supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { outletId: billOutletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Batal Tagihan Vendor (Bill) Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
      authorizedByName = supervisorAuth.supervisor?.displayName || actorUserId;
    }

    return this.db.$transaction(async (tx) => {
      const invoice = await tx.purchaseInvoice.findFirst({
        where: { id: invoiceId, organizationId },
        include: {
          apAllocations: true,
          supplierDebts: true,
        },
      });

      if (!invoice) {
        throw new NotFoundException(`Tagihan Vendor (Bill) dengan ID ${invoiceId} tidak ditemukan`);
      }

      if (invoice.status === 'CANCELLED') {
        throw new BadRequestException(`Tagihan Vendor ${invoice.invoiceNumber} sudah berstatus DIBATALKAN (CANCELLED)`);
      }

      // CRITICAL ZERO-PAYMENT SAFETY GUARD
      const hasActivePayments = invoice.apAllocations.length > 0 || invoice.outstandingAmount < invoice.totalAmount;
      if (hasActivePayments) {
        const paidSoFar = invoice.totalAmount - invoice.outstandingAmount;
        throw new BadRequestException(
          `Tagihan Vendor ${invoice.invoiceNumber} tidak dapat dibatalkan karena masih memiliki pembayaran aktif sebesar Rp ${paidSoFar.toLocaleString()}. Silakan lakukan Batal Bayar pada riwayat pembayaran terlebih dahulu.`,
        );
      }

      // 1. Mark as CANCELLED
      await tx.purchaseInvoice.update({
        where: { id: invoice.id },
        data: {
          status: 'CANCELLED',
          outstandingAmount: 0,
        },
      });


      // 2. Cancel supplier debt
      for (const debt of invoice.supplierDebts) {
        await tx.supplierDebt.update({
          where: { id: debt.id },
          data: {
            remainingAmount: 0,
            status: 'CANCELLED' as any,
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'purchase_invoice.void',
        entityType: 'PurchaseInvoice',
        entityId: invoice.id,
        metadata: {
          invoiceNumber: invoice.invoiceNumber,
          totalAmount: invoice.totalAmount,
          reason: dto.reason,
          authorizedBy: authorizedByName,
        },
      });

      return {
        success: true,
        message: `Tagihan Vendor ${invoice.invoiceNumber} berhasil dibatalkan (VOID).`,
      };
    });
  }
}

