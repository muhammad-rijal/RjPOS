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
  AdjustValuationCostDto,
  AdjustVariantValuationCostDto,
  CopyProductOutletFieldDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductAttributeDto,
  CreateProductAttributeValueDto,
  CreateProductDto,
  CreateUomConversionDto,
  CreateUomStandardConversionDto,
  UpdateUomStandardConversionDto,
  CreateUomDto,
  ProductAttributeLineInputDto,
  ProductQueryDto,
  ProductVariantQueryDto,
  UpdateBrandDto,
  UpdateCategoryDto,
  UpdateProductAttributeDto,
  UpdateProductAttributeValueDto,
  UpdateProductDto,
  UpdateProductVariantDto,
  UpdateUomDto,
  UpsertProductOutletPriceDto,
  UpsertProductWarehouseDto,
  UpsertVariantOutletPriceDto,
} from './catalog.dto';

@Injectable()
export class CatalogService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  // ----------------------------------------------------
  // CATEGORIES
  // ----------------------------------------------------

  async listCategories(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    return this.prisma.category.findMany({
      where: { organizationId: actor.organizationId },
      include: { parent: true, children: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(actorUserId: string, dto: CreateCategoryDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.category.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code: dto.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(`Category with code ${dto.code} already exists`);
    }

    if (dto.parentId) {
      const parent = await this.prisma.category.findFirst({
        where: { id: dto.parentId, organizationId: actor.organizationId },
      });
      if (!parent) throw new NotFoundException(`Parent category with ID ${dto.parentId} not found`);
    }

    const category = await this.prisma.category.create({
      data: {
        organizationId: actor.organizationId,
        code: dto.code,
        name: dto.name,
        parentId: dto.parentId,
      },
      include: { parent: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.category.create',
      entityType: 'Category',
      entityId: category.id,
      metadata: { code: category.code, name: category.name },
    });

    return category;
  }

  async updateCategory(actorUserId: string, categoryId: string, dto: UpdateCategoryDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`Category with ID ${categoryId} not found`);

    if (dto.parentId && dto.parentId === categoryId) {
      throw new BadRequestException('Category cannot be its own parent');
    }

    const updated = await this.prisma.category.update({
      where: { id: categoryId },
      data: dto,
      include: { parent: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.category.update',
      entityType: 'Category',
      entityId: categoryId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteCategory(actorUserId: string, categoryId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, organizationId: actor.organizationId },
      include: { products: true, children: true },
    });
    if (!existing) throw new NotFoundException(`Category with ID ${categoryId} not found`);

    if (existing.products.length > 0 || existing.children.length > 0) {
      throw new BadRequestException('Cannot delete category with linked products or subcategories');
    }

    await this.prisma.category.delete({ where: { id: categoryId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.category.delete',
      entityType: 'Category',
      entityId: categoryId,
      metadata: { code: existing.code },
    });

    return { message: `Category ${existing.code} deleted successfully` };
  }

  // ----------------------------------------------------
  // BRANDS
  // ----------------------------------------------------

  async listBrands(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    return this.prisma.brand.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { name: 'asc' },
    });
  }

  async createBrand(actorUserId: string, dto: CreateBrandDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.brand.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code: dto.code,
        },
      },
    });
    if (existing) throw new ConflictException(`Brand with code ${dto.code} already exists`);

    const brand = await this.prisma.brand.create({
      data: {
        organizationId: actor.organizationId,
        code: dto.code,
        name: dto.name,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.brand.create',
      entityType: 'Brand',
      entityId: brand.id,
      metadata: { code: brand.code, name: brand.name },
    });

    return brand;
  }

  async updateBrand(actorUserId: string, brandId: string, dto: UpdateBrandDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.brand.findFirst({
      where: { id: brandId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`Brand with ID ${brandId} not found`);

    const updated = await this.prisma.brand.update({
      where: { id: brandId },
      data: dto,
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.brand.update',
      entityType: 'Brand',
      entityId: brandId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteBrand(actorUserId: string, brandId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.brand.findFirst({
      where: { id: brandId, organizationId: actor.organizationId },
      include: { products: true },
    });
    if (!existing) throw new NotFoundException(`Brand with ID ${brandId} not found`);

    if (existing.products.length > 0) {
      throw new BadRequestException('Cannot delete brand linked to products');
    }

    await this.prisma.brand.delete({ where: { id: brandId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.brand.delete',
      entityType: 'Brand',
      entityId: brandId,
      metadata: { code: existing.code },
    });

    return { message: `Brand ${existing.code} deleted successfully` };
  }

  // ----------------------------------------------------
  // UOMS (Units of Measure)
  // ----------------------------------------------------

  async listUoms(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    return this.prisma.uom.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { code: 'asc' },
    });
  }

  async createUom(actorUserId: string, dto: CreateUomDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const existing = await this.prisma.uom.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code: dto.code,
        },
      },
    });
    if (existing) throw new ConflictException(`UOM with code ${dto.code} already exists`);

    const uom = await this.prisma.uom.create({
      data: {
        organizationId: actor.organizationId,
        code: dto.code,
        name: dto.name,
        symbol: dto.symbol ?? dto.code,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.uom.create',
      entityType: 'Uom',
      entityId: uom.id,
      metadata: { code: uom.code, name: uom.name },
    });

    return uom;
  }

  async updateUom(actorUserId: string, uomId: string, dto: UpdateUomDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.uom.findFirst({
      where: { id: uomId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`UOM with ID ${uomId} not found`);

    const updated = await this.prisma.uom.update({
      where: { id: uomId },
      data: dto,
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.uom.update',
      entityType: 'Uom',
      entityId: uomId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteUom(actorUserId: string, uomId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.uom.findFirst({
      where: { id: uomId, organizationId: actor.organizationId },
      include: { baseProducts: true },
    });
    if (!existing) throw new NotFoundException(`UOM with ID ${uomId} not found`);

    if (existing.baseProducts.length > 0) {
      throw new BadRequestException('Cannot delete UOM used as base UOM by products');
    }

    await this.prisma.uom.delete({ where: { id: uomId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.uom.delete',
      entityType: 'Uom',
      entityId: uomId,
      metadata: { code: existing.code },
    });

    return { message: `UOM ${existing.code} deleted successfully` };
  }

  // ----------------------------------------------------
  // UOM STANDARD CONVERSIONS (faktor acuan, mis. 1 KG = 1000 GRAM)
  // Hanya dipakai form konversi produk untuk isi otomatis rasio & peringatan rasio janggal.
  // Tidak dipakai perhitungan stok (tetap ProductUomConversion per produk).
  // ----------------------------------------------------

  async listUomStandardConversions(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    return this.prisma.uomStandardConversion.findMany({
      where: { organizationId: actor.organizationId },
      include: { fromUom: true, toUom: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createUomStandardConversion(actorUserId: string, dto: CreateUomStandardConversionDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const organizationId = actor.organizationId;
    const factor = this.assertPositiveFactor(dto.factor);

    if (typeof dto.fromUomId !== 'string' || typeof dto.toUomId !== 'string' || !dto.fromUomId || !dto.toUomId) {
      throw new BadRequestException('Satuan asal dan tujuan wajib dipilih.');
    }
    if (dto.fromUomId === dto.toUomId) {
      throw new BadRequestException('Satuan asal dan tujuan tidak boleh sama.');
    }
    const uoms = await this.prisma.uom.findMany({
      where: { organizationId, id: { in: [dto.fromUomId, dto.toUomId] } },
    });
    if (uoms.length !== 2) throw new NotFoundException('Satuan tidak ditemukan.');

    // Satu pasangan satuan cukup didefinisikan satu arah (arah sebaliknya dihitung 1/faktor)
    const duplicate = await this.prisma.uomStandardConversion.findFirst({
      where: {
        organizationId,
        OR: [
          { fromUomId: dto.fromUomId, toUomId: dto.toUomId },
          { fromUomId: dto.toUomId, toUomId: dto.fromUomId },
        ],
      },
    });
    if (duplicate) {
      throw new ConflictException('Konversi standar untuk pasangan satuan ini sudah ada. Ubah faktornya bila perlu.');
    }

    const created = await this.prisma.uomStandardConversion.create({
      data: { organizationId, fromUomId: dto.fromUomId, toUomId: dto.toUomId, factor },
      include: { fromUom: true, toUom: true },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'catalog.uom_standard_conversion.create',
      entityType: 'UomStandardConversion',
      entityId: created.id,
      metadata: { from: created.fromUom.code, to: created.toUom.code, factor: created.factor },
    });
    return created;
  }

  /**
   * Validasi faktor di service (tidak hanya mengandalkan dekorator DTO; lihat ANM-25:
   * runtime tsx tidak memancarkan metadata dekorator sehingga ValidationPipe tidak memvalidasi DTO).
   */
  private assertPositiveFactor(value: unknown): number {
    const factor = Number(value);
    if (value === null || value === undefined || value === '' || !Number.isFinite(factor) || factor <= 0) {
      throw new BadRequestException('Faktor konversi harus berupa angka lebih dari 0.');
    }
    return factor;
  }

  async updateUomStandardConversion(actorUserId: string, id: string, dto: UpdateUomStandardConversionDto) {
    const factor = this.assertPositiveFactor(dto.factor);
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.uomStandardConversion.findFirst({
      where: { id, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException('Konversi standar tidak ditemukan.');

    const updated = await this.prisma.uomStandardConversion.update({
      where: { id },
      data: { factor },
      include: { fromUom: true, toUom: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.uom_standard_conversion.update',
      entityType: 'UomStandardConversion',
      entityId: id,
      metadata: { from: updated.fromUom.code, to: updated.toUom.code, oldFactor: existing.factor, newFactor: factor },
    });
    return updated;
  }

  async deleteUomStandardConversion(actorUserId: string, id: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.uomStandardConversion.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: { fromUom: true, toUom: true },
    });
    if (!existing) throw new NotFoundException('Konversi standar tidak ditemukan.');

    await this.prisma.uomStandardConversion.delete({ where: { id } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.uom_standard_conversion.delete',
      entityType: 'UomStandardConversion',
      entityId: id,
      metadata: { from: existing.fromUom.code, to: existing.toUom.code, factor: existing.factor },
    });
    return { message: 'Konversi standar dihapus.' };
  }

  /**
   * Menambahkan faktor standar umum untuk satuan yang sudah ada di organisasi
   * (dicocokkan lewat kode satuan). Pasangan yang sudah terdaftar (arah mana pun) dilewati.
   */
  async seedDefaultUomStandardConversions(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const organizationId = actor.organizationId;

    const DEFAULTS: Array<{ from: string[]; to: string[]; factor: number }> = [
      { from: ['KG', 'KILOGRAM'], to: ['GRAM', 'GR', 'G'], factor: 1000 },
      { from: ['GRAM', 'GR', 'G'], to: ['MG', 'MILIGRAM'], factor: 1000 },
      { from: ['ONS'], to: ['GRAM', 'GR', 'G'], factor: 100 },
      { from: ['TON'], to: ['KG', 'KILOGRAM'], factor: 1000 },
      { from: ['LITER', 'LTR', 'L'], to: ['ML', 'MILILITER'], factor: 1000 },
      { from: ['M', 'METER', 'MTR'], to: ['CM', 'SENTIMETER'], factor: 100 },
      { from: ['CM', 'SENTIMETER'], to: ['MM', 'MILIMETER'], factor: 10 },
      { from: ['LUSIN', 'DOZEN', 'DZ'], to: ['PCS', 'PC', 'BUAH'], factor: 12 },
      { from: ['KODI'], to: ['PCS', 'PC', 'BUAH'], factor: 20 },
      { from: ['GROSS', 'GROS'], to: ['PCS', 'PC', 'BUAH'], factor: 144 },
    ];

    const uoms = await this.prisma.uom.findMany({ where: { organizationId } });
    const byCode = new Map(uoms.map((u) => [u.code.toUpperCase(), u]));
    const existing = await this.prisma.uomStandardConversion.findMany({ where: { organizationId } });
    const pairKey = (a: string, b: string) => [a, b].sort().join('|');
    const taken = new Set(existing.map((c) => pairKey(c.fromUomId, c.toUomId)));

    const created: string[] = [];
    for (const d of DEFAULTS) {
      const from = d.from.map((c) => byCode.get(c)).find(Boolean);
      const to = d.to.map((c) => byCode.get(c)).find(Boolean);
      if (!from || !to || from.id === to.id) continue;
      const key = pairKey(from.id, to.id);
      if (taken.has(key)) continue;
      await this.prisma.uomStandardConversion.create({
        data: { organizationId, fromUomId: from.id, toUomId: to.id, factor: d.factor },
      });
      taken.add(key);
      created.push(`1 ${from.code} = ${d.factor} ${to.code}`);
    }

    if (created.length > 0) {
      await this.auditService.record({
        organizationId,
        actorUserId,
        action: 'catalog.uom_standard_conversion.seed_defaults',
        entityType: 'UomStandardConversion',
        entityId: organizationId,
        metadata: { created },
      });
    }
    return { createdCount: created.length, created };
  }

  // ----------------------------------------------------
  // PRODUCTS
  // ----------------------------------------------------

  async listProducts(actorUserId: string, query?: ProductQueryDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query?.limit) || 50));
    const skip = (page - 1) * limit;

    const where: any = {
      organizationId: actor.organizationId,
      isArchived: query?.includeArchived ? undefined : false,
    };

    if (query?.categoryId) where.categoryId = query.categoryId;
    if (query?.brandId) where.brandId = query.brandId;
    if (query?.hasVariants !== undefined) {
      where.hasVariants = String(query.hasVariants) === 'true' || query.hasVariants === true;
    }
    if (query?.isAddon !== undefined && query.isAddon !== '') {
      where.isAddon = String(query.isAddon) === 'true' || query.isAddon === true;
    }
    if (query?.canBeSold !== undefined && query.canBeSold !== '') {
      where.canBeSold = String(query.canBeSold) === 'true' || query.canBeSold === true;
    }
    if (query?.canBePurchased !== undefined && query.canBePurchased !== '') {
      where.canBePurchased = String(query.canBePurchased) === 'true' || query.canBePurchased === true;
    }
    if (query?.search) {
      where.OR = [
        { name: { contains: query.search } },
        { code: { contains: query.search } },
        { sku: { contains: query.search } },
        { barcode: { contains: query.search } },
      ];
    }

    const targetOutletScope = query?.outletId
      ? [query.outletId]
      : (query as any)?.effectiveOutletIds && (query as any).effectiveOutletIds.length > 0
      ? (query as any).effectiveOutletIds
      : undefined;

    let stockBalancesWhere: any = undefined;
    if (query?.warehouseId) {
      stockBalancesWhere = { warehouseId: query.warehouseId };
    } else if (targetOutletScope && targetOutletScope.length > 0) {
      stockBalancesWhere = { warehouse: { outletId: { in: targetOutletScope }, isSalesWarehouse: true } };
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
        include: {
          category: true,
          brand: true,
          baseUom: true,
          warehouseSettings: { include: { warehouse: true } },
          outletPrices: { include: { outlet: true } },
          uomConversions: { include: { fromUom: true, toUom: true } },
          stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
          attributeLines: {
            include: {
              attribute: true,
              values: {
                include: {
                  attributeValue: true,
                },
              },
            },
          },
          variants: {
            where: query?.includeInactiveVariants ? undefined : { isActive: true },
            include: {
              combinations: {
                include: {
                  attributeValue: {
                    include: {
                      attribute: true,
                    },
                  },
                },
              },
              stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
            },
            orderBy: { sku: 'asc' },
          },
          comboItems: {
            include: {
              componentProduct: {
                include: {
                  baseUom: true,
                  stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
                },
              },
            },
          },
          bomParent: {
            include: {
              items: {
                include: {
                  product: {
                    include: {
                      baseUom: true,
                      stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
                    },
                  },
                },
              },
              outputs: true,
            },
          },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const mappedItems = items.map((prod) => {
      const activeOutletPriceObj = query?.outletId
        ? prod.outletPrices?.find((op) => op.outletId === query.outletId)
        : (targetOutletScope && targetOutletScope.length > 0)
        ? prod.outletPrices?.find((op) => targetOutletScope.includes(op.outletId))
        : undefined;
      const outletPrice = activeOutletPriceObj?.sellingPrice;
      const effectivePrice = outletPrice ?? prod.baseSellingPrice ?? 0;
      const isSoldOut = Boolean(activeOutletPriceObj?.isSoldOut);

      let availableStock = 0;
      let quantityOnHand = 0;
      const rawBomParent = (prod as any).bomParent;
      const activeKitBom = rawBomParent && rawBomParent.bomType === 'KIT' && rawBomParent.isActive ? rawBomParent : null;

      if (activeKitBom && activeKitBom.items && activeKitBom.items.length > 0) {
        const compAvail = activeKitBom.items.map((bi: any) => {
          const compStock = bi.product?.stockBalances?.reduce(
            (sum: number, sb: any) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
            0,
          ) ?? 0;
          return bi.quantity > 0 ? Math.floor(compStock / bi.quantity) : 0;
        });
        availableStock = compAvail.length > 0 ? Math.min(...compAvail) : 0;

        const compOnHand = activeKitBom.items.map((bi: any) => {
          const compStock = bi.product?.stockBalances?.reduce(
            (sum: number, sb: any) => sum + (sb.qtyOnHand ?? 0),
            0,
          ) ?? 0;
          return bi.quantity > 0 ? Math.floor(compStock / bi.quantity) : 0;
        });
        quantityOnHand = compOnHand.length > 0 ? Math.min(...compOnHand) : 0;
      } else if (prod.type === 'COMBO' && prod.comboItems && prod.comboItems.length > 0) {
        const compAvail = prod.comboItems.map((ci) => {
          const compStock = ci.componentProduct?.stockBalances?.reduce(
            (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
            0,
          ) ?? 0;
          return ci.quantity > 0 ? Math.floor(compStock / ci.quantity) : 0;
        });
        availableStock = compAvail.length > 0 ? Math.min(...compAvail) : 0;

        const compOnHand = prod.comboItems.map((ci) => {
          const compStock = ci.componentProduct?.stockBalances?.reduce(
            (sum, sb) => sum + (sb.qtyOnHand ?? 0),
            0,
          ) ?? 0;
          return ci.quantity > 0 ? Math.floor(compStock / ci.quantity) : 0;
        });
        quantityOnHand = compOnHand.length > 0 ? Math.min(...compOnHand) : 0;
      } else {
        availableStock = prod.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;

        quantityOnHand = prod.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
      }

      const variants = prod.variants?.map((v) => {
        const vAvail = v.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        const vOnHand = v.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return {
          ...v,
          availableStock: vAvail,
          quantityOnHand: vOnHand,
        };
      });

      return {
        ...prod,
        price: effectivePrice,
        baseSellingPrice: prod.baseSellingPrice,
        availableStock,
        quantityOnHand,
        isSoldOut,
        hasActiveKitBom: Boolean(activeKitBom),
        variants,
      };
    });

    return {
      items: mappedItems,
      data: mappedItems,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getProductById(actorUserId: string, productId: string, warehouseId?: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
      include: {
        category: true,
        brand: true,
        baseUom: true,
        warehouseSettings: {
          include: {
            warehouse: {
              include: { outlet: true },
            },
          },
        },
        outletPrices: {
          include: { outlet: true },
        },
        uomConversions: { include: { fromUom: true, toUom: true } },
        stockBalances: warehouseId ? { where: { warehouseId } } : true,
        attributeLines: {
          include: {
            attribute: true,
            values: {
              include: {
                attributeValue: true,
              },
            },
          },
        },
        variants: {
          include: {
            combinations: {
              include: {
                attributeValue: {
                  include: {
                    attribute: true,
                  },
                },
              },
            },
            stockBalances: warehouseId ? { where: { warehouseId } } : true,
          },
          orderBy: { sku: 'asc' },
        },
        comboItems: {
          include: {
            componentProduct: {
              include: {
                baseUom: true,
                stockBalances: warehouseId ? { where: { warehouseId } } : true,
              },
            },
          },
        },
        bomParent: {
          include: {
            items: {
              include: {
                product: {
                  include: {
                    baseUom: true,
                    stockBalances: warehouseId ? { where: { warehouseId } } : true,
                  },
                },
              },
            },
            outputs: true,
          },
        },
      },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    let availableStock = 0;
    let quantityOnHand = 0;
    const rawBomParent = (product as any).bomParent;
    const activeKitBom = rawBomParent && rawBomParent.bomType === 'KIT' && rawBomParent.isActive ? rawBomParent : null;

    if (activeKitBom && activeKitBom.items && activeKitBom.items.length > 0) {
      const compAvail = activeKitBom.items.map((bi: any) => {
        const compStock = bi.product?.stockBalances?.reduce(
          (sum: number, sb: any) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return bi.quantity > 0 ? Math.floor(compStock / bi.quantity) : 0;
      });
      availableStock = compAvail.length > 0 ? Math.min(...compAvail) : 0;

      const compOnHand = activeKitBom.items.map((bi: any) => {
        const compStock = bi.product?.stockBalances?.reduce(
          (sum: number, sb: any) => sum + (sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return bi.quantity > 0 ? Math.floor(compStock / bi.quantity) : 0;
      });
      quantityOnHand = compOnHand.length > 0 ? Math.min(...compOnHand) : 0;
    } else if (product.type === 'COMBO' && product.comboItems && product.comboItems.length > 0) {
      const compAvail = product.comboItems.map((ci) => {
        const compStock = ci.componentProduct?.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return ci.quantity > 0 ? Math.floor(compStock / ci.quantity) : 0;
      });
      availableStock = compAvail.length > 0 ? Math.min(...compAvail) : 0;

      const compOnHand = product.comboItems.map((ci) => {
        const compStock = ci.componentProduct?.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return ci.quantity > 0 ? Math.floor(compStock / ci.quantity) : 0;
      });
      quantityOnHand = compOnHand.length > 0 ? Math.min(...compOnHand) : 0;
    } else {
      availableStock = product.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      quantityOnHand = product.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
    }

    const variants = product.variants?.map((v) => {
      const vAvail = v.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      const vOnHand = v.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      return {
        ...v,
        availableStock: vAvail,
        quantityOnHand: vOnHand,
      };
    });

    return {
      ...product,
      price: product.baseSellingPrice ?? 0,
      baseSellingPrice: product.baseSellingPrice,
      availableStock,
      quantityOnHand,
      variants,
    };
  }

  async getProductByBarcode(actorUserId: string, barcode: string, warehouseId?: string, outletId?: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    let stockBalancesWhere: any = undefined;
    if (warehouseId) {
      stockBalancesWhere = { warehouseId };
    } else if (outletId) {
      stockBalancesWhere = { warehouse: { outletId, isSalesWarehouse: true } };
    }

    const product = await this.prisma.product.findFirst({
      where: {
        organizationId: actor.organizationId,
        barcode,
        isArchived: false,
      },
      include: {
        category: true,
        brand: true,
        baseUom: true,
        warehouseSettings: {
          include: {
            warehouse: {
              include: { outlet: true },
            },
          },
        },
        outletPrices: {
          include: { outlet: true },
        },
        uomConversions: { include: { fromUom: true, toUom: true } },
        stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
        attributeLines: {
          include: {
            attribute: true,
            values: {
              include: {
                attributeValue: true,
              },
            },
          },
        },
        variants: {
          include: {
            combinations: {
              include: {
                attributeValue: {
                  include: {
                    attribute: true,
                  },
                },
              },
            },
            stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
          },
        },
        comboItems: {
          include: {
            componentProduct: {
              include: {
                baseUom: true,
                stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
              },
            },
          },
        },
      },
    });

    if (!product) {
      // Check if barcode belongs to a product variant
      const variant = await this.prisma.productVariant.findFirst({
        where: {
          organizationId: actor.organizationId,
          barcode,
          isActive: true,
        },
        include: {
          product: {
            include: {
              category: true,
              brand: true,
              baseUom: true,
              outletPrices: { include: { outlet: true } },
              uomConversions: { include: { fromUom: true, toUom: true } },
            },
          },
          combinations: {
            include: {
              attributeValue: {
                include: { attribute: true },
              },
            },
          },
          stockBalances: stockBalancesWhere ? { where: stockBalancesWhere } : true,
        },
      });

      if (!variant) {
        throw new NotFoundException(`Product with barcode ${barcode} not found`);
      }

      const parent = variant.product;
      const outletPrice = outletId
        ? parent.outletPrices?.find((op) => op.outletId === outletId)?.sellingPrice
        : undefined;
      const baseSellingPrice = outletPrice ?? parent.baseSellingPrice ?? 0;
      const effectivePrice = Math.max(0, baseSellingPrice + variant.priceExtraTotal);

      const availableStock = variant.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      const quantityOnHand = variant.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;

      return {
        ...parent,
        id: parent.id,
        name: variant.variantName,
        sku: variant.sku,
        barcode: variant.barcode,
        imageUrl: variant.imageUrl || parent.imageUrl,
        price: effectivePrice,
        baseSellingPrice: effectivePrice,
        availableStock,
        quantityOnHand,
        selectedVariant: {
          id: variant.id,
          sku: variant.sku,
          variantName: variant.variantName,
          barcode: variant.barcode,
          priceExtraTotal: variant.priceExtraTotal,
          finalPrice: effectivePrice,
          combinations: variant.combinations,
        },
      };
    }

    const outletPrice = outletId
      ? product.outletPrices?.find((op) => op.outletId === outletId)?.sellingPrice
      : undefined;
    const effectivePrice = outletPrice ?? product.baseSellingPrice ?? 0;

    let availableStock = 0;
    let quantityOnHand = 0;

    if (product.type === 'COMBO' && product.comboItems && product.comboItems.length > 0) {
      const compAvail = product.comboItems.map((ci) => {
        const compStock = ci.componentProduct?.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return ci.quantity > 0 ? Math.floor(compStock / ci.quantity) : 0;
      });
      availableStock = compAvail.length > 0 ? Math.min(...compAvail) : 0;

      const compOnHand = product.comboItems.map((ci) => {
        const compStock = ci.componentProduct?.stockBalances?.reduce(
          (sum, sb) => sum + (sb.qtyOnHand ?? 0),
          0,
        ) ?? 0;
        return ci.quantity > 0 ? Math.floor(compStock / ci.quantity) : 0;
      });
      quantityOnHand = compOnHand.length > 0 ? Math.min(...compOnHand) : 0;
    } else {
      availableStock = product.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      quantityOnHand = product.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
    }

    const variants = product.variants?.map((v) => {
      const vAvail = v.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      const vOnHand = v.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      return {
        ...v,
        availableStock: vAvail,
        quantityOnHand: vOnHand,
      };
    });

    return {
      ...product,
      price: effectivePrice,
      baseSellingPrice: product.baseSellingPrice,
      availableStock,
      quantityOnHand,
      variants,
    };
  }

  /** ANM-22: produk wajib expiry harus punya umur simpan (shelfLifeDays > 0) agar lot otomatis (GRN/MO/opname) selalu ber-expiry. */
  private assertShelfLifeForExpiry(isExpiryTracked: boolean | null | undefined, shelfLifeDays: number | null | undefined) {
    if (isExpiryTracked && !(Number(shelfLifeDays) > 0)) {
      throw new BadRequestException(
        "Produk yang wajib dilacak tanggal kedaluwarsa harus memiliki Umur Simpan (shelfLifeDays) lebih dari 0 hari.",
      );
    }
  }

  async createProduct(actorUserId: string, dto: CreateProductDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    this.assertShelfLifeForExpiry(dto.isExpiryTracked, dto.shelfLifeDays);

    // Validate SKU uniqueness
    const existingSku = await this.prisma.product.findUnique({
      where: {
        organizationId_sku: {
          organizationId: actor.organizationId,
          sku: dto.sku,
        },
      },
    });
    if (existingSku) throw new ConflictException(`Product with SKU ${dto.sku} already exists`);

    // Validate Code uniqueness
    const existingCode = await this.prisma.product.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code: dto.code,
        },
      },
    });
    if (existingCode) throw new ConflictException(`Product with code ${dto.code} already exists`);

    // Validate Barcode uniqueness if provided
    if (dto.barcode) {
      const existingBarcode = await this.prisma.product.findUnique({
        where: {
          organizationId_barcode: {
            organizationId: actor.organizationId,
            barcode: dto.barcode,
          },
        },
      });
      if (existingBarcode) throw new ConflictException(`Product with barcode ${dto.barcode} already exists`);
    }

    // Verify Base UOM
    const uom = await this.prisma.uom.findFirst({
      where: { id: dto.baseUomId, organizationId: actor.organizationId },
    });
    if (!uom) throw new NotFoundException(`Base UOM with ID ${dto.baseUomId} not found`);

    const product = await this.prisma.product.create({
      data: {
        organizationId: actor.organizationId,
        code: dto.code,
        name: dto.name,
        sku: dto.sku,
        barcode: dto.barcode ? dto.barcode : null,
        imageUrl: dto.imageUrl ? dto.imageUrl : null,
        description: dto.description ? dto.description : null,
        categoryId: dto.categoryId ? dto.categoryId : null,
        brandId: dto.brandId ? dto.brandId : null,
        baseUomId: dto.baseUomId,
        basePurchasePrice: dto.basePurchasePrice !== undefined ? Number(dto.basePurchasePrice) : 0,
        baseSellingPrice: dto.baseSellingPrice !== undefined ? Number(dto.baseSellingPrice) : 0,
        salesTaxIds: (dto.salesTaxIds as any) ?? undefined,
        purchaseTaxIds: (dto.purchaseTaxIds as any) ?? undefined,
        type: (dto.type as any) ?? 'STORABLE',
        invoicePolicy: (dto.invoicePolicy as any) ?? null,
        blockNegativeStock: dto.blockNegativeStock !== undefined ? dto.blockNegativeStock : null,
        allocationPolicy: (dto.allocationPolicy as any) ?? null,
        isLotTracked: dto.isLotTracked ? Boolean(dto.isLotTracked) : false,
        isExpiryTracked: dto.isExpiryTracked ? Boolean(dto.isExpiryTracked) : false,
        isAddon: dto.isAddon ? Boolean(dto.isAddon) : false,
        takeawayPackagingFee: dto.takeawayPackagingFee !== undefined ? Number(dto.takeawayPackagingFee) : 0,
        canBeSold: dto.canBeSold !== undefined ? Boolean(dto.canBeSold) : true,
        canBePurchased: dto.canBePurchased !== undefined ? Boolean(dto.canBePurchased) : true,
        shelfLifeDays: dto.shelfLifeDays !== undefined && dto.shelfLifeDays !== null ? Number(dto.shelfLifeDays) : null,
        isArchived: dto.isArchived !== undefined ? Boolean(dto.isArchived) : false,
        archivedAt: dto.isArchived ? new Date() : null,
        hasVariants: dto.hasVariants ? Boolean(dto.hasVariants) : false,
      },
      include: {
        category: true,
        brand: true,
        baseUom: true,
      },
    });

    // Handle per-outlet prices: if supplied, save them; otherwise auto-seed for all outlets in org
    const allOutlets = await this.prisma.outlet.findMany({
      where: { organizationId: actor.organizationId },
    });

    if (dto.outletPrices && dto.outletPrices.length > 0) {
      for (const op of dto.outletPrices) {
        if (!op.outletId) continue;
        await this.prisma.productOutletPrice.upsert({
          where: {
            productId_outletId: {
              productId: product.id,
              outletId: op.outletId,
            },
          },
          create: {
            productId: product.id,
            outletId: op.outletId,
            purchasePrice: op.purchasePrice != null ? Number(op.purchasePrice) : Number(dto.basePurchasePrice ?? 0),
            sellingPrice: op.sellingPrice != null ? Number(op.sellingPrice) : Number(dto.baseSellingPrice ?? 0),
            valuationCost: op.valuationCost != null ? Number(op.valuationCost) : null,
            taxRate: op.taxRate != null ? Number(op.taxRate) : null,
            salesTaxIds: (op.salesTaxIds as any) ?? undefined,
            purchaseTaxIds: (op.purchaseTaxIds as any) ?? undefined,
            minStock: op.minStock != null ? Number(op.minStock) : null,
            maxStock: op.maxStock != null ? Number(op.maxStock) : null,
            isActive: op.isActive !== undefined ? Boolean(op.isActive) : true,
            isSoldOut: op.isSoldOut !== undefined ? Boolean(op.isSoldOut) : false,
          },
          update: {
            purchasePrice: op.purchasePrice != null ? Number(op.purchasePrice) : Number(dto.basePurchasePrice ?? 0),
            sellingPrice: op.sellingPrice != null ? Number(op.sellingPrice) : Number(dto.baseSellingPrice ?? 0),
            valuationCost: op.valuationCost != null ? Number(op.valuationCost) : null,
            taxRate: op.taxRate != null ? Number(op.taxRate) : null,
            salesTaxIds: (op.salesTaxIds as any) ?? undefined,
            purchaseTaxIds: (op.purchaseTaxIds as any) ?? undefined,
            minStock: op.minStock != null ? Number(op.minStock) : null,
            maxStock: op.maxStock != null ? Number(op.maxStock) : null,
            isActive: op.isActive !== undefined ? Boolean(op.isActive) : true,
            isSoldOut: op.isSoldOut !== undefined ? Boolean(op.isSoldOut) : undefined,
          },
        });
      }
    } else {
      // Auto initialize for all outlets with master values (valuationCost is null until transactions occur)
      for (const outlet of allOutlets) {
        await this.prisma.productOutletPrice.upsert({
          where: {
            productId_outletId: {
              productId: product.id,
              outletId: outlet.id,
            },
          },
          create: {
            productId: product.id,
            outletId: outlet.id,
            purchasePrice: dto.basePurchasePrice !== undefined ? Number(dto.basePurchasePrice) : 0,
            sellingPrice: dto.baseSellingPrice !== undefined ? Number(dto.baseSellingPrice) : 0,
            valuationCost: null,
            taxRate: null,
            salesTaxIds: undefined,
            purchaseTaxIds: undefined,
            minStock: null,
            maxStock: null,
            isActive: true,
          },
          update: {},
        });
      }
    }

    // Handle per-warehouse overrides if supplied
    if (dto.warehouseOverrides && dto.warehouseOverrides.length > 0) {
      for (const override of dto.warehouseOverrides) {
        if (!override.warehouseId) continue;
        await this.prisma.productWarehouse.upsert({
          where: {
            productId_warehouseId: {
              productId: product.id,
              warehouseId: override.warehouseId,
            },
          },
          create: {
            productId: product.id,
            warehouseId: override.warehouseId,
            purchasePrice: override.purchasePrice !== undefined && override.purchasePrice !== null ? Number(override.purchasePrice) : null,
            sellingPrice: override.sellingPrice !== undefined && override.sellingPrice !== null ? Number(override.sellingPrice) : null,
            valuationCost: override.valuationCost !== undefined && override.valuationCost !== null ? Number(override.valuationCost) : null,
            taxRate: override.taxRate !== undefined && override.taxRate !== null ? Number(override.taxRate) : null,
            minStock: override.minStock !== undefined && override.minStock !== null ? Number(override.minStock) : null,
            maxStock: override.maxStock !== undefined && override.maxStock !== null ? Number(override.maxStock) : null,
            rackLocation: override.rackLocation ? override.rackLocation : null,
          },
          update: {
            purchasePrice: override.purchasePrice !== undefined && override.purchasePrice !== null ? Number(override.purchasePrice) : null,
            sellingPrice: override.sellingPrice !== undefined && override.sellingPrice !== null ? Number(override.sellingPrice) : null,
            valuationCost: override.valuationCost !== undefined && override.valuationCost !== null ? Number(override.valuationCost) : null,
            taxRate: override.taxRate !== undefined && override.taxRate !== null ? Number(override.taxRate) : null,
            minStock: override.minStock !== undefined && override.minStock !== null ? Number(override.minStock) : null,
            maxStock: override.maxStock !== undefined && override.maxStock !== null ? Number(override.maxStock) : null,
            rackLocation: override.rackLocation ? override.rackLocation : null,
          },
        });
      }
    }

    // Handle combo component items if type is COMBO or comboItems provided
    if ((dto.type === 'COMBO' || (dto.comboItems && dto.comboItems.length > 0)) && dto.comboItems) {
      for (const item of dto.comboItems) {
        if (!item.componentProductId || Number(item.quantity) <= 0) continue;
        if (item.componentProductId === product.id) {
          throw new BadRequestException('A combo product cannot include itself as a component');
        }
        const comp = await this.prisma.product.findFirst({
          where: { id: item.componentProductId, organizationId: actor.organizationId },
        });
        if (!comp) {
          throw new NotFoundException(`Component product with ID ${item.componentProductId} not found`);
        }
        if (comp.type === 'COMBO') {
          throw new BadRequestException(`Cannot add another combo product (${comp.name}) as a component`);
        }
        await this.prisma.productComboItem.create({
          data: {
            comboProductId: product.id,
            componentProductId: item.componentProductId,
            quantity: Number(item.quantity),
          },
        });
      }
    }

    // Handle UOM conversions if provided
    if (dto.uomConversions && dto.uomConversions.length > 0) {
      for (const conv of dto.uomConversions) {
        if (!conv.fromUomId || Number(conv.conversionRatio) <= 0) continue;
        const targetToUomId = conv.toUomId || product.baseUomId;
        if (conv.fromUomId === targetToUomId) continue;

        await this.prisma.productUomConversion.upsert({
          where: {
            productId_fromUomId_toUomId: {
              productId: product.id,
              fromUomId: conv.fromUomId,
              toUomId: targetToUomId,
            },
          },
          update: { conversionRatio: Number(conv.conversionRatio) },
          create: {
            productId: product.id,
            fromUomId: conv.fromUomId,
            toUomId: targetToUomId,
            conversionRatio: Number(conv.conversionRatio),
          },
        });
      }
    }

    // Handle product variants if hasVariants is true and attributeLines provided
    if (dto.hasVariants && dto.attributeLines && dto.attributeLines.length > 0) {
      await this.syncProductVariants(
        actor.organizationId,
        product.id,
        dto.attributeLines,
        product.baseSellingPrice,
        product.sku,
        product.name,
      );
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.create',
      entityType: 'Product',
      entityId: product.id,
      metadata: { sku: product.sku, name: product.name, barcode: product.barcode },
    });

    return this.getProductById(actorUserId, product.id);
  }

  async updateProduct(actorUserId: string, productId: string, dto: UpdateProductDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`Product with ID ${productId} not found`);
    this.assertShelfLifeForExpiry(
      dto.isExpiryTracked !== undefined ? dto.isExpiryTracked : existing.isExpiryTracked,
      dto.shelfLifeDays !== undefined ? dto.shelfLifeDays : existing.shelfLifeDays,
    );

    if (dto.sku && dto.sku !== existing.sku) {
      const skuTaken = await this.prisma.product.findUnique({
        where: {
          organizationId_sku: {
            organizationId: actor.organizationId,
            sku: dto.sku,
          },
        },
      });
      if (skuTaken) throw new ConflictException(`SKU ${dto.sku} is already taken by another product`);
    }

    if (dto.barcode && dto.barcode !== existing.barcode) {
      const barcodeTaken = await this.prisma.product.findUnique({
        where: {
          organizationId_barcode: {
            organizationId: actor.organizationId,
            barcode: dto.barcode,
          },
        },
      });
      if (barcodeTaken) throw new ConflictException(`Barcode ${dto.barcode} is already in use`);
    }

    if (dto.baseUomId) {
      const uom = await this.prisma.uom.findFirst({
        where: { id: dto.baseUomId, organizationId: actor.organizationId },
      });
      if (!uom) throw new NotFoundException(`Base UOM with ID ${dto.baseUomId} not found`);
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        name: dto.name !== undefined ? dto.name : undefined,
        sku: dto.sku !== undefined ? dto.sku : undefined,
        barcode: dto.barcode !== undefined ? (dto.barcode ? dto.barcode : null) : undefined,
        imageUrl: dto.imageUrl !== undefined ? (dto.imageUrl ? dto.imageUrl : null) : undefined,
        description: dto.description !== undefined ? (dto.description ? dto.description : null) : undefined,
        type: (dto.type as any) ?? undefined,
        invoicePolicy: (dto.invoicePolicy as any) ?? undefined,
        blockNegativeStock: dto.blockNegativeStock !== undefined ? dto.blockNegativeStock : undefined,
        allocationPolicy: (dto.allocationPolicy as any) ?? undefined,
        categoryId: dto.categoryId !== undefined ? (dto.categoryId ? dto.categoryId : null) : undefined,
        brandId: dto.brandId !== undefined ? (dto.brandId ? dto.brandId : null) : undefined,
        baseUomId: dto.baseUomId !== undefined ? dto.baseUomId : undefined,
        basePurchasePrice: dto.basePurchasePrice !== undefined ? Number(dto.basePurchasePrice) : undefined,
        baseSellingPrice: dto.baseSellingPrice !== undefined ? Number(dto.baseSellingPrice) : undefined,
        salesTaxIds: (dto.salesTaxIds as any) ?? undefined,
        purchaseTaxIds: (dto.purchaseTaxIds as any) ?? undefined,
        isLotTracked: dto.isLotTracked !== undefined ? Boolean(dto.isLotTracked) : undefined,
        isExpiryTracked: dto.isExpiryTracked !== undefined ? Boolean(dto.isExpiryTracked) : undefined,
        isAddon: dto.isAddon !== undefined ? Boolean(dto.isAddon) : undefined,
        takeawayPackagingFee: dto.takeawayPackagingFee !== undefined ? Number(dto.takeawayPackagingFee) : undefined,
        canBeSold: dto.canBeSold !== undefined ? Boolean(dto.canBeSold) : undefined,
        canBePurchased: dto.canBePurchased !== undefined ? Boolean(dto.canBePurchased) : undefined,
        shelfLifeDays: dto.shelfLifeDays !== undefined ? (dto.shelfLifeDays !== null ? Number(dto.shelfLifeDays) : null) : undefined,
        isArchived: dto.isArchived !== undefined ? Boolean(dto.isArchived) : undefined,
        archivedAt: dto.isArchived !== undefined ? (dto.isArchived ? new Date() : null) : undefined,
        hasVariants: dto.hasVariants !== undefined ? Boolean(dto.hasVariants) : undefined,
      },
      include: {
        category: true,
        brand: true,
        baseUom: true,
        warehouseSettings: {
          include: {
            warehouse: {
              include: { outlet: true },
            },
          },
        },
        outletPrices: {
          include: { outlet: true },
        },
      },
    });

    // Handle per-outlet prices if supplied
    if (dto.outletPrices && dto.outletPrices.length > 0) {
      for (const op of dto.outletPrices) {
        if (!op.outletId) continue;
        await this.prisma.productOutletPrice.upsert({
          where: {
            productId_outletId: {
              productId: productId,
              outletId: op.outletId,
            },
          },
          create: {
            productId: productId,
            outletId: op.outletId,
            purchasePrice: op.purchasePrice != null ? Number(op.purchasePrice) : null,
            sellingPrice: op.sellingPrice != null ? Number(op.sellingPrice) : null,
            valuationCost: op.valuationCost != null ? Number(op.valuationCost) : null,
            taxRate: op.taxRate != null ? Number(op.taxRate) : null,
            salesTaxIds: (op.salesTaxIds as any) ?? undefined,
            purchaseTaxIds: (op.purchaseTaxIds as any) ?? undefined,
            minStock: op.minStock != null ? Number(op.minStock) : null,
            maxStock: op.maxStock != null ? Number(op.maxStock) : null,
            isActive: op.isActive !== undefined ? Boolean(op.isActive) : true,
            isSoldOut: op.isSoldOut !== undefined ? Boolean(op.isSoldOut) : false,
          },
          update: {
            purchasePrice: op.purchasePrice !== undefined ? (op.purchasePrice != null ? Number(op.purchasePrice) : null) : undefined,
            sellingPrice: op.sellingPrice !== undefined ? (op.sellingPrice != null ? Number(op.sellingPrice) : null) : undefined,
            valuationCost: op.valuationCost !== undefined ? (op.valuationCost != null ? Number(op.valuationCost) : null) : undefined,
            taxRate: op.taxRate !== undefined ? (op.taxRate != null ? Number(op.taxRate) : null) : undefined,
            salesTaxIds: (op.salesTaxIds as any) ?? undefined,
            purchaseTaxIds: (op.purchaseTaxIds as any) ?? undefined,
            minStock: op.minStock !== undefined ? (op.minStock != null ? Number(op.minStock) : null) : undefined,
            maxStock: op.maxStock !== undefined ? (op.maxStock != null ? Number(op.maxStock) : null) : undefined,
            isActive: op.isActive !== undefined ? Boolean(op.isActive) : undefined,
            isSoldOut: op.isSoldOut !== undefined ? Boolean(op.isSoldOut) : undefined,
          },
        });
      }
    }

    // Handle per-warehouse overrides if supplied
    if (dto.warehouseOverrides && dto.warehouseOverrides.length > 0) {
      for (const override of dto.warehouseOverrides) {
        if (!override.warehouseId) continue;
        await this.prisma.productWarehouse.upsert({
          where: {
            productId_warehouseId: {
              productId: productId,
              warehouseId: override.warehouseId,
            },
          },
          create: {
            productId: productId,
            warehouseId: override.warehouseId,
            purchasePrice: override.purchasePrice !== undefined && override.purchasePrice !== null ? Number(override.purchasePrice) : null,
            sellingPrice: override.sellingPrice !== undefined && override.sellingPrice !== null ? Number(override.sellingPrice) : null,
            valuationCost: override.valuationCost !== undefined && override.valuationCost !== null ? Number(override.valuationCost) : null,
            taxRate: override.taxRate !== undefined && override.taxRate !== null ? Number(override.taxRate) : null,
            minStock: override.minStock !== undefined && override.minStock !== null ? Number(override.minStock) : null,
            maxStock: override.maxStock !== undefined && override.maxStock !== null ? Number(override.maxStock) : null,
            rackLocation: override.rackLocation ? override.rackLocation : null,
          },
          update: {
            purchasePrice: override.purchasePrice !== undefined && override.purchasePrice !== null ? Number(override.purchasePrice) : null,
            sellingPrice: override.sellingPrice !== undefined && override.sellingPrice !== null ? Number(override.sellingPrice) : null,
            valuationCost: override.valuationCost !== undefined && override.valuationCost !== null ? Number(override.valuationCost) : null,
            taxRate: override.taxRate !== undefined && override.taxRate !== null ? Number(override.taxRate) : null,
            minStock: override.minStock !== undefined && override.minStock !== null ? Number(override.minStock) : null,
            maxStock: override.maxStock !== undefined && override.maxStock !== null ? Number(override.maxStock) : null,
            rackLocation: override.rackLocation ? override.rackLocation : null,
          },
        });
      }
    }

    // Handle combo items update if supplied
    if (dto.comboItems !== undefined) {
      await this.prisma.productComboItem.deleteMany({
        where: { comboProductId: productId },
      });

      if (dto.comboItems && dto.comboItems.length > 0) {
        for (const item of dto.comboItems) {
          if (!item.componentProductId || Number(item.quantity) <= 0) continue;
          if (item.componentProductId === productId) {
            throw new BadRequestException('A combo product cannot include itself as a component');
          }
          const comp = await this.prisma.product.findFirst({
            where: { id: item.componentProductId, organizationId: actor.organizationId },
          });
          if (!comp) {
            throw new NotFoundException(`Component product with ID ${item.componentProductId} not found`);
          }
          if (comp.type === 'COMBO') {
            throw new BadRequestException(`Cannot add another combo product (${comp.name}) as a component`);
          }
          await this.prisma.productComboItem.create({
            data: {
              comboProductId: productId,
              componentProductId: item.componentProductId,
              quantity: Number(item.quantity),
            },
          });
        }
      }
    }

    // Handle UOM conversions update if supplied
    if (dto.uomConversions !== undefined) {
      await this.prisma.productUomConversion.deleteMany({
        where: { productId },
      });

      if (dto.uomConversions && dto.uomConversions.length > 0) {
        const effectiveBaseUomId = updated.baseUomId;
        for (const conv of dto.uomConversions) {
          if (!conv.fromUomId || Number(conv.conversionRatio) <= 0) continue;
          const targetToUomId = conv.toUomId || effectiveBaseUomId;
          if (conv.fromUomId === targetToUomId) continue;

          await this.prisma.productUomConversion.create({
            data: {
              productId,
              fromUomId: conv.fromUomId,
              toUomId: targetToUomId,
              conversionRatio: Number(conv.conversionRatio),
            },
          });
        }
      }
    }

    // Handle variants sync if hasVariants or attributeLines is updated
    if (dto.hasVariants !== undefined || dto.attributeLines !== undefined) {
      const targetHasVariants = dto.hasVariants !== undefined ? Boolean(dto.hasVariants) : existing.hasVariants;
      const targetLines = targetHasVariants ? (dto.attributeLines ?? []) : [];
      await this.syncProductVariants(
        actor.organizationId,
        productId,
        targetLines,
        updated.baseSellingPrice,
        updated.sku,
        updated.name,
      );
    } else if (dto.baseSellingPrice !== undefined && existing.hasVariants) {
      const variants = await this.prisma.productVariant.findMany({
        where: { productId, organizationId: actor.organizationId, isActive: true },
      });
      for (const v of variants) {
        await this.prisma.productVariant.update({
          where: { id: v.id },
          data: {
            finalPrice: Math.max(0, Number(dto.baseSellingPrice) + v.priceExtraTotal),
          },
        });
      }
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.update',
      entityType: 'Product',
      entityId: productId,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return this.getProductById(actorUserId, productId);
  }

  async archiveProduct(actorUserId: string, productId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`Product with ID ${productId} not found`);

    const archived = await this.prisma.product.update({
      where: { id: productId },
      data: {
        isArchived: true,
        archivedAt: new Date(),
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.archive',
      entityType: 'Product',
      entityId: productId,
    });

    return { message: `Product ${archived.name} has been archived`, product: archived };
  }

  async unarchiveProduct(actorUserId: string, productId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`Product with ID ${productId} not found`);

    const unarchived = await this.prisma.product.update({
      where: { id: productId },
      data: {
        isArchived: false,
        archivedAt: null,
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.unarchive',
      entityType: 'Product',
      entityId: productId,
    });

    return { message: `Product ${unarchived.name} has been restored from archive`, product: unarchived };
  }

  async deleteProduct(actorUserId: string, productId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!existing) throw new NotFoundException(`Product with ID ${productId} not found`);

    // SSoT Protection: Pastikan tidak menghapus produk yang memiliki ledger mutasi fisik atau riwayat transaksi keuangan
    const movementCount = await this.prisma.stockMovement.count({ where: { productId } });
    if (movementCount > 0) {
      throw new BadRequestException(
        `Produk "${existing.name}" (${existing.sku}) tidak dapat dihapus permanen karena memiliki ${movementCount} riwayat mutasi stok. Silakan gunakan fitur Arsipkan / Nonaktifkan produk untuk menjaga integritas buku besar inventaris.`
      );
    }

    const salesCount = await this.prisma.salesOrderLine.count({ where: { productId } });
    if (salesCount > 0) {
      throw new BadRequestException(
        `Produk "${existing.name}" (${existing.sku}) tidak dapat dihapus permanen karena telah tercatat dalam transaksi penjualan. Silakan gunakan fitur Arsipkan / Nonaktifkan produk.`
      );
    }

    const poCount = await this.prisma.purchaseOrderLine.count({ where: { productId } });
    if (poCount > 0) {
      throw new BadRequestException(
        `Produk "${existing.name}" (${existing.sku}) tidak dapat dihapus permanen karena telah tercatat dalam pesanan pembelian (PO). Silakan gunakan fitur Arsipkan / Nonaktifkan produk.`
      );
    }

    await this.prisma.stockReservation.deleteMany({ where: { productId } });
    await this.prisma.stockBalance.deleteMany({ where: { productId } });
    await this.prisma.productLot.deleteMany({ where: { productId } });
    await this.prisma.productOutletPrice.deleteMany({ where: { productId } });
    await this.prisma.productWarehouse.deleteMany({ where: { productId } });
    await this.prisma.productUomConversion.deleteMany({ where: { productId } });
    await this.prisma.productComboItem.deleteMany({ where: { OR: [{ comboProductId: productId }, { componentProductId: productId }] } });
    await this.prisma.product.delete({ where: { id: productId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.delete',
      entityType: 'Product',
      entityId: productId,
      metadata: { sku: existing.sku, name: existing.name },
    });

    return { message: `Product ${existing.sku} deleted successfully` };
  }

  // ----------------------------------------------------
  // WAREHOUSE-SPECIFIC PRICES, COSTS, TAXES & SETTINGS
  // ----------------------------------------------------

  async upsertProductWarehouse(
    actorUserId: string,
    productId: string,
    warehouseId: string,
    dto: UpsertProductWarehouseDto,
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, organizationId: actor.organizationId },
    });
    if (!warehouse) throw new NotFoundException(`Warehouse with ID ${warehouseId} not found`);

    const setting = await this.prisma.productWarehouse.upsert({
      where: {
        productId_warehouseId: {
          productId,
          warehouseId,
        },
      },
      update: dto,
      create: {
        productId,
        warehouseId,
        ...dto,
      },
      include: { warehouse: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.warehouse_update',
      entityType: 'ProductWarehouse',
      entityId: setting.id,
      metadata: { productId, warehouseId, warehouseCode: warehouse.code, fieldsUpdated: Object.keys(dto) },
    });

    return setting;
  }

  async getProductWarehouseSettings(actorUserId: string, productId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    return this.prisma.productWarehouse.findMany({
      where: { productId },
      include: { warehouse: true },
    });
  }

  // ----------------------------------------------------
  // OUTLET-SPECIFIC PRICES, COSTS, TAXES & ACTIVE STATUS
  // ----------------------------------------------------

  async getProductOutletPrices(actorUserId: string, productId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    const allOutlets = await this.prisma.outlet.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { name: 'asc' },
    });

    const prices = await this.prisma.productOutletPrice.findMany({
      where: { productId },
      include: { outlet: true },
    });

    const priceMap = new Map(prices.map((p) => [p.outletId, p]));

    // Ensure all outlets are represented
    const result = await Promise.all(
      allOutlets.map(async (outlet) => {
        const existing = priceMap.get(outlet.id);
        if (existing) return existing;
        // Auto-seed missing outlet price
        return this.prisma.productOutletPrice.upsert({
          where: { productId_outletId: { productId, outletId: outlet.id } },
          create: {
            productId,
            outletId: outlet.id,
            sellingPrice: product.baseSellingPrice,
            purchasePrice: product.basePurchasePrice,
            valuationCost: product.basePurchasePrice,
            isActive: true,
          },
          update: {},
          include: { outlet: true },
        });
      }),
    );

    return result;
  }

  async upsertProductOutletPrice(
    actorUserId: string,
    productId: string,
    outletId: string,
    dto: UpsertProductOutletPriceDto,
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId: actor.organizationId },
    });
    if (!outlet) throw new NotFoundException(`Outlet with ID ${outletId} not found`);

    const updated = await this.prisma.productOutletPrice.upsert({
      where: {
        productId_outletId: {
          productId,
          outletId,
        },
      },
      update: {
        purchasePrice: dto.purchasePrice !== undefined ? (dto.purchasePrice !== null ? Number(dto.purchasePrice) : null) : undefined,
        sellingPrice: dto.sellingPrice !== undefined ? (dto.sellingPrice !== null ? Number(dto.sellingPrice) : null) : undefined,
        valuationCost: dto.valuationCost !== undefined ? (dto.valuationCost !== null ? Number(dto.valuationCost) : null) : undefined,
        taxRate: dto.taxRate !== undefined ? (dto.taxRate !== null ? Number(dto.taxRate) : null) : undefined,
        salesTaxIds: (dto.salesTaxIds as any) ?? undefined,
        purchaseTaxIds: (dto.purchaseTaxIds as any) ?? undefined,
        minStock: dto.minStock !== undefined ? (dto.minStock !== null ? Number(dto.minStock) : null) : undefined,
        maxStock: dto.maxStock !== undefined ? (dto.maxStock !== null ? Number(dto.maxStock) : null) : undefined,
        isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : undefined,
        isSoldOut: dto.isSoldOut !== undefined ? Boolean(dto.isSoldOut) : undefined,
      },
      create: {
        productId,
        outletId,
        purchasePrice: dto.purchasePrice !== undefined && dto.purchasePrice !== null ? Number(dto.purchasePrice) : product.basePurchasePrice,
        sellingPrice: dto.sellingPrice !== undefined && dto.sellingPrice !== null ? Number(dto.sellingPrice) : product.baseSellingPrice,
        valuationCost: dto.valuationCost !== undefined && dto.valuationCost !== null ? Number(dto.valuationCost) : product.basePurchasePrice,
        taxRate: dto.taxRate !== undefined && dto.taxRate !== null ? Number(dto.taxRate) : null,
        salesTaxIds: (dto.salesTaxIds as any) ?? undefined,
        purchaseTaxIds: (dto.purchaseTaxIds as any) ?? undefined,
        minStock: dto.minStock !== undefined && dto.minStock !== null ? Number(dto.minStock) : null,
        maxStock: dto.maxStock !== undefined && dto.maxStock !== null ? Number(dto.maxStock) : null,
        isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
        isSoldOut: dto.isSoldOut !== undefined ? Boolean(dto.isSoldOut) : false,
      },
      include: { outlet: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.outlet_price_update',
      entityType: 'ProductOutletPrice',
      entityId: updated.id,
      metadata: { productId, outletId, outletCode: outlet.code, fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async copyOutletFieldToAll(
    actorUserId: string,
    productId: string,
    dto: CopyProductOutletFieldDto,
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    const sourceOutlet = await this.prisma.outlet.findFirst({
      where: { id: dto.sourceOutletId, organizationId: actor.organizationId },
    });
    if (!sourceOutlet) throw new NotFoundException(`Source outlet with ID ${dto.sourceOutletId} not found`);

    const sourcePrice = await this.prisma.productOutletPrice.findUnique({
      where: {
        productId_outletId: {
          productId,
          outletId: dto.sourceOutletId,
        },
      },
    });

    let valueToCopy: any = sourcePrice ? (sourcePrice as any)[dto.fieldName] : null;

    if (valueToCopy === null || valueToCopy === undefined) {
      if (dto.fieldName === 'sellingPrice') valueToCopy = product.baseSellingPrice;
      else if (dto.fieldName === 'purchasePrice') valueToCopy = product.basePurchasePrice;
      else if (dto.fieldName === 'valuationCost') valueToCopy = product.basePurchasePrice;
      else if (dto.fieldName === 'salesTaxIds') valueToCopy = product.salesTaxIds;
      else if (dto.fieldName === 'purchaseTaxIds') valueToCopy = product.purchaseTaxIds;
      else if (dto.fieldName === 'isActive') valueToCopy = true;
      else if (dto.fieldName === 'isSoldOut') valueToCopy = false;
      else valueToCopy = null;
    }

    const allOutlets = await this.prisma.outlet.findMany({
      where: { organizationId: actor.organizationId },
    });

    for (const targetOutlet of allOutlets) {
      await this.prisma.productOutletPrice.upsert({
        where: {
          productId_outletId: {
            productId,
            outletId: targetOutlet.id,
          },
        },
        create: {
          productId,
          outletId: targetOutlet.id,
          sellingPrice: product.baseSellingPrice,
          purchasePrice: product.basePurchasePrice,
          valuationCost: product.basePurchasePrice,
          isActive: true,
          [dto.fieldName]: valueToCopy,
        },
        update: {
          [dto.fieldName]: valueToCopy,
        },
      });
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.copy_outlet_field',
      entityType: 'ProductOutletPrice',
      entityId: productId,
      metadata: { productId, sourceOutletId: dto.sourceOutletId, fieldName: dto.fieldName, valueCopied: valueToCopy },
    });

    return {
      message: `Field '${dto.fieldName}' berhasil disalin ke semua outlet`,
      fieldName: dto.fieldName,
      value: valueToCopy,
    };
  }

  async adjustProductValuation(
    actorUserId: string,
    productId: string,
    outletId: string,
    dto: AdjustValuationCostDto,
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId: actor.organizationId },
    });
    if (!outlet) throw new NotFoundException(`Outlet with ID ${outletId} not found`);

    const updatedPrice = await this.prisma.productOutletPrice.upsert({
      where: {
        productId_outletId: {
          productId,
          outletId,
        },
      },
      create: {
        productId,
        outletId,
        sellingPrice: product.baseSellingPrice,
        purchasePrice: product.basePurchasePrice,
        valuationCost: Number(dto.valuationCost),
        isActive: true,
      },
      update: {
        valuationCost: Number(dto.valuationCost),
      },
      include: { outlet: true },
    });

    // Find warehouse for this outlet to record stock movement
    const warehouse = (await this.prisma.warehouse.findFirst({
      where: { outletId, organizationId: actor.organizationId },
    })) || (await this.prisma.warehouse.findFirst({
      where: { organizationId: actor.organizationId },
    }));

    if (warehouse) {
      // Find current stock balance to calculate total cost
      const stockBalance = await this.prisma.stockBalance.findFirst({
        where: { productId, warehouseId: warehouse.id },
      });
      const qty = stockBalance ? stockBalance.qtyOnHand : 0;
      const totalValuation = qty * Number(dto.valuationCost);

      await this.prisma.stockMovement.create({
        data: {
          organizationId: actor.organizationId,
          warehouseId: warehouse.id,
          productId,
          movementType: 'ADJUSTMENT_IN',
          quantity: 0,
          unitCost: Number(dto.valuationCost),
          totalCost: totalValuation,
          referenceType: 'VALUATION_ADJUSTMENT',
          referenceId: `VAL-${outlet.code || 'OUTLET'}-${Date.now().toString().slice(-6)}`,
          notes: dto.reason || `Penyesuaian nilai valuasi produk menjadi ${dto.valuationCost} untuk outlet ${outlet.name}`,
          actorUserId,
        },
      });
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.valuation_adjust',
      entityType: 'ProductOutletPrice',
      entityId: updatedPrice.id,
      metadata: { productId, outletId, newValuationCost: dto.valuationCost, reason: dto.reason },
    });

    return {
      message: `Nilai valuasi untuk outlet ${outlet.name} berhasil diperbarui menjadi ${dto.valuationCost}`,
      outletPrice: updatedPrice,
    };
  }

  // ----------------------------------------------------
  // UOM CONVERSIONS
  // ----------------------------------------------------

  async addUomConversion(actorUserId: string, productId: string, dto: CreateUomConversionDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId: actor.organizationId },
    });
    if (!product) throw new NotFoundException(`Product with ID ${productId} not found`);

    if (dto.fromUomId === dto.toUomId) {
      throw new BadRequestException('From UOM and To UOM must be different');
    }

    const conversion = await this.prisma.productUomConversion.upsert({
      where: {
        productId_fromUomId_toUomId: {
          productId,
          fromUomId: dto.fromUomId,
          toUomId: dto.toUomId,
        },
      },
      update: { conversionRatio: dto.conversionRatio },
      create: {
        productId,
        fromUomId: dto.fromUomId,
        toUomId: dto.toUomId,
        conversionRatio: dto.conversionRatio,
      },
      include: { fromUom: true, toUom: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.uom_conversion_add',
      entityType: 'ProductUomConversion',
      entityId: conversion.id,
      metadata: { productId, ratio: dto.conversionRatio },
    });

    return conversion;
  }

  async removeUomConversion(actorUserId: string, conversionId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const conversion = await this.prisma.productUomConversion.findUnique({
      where: { id: conversionId },
      include: { product: true },
    });
    if (!conversion || conversion.product.organizationId !== actor.organizationId) {
      throw new NotFoundException(`UOM Conversion with ID ${conversionId} not found`);
    }

    await this.prisma.productUomConversion.delete({ where: { id: conversionId } });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.uom_conversion_delete',
      entityType: 'ProductUomConversion',
      entityId: conversionId,
    });

    return { message: 'UOM conversion removed successfully' };
  }

  // ----------------------------------------------------
  // PRODUCT IMPORT & EXPORT
  // ----------------------------------------------------

  async exportProducts(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const products = await this.prisma.product.findMany({
      where: { organizationId: actor.organizationId, isArchived: false },
      include: {
        category: true,
        brand: true,
        baseUom: true,
      },
      orderBy: { name: 'asc' },
    });

    return products.map((p) => ({
      sku: p.sku,
      code: p.code,
      name: p.name,
      barcode: p.barcode || '',
      categoryName: p.category?.name || '',
      brandName: p.brand?.name || '',
      uomName: p.baseUom?.name || p.baseUom?.code || 'Unit',
      baseSellingPrice: p.baseSellingPrice,
      basePurchasePrice: p.basePurchasePrice,
      isLotTracked: p.isLotTracked,
      imageUrl: p.imageUrl || '',
      description: p.description || '',
    }));
  }

  async importProducts(actorUserId: string, items: any[]) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    if (!items || !Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('File import kosong atau data tidak valid');
    }

    const errors: string[] = [];
    const seenSkus = new Set<string>();

    // Step 1: Strict validation of ALL rows
    items.forEach((item, index) => {
      const rowNum = index + 1;
      if (!item.name || String(item.name).trim() === '') {
        errors.push(`Baris ${rowNum}: Kolom 'Nama Produk' wajib diisi.`);
      }
      if (!item.sku || String(item.sku).trim() === '') {
        errors.push(`Baris ${rowNum}: Kolom 'SKU' wajib diisi.`);
      } else {
        const cleanSku = String(item.sku).trim().toUpperCase();
        if (seenSkus.has(cleanSku)) {
          errors.push(`Baris ${rowNum}: Duplikasi SKU '${cleanSku}' di dalam file import.`);
        }
        seenSkus.add(cleanSku);
      }
      if (!item.uomName || String(item.uomName).trim() === '') {
        errors.push(`Baris ${rowNum}: Kolom 'Satuan (UOM)' wajib diisi.`);
      }
      const price = Number(item.baseSellingPrice);
      if (item.baseSellingPrice === undefined || item.baseSellingPrice === null || isNaN(price) || price < 0) {
        errors.push(`Baris ${rowNum}: Kolom 'Harga Jual' wajib berupa angka >= 0.`);
      }
    });

    // Check existing SKUs in database
    const existingProducts = await this.prisma.product.findMany({
      where: {
        organizationId: actor.organizationId,
        sku: { in: Array.from(seenSkus) },
      },
      select: { sku: true },
    });
    if (existingProducts.length > 0) {
      const taken = existingProducts.map((p) => p.sku).join(', ');
      errors.push(`SKU berikut sudah terdaftar di sistem: ${taken}`);
    }

    // If ANY error occurs, reject the whole import atomically
    if (errors.length > 0) {
      throw new BadRequestException({
        message: `Validasi gagal: Terdapat ${errors.length} kesalahan pada file import. Perbaiki seluruh baris agar dapat di-import.`,
        errors,
      });
    }

    // Step 2: Auto-resolve or create Categories & UOMs
    const categories = await this.prisma.category.findMany({ where: { organizationId: actor.organizationId } });
    const categoryMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));

    const uoms = await this.prisma.uom.findMany({ where: { organizationId: actor.organizationId } });
    const uomMap = new Map(uoms.map((u) => [u.name.toLowerCase(), u.id]));
    uoms.forEach((u) => uomMap.set(u.code.toLowerCase(), u.id));

    const brands = await this.prisma.brand.findMany({ where: { organizationId: actor.organizationId } });
    const brandMap = new Map(brands.map((b) => [b.name.toLowerCase(), b.id]));

    // Step 3: Insert all products atomically in transaction
    const createdCount = await this.prisma.$transaction(async (tx) => {
      let count = 0;
      for (const item of items) {
        // Resolve Category
        let categoryId: string | undefined = undefined;
        if (item.categoryName && String(item.categoryName).trim() !== '') {
          const catKey = String(item.categoryName).trim().toLowerCase();
          if (categoryMap.has(catKey)) {
            categoryId = categoryMap.get(catKey);
          } else {
            const newCat = await tx.category.create({
              data: {
                organizationId: actor.organizationId,
                name: String(item.categoryName).trim(),
                code: `CAT_${String(item.categoryName).trim().replace(/\s+/g, '_').toUpperCase()}_${Date.now().toString().slice(-4)}`,
              },
            });
            categoryId = newCat.id;
            categoryMap.set(catKey, newCat.id);
          }
        }

        // Resolve UOM
        let baseUomId: string;
        const uomKey = String(item.uomName).trim().toLowerCase();
        if (uomMap.has(uomKey)) {
          baseUomId = uomMap.get(uomKey)!;
        } else {
          const newUom = await tx.uom.create({
            data: {
              organizationId: actor.organizationId,
              name: String(item.uomName).trim(),
              code: String(item.uomName).trim().toUpperCase(),
              symbol: String(item.uomName).trim().toLowerCase(),
            },
          });
          baseUomId = newUom.id;
          uomMap.set(uomKey, newUom.id);
        }

        // Resolve Brand
        let brandId: string | undefined = undefined;
        if (item.brandName && String(item.brandName).trim() !== '') {
          const brandKey = String(item.brandName).trim().toLowerCase();
          if (brandMap.has(brandKey)) {
            brandId = brandMap.get(brandKey);
          } else {
            const newBrand = await tx.brand.create({
              data: {
                organizationId: actor.organizationId,
                name: String(item.brandName).trim(),
                code: `BR_${String(item.brandName).trim().replace(/\s+/g, '_').toUpperCase()}_${Date.now().toString().slice(-4)}`,
              },
            });
            brandId = newBrand.id;
            brandMap.set(brandKey, newBrand.id);
          }
        }

        const sku = String(item.sku).trim();
        const code = item.code ? String(item.code).trim() : sku;

        await tx.product.create({
          data: {
            organizationId: actor.organizationId,
            code,
            sku,
            name: String(item.name).trim(),
            barcode: item.barcode ? String(item.barcode).trim() : null,
            imageUrl: item.imageUrl ? String(item.imageUrl).trim() : null,
            description: item.description ? String(item.description).trim() : null,
            baseUomId,
            categoryId,
            brandId,
            baseSellingPrice: Number(item.baseSellingPrice) || 0,
            basePurchasePrice: Number(item.basePurchasePrice) || 0,
            isLotTracked: Boolean(item.isLotTracked),
          },
        });
        count++;
      }
      return count;
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.product.import_batch',
      entityType: 'Product',
      entityId: 'BATCH',
      metadata: { importedCount: createdCount },
    });

    return {
      success: true,
      message: `Berhasil meng-import ${createdCount} produk ke katalog.`,
      count: createdCount,
    };
  }

  // ----------------------------------------------------
  // PRODUCT ATTRIBUTES & VALUES
  // ----------------------------------------------------

  async listAttributes(actorUserId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    return this.prisma.productAttribute.findMany({
      where: { organizationId: actor.organizationId },
      include: {
        values: {
          orderBy: { sortOrder: 'asc' },
        },
        _count: {
          select: { lines: true, values: true },
        },
      },
      orderBy: [{ name: 'asc' }],
    });
  }

  async getAttributeById(actorUserId: string, id: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const attr = await this.prisma.productAttribute.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        values: {
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    if (!attr) throw new NotFoundException(`Attribute with ID ${id} not found`);
    return attr;
  }

  async createAttribute(actorUserId: string, dto: CreateProductAttributeDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const code = (dto.code || dto.name.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()).substring(0, 50);

    const existing = await this.prisma.productAttribute.findUnique({
      where: {
        organizationId_code: {
          organizationId: actor.organizationId,
          code,
        },
      },
    });
    if (existing) throw new ConflictException(`Attribute with code ${code} already exists`);

    const attribute = await this.prisma.productAttribute.create({
      data: {
        organizationId: actor.organizationId,
        code,
        name: dto.name,
        displayType: (dto.displayType as any) ?? 'SELECT',
        values: dto.values && dto.values.length > 0 ? {
          create: dto.values.map((v, idx) => ({
            organizationId: actor.organizationId,
            code: (v.code || v.name.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()).substring(0, 50),
            name: v.name,
            colorHex: v.colorHex || null,
            sortOrder: v.sortOrder ?? idx,
          })),
        } : undefined,
      },
      include: {
        values: { orderBy: { sortOrder: 'asc' } },
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.attribute.create',
      entityType: 'ProductAttribute',
      entityId: attribute.id,
      metadata: { name: attribute.name, code: attribute.code },
    });

    return attribute;
  }

  async updateAttribute(actorUserId: string, id: string, dto: UpdateProductAttributeDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.productAttribute.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        values: true,
      },
    });
    if (!existing) throw new NotFoundException(`Attribute with ID ${id} not found`);

    if (dto.code && dto.code !== existing.code) {
      const codeTaken = await this.prisma.productAttribute.findUnique({
        where: {
          organizationId_code: {
            organizationId: actor.organizationId,
            code: dto.code,
          },
        },
      });
      if (codeTaken) throw new ConflictException(`Attribute with code ${dto.code} already exists`);
    }

    await this.prisma.productAttribute.update({
      where: { id },
      data: {
        name: dto.name ?? undefined,
        code: dto.code ?? undefined,
        displayType: (dto.displayType as any) ?? undefined,
      },
    });

    if (dto.values !== undefined) {
      const incoming = dto.values || [];
      const existingValues = existing.values || [];

      // Check values to be deleted (in DB but not in incoming)
      const incomingIds = new Set(incoming.filter((v) => !!v.id).map((v) => v.id!));
      const toDelete = existingValues.filter((ev) => !incomingIds.has(ev.id));

      for (const valToDelete of toDelete) {
        const usage = await this.prisma.productAttributeValue.findUnique({
          where: { id: valToDelete.id },
          include: { _count: { select: { lineValues: true, variantCombinations: true } } },
        });
        if (usage && (usage._count.lineValues > 0 || usage._count.variantCombinations > 0)) {
          throw new BadRequestException(
            `Nilai atribut "${valToDelete.name}" tidak dapat dihapus karena sedang digunakan oleh produk atau varian aktif.`,
          );
        }
        await this.prisma.productAttributeValue.delete({
          where: { id: valToDelete.id },
        });
      }

      // Upsert / update incoming values
      for (let idx = 0; idx < incoming.length; idx++) {
        const item = incoming[idx];
        if (!item) continue;
        const valCode = (item.code || item.name.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()).substring(0, 50);
        const sortOrder = item.sortOrder ?? idx;

        if (item.id && existingValues.some((ev) => ev.id === item.id)) {
          await this.prisma.productAttributeValue.update({
            where: { id: item.id },
            data: {
              name: item.name,
              code: valCode,
              colorHex: item.colorHex || null,
              sortOrder,
            },
          });
        } else {
          await this.prisma.productAttributeValue.create({
            data: {
              organizationId: actor.organizationId,
              attributeId: id,
              name: item.name,
              code: valCode,
              colorHex: item.colorHex || null,
              sortOrder,
            },
          });
        }
      }
    }

    const updated = await this.prisma.productAttribute.findUniqueOrThrow({
      where: { id },
      include: {
        values: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { lines: true, values: true } },
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.attribute.update',
      entityType: 'ProductAttribute',
      entityId: id,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async deleteAttribute(actorUserId: string, id: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.productAttribute.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: { _count: { select: { lines: true } } },
    });
    if (!existing) throw new NotFoundException(`Attribute with ID ${id} not found`);
    if (existing._count.lines > 0) {
      throw new BadRequestException('Cannot delete attribute that is used by products');
    }

    await this.prisma.productAttributeValue.deleteMany({
      where: { attributeId: id },
    });

    await this.prisma.productAttribute.delete({
      where: { id },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.attribute.delete',
      entityType: 'ProductAttribute',
      entityId: id,
      metadata: { name: existing.name },
    });

    return { success: true, message: `Attribute ${existing.name} deleted successfully` };
  }

  async addAttributeValue(actorUserId: string, attributeId: string, dto: CreateProductAttributeValueDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const attr = await this.prisma.productAttribute.findFirst({
      where: { id: attributeId, organizationId: actor.organizationId },
    });
    if (!attr) throw new NotFoundException(`Attribute with ID ${attributeId} not found`);

    const code = (dto.code || dto.name.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()).substring(0, 50);

    const val = await this.prisma.productAttributeValue.create({
      data: {
        organizationId: actor.organizationId,
        attributeId,
        code,
        name: dto.name,
        colorHex: dto.colorHex || null,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    return val;
  }

  async updateAttributeValue(actorUserId: string, attributeId: string, valueId: string, dto: UpdateProductAttributeValueDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const val = await this.prisma.productAttributeValue.findFirst({
      where: { id: valueId, attributeId, organizationId: actor.organizationId },
    });
    if (!val) throw new NotFoundException(`Attribute value with ID ${valueId} not found`);

    return this.prisma.productAttributeValue.update({
      where: { id: valueId },
      data: {
        name: dto.name ?? undefined,
        colorHex: dto.colorHex !== undefined ? (dto.colorHex || null) : undefined,
        sortOrder: dto.sortOrder !== undefined ? Number(dto.sortOrder) : undefined,
      },
    });
  }

  async deleteAttributeValue(actorUserId: string, attributeId: string, valueId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const val = await this.prisma.productAttributeValue.findFirst({
      where: { id: valueId, attributeId, organizationId: actor.organizationId },
      include: { _count: { select: { lineValues: true, variantCombinations: true } } },
    });
    if (!val) throw new NotFoundException(`Attribute value with ID ${valueId} not found`);
    if (val._count.lineValues > 0 || val._count.variantCombinations > 0) {
      throw new BadRequestException('Cannot delete attribute value that is linked to products or variants');
    }

    await this.prisma.productAttributeValue.delete({
      where: { id: valueId },
    });

    return { success: true };
  }

  // ----------------------------------------------------
  // PRODUCT VARIANTS & MATRIX GENERATION
  // ----------------------------------------------------

  async syncProductVariants(
    organizationId: string,
    productId: string,
    attributeLines: ProductAttributeLineInputDto[],
    baseSellingPrice: number,
    baseSku: string,
    baseName: string,
  ) {
    if (!attributeLines || attributeLines.length === 0) {
      await this.prisma.productAttributeLine.deleteMany({
        where: { productId },
      });
      await this.prisma.productVariant.updateMany({
        where: { productId, organizationId },
        data: { isActive: false },
      });
      await this.prisma.product.update({
        where: { id: productId },
        data: { hasVariants: false },
      });
      return;
    }

    const activeLines = attributeLines.filter((l) => l.attributeId && l.values && l.values.length > 0);
    if (activeLines.length === 0) {
      await this.prisma.productAttributeLine.deleteMany({
        where: { productId },
      });
      await this.prisma.productVariant.updateMany({
        where: { productId, organizationId },
        data: { isActive: false },
      });
      await this.prisma.product.update({
        where: { id: productId },
        data: { hasVariants: false },
      });
      return;
    }

    // Replace attribute lines in DB
    await this.prisma.productAttributeLine.deleteMany({
      where: { productId },
    });

    for (const line of activeLines) {
      await this.prisma.productAttributeLine.create({
        data: {
          productId,
          attributeId: line.attributeId,
          values: {
            create: line.values.map((v) => ({
              attributeValueId: v.attributeValueId,
              priceExtra: v.priceExtra !== undefined ? Number(v.priceExtra) : 0,
            })),
          },
        },
      });
    }

    await this.prisma.product.update({
      where: { id: productId },
      data: { hasVariants: true },
    });

    const allSelectedValueIds = activeLines.flatMap((l) => l.values.map((v) => v.attributeValueId));
    const dbValues = await this.prisma.productAttributeValue.findMany({
      where: {
        id: { in: allSelectedValueIds },
        organizationId,
      },
      include: { attribute: true },
    });
    const valueMap = new Map<string, (typeof dbValues)[0]>();
    for (const v of dbValues) {
      valueMap.set(v.id, v);
    }

    type MatrixItem = {
      attributeValueId: string;
      priceExtra: number;
      valueName: string;
      attributeName: string;
      sortOrder: number;
    };

    const matrixLines: MatrixItem[][] = activeLines
      .map((line) => {
        return line.values
          .map((lv) => {
            const valObj = valueMap.get(lv.attributeValueId);
            if (!valObj) return null;
            return {
              attributeValueId: lv.attributeValueId,
              priceExtra: lv.priceExtra !== undefined ? Number(lv.priceExtra) : 0,
              valueName: valObj.name,
              attributeName: valObj.attribute.name,
              sortOrder: valObj.sortOrder ?? 0,
            };
          })
          .filter((item): item is MatrixItem => item !== null);
      })
      .filter((lineItems) => lineItems.length > 0);

    if (matrixLines.length === 0) return;

    const cartesian = (arrays: MatrixItem[][]): MatrixItem[][] => {
      return arrays.reduce<MatrixItem[][]>(
        (acc, curr) => acc.flatMap((c) => curr.map((n) => [...c, n])),
        [[]],
      );
    };

    const combinations = cartesian(matrixLines);

    const existingVariants = await this.prisma.productVariant.findMany({
      where: { productId, organizationId },
      include: {
        combinations: true,
      },
    });

    const matchedVariantIds = new Set<string>();

    const currentProduct = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { barcode: true },
    });

    for (const combo of combinations) {
      const comboValueIds = combo.map((c) => c.attributeValueId).sort();
      const comboKey = comboValueIds.join('::');

      const priceExtraTotal = combo.reduce((sum, c) => sum + c.priceExtra, 0);
      const finalPrice = Math.max(0, Number(baseSellingPrice) + priceExtraTotal);

      const comboNamePart = combo.map((c) => c.valueName).join(', ');
      const variantName = `${baseName} (${comboNamePart})`;

      const skuSuffix = combo
        .map((c) => c.valueName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
        .filter(Boolean)
        .join('-');
      const targetSku = `${baseSku}-${skuSuffix}`.substring(0, 100);

      const baseBarcode = currentProduct?.barcode ? currentProduct.barcode.trim() : null;
      const targetBarcode = baseBarcode
        ? `${baseBarcode}-${skuSuffix}`.substring(0, 100)
        : targetSku;

      const matched = existingVariants.find((v) => {
        const vComboIds = v.combinations.map((c) => c.attributeValueId).sort();
        return vComboIds.join('::') === comboKey;
      });

      if (matched) {
        matchedVariantIds.add(matched.id);
        const updateData: any = {
          priceExtraTotal,
          finalPrice,
          variantName,
          isActive: true,
        };
        // If matched variant doesn't have a barcode, auto-populate combined barcode
        if (!matched.barcode) {
          const barcodeExists = await this.prisma.productVariant.findUnique({
            where: {
              organizationId_barcode: {
                organizationId,
                barcode: targetBarcode,
              },
            },
          });
          if (!barcodeExists) {
            updateData.barcode = targetBarcode;
          }
        }
        await this.prisma.productVariant.update({
          where: { id: matched.id },
          data: updateData,
        });
      } else {
        let uniqueSku = targetSku;
        let suffixCount = 1;
        while (true) {
          const skuExists = await this.prisma.productVariant.findUnique({
            where: {
              organizationId_sku: {
                organizationId,
                sku: uniqueSku,
              },
            },
          });
          if (!skuExists) break;
          uniqueSku = `${targetSku.substring(0, 95)}-${suffixCount++}`;
        }

        let uniqueBarcode = targetBarcode;
        let bSuffix = 1;
        while (true) {
          const barcodeExists = await this.prisma.productVariant.findUnique({
            where: {
              organizationId_barcode: {
                organizationId,
                barcode: uniqueBarcode,
              },
            },
          });
          if (!barcodeExists) break;
          uniqueBarcode = `${targetBarcode.substring(0, 95)}-${bSuffix++}`;
        }

        const newVariant = await this.prisma.productVariant.create({
          data: {
            organizationId,
            productId,
            sku: uniqueSku,
            barcode: uniqueBarcode,
            variantName,
            priceExtraTotal,
            finalPrice,
            costPrice: 0,
            isActive: true,
            combinations: {
              create: combo.map((c) => ({
                attributeValueId: c.attributeValueId,
              })),
            },
          },
        });
        matchedVariantIds.add(newVariant.id);
      }
    }

    for (const v of existingVariants) {
      if (!matchedVariantIds.has(v.id)) {
        await this.prisma.productVariant.update({
          where: { id: v.id },
          data: { isActive: false },
        });
      }
    }
  }

  async listVariants(actorUserId: string, query: ProductVariantQueryDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.max(1, Math.min(100, Number(query.limit || 20)));
    const skip = (page - 1) * limit;

    const where: any = {
      organizationId: actor.organizationId,
    };

    if (query.productId) {
      where.productId = query.productId;
    }
    if (query.isActive !== undefined && query.isActive !== null && (query.isActive as any) !== '') {
      where.isActive = String(query.isActive) === 'true' || query.isActive === true || (query.isActive as any) === 1;
    }
    if (query.search) {
      where.OR = [
        { sku: { contains: query.search } },
        { barcode: { contains: query.search } },
        { variantName: { contains: query.search } },
        { product: { name: { contains: query.search } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.productVariant.findMany({
        where,
        include: {
          product: {
            include: { baseUom: true, category: true, brand: true },
          },
          combinations: {
            include: {
              attributeValue: {
                include: { attribute: true },
              },
            },
          },
          stockBalances: query.outletId
            ? { where: { warehouse: { outletId: query.outletId } } }
            : true,
          outletPrices: {
            include: { outlet: true },
          },
        },
        orderBy: [{ product: { name: 'asc' } }, { sku: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.productVariant.count({ where }),
    ]);

    const formatted = items.map((variant) => {
      const targetOutletPrice = query.outletId
        ? variant.outletPrices?.find((op) => op.outletId === query.outletId)
        : null;

      const availableStock = variant.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;
      const quantityOnHand = variant.stockBalances?.reduce(
        (sum, sb) => sum + (sb.qtyOnHand ?? 0),
        0,
      ) ?? 0;

      return {
        ...variant,
        name: variant.variantName,
        priceExtra: variant.priceExtraTotal,
        finalPrice: targetOutletPrice?.sellingPrice ?? variant.finalPrice,
        costPrice: targetOutletPrice?.purchasePrice ?? targetOutletPrice?.valuationCost ?? variant.costPrice,
        stockOnHand: quantityOnHand,
        stockAvailable: availableStock,
        availableStock,
        quantityOnHand,
      };
    });

    return {
      items: formatted,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getVariantById(actorUserId: string, id: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const variant = await this.prisma.productVariant.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        product: {
          include: { baseUom: true, category: true, brand: true },
        },
        combinations: {
          include: {
            attributeValue: {
              include: { attribute: true },
            },
          },
        },
        stockBalances: true,
        outletPrices: {
          include: { outlet: true },
        },
      },
    });
    if (!variant) throw new NotFoundException(`Product variant with ID ${id} not found`);

    const availableStock = variant.stockBalances?.reduce(
      (sum, sb) => sum + (sb.qtyAvailable ?? sb.qtyOnHand ?? 0),
      0,
    ) ?? 0;
    const quantityOnHand = variant.stockBalances?.reduce(
      (sum, sb) => sum + (sb.qtyOnHand ?? 0),
      0,
    ) ?? 0;

    return {
      ...variant,
      availableStock,
      quantityOnHand,
    };
  }

  async updateVariant(actorUserId: string, id: string, dto: UpdateProductVariantDto) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const existing = await this.prisma.productVariant.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: { product: true },
    });
    if (!existing) throw new NotFoundException(`Product variant with ID ${id} not found`);

    if (dto.sku && dto.sku !== existing.sku) {
      const skuTaken = await this.prisma.productVariant.findUnique({
        where: {
          organizationId_sku: {
            organizationId: actor.organizationId,
            sku: dto.sku,
          },
        },
      });
      if (skuTaken) throw new ConflictException(`SKU ${dto.sku} is already taken by another variant`);
    }

    let targetBarcode = dto.barcode !== undefined ? (dto.barcode ? dto.barcode.trim() : null) : undefined;
    if (dto.barcode !== undefined && !dto.barcode?.trim()) {
      const pBarcode = existing.product?.barcode ? existing.product.barcode.trim() : null;
      const skuParts = (dto.sku || existing.sku).split('-');
      const suffix = skuParts.slice(1).join('-');
      const candidate = pBarcode && suffix ? `${pBarcode}-${suffix}` : (dto.sku || existing.sku);
      const bTaken = await this.prisma.productVariant.findFirst({
        where: { organizationId: actor.organizationId, barcode: candidate, id: { not: id } },
      });
      targetBarcode = bTaken ? (dto.sku || existing.sku) : candidate;
    }

    if (targetBarcode && targetBarcode !== existing.barcode) {
      const barcodeTaken = await this.prisma.productVariant.findUnique({
        where: {
          organizationId_barcode: {
            organizationId: actor.organizationId,
            barcode: targetBarcode,
          },
        },
      });
      if (barcodeTaken) throw new ConflictException(`Barcode ${targetBarcode} is already taken by another variant`);
    }

    const updated = await this.prisma.productVariant.update({
      where: { id },
      data: {
        sku: dto.sku ?? undefined,
        barcode: targetBarcode !== undefined ? targetBarcode : undefined,
        variantName: dto.variantName ?? undefined,
        imageUrl: dto.imageUrl !== undefined ? (dto.imageUrl ? dto.imageUrl : null) : undefined,
        costPrice: dto.costPrice !== undefined ? Number(dto.costPrice) : undefined,
        weight: dto.weight !== undefined ? Number(dto.weight) : undefined,
        isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : undefined,
      },
      include: {
        product: {
          include: { baseUom: true, category: true, brand: true },
        },
        combinations: {
          include: {
            attributeValue: {
              include: { attribute: true },
            },
          },
        },
      },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.variant.update',
      entityType: 'ProductVariant',
      entityId: id,
      metadata: { fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  // ----------------------------------------------------
  // VARIANT OUTLET-SPECIFIC PRICES & VALUATION HPP
  // ----------------------------------------------------

  async getVariantOutletPrices(actorUserId: string, variantId: string) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, organizationId: actor.organizationId },
      include: { product: true },
    });
    if (!variant) throw new NotFoundException(`Product variant with ID ${variantId} not found`);

    const allOutlets = await this.prisma.outlet.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { name: 'asc' },
    });

    const prices = await this.prisma.productVariantOutletPrice.findMany({
      where: { variantId },
      include: { outlet: true },
    });

    const priceMap = new Map(prices.map((p) => [p.outletId, p]));

    // Ensure all outlets are represented
    const result = await Promise.all(
      allOutlets.map(async (outlet) => {
        const existing = priceMap.get(outlet.id);
        if (existing) return existing;
        // Auto-seed missing variant outlet price
        return this.prisma.productVariantOutletPrice.upsert({
          where: { variantId_outletId: { variantId, outletId: outlet.id } },
          create: {
            variantId,
            outletId: outlet.id,
            sellingPrice: variant.finalPrice != null ? Number(variant.finalPrice) : (variant.product.baseSellingPrice ?? 0),
            purchasePrice: variant.costPrice != null ? Number(variant.costPrice) : (variant.product.basePurchasePrice ?? 0),
            valuationCost: variant.costPrice != null ? Number(variant.costPrice) : (variant.product.basePurchasePrice ?? 0),
            isActive: true,
          },
          update: {},
          include: { outlet: true },
        });
      }),
    );

    return result;
  }

  async upsertVariantOutletPrice(
    actorUserId: string,
    variantId: string,
    outletId: string,
    dto: UpsertVariantOutletPriceDto,
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, organizationId: actor.organizationId },
      include: { product: true },
    });
    if (!variant) throw new NotFoundException(`Product variant with ID ${variantId} not found`);

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId: actor.organizationId },
    });
    if (!outlet) throw new NotFoundException(`Outlet with ID ${outletId} not found`);

    const updated = await this.prisma.productVariantOutletPrice.upsert({
      where: {
        variantId_outletId: {
          variantId,
          outletId,
        },
      },
      update: {
        purchasePrice: dto.purchasePrice !== undefined ? (dto.purchasePrice !== null ? Number(dto.purchasePrice) : null) : undefined,
        sellingPrice: dto.sellingPrice !== undefined ? (dto.sellingPrice !== null ? Number(dto.sellingPrice) : null) : undefined,
        valuationCost: dto.valuationCost !== undefined ? (dto.valuationCost !== null ? Number(dto.valuationCost) : null) : undefined,
        taxRate: dto.taxRate !== undefined ? (dto.taxRate !== null ? Number(dto.taxRate) : null) : undefined,
        minStock: dto.minStock !== undefined ? (dto.minStock !== null ? Number(dto.minStock) : null) : undefined,
        maxStock: dto.maxStock !== undefined ? (dto.maxStock !== null ? Number(dto.maxStock) : null) : undefined,
        isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : undefined,
      },
      create: {
        variantId,
        outletId,
        purchasePrice: dto.purchasePrice !== undefined && dto.purchasePrice !== null ? Number(dto.purchasePrice) : (variant.costPrice ?? variant.product.basePurchasePrice ?? 0),
        sellingPrice: dto.sellingPrice !== undefined && dto.sellingPrice !== null ? Number(dto.sellingPrice) : (variant.finalPrice ?? variant.product.baseSellingPrice ?? 0),
        valuationCost: dto.valuationCost !== undefined && dto.valuationCost !== null ? Number(dto.valuationCost) : (variant.costPrice ?? variant.product.basePurchasePrice ?? 0),
        taxRate: dto.taxRate !== undefined && dto.taxRate !== null ? Number(dto.taxRate) : null,
        minStock: dto.minStock !== undefined && dto.minStock !== null ? Number(dto.minStock) : null,
        maxStock: dto.maxStock !== undefined && dto.maxStock !== null ? Number(dto.maxStock) : null,
        isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
      },
      include: { outlet: true },
    });

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.variant.outlet_price_update',
      entityType: 'ProductVariantOutletPrice',
      entityId: updated.id,
      metadata: { variantId, outletId, outletCode: outlet.code, fieldsUpdated: Object.keys(dto) },
    });

    return updated;
  }

  async adjustVariantValuation(
    actorUserId: string,
    variantId: string,
    outletId: string,
    dto: AdjustVariantValuationCostDto,
  ) {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: actorUserId } });

    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, organizationId: actor.organizationId },
      include: { product: true },
    });
    if (!variant) throw new NotFoundException(`Product variant with ID ${variantId} not found`);

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: outletId, organizationId: actor.organizationId },
    });
    if (!outlet) throw new NotFoundException(`Outlet with ID ${outletId} not found`);

    const updatedPrice = await this.prisma.productVariantOutletPrice.upsert({
      where: {
        variantId_outletId: {
          variantId,
          outletId,
        },
      },
      create: {
        variantId,
        outletId,
        sellingPrice: variant.finalPrice != null ? Number(variant.finalPrice) : (variant.product.baseSellingPrice ?? 0),
        purchasePrice: variant.costPrice != null ? Number(variant.costPrice) : (variant.product.basePurchasePrice ?? 0),
        valuationCost: Number(dto.valuationCost),
        isActive: true,
      },
      update: {
        valuationCost: Number(dto.valuationCost),
      },
      include: { outlet: true },
    });

    // Find warehouse for this outlet to record stock movement
    const warehouse = (await this.prisma.warehouse.findFirst({
      where: { outletId, organizationId: actor.organizationId },
    })) || (await this.prisma.warehouse.findFirst({
      where: { organizationId: actor.organizationId },
    }));

    if (warehouse) {
      // Find current stock balance to calculate total valuation
      const stockBalance = await this.prisma.stockBalance.findFirst({
        where: { variantId, warehouseId: warehouse.id },
      });
      const qty = stockBalance ? stockBalance.qtyOnHand : 0;
      const totalValuation = qty * Number(dto.valuationCost);

      await this.prisma.stockMovement.create({
        data: {
          organizationId: actor.organizationId,
          warehouseId: warehouse.id,
          productId: variant.productId,
          variantId: variant.id,
          movementType: 'ADJUSTMENT_IN',
          quantity: 0,
          unitCost: Number(dto.valuationCost),
          totalCost: totalValuation,
          referenceType: 'VALUATION_ADJUSTMENT',
          referenceId: `VAL-VAR-${outlet.code || 'OUTLET'}-${Date.now().toString().slice(-6)}`,
          notes: dto.reason || `Penyesuaian nilai valuasi varian ${variant.variantName} menjadi ${dto.valuationCost} untuk outlet ${outlet.name}`,
          actorUserId,
        },
      });
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorUserId,
      action: 'catalog.variant.adjust_valuation',
      entityType: 'ProductVariantOutletPrice',
      entityId: updatedPrice.id,
      metadata: {
        variantId,
        variantSku: variant.sku,
        outletId,
        outletCode: outlet.code,
        newValuationCost: dto.valuationCost,
        reason: dto.reason,
      },
    });

    return {
      message: `Nilai valuasi HPP varian berhasil disesuaikan menjadi Rp ${Number(dto.valuationCost).toLocaleString('id-ID')}`,
      price: updatedPrice,
    };
  }
}

