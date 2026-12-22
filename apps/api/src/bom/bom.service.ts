import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { getStartAndEndOfDayInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { StockMovementTypeEnum } from '../inventory/inventory.dto';
import {
  BomQueryDto,
  BomTypeEnum,
  CreateBomDto,
  CreateManufacturingOrderDto,
  ManufacturingOrderQueryDto,
  UpdateBomDto,
} from './bom.dto';

@Injectable()
export class BomService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
  ) {}

  private enrichBom(bom: any) {
    let estimatedTotalBatchCost = 0;
    const items = (bom.items ?? []).map((item: any) => {
      const prod = item.product;
      const balances = prod?.stockBalances ?? [];
      const totalAvailBase = balances.reduce(
        (sum: number, sb: any) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      );
      const totalOnHandBase = balances.reduce(
        (sum: number, sb: any) => sum + (sb.qtyOnHand ?? 0),
        0,
      );

      // Weighted avgCost from stockBalances or fallback to basePurchasePrice
      let unitCostBase = Number(prod?.basePurchasePrice ?? 0);
      if (balances.length > 0) {
        const positiveBalances = balances.filter((b: any) => (b.qtyOnHand ?? 0) > 0 && (b.avgCost ?? 0) > 0);
        if (positiveBalances.length > 0) {
          const totalVal = positiveBalances.reduce((s: number, b: any) => s + b.qtyOnHand * b.avgCost, 0);
          const totalQty = positiveBalances.reduce((s: number, b: any) => s + b.qtyOnHand, 0);
          if (totalQty > 0) unitCostBase = totalVal / totalQty;
        } else if (balances[0]?.avgCost > 0) {
          unitCostBase = balances[0].avgCost;
        }
      }

      // Check UOM conversion ratio if item.uomId !== prod.baseUomId
      let conversionRatio = 1;
      if (item.uomId && prod?.baseUomId && item.uomId !== prod.baseUomId) {
        const conv = (prod.uomConversions ?? []).find((c: any) => c.fromUomId === item.uomId);
        if (conv && Number(conv.conversionRatio) > 0) {
          conversionRatio = Number(conv.conversionRatio);
        }
      }

      const unitCostInItemUom = unitCostBase * conversionRatio;
      const lineCost = Number(item.quantity) * unitCostInItemUom;
      estimatedTotalBatchCost += lineCost;

      const availableInItemUom = conversionRatio > 0 ? totalAvailBase / conversionRatio : totalAvailBase;
      const maxBatchesFromItem = Number(item.quantity) > 0 ? Math.floor(availableInItemUom / Number(item.quantity)) : 0;

      return {
        ...item,
        unitCost: unitCostInItemUom,
        lineCost,
        availableStock: availableInItemUom,
        onHandStock: conversionRatio > 0 ? totalOnHandBase / conversionRatio : totalOnHandBase,
        maxBatchesFromItem,
      };
    });

    const maxBatchesAvailable =
      items.length > 0 ? Math.min(...items.map((i: any) => i.maxBatchesFromItem)) : 0;
    const bottleneckItem =
      items.length > 0
        ? items.reduce((minItem: any, cur: any) =>
            cur.maxBatchesFromItem < minItem.maxBatchesFromItem ? cur : minItem,
          items[0])
        : null;
    const yieldQuantity = Number(bom.yieldQuantity || 1);
    const estimatedPortions = maxBatchesAvailable * yieldQuantity;
    const estimatedUnitHpp = yieldQuantity > 0 ? estimatedTotalBatchCost / yieldQuantity : estimatedTotalBatchCost;

    const outputs = (bom.outputs ?? []).map((out: any) => {
      const allocPct = Number(out.costAllocationPercent ?? 0);
      const allocatedBatchCost = estimatedTotalBatchCost * (allocPct / 100);
      const targetQty = Number(out.targetQuantity || 1);
      const estimatedUnitCost = targetQty > 0 ? allocatedBatchCost / targetQty : allocatedBatchCost;
      return {
        ...out,
        allocatedBatchCost,
        estimatedUnitCost,
      };
    });

    return {
      ...bom,
      items,
      outputs,
      estimatedTotalBatchCost,
      estimatedUnitHpp,
      maxBatchesAvailable,
      bottleneckItem,
      estimatedPortions,
    };
  }

  async listBoms(organizationId: string, query?: BomQueryDto) {
    const where: any = { organizationId };

    if (!query?.includeInactive || String(query.includeInactive) !== 'true') {
      where.isActive = true;
    }
    if (query?.bomType) {
      where.bomType = query.bomType;
    }
    if (query?.productId) {
      where.productId = query.productId;
    }
    if (query?.search) {
      where.OR = [
        { name: { contains: query.search } },
        { code: { contains: query.search } },
        { product: { name: { contains: query.search } } },
      ];
    }

    let stockBalancesWhere: any = undefined;
    if (query?.warehouseId) {
      stockBalancesWhere = { warehouseId: query.warehouseId };
    } else if (query?.outletId) {
      stockBalancesWhere = { warehouse: { outletId: query.outletId } };
    }

    const boms = await this.prisma.billOfMaterial.findMany({
      where,
      orderBy: [{ bomType: 'asc' }, { name: 'asc' }],
      include: {
        product: {
          include: {
            baseUom: true,
            category: true,
            outletPrices: query?.outletId ? { where: { outletId: query.outletId } } : true,
          },
        },
        items: {
          include: {
            uom: true,
            variant: true,
            product: {
              include: {
                baseUom: true,
                uomConversions: true,
                stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
              },
            },
          },
        },
        outputs: {
          include: {
            uom: true,
            variant: true,
            product: {
              include: {
                baseUom: true,
              },
            },
          },
        },
        _count: {
          select: { manufacturingOrders: true },
        },
      },
    });

    return boms.map((b) => this.enrichBom(b));
  }

  async getBom(organizationId: string, id: string, warehouseId?: string, outletId?: string) {
    let stockBalancesWhere: any = undefined;
    if (warehouseId) {
      stockBalancesWhere = { warehouseId };
    } else if (outletId) {
      stockBalancesWhere = { warehouse: { outletId } };
    }

    const bom = await this.prisma.billOfMaterial.findFirst({
      where: { id, organizationId },
      include: {
        product: {
          include: {
            baseUom: true,
            category: true,
            outletPrices: outletId ? { where: { outletId } } : true,
          },
        },
        items: {
          include: {
            uom: true,
            variant: true,
            product: {
              include: {
                baseUom: true,
                uomConversions: true,
                stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
              },
            },
          },
        },
        outputs: {
          include: {
            uom: true,
            variant: true,
            product: {
              include: {
                baseUom: true,
              },
            },
          },
        },
        _count: {
          select: { manufacturingOrders: true },
        },
      },
    });

    if (!bom) throw new NotFoundException(`Bill of Material dengan ID ${id} tidak ditemukan`);
    return this.enrichBom(bom);
  }

  async createBom(organizationId: string, actorUserId: string, dto: CreateBomDto) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Resep / BoM wajib memiliki minimal 1 bahan baku (komponen).');
    }

    const code =
      dto.code?.trim() ||
      `BOM-${dto.bomType === BomTypeEnum.KIT ? 'KIT' : 'MFG'}-${Date.now().toString().slice(-6)}`;

    const existingCode = await this.prisma.billOfMaterial.findUnique({
      where: { organizationId_code: { organizationId, code } },
    });
    if (existingCode) {
      throw new ConflictException(`Kode BoM '${code}' sudah digunakan.`);
    }

    // Check productId uniqueness for KIT BoM
    let resolvedProductId = dto.productId || null;
    if (dto.bomType === BomTypeEnum.KIT && !resolvedProductId) {
      throw new BadRequestException('BoM bertipe KIT (Menu Masakan Langsung) wajib memilih Produk Menu tujuan.');
    }

    if (resolvedProductId) {
      const existingProdBom = await this.prisma.billOfMaterial.findUnique({
        where: { productId: resolvedProductId },
      });
      if (existingProdBom) {
        throw new ConflictException(
          `Produk ini sudah memiliki resep BoM aktif (${existingProdBom.code} - ${existingProdBom.name}). Silakan edit resep yang sudah ada.`,
        );
      }
    }

    // Prepare outputs for MANUFACTURE BoM
    let outputsToCreate = dto.outputs ?? [];
    if (dto.bomType === BomTypeEnum.MANUFACTURE) {
      if (outputsToCreate.length === 0 && resolvedProductId) {
        outputsToCreate = [
          {
            productId: resolvedProductId,
            targetQuantity: dto.yieldQuantity ?? 1,
            costAllocationPercent: 100,
            isByProduct: false,
          },
        ];
      }
      if (outputsToCreate.length === 0 && !dto.expenseOnCompletion) {
        throw new BadRequestException(
          'BoM bertipe MANUFACTURE wajib memiliki minimal 1 produk hasil produksi (Output) atau mengaktifkan opsi Habis Pakai di Meja (Expense on Completion).',
        );
      }
      if (outputsToCreate.length > 0) {
        const totalPct = outputsToCreate.reduce((sum, o) => sum + Number(o.costAllocationPercent ?? 0), 0);
        if (Math.abs(totalPct - 100) > 0.05) {
          throw new BadRequestException(
            `Total persentase alokasi biaya (costAllocationPercent) seluruh produk output harus berjumlah 100% (Saat ini: ${totalPct}%).`,
          );
        }
      }
    }

    // Resolve default UOMs for items & outputs
    const productIds = Array.from(
      new Set([
        ...dto.items.map((i) => i.productId),
        ...outputsToCreate.map((o) => o.productId),
        ...(resolvedProductId ? [resolvedProductId] : []),
      ]),
    );
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, organizationId },
      include: { uomConversions: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const item of dto.items) {
      const p = productMap.get(item.productId);
      if (!p) {
        throw new NotFoundException(`Produk bahan baku (${item.productId}) tidak ditemukan.`);
      }
      // ANM-09: bahan bervarian wajib menyebut varian; varian harus milik produk bahan
      if (item.variantId) {
        const v = await this.prisma.productVariant.findFirst({
          where: { id: item.variantId, productId: item.productId, organizationId },
          select: { id: true },
        });
        if (!v) {
          throw new BadRequestException(`Varian yang dipilih bukan milik bahan baku '${p.name}'.`);
        }
      } else if (p.hasVariants) {
        const activeVariants = await this.prisma.productVariant.count({
          where: { productId: item.productId, organizationId, isActive: true },
        });
        if (activeVariants > 0) {
          throw new BadRequestException(`Bahan baku '${p.name}' memiliki varian. Pilih varian bahan pada resep.`);
        }
      }
      if (item.uomId && item.uomId !== p.baseUomId) {
        const isValidConv = (p.uomConversions ?? []).some((c: any) => c.fromUomId === item.uomId && Number(c.conversionRatio) > 0);
        if (!isValidConv) {
          throw new BadRequestException(
            `Satuan yang dipilih tidak valid atau belum memiliki konversi untuk bahan baku '${p.name}'. Hanya Satuan Utama dan konversi terdaftar yang diizinkan.`
          );
        }
      }
    }
    for (const out of outputsToCreate) {
      const p = productMap.get(out.productId);
      if (!p) {
        throw new NotFoundException(`Produk output (${out.productId}) tidak ditemukan.`);
      }
      if (out.uomId && out.uomId !== p.baseUomId) {
        const isValidConv = (p.uomConversions ?? []).some((c: any) => c.fromUomId === out.uomId && Number(c.conversionRatio) > 0);
        if (!isValidConv) {
          throw new BadRequestException(
            `Satuan yang dipilih tidak valid atau belum memiliki konversi untuk produk output '${p.name}'. Hanya Satuan Utama dan konversi terdaftar yang diizinkan.`
          );
        }
      }
    }

    const created = await this.prisma.billOfMaterial.create({
      data: {
        organizationId,
        code,
        name: dto.name,
        bomType: dto.bomType as any,
        productId: resolvedProductId,
        yieldQuantity: dto.yieldQuantity !== undefined ? Number(dto.yieldQuantity) : 1,
        expenseOnCompletion: Boolean(dto.expenseOnCompletion),
        notes: dto.notes ?? null,
        isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
        items: {
          create: dto.items.map((item) => {
            const p = productMap.get(item.productId)!;
            return {
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: Number(item.quantity),
              uomId: item.uomId || p.baseUomId,
              notes: item.notes || null,
            };
          }),
        },
        outputs:
          outputsToCreate.length > 0
            ? {
                create: outputsToCreate.map((out) => {
                  const p = productMap.get(out.productId)!;
                  return {
                    productId: out.productId,
                    variantId: out.variantId || null,
                    uomId: out.uomId || p.baseUomId,
                    targetQuantity: Number(out.targetQuantity),
                    costAllocationPercent: Number(out.costAllocationPercent),
                    isByProduct: Boolean(out.isByProduct),
                  };
                }),
              }
            : undefined,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'BillOfMaterial',
      entityId: created.id,
      metadata: { code: created.code, name: created.name, bomType: created.bomType },
    });

    return this.getBom(organizationId, created.id);
  }

  async updateBom(organizationId: string, actorUserId: string, id: string, dto: UpdateBomDto) {
    const existing = await this.prisma.billOfMaterial.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new NotFoundException(`Bill of Material ${id} tidak ditemukan.`);

    if (dto.code && dto.code !== existing.code) {
      const taken = await this.prisma.billOfMaterial.findUnique({
        where: { organizationId_code: { organizationId, code: dto.code } },
      });
      if (taken) throw new ConflictException(`Kode BoM '${dto.code}' sudah digunakan.`);
    }

    const effectiveBomType = (dto.bomType ?? existing.bomType) as BomTypeEnum;
    const effectiveExpense =
      dto.expenseOnCompletion !== undefined ? Boolean(dto.expenseOnCompletion) : existing.expenseOnCompletion;

    if (dto.outputs !== undefined && effectiveBomType === BomTypeEnum.MANUFACTURE) {
      if (dto.outputs.length === 0 && !effectiveExpense) {
        throw new BadRequestException(
          'BoM MANUFACTURE wajib memiliki minimal 1 produk output atau mengaktifkan Habis Pakai di Meja.',
        );
      }
      if (dto.outputs.length > 0) {
        const totalPct = dto.outputs.reduce((sum, o) => sum + Number(o.costAllocationPercent ?? 0), 0);
        if (Math.abs(totalPct - 100) > 0.05) {
          throw new BadRequestException(
            `Total persentase alokasi biaya seluruh produk output harus 100% (Saat ini: ${totalPct}%).`,
          );
        }
      }
    }

    // Preload products if items or outputs are updated
    const productIds = new Set<string>();
    dto.items?.forEach((i) => productIds.add(i.productId));
    dto.outputs?.forEach((o) => productIds.add(o.productId));
    const products =
      productIds.size > 0
        ? await this.prisma.product.findMany({
            where: { id: { in: Array.from(productIds) }, organizationId },
            include: { uomConversions: true },
          })
        : [];
    const productMap = new Map(products.map((p) => [p.id, p]));

    if (dto.items) {
      for (const item of dto.items) {
        const p = productMap.get(item.productId);
        if (!p) throw new NotFoundException(`Produk komponen ${item.productId} tidak ditemukan.`);
        // ANM-09: bahan bervarian wajib menyebut varian; varian harus milik produk bahan
        if (item.variantId) {
          const v = await this.prisma.productVariant.findFirst({
            where: { id: item.variantId, productId: item.productId, organizationId },
            select: { id: true },
          });
          if (!v) throw new BadRequestException(`Varian yang dipilih bukan milik bahan baku '${p.name}'.`);
        } else if (p.hasVariants) {
          const activeVariants = await this.prisma.productVariant.count({
            where: { productId: item.productId, organizationId, isActive: true },
          });
          if (activeVariants > 0) {
            throw new BadRequestException(`Bahan baku '${p.name}' memiliki varian. Pilih varian bahan pada resep.`);
          }
        }
        if (item.uomId && item.uomId !== p.baseUomId) {
          const isValidConv = (p.uomConversions ?? []).some((c: any) => c.fromUomId === item.uomId && Number(c.conversionRatio) > 0);
          if (!isValidConv) {
            throw new BadRequestException(
              `Satuan yang dipilih tidak valid atau belum memiliki konversi untuk bahan baku '${p.name}'. Hanya Satuan Utama dan konversi terdaftar yang diizinkan.`
            );
          }
        }
      }
    }
    if (dto.outputs) {
      for (const out of dto.outputs) {
        const p = productMap.get(out.productId);
        if (!p) throw new NotFoundException(`Produk output ${out.productId} tidak ditemukan.`);
        if (out.uomId && out.uomId !== p.baseUomId) {
          const isValidConv = (p.uomConversions ?? []).some((c: any) => c.fromUomId === out.uomId && Number(c.conversionRatio) > 0);
          if (!isValidConv) {
            throw new BadRequestException(
              `Satuan yang dipilih tidak valid atau belum memiliki konversi untuk produk output '${p.name}'. Hanya Satuan Utama dan konversi terdaftar yang diizinkan.`
            );
          }
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.billOfMaterial.update({
        where: { id },
        data: {
          ...(dto.code !== undefined && { code: dto.code }),
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.bomType !== undefined && { bomType: dto.bomType as any }),
          ...(dto.productId !== undefined && { productId: dto.productId || null }),
          ...(dto.yieldQuantity !== undefined && { yieldQuantity: Number(dto.yieldQuantity) }),
          ...(dto.expenseOnCompletion !== undefined && {
            expenseOnCompletion: Boolean(dto.expenseOnCompletion),
          }),
          ...(dto.isActive !== undefined && { isActive: Boolean(dto.isActive) }),
          ...(dto.notes !== undefined && { notes: dto.notes }),
        },
      });

      if (dto.items !== undefined) {
        await tx.billOfMaterialItem.deleteMany({ where: { bomId: id } });
        for (const item of dto.items) {
          const p = productMap.get(item.productId);
          if (!p) throw new NotFoundException(`Produk komponen ${item.productId} tidak ditemukan`);
          await tx.billOfMaterialItem.create({
            data: {
              bomId: id,
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: Number(item.quantity),
              uomId: item.uomId || p.baseUomId,
              notes: item.notes || null,
            },
          });
        }
      }

      if (dto.outputs !== undefined) {
        await tx.billOfMaterialOutput.deleteMany({ where: { bomId: id } });
        for (const out of dto.outputs) {
          const p = productMap.get(out.productId);
          if (!p) throw new NotFoundException(`Produk output ${out.productId} tidak ditemukan`);
          await tx.billOfMaterialOutput.create({
            data: {
              bomId: id,
              productId: out.productId,
              variantId: out.variantId || null,
              uomId: out.uomId || p.baseUomId,
              targetQuantity: Number(out.targetQuantity),
              costAllocationPercent: Number(out.costAllocationPercent),
              isByProduct: Boolean(out.isByProduct),
            },
          });
        }
      }
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'UPDATE',
      entityType: 'BillOfMaterial',
      entityId: id,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return this.getBom(organizationId, id);
  }

  async deleteBom(organizationId: string, actorUserId: string, id: string) {
    const existing = await this.prisma.billOfMaterial.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { manufacturingOrders: true } } },
    });
    if (!existing) throw new NotFoundException(`Bill of Material ${id} tidak ditemukan.`);

    if (existing._count.manufacturingOrders > 0) {
      await this.prisma.billOfMaterial.update({
        where: { id },
        data: { isActive: false },
      });
      return {
        deactivated: true,
        message: `BoM '${existing.name}' memiliki riwayat Produksi (MO) sehingga dinonaktifkan (soft-archive).`,
      };
    }

    await this.prisma.billOfMaterial.delete({ where: { id } });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'DELETE',
      entityType: 'BillOfMaterial',
      entityId: id,
      metadata: { code: existing.code, name: existing.name },
    });

    return { deleted: true, message: `BoM '${existing.name}' berhasil dihapus.` };
  }

  // =========================================================================
  // MANUFACTURING ORDERS (PRODUKSI DAPUR / WIP & MULTI-OUTPUT)
  // =========================================================================

  async listManufacturingOrders(
    organizationId: string,
    query?: ManufacturingOrderQueryDto,
    allowedOutletIds?: string[],
  ) {
    const where: any = { organizationId };
    if (query?.outletId) {
      where.outletId = query.outletId;
    } else if (allowedOutletIds && allowedOutletIds.length > 0) {
      where.outletId = { in: allowedOutletIds };
    }
    if (query?.warehouseId) where.warehouseId = query.warehouseId;
    if (query?.status) where.status = query.status;
    if (query?.bomId) where.bomId = query.bomId;
    if (query?.search) {
      where.OR = [
        { moNumber: { contains: query.search } },
        { bom: { name: { contains: query.search } } },
        { bom: { code: { contains: query.search } } },
      ];
    }

    const list = await this.prisma.manufacturingOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        bom: true,
        outlet: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        sourceWarehouse: { select: { id: true, code: true, name: true } },
        destinationWarehouse: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, displayName: true, email: true } },
        lines: {
          include: {
            product: { select: { id: true, sku: true, name: true } },
            uom: { select: { id: true, name: true, symbol: true } },
          },
        },
        outputs: {
          include: {
            product: { select: { id: true, sku: true, name: true, shelfLifeDays: true } },
            uom: { select: { id: true, name: true, symbol: true } },
          },
        },
      },
    });
    return list.map((mo: any) => ({
      ...mo,
      createdBy: mo.createdBy
        ? { ...mo.createdBy, fullName: mo.createdBy.displayName }
        : null,
    }));
  }

  async getManufacturingOrder(organizationId: string, id: string) {
    const mo = await this.prisma.manufacturingOrder.findFirst({
      where: { id, organizationId },
      include: {
        bom: {
          include: {
            items: { include: { product: true, uom: true } },
            outputs: { include: { product: true, uom: true } },
          },
        },
        outlet: true,
        warehouse: true,
        sourceWarehouse: true,
        destinationWarehouse: true,
        createdBy: { select: { id: true, displayName: true, email: true } },
        lines: {
          include: {
            product: true,
            variant: true,
            uom: true,
          },
        },
        outputs: {
          include: {
            product: true,
            variant: true,
            uom: true,
          },
        },
      },
    });
    if (!mo) throw new NotFoundException(`Manufacturing Order ${id} tidak ditemukan.`);
    return {
      ...mo,
      createdBy: (mo as any).createdBy
        ? { ...(mo as any).createdBy, fullName: (mo as any).createdBy.displayName }
        : null,
    };
  }

  async createManufacturingOrder(
    organizationId: string,
    actorUserId: string,
    dto: CreateManufacturingOrderDto,
    activeOutletId?: string,
  ) {
    const bom = await this.prisma.billOfMaterial.findFirst({
      where: { id: dto.bomId, organizationId },
      include: {
        items: { include: { product: true, uom: true } },
        outputs: { include: { product: true, uom: true } },
      },
    });
    if (!bom) throw new NotFoundException(`Resep BoM ${dto.bomId} tidak ditemukan.`);

    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, organizationId },
    });
    if (!warehouse) throw new NotFoundException(`Gudang ${dto.warehouseId} tidak ditemukan.`);

    const sourceWarehouseId = dto.sourceWarehouseId || dto.warehouseId;
    const destinationWarehouseId = dto.destinationWarehouseId || dto.warehouseId;

    const sourceWh = await this.prisma.warehouse.findFirst({
      where: { id: sourceWarehouseId, organizationId },
    });
    if (!sourceWh) throw new NotFoundException(`Gudang sumber bahan baku '${sourceWarehouseId}' tidak ditemukan.`);

    const destWh = await this.prisma.warehouse.findFirst({
      where: { id: destinationWarehouseId, organizationId },
    });
    if (!destWh) throw new NotFoundException(`Gudang tujuan hasil produksi '${destinationWarehouseId}' tidak ditemukan.`);

    const resolvedOutletId = dto.outletId || activeOutletId || sourceWh.outletId || warehouse.outletId || '';
    if (resolvedOutletId) {
      if (sourceWh.outletId && sourceWh.outletId !== resolvedOutletId) {
        throw new BadRequestException(
          `Gudang asal bahan baku (${sourceWh.name}) tidak berada pada cabang outlet aktif yang dipilih.`,
        );
      }
      if (destWh.outletId && destWh.outletId !== resolvedOutletId) {
        throw new BadRequestException(
          `Gudang tujuan hasil produksi (${destWh.name}) tidak berada pada cabang outlet aktif yang dipilih.`,
        );
      }
    }

    const batchMultiplier = Number(dto.batchCount || 1);

    // BoM lama (tanpa baris output) disamakan dengan aturan createBom: output default = produk BoM sebanyak yieldQuantity.
    // Tanpa ini MO menghabiskan bahan baku tanpa menghasilkan stok produk jadi.
    let bomOutputs: Array<{ productId: string; variantId: string | null; uomId: string; targetQuantity: number; costAllocationPercent: number }> =
      bom.outputs.map((out) => ({
        productId: out.productId,
        variantId: out.variantId,
        uomId: out.uomId,
        targetQuantity: Number(out.targetQuantity),
        costAllocationPercent: Number(out.costAllocationPercent),
      }));
    if (bomOutputs.length === 0 && !bom.expenseOnCompletion) {
      const finished = bom.productId
        ? await this.prisma.product.findFirst({ where: { id: bom.productId, organizationId }, select: { id: true, baseUomId: true } })
        : null;
      if (!finished) {
        throw new BadRequestException(
          `BoM ${bom.code} tidak memiliki produk hasil produksi (Output). Lengkapi output BoM atau aktifkan opsi Habis Pakai di Meja.`,
        );
      }
      bomOutputs = [
        { productId: finished.id, variantId: null, uomId: finished.baseUomId, targetQuantity: Number(bom.yieldQuantity || 1), costAllocationPercent: 100 },
      ];
    }

    // Tanggal nomor MO mengikuti zona waktu outlet (bukan UTC).
    const moOutletTz = resolvedOutletId
      ? (await this.prisma.outlet.findFirst({ where: { id: resolvedOutletId, organizationId }, select: { timezone: true } }))?.timezone
      : null;
    const datePart = getStartAndEndOfDayInTimezone(new Date(), moOutletTz || DEFAULT_OUTLET_TIMEZONE).dateStr;
    const randPart = Math.floor(1000 + Math.random() * 9000);
    const moNumber = `MO-${datePart}-${randPart}`;

    const mo = await this.prisma.manufacturingOrder.create({
      data: {
        organizationId,
        outletId: resolvedOutletId,
        warehouseId: dto.warehouseId,
        sourceWarehouseId,
        destinationWarehouseId,
        moNumber,
        bomId: bom.id,
        status: 'DRAFT',
        batchMultiplier,
        totalMaterialCost: 0,
        expenseOnCompletion: bom.expenseOnCompletion,
        notes: dto.notes ?? null,
        createdById: actorUserId,
        lines: {
          create: bom.items.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            uomId: item.uomId,
            qtyRequired: Number(item.quantity) * batchMultiplier,
            qtyConsumed: 0,
            unitCost: 0,
            totalCost: 0,
          })),
        },
        outputs: {
          create: bomOutputs.map((out) => ({
            productId: out.productId,
            variantId: out.variantId,
            uomId: out.uomId,
            targetQuantity: out.targetQuantity * batchMultiplier,
            actualQuantity: out.targetQuantity * batchMultiplier,
            costAllocationPercent: out.costAllocationPercent,
            allocatedTotalCost: 0,
            unitCost: 0,
          })),
        },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CREATE',
      entityType: 'ManufacturingOrder',
      entityId: mo.id,
      metadata: { moNumber, bomCode: bom.code, batchMultiplier },
    });

    if (dto.executeImmediately !== false) {
      try {
        return await this.completeManufacturingOrder(organizationId, actorUserId, mo.id);
      } catch (err) {
        // Rollback orphan draft MO if immediate execution fails (e.g. insufficient raw material stock)
        await this.prisma.manufacturingOrderLine.deleteMany({ where: { manufacturingOrderId: mo.id } }).catch(() => {});
        await this.prisma.manufacturingOrderOutput.deleteMany({ where: { manufacturingOrderId: mo.id } }).catch(() => {});
        await this.prisma.manufacturingOrder.delete({ where: { id: mo.id } }).catch(() => {});
        throw err;
      }
    }

    return this.getManufacturingOrder(organizationId, mo.id);
  }

  async completeManufacturingOrder(organizationId: string, actorUserId: string, id: string) {
    const mo = await this.getManufacturingOrder(organizationId, id);
    if (mo.status === 'COMPLETED') {
      throw new BadRequestException(`Manufacturing Order ${mo.moNumber} sudah berstatus COMPLETED.`);
    }
    if (mo.status === 'CANCELLED') {
      throw new BadRequestException(`Manufacturing Order ${mo.moNumber} sudah dibatalkan.`);
    }

    let totalMaterialCost = 0;
    const sourceWhId = mo.sourceWarehouseId || mo.warehouseId;
    const destWhId = mo.destinationWarehouseId || mo.warehouseId;

    // 1a. Pre-allocate & validate ALL raw materials upfront so no partial stock deduction occurs if any ingredient is short
    const plannedConsumptions: Array<{
      line: any;
      product: any;
      allocations: Array<{ lotId: string | null; qtyAllocated: number; avgCost: number }>;
    }> = [];

    for (const line of mo.lines) {
      const product = await this.prisma.product.findFirst({
        where: { id: line.productId, organizationId },
        include: { uomConversions: true },
      });
      if (!product) continue;

      // Konversi UoM dari master (mendukung rantai; tolak bila konversi tidak terdaftar)
      const conversionRatio = await this.inventoryService.resolveUomRatio(this.prisma, product, line.uomId);

      const qtyNeededInBase = Number(line.qtyRequired) * conversionRatio;
      const allocations = await this.inventoryService.allocateStock(
        organizationId,
        sourceWhId,
        line.productId,
        qtyNeededInBase,
        line.variantId,
      );

      plannedConsumptions.push({ line, product, allocations });
    }

    // 1a-2. ANM-22: validasi expiry produk hasil sebelum bahan dipotong (hindari konsumsi parsial bila output ditolak)
    if (!mo.expenseOnCompletion) {
      for (const out of mo.outputs) {
        const outProd = await this.prisma.product.findFirst({
          where: { id: out.productId, organizationId },
          select: { name: true, isExpiryTracked: true, shelfLifeDays: true },
        });
        if (outProd) this.inventoryService.resolveAutoLotExpiry(outProd);
      }
    }

    // 1b. Consume raw materials (MANUFACTURE_OUT) using the validated FIFO/FEFO allocations
    for (const { line, product, allocations } of plannedConsumptions) {
      let lineTotalCost = 0;
      for (const alloc of allocations) {
        if (alloc.qtyAllocated <= 0) continue;
        const unitCostBase = alloc.avgCost != null && !isNaN(Number(alloc.avgCost))
          ? Number(alloc.avgCost)
          : Number(product.basePurchasePrice ?? 0);
        const allocCost = alloc.qtyAllocated * unitCostBase;
        lineTotalCost += allocCost;

        await this.inventoryService.recordMovement(organizationId, actorUserId, {
          warehouseId: sourceWhId,
          productId: line.productId,
          variantId: line.variantId ?? undefined,
          lotId: alloc.lotId ?? undefined,
          movementType: StockMovementTypeEnum.MANUFACTURE_OUT,
          quantity: alloc.qtyAllocated,
          unitCost: unitCostBase,
          referenceType: 'MANUFACTURING_ORDER',
          referenceId: mo.id,
          notes: `Konsumsi Bahan Produksi ${mo.moNumber} (${mo.bom.name})`,
        });
      }

      totalMaterialCost += lineTotalCost;
      const lineUnitCost = Number(line.qtyRequired) > 0 ? lineTotalCost / Number(line.qtyRequired) : 0;

      // Traceability (ANM-10): simpan lot bahan utama (qty terbesar). Rincian multi-lot ada di StockMovement (referenceId = MO).
      const primaryLotId =
        [...allocations]
          .filter((a) => a.lotId && a.qtyAllocated > 0)
          .sort((a, b) => b.qtyAllocated - a.qtyAllocated)[0]?.lotId ?? null;

      await this.prisma.manufacturingOrderLine.update({
        where: { id: line.id },
        data: {
          lotId: primaryLotId,
          qtyConsumed: line.qtyRequired,
          unitCost: lineUnitCost,
          totalCost: lineTotalCost,
        },
      });
    }

    // 2. Produce outputs (MANUFACTURE_IN) unless expenseOnCompletion is true (Direct-to-Floor table condiments)
    // Tanggal kode lot hasil produksi mengikuti zona waktu outlet MO (bukan UTC).
    const lotOutletTz = mo.outletId
      ? (await this.prisma.outlet.findFirst({ where: { id: mo.outletId, organizationId }, select: { timezone: true } }))?.timezone
      : null;
    const dateCode = getStartAndEndOfDayInTimezone(new Date(), lotOutletTz || DEFAULT_OUTLET_TIMEZONE).dateStr;

    if (!mo.expenseOnCompletion) {
      for (const out of mo.outputs) {
        const outProd = await this.prisma.product.findFirst({
          where: { id: out.productId, organizationId },
          include: { uomConversions: true },
        });
        if (!outProd) continue;

        const actualQty = Number(out.actualQuantity || out.targetQuantity || 1);
        const allocatedTotalCost = totalMaterialCost * (Number(out.costAllocationPercent) / 100);
        const unitCostInOutputUom = actualQty > 0 ? allocatedTotalCost / actualQty : 0;

        let conversionRatio = 1;
        if (out.uomId && out.uomId !== outProd.baseUomId) {
          const conv = outProd.uomConversions.find((c) => c.fromUomId === out.uomId);
          if (conv && Number(conv.conversionRatio) > 0) {
            conversionRatio = Number(conv.conversionRatio);
          }
        }

        const qtyProducedInBase = actualQty * conversionRatio;
        const unitCostInBase = conversionRatio > 0 ? unitCostInOutputUom / conversionRatio : unitCostInOutputUom;

        // Auto-generate ProductLot if product uses lot/expiry tracking or has shelfLifeDays configured
        let createdLotId: string | null = null;
        let createdLotNumber: string | null = null;
        let computedExpiryDate: Date | null = null;

        const shelfLifeDays = outProd.shelfLifeDays != null ? Number(outProd.shelfLifeDays) : null;
        if (outProd.isLotTracked || outProd.isExpiryTracked || (shelfLifeDays !== null && shelfLifeDays > 0)) {
          // ANM-22: aturan sama dengan GRN/opname — hari ini + shelfLifeDays; produk wajib expiry tanpa umur simpan ditolak
          computedExpiryDate = this.inventoryService.resolveAutoLotExpiry(outProd);
          const randSuffix = Math.floor(100 + Math.random() * 900);
          createdLotNumber = `LOT-MFG-${(outProd.sku || 'WIP').slice(0, 12).toUpperCase()}-${dateCode}-${randSuffix}`;

          const lot = await this.prisma.productLot.create({
            data: {
              organizationId,
              productId: out.productId,
              variantId: out.variantId || null,
              lotNumber: createdLotNumber,
              manufactureDate: new Date(),
              expiryDate: computedExpiryDate,
            },
          });
          createdLotId = lot.id;
        }

        await this.inventoryService.recordMovement(organizationId, actorUserId, {
          warehouseId: destWhId,
          productId: out.productId,
          variantId: out.variantId ?? undefined,
          lotId: createdLotId ?? undefined,
          movementType: StockMovementTypeEnum.MANUFACTURE_IN,
          quantity: qtyProducedInBase,
          unitCost: unitCostInBase,
          referenceType: 'MANUFACTURING_ORDER',
          referenceId: mo.id,
          notes: `Hasil Produksi ${mo.moNumber} (${mo.bom.name}) - Alokasi Biaya ${out.costAllocationPercent}%`,
        });

        await this.prisma.manufacturingOrderOutput.update({
          where: { id: out.id },
          data: {
            allocatedTotalCost,
            unitCost: unitCostInOutputUom,
            lotId: createdLotId,
            lotNumber: createdLotNumber,
            expiryDate: computedExpiryDate,
          },
        });
      }
    } else {
      // Direct-to-Floor Expense (Table condiments): record allocated cost on outputs for reporting without adding sellable stock
      for (const out of mo.outputs) {
        const actualQty = Number(out.actualQuantity || out.targetQuantity || 1);
        const allocatedTotalCost = totalMaterialCost * (Number(out.costAllocationPercent) / 100);
        const unitCostInOutputUom = actualQty > 0 ? allocatedTotalCost / actualQty : 0;
        await this.prisma.manufacturingOrderOutput.update({
          where: { id: out.id },
          data: {
            allocatedTotalCost,
            unitCost: unitCostInOutputUom,
          },
        });
      }
    }

    await this.prisma.manufacturingOrder.update({
      where: { id: mo.id },
      data: {
        status: 'COMPLETED',
        totalMaterialCost,
        completedAt: new Date(),
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'COMPLETE',
      entityType: 'ManufacturingOrder',
      entityId: mo.id,
      metadata: {
        moNumber: mo.moNumber,
        totalMaterialCost,
        expenseOnCompletion: mo.expenseOnCompletion,
      },
    });

    return this.getManufacturingOrder(organizationId, mo.id);
  }

  async cancelManufacturingOrder(organizationId: string, actorUserId: string, id: string) {
    const mo = await this.getManufacturingOrder(organizationId, id);
    if (mo.status === 'COMPLETED') {
      throw new BadRequestException(
        `Manufacturing Order ${mo.moNumber} yang sudah COMPLETED tidak dapat dibatalkan karena mutasi stok & lot sudah tercatat di buku besar.`,
      );
    }

    const updated = await this.prisma.manufacturingOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CANCEL',
      entityType: 'ManufacturingOrder',
      entityId: id,
      metadata: { moNumber: mo.moNumber },
    });

    return updated;
  }
}

