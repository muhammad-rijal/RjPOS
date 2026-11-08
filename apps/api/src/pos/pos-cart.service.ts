import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { PricingService } from '../catalog/pricing.service';
import { PromotionsService } from '../promotions/promotions.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { RestaurantService } from '../restaurant/restaurant.service';
import {
  AddCartItemDto,
  AssignCartCustomerDto,
  AssignCartSalesChannelDto,
  HoldCartDto,
  OpenTableCartDto,
  UpdateCartLineDto,
  UpdateCartRestaurantContextDto,
} from './pos.dto';
import { getStartAndEndOfDayInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';

@Injectable()
export class PosCartService {
  public static cartManualDiscountStore = new Map<string, { discountAmount: number; reason?: string }>();
  public static cartExcludedPromotionsStore = new Map<string, Set<string>>();
  public static cartForcedPromotionsStore = new Map<string, Set<string>>();

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
    @Inject(PricingService) private readonly pricingService: PricingService,
    @Inject(PromotionsService) private readonly promotionsService: PromotionsService,
    @Inject(LoyaltyService) private readonly loyaltyService: LoyaltyService,
    @Inject(RestaurantService) private readonly restaurantService: RestaurantService,
  ) {}

  // -------------------------------------------------------------------------
  // CART INITIALIZATION & QUERY (M3-003, M3-004)
  // -------------------------------------------------------------------------

  async getOrCreateActiveCart(
    organizationId: string,
    cashierUserId: string,
    posSessionId: string,
    customerId?: string,
    salesChannelId?: string,
  ) {
    // 1. Verify POS session is open
    const session = await this.db.posSession.findFirst({
      where: { id: posSessionId, organizationId, status: 'OPEN' },
      include: { outlet: true },
    });
    if (!session) {
      throw new BadRequestException('Active POS session not found or already closed');
    }

    // 1b. Enforce session ownership for Retail; in Restaurant mode allow Waiters at the same outlet to use the open POS session
    const isRestaurantOutlet = session.outlet?.outletType === 'RESTAURANT';
    if (session.cashierUserId !== cashierUserId && !isRestaurantOutlet) {
      throw new BadRequestException('Sesi kasir aktif ini milik pengguna lain dan tidak dapat diakses atau digunakan oleh Anda.');
    }

    // 2. Look for existing ACTIVE cart for this session & user (or session if shared in restaurant)
    const activeCarts = await this.db.posCart.findMany({
      where: {
        organizationId,
        posSessionId,
        ...(session.cashierUserId === cashierUserId ? { cashierUserId } : {}),
        status: 'ACTIVE',
      },
      include: {
        lines: {
          include: {
            product: { include: { baseUom: true } },
            variant: true,
            uom: true,
            lot: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        customer: true,
        salesChannel: true,
        outlet: true,
        table: { include: { section: true } },
        waiter: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    if (activeCarts.length > 0) {
      const existingCart = activeCarts[0];
      // Clean up duplicate older active carts if any
      if (activeCarts.length > 1) {
        for (let i = 1; i < activeCarts.length; i++) {
          const duplicate = activeCarts[i];
          if (!duplicate) continue;
          if (duplicate.lines.length === 0 && !duplicate.tableId) {
            await this.db.posCart.delete({ where: { id: duplicate.id } }).catch(() => {});
          } else {
            await this.db.posCart.update({ where: { id: duplicate.id }, data: { status: 'HOLD' } }).catch(() => {});
          }
        }
      }
      return this.formatCartResponse(existingCart!);
    }

    // 3. Create new cart
    const outlet = await this.db.outlet.findFirst({
      where: { id: session.outletId, organizationId },
      select: { timezone: true },
    });
    const { startOfDay, dateStr } = getStartAndEndOfDayInTimezone(new Date(), outlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
    const cartCount = await this.db.posCart.count({
      where: {
        organizationId,
        createdAt: { gte: startOfDay },
      },
    });
    const cartNumber = `CART-${dateStr}-${(cartCount + 1).toString().padStart(4, '0')}`;

    const newCart = await this.db.posCart.create({
      data: {
        organizationId,
        outletId: session.outletId,
        warehouseId: session.warehouseId,
        registerId: session.registerId,
        cashierUserId: session.cashierUserId,
        waiterUserId: isRestaurantOutlet ? cashierUserId : null,
        posSessionId,
        cartNumber,
        status: 'ACTIVE',
        customerId: customerId ?? null,
        salesChannelId: salesChannelId ?? null,
      },
      include: {
        lines: {
          include: {
            product: { include: { baseUom: true } },
            variant: true,
            uom: true,
            lot: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        customer: true,
        salesChannel: true,
        outlet: true,
        table: { include: { section: true } },
        waiter: { select: { id: true, displayName: true, email: true } },
      },
    });

    return this.formatCartResponse(newCart);
  }

  async getCartById(organizationId: string, cartId: string) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId },
      include: {
        lines: {
          include: {
            product: { include: { baseUom: true } },
            variant: true,
            uom: true,
            lot: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        customer: true,
        salesChannel: true,
        posSession: true,
        outlet: true,
        table: { include: { section: true } },
        waiter: { select: { id: true, displayName: true, email: true } },
      },
    });

    if (!cart) {
      throw new NotFoundException(`Cart ${cartId} not found`);
    }

    return this.formatCartResponse(cart);
  }

  // -------------------------------------------------------------------------
  // ADD ITEM & MULTI-CASHIER STOCK RESERVATION (BR-008, M3-003)
  // -------------------------------------------------------------------------

  async addItemToCart(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    dto: AddCartItemDto,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new BadRequestException('Active cart not found');
    }

    // 1. Resolve product and variant by ID, barcode, or SKU
    let product: any = null;
    let resolvedVariant: any = null;

    if (dto.productId) {
      product = await this.db.product.findFirst({
        where: { id: dto.productId, organizationId, isArchived: false },
        include: {
          baseUom: true,
          bomParent: { include: { items: { include: { product: { include: { stockBalances: true } } } } } },
        },
      });
      if (dto.variantId) {
        resolvedVariant = await this.db.productVariant.findFirst({
          where: { id: dto.variantId, productId: dto.productId, organizationId, isActive: true },
        });
      }
    } else if (dto.barcode) {
      product = await this.db.product.findFirst({
        where: { barcode: dto.barcode, organizationId, isArchived: false },
        include: {
          baseUom: true,
          bomParent: { include: { items: { include: { product: { include: { stockBalances: true } } } } } },
        },
      });
      if (!product) {
        resolvedVariant = await this.db.productVariant.findFirst({
          where: { barcode: dto.barcode, organizationId, isActive: true },
          include: { product: { include: { baseUom: true, bomParent: { include: { items: { include: { product: { include: { stockBalances: true } } } } } } } } },
        });
        if (resolvedVariant) {
          product = resolvedVariant.product;
        }
      }
    } else if (dto.sku) {
      product = await this.db.product.findFirst({
        where: { sku: dto.sku, organizationId, isArchived: false },
        include: {
          baseUom: true,
          bomParent: { include: { items: { include: { product: { include: { stockBalances: true } } } } } },
        },
      });
      if (!product) {
        resolvedVariant = await this.db.productVariant.findFirst({
          where: { sku: dto.sku, organizationId, isActive: true },
          include: { product: { include: { baseUom: true, bomParent: { include: { items: { include: { product: { include: { stockBalances: true } } } } } } } } },
        });
        if (resolvedVariant) {
          product = resolvedVariant.product;
        }
      }
    } else {
      throw new BadRequestException('ProductId, barcode, or SKU is required to add an item');
    }

    if (!product) {
      throw new NotFoundException('Product not found or inactive');
    }

    const resolvedVariantId = resolvedVariant ? resolvedVariant.id : (dto.variantId ?? null);

    // Check if product is marked Sold Out (86) at this outlet
    const outletPriceOverride = await this.db.productOutletPrice.findFirst({
      where: {
        outletId: cart.outletId,
        productId: product.id,
      },
    });
    if (outletPriceOverride?.isSoldOut) {
      throw new BadRequestException(
        `Menu "${product.name}" sedang HABIS (86 / Sold Out) di cabang ini dan tidak dapat dipesan.`,
      );
    }

    let variantOutletPrice = null;
    if (resolvedVariantId) {
      variantOutletPrice = await this.db.productVariantOutletPrice.findFirst({
        where: {
          outletId: cart.outletId,
          variantId: resolvedVariantId,
        },
      });
    }

    if (dto.parentLineId) {
      const parentLine = await this.db.posCartLine.findFirst({
        where: { id: dto.parentLineId, cartId: cart.id },
      });
      if (!parentLine) {
        throw new BadRequestException('Baris menu utama (Parent Line) untuk Add-on tidak ditemukan di keranjang ini.');
      }
    }

    // Determine next batchRound if cart already has items sent to kitchen
    const sentLinesAgg = await this.db.posCartLine.aggregate({
      where: { cartId: cart.id, kitchenStatus: { not: 'UNSENT' } },
      _max: { batchRound: true },
    });
    const nextBatchRound = (sentLinesAgg._max.batchRound || 0) + 1;
    const isCartTakeAway = cart.diningType === 'TAKE_AWAY' || cart.diningType === 'DELIVERY';
    const isLineTakeAway = Boolean(dto.isTakeAway || isCartTakeAway);
    const unitPackagingFee = isLineTakeAway ? Number(product.takeawayPackagingFee || 0) : 0;
    const resolvedKitchenNotes = dto.isTakeAway
      ? (dto.kitchenNotes && !dto.kitchenNotes.includes('[BUNGKUS') ? `[BUNGKUS / TAKE-AWAY] ${dto.kitchenNotes}` : (dto.kitchenNotes || '[BUNGKUS / TAKE-AWAY]'))
      : (dto.kitchenNotes ?? null);

    if (product.hasVariants && !resolvedVariantId) {
      const activeVariantsCount = await this.db.productVariant.count({
        where: { productId: product.id, organizationId, isActive: true },
      });
      if (activeVariantsCount > 0) {
        throw new BadRequestException(
          `Produk "${product.name}" memiliki varian. Pemilihan varian wajib dilakukan sebelum dimasukkan ke keranjang kasir.`,
        );
      }
    }

    const variantExtraPrice = resolvedVariant ? Number(resolvedVariant.priceExtraTotal || 0) : 0;

    const uomId = dto.uomId ?? product.baseUomId;
    const quantity = Math.max(0.0001, dto.quantity);

    let conversionRatio = 1;
    let qtyInBase = quantity;
    if (uomId && uomId !== product.baseUomId) {
      const conv = await this.db.productUomConversion.findFirst({
        where: { productId: product.id, fromUomId: uomId },
      });
      if (!conv || Number(conv.conversionRatio) <= 0) {
        throw new BadRequestException(
          `Satuan yang dipilih tidak valid atau belum memiliki konversi untuk produk '${product.name}'. Hanya Satuan Utama dan konversi terdaftar yang diizinkan.`
        );
      }
      conversionRatio = Number(conv.conversionRatio);
      qtyInBase = quantity * conversionRatio;
    }

    // Check if product is lot-tracked or has positive lot balances in this warehouse
    const lotBalances = await this.db.stockBalance.findMany({
      where: {
        organizationId,
        warehouseId: cart.warehouseId,
        productId: product.id,
        lotId: { not: null },
        qtyAvailable: { gt: 0 },
      },
      include: { lot: true },
    });

    const isLotManaged = (product.isLotTracked || lotBalances.length > 0) && (product.type === 'STORABLE' || product.type === 'COMBO');

    const hasActiveKitBom = Boolean(
      (product as any).bomParent && (product as any).bomParent.bomType === 'KIT' && (product as any).bomParent.isActive
    );

    // Validate raw ingredients availability for active KiT BoM
    if (hasActiveKitBom && (product as any).bomParent?.items) {
      const kitBom = (product as any).bomParent;
      const yieldQty = Number(kitBom.yieldQuantity || 1);
      const batchBottlenecks = kitBom.items.map((bi: any) => {
        const rawBalances = bi.product?.stockBalances || [];
        const rawAvail = rawBalances
          .filter((b: any) => b.warehouseId === cart.warehouseId)
          .reduce((s: number, b: any) => s + (b.qtyAvailable ?? b.qtyOnHand ?? 0), 0);
        const reqQty = Number(bi.quantity || 1);
        return reqQty > 0 ? Math.floor(rawAvail / reqQty) : 0;
      });
      const estimatedPortions = Math.max(0, Math.min(...batchBottlenecks)) * yieldQty;
      if (estimatedPortions < quantity) {
        throw new BadRequestException(
          `Bahan baku untuk menu "${product.name}" tidak mencukupi (Tersisa: ${estimatedPortions} porsi, Diminta: ${quantity} porsi).`,
        );
      }
    }

    if (dto.lotId) {
      // 1. Specific lot requested by cashier
      if (!hasActiveKitBom && (product.type === 'STORABLE' || product.type === 'COMBO')) {
        await this.inventoryService.reserveStock(organizationId, cashierUserId, {
          warehouseId: cart.warehouseId,
          productId: product.id,
          variantId: resolvedVariantId ?? undefined,
          lotId: dto.lotId,
          cartId: cart.id,
          qtyReserved: qtyInBase,
        });
      }

      const pricing = await this.pricingService.calculateLineItem(organizationId, {
        productId: product.id,
        warehouseId: cart.warehouseId,
        salesChannelId: cart.salesChannelId ?? undefined,
        uomId,
        quantity,
      });

      const discountAmount = dto.discountAmount ?? 0;
      const baseProductPrice = Number(product.baseSellingPrice || 0) * conversionRatio;
      const unitPrice = variantOutletPrice?.sellingPrice != null
        ? Math.max(0, Number(variantOutletPrice.sellingPrice) * conversionRatio)
        : outletPriceOverride?.sellingPrice != null
        ? Math.max(0, (Number(outletPriceOverride.sellingPrice) + variantExtraPrice) * conversionRatio)
        : pricing?.unitPriceWithMarkup != null && pricing.unitPriceWithMarkup > 0
        ? Math.max(0, (pricing.unitPriceWithMarkup + variantExtraPrice) * conversionRatio)
        : Math.max(0, baseProductPrice + variantExtraPrice * conversionRatio);
      const lineSubtotal = Math.max(0, unitPrice * quantity - discountAmount);
      const taxAmount = pricing.taxRate > 0 ? lineSubtotal * (pricing.taxRate / 100) : 0;

      const existingLine = await this.db.posCartLine.findFirst({
        where: {
          cartId: cart.id,
          productId: product.id,
          variantId: resolvedVariantId,
          lotId: dto.lotId,
          uomId,
          kitchenStatus: 'UNSENT',
          parentLineId: dto.parentLineId ?? null,
          isTakeAway: dto.isTakeAway ?? false,
        },
      });

      if (existingLine) {
        const updatedQty = existingLine.quantity + quantity;
        const updatedDiscount = existingLine.discountAmount + discountAmount;
        const updatedSubtotal = Math.max(0, unitPrice * updatedQty - updatedDiscount);
        const updatedTax = pricing.taxRate > 0 ? updatedSubtotal * (pricing.taxRate / 100) : 0;

        await this.db.posCartLine.update({
          where: { id: existingLine.id },
          data: {
            quantity: updatedQty,
            unitPrice,
            discountAmount: updatedDiscount,
            taxRate: pricing.taxRate,
            taxAmount: updatedTax,
            subtotal: updatedSubtotal,
            isTakeAway: dto.isTakeAway ?? false,
            packagingFee: unitPackagingFee * updatedQty,
            notes: dto.notes ?? existingLine.notes,
            kitchenNotes: resolvedKitchenNotes ?? existingLine.kitchenNotes,
          },
        });
      } else {
        await this.db.posCartLine.create({
          data: {
            cartId: cart.id,
            productId: product.id,
            variantId: resolvedVariantId,
            lotId: dto.lotId,
            uomId,
            parentLineId: dto.parentLineId ?? null,
            quantity,
            unitPrice,
            discountAmount,
            taxRate: pricing.taxRate,
            taxAmount,
            subtotal: lineSubtotal,
            isTakeAway: dto.isTakeAway ?? false,
            packagingFee: unitPackagingFee * quantity,
            kitchenStatus: 'UNSENT',
            kitchenNotes: resolvedKitchenNotes,
            batchRound: nextBatchRound,
            notes: dto.notes ?? null,
          },
        });
      }
    } else if (isLotManaged) {
      // 2. Automated Multi-Lot Allocation (FEFO / FIFO)
      const allocations = await this.inventoryService.allocateStock(
        organizationId,
        cart.warehouseId,
        product.id,
        qtyInBase,
      );

      const conversionRatio = uomId && uomId !== product.baseUomId ? (qtyInBase / quantity) : 1;

      for (const alloc of allocations) {
        const lineQty = Math.max(0.0001, alloc.qtyAllocated / conversionRatio);

        // Multi-Cashier Stock Reservation per lot
        await this.inventoryService.reserveStock(organizationId, cashierUserId, {
          warehouseId: cart.warehouseId,
          productId: product.id,
          variantId: resolvedVariantId ?? undefined,
          lotId: alloc.lotId ?? undefined,
          cartId: cart.id,
          qtyReserved: alloc.qtyAllocated,
        });

        const pricing = await this.pricingService.calculateLineItem(organizationId, {
          productId: product.id,
          warehouseId: cart.warehouseId,
          salesChannelId: cart.salesChannelId ?? undefined,
          uomId,
          quantity: lineQty,
        });

        const discountAmount = dto.discountAmount ? (dto.discountAmount * (alloc.qtyAllocated / qtyInBase)) : 0;
        const baseProductPrice = Number(product.baseSellingPrice || 0);
        const unitPrice = variantOutletPrice?.sellingPrice != null
          ? Math.max(0, Number(variantOutletPrice.sellingPrice))
          : outletPriceOverride?.sellingPrice != null
          ? Math.max(0, Number(outletPriceOverride.sellingPrice) + variantExtraPrice)
          : pricing?.unitPriceWithMarkup != null && pricing.unitPriceWithMarkup > 0
          ? Math.max(0, pricing.unitPriceWithMarkup + variantExtraPrice)
          : Math.max(0, baseProductPrice + variantExtraPrice);
        const lineSubtotal = Math.max(0, unitPrice * lineQty - discountAmount);
        const taxAmount = pricing.taxRate > 0 ? lineSubtotal * (pricing.taxRate / 100) : 0;

        const existingLine = await this.db.posCartLine.findFirst({
          where: {
            cartId: cart.id,
            productId: product.id,
            variantId: resolvedVariantId,
            lotId: alloc.lotId ?? null,
            uomId,
            kitchenStatus: 'UNSENT',
            parentLineId: dto.parentLineId ?? null,
            isTakeAway: dto.isTakeAway ?? false,
          },
        });

        if (existingLine) {
          const updatedQty = existingLine.quantity + lineQty;
          const updatedDiscount = existingLine.discountAmount + discountAmount;
          const updatedSubtotal = Math.max(0, unitPrice * updatedQty - updatedDiscount);
          const updatedTax = pricing.taxRate > 0 ? updatedSubtotal * (pricing.taxRate / 100) : 0;

          await this.db.posCartLine.update({
            where: { id: existingLine.id },
            data: {
              quantity: updatedQty,
              unitPrice,
              discountAmount: updatedDiscount,
              taxRate: pricing.taxRate,
              taxAmount: updatedTax,
              subtotal: updatedSubtotal,
              isTakeAway: dto.isTakeAway ?? false,
              packagingFee: unitPackagingFee * updatedQty,
              notes: dto.notes ?? existingLine.notes,
              kitchenNotes: resolvedKitchenNotes ?? existingLine.kitchenNotes,
            },
          });
        } else {
          await this.db.posCartLine.create({
            data: {
              cartId: cart.id,
              productId: product.id,
              variantId: resolvedVariantId,
              lotId: alloc.lotId ?? null,
              uomId,
              parentLineId: dto.parentLineId ?? null,
              quantity: lineQty,
              unitPrice,
              discountAmount,
              taxRate: pricing.taxRate,
              taxAmount,
              subtotal: lineSubtotal,
              isTakeAway: dto.isTakeAway ?? false,
              packagingFee: unitPackagingFee * lineQty,
              kitchenStatus: 'UNSENT',
              kitchenNotes: resolvedKitchenNotes,
              batchRound: nextBatchRound,
              notes: dto.notes ?? null,
            },
          });
        }
      }
    } else {
      // 3. Standard Non-Lot Product
      if (!hasActiveKitBom && (product.type === 'STORABLE' || product.type === 'COMBO')) {
        await this.inventoryService.reserveStock(organizationId, cashierUserId, {
          warehouseId: cart.warehouseId,
          productId: product.id,
          variantId: resolvedVariantId ?? undefined,
          cartId: cart.id,
          qtyReserved: qtyInBase,
        });
      }

      const pricing = await this.pricingService.calculateLineItem(organizationId, {
        productId: product.id,
        warehouseId: cart.warehouseId,
        salesChannelId: cart.salesChannelId ?? undefined,
        uomId,
        quantity,
      });

      const discountAmount = dto.discountAmount ?? 0;
      const baseProductPrice = Number(product.baseSellingPrice || 0) * conversionRatio;
      const unitPrice = variantOutletPrice?.sellingPrice != null
        ? Math.max(0, Number(variantOutletPrice.sellingPrice) * conversionRatio)
        : outletPriceOverride?.sellingPrice != null
        ? Math.max(0, (Number(outletPriceOverride.sellingPrice) + variantExtraPrice) * conversionRatio)
        : pricing?.unitPriceWithMarkup != null && pricing.unitPriceWithMarkup > 0
        ? Math.max(0, (pricing.unitPriceWithMarkup + variantExtraPrice) * conversionRatio)
        : Math.max(0, baseProductPrice + variantExtraPrice * conversionRatio);
      const lineSubtotal = Math.max(0, unitPrice * quantity - discountAmount);
      const taxAmount = pricing.taxRate > 0 ? lineSubtotal * (pricing.taxRate / 100) : 0;

      const existingLine = await this.db.posCartLine.findFirst({
        where: {
          cartId: cart.id,
          productId: product.id,
          variantId: resolvedVariantId,
          lotId: null,
          uomId,
          kitchenStatus: 'UNSENT',
          parentLineId: dto.parentLineId ?? null,
          isTakeAway: dto.isTakeAway ?? false,
        },
      });

      if (existingLine) {
        const updatedQty = existingLine.quantity + quantity;
        const updatedDiscount = existingLine.discountAmount + discountAmount;
        const updatedSubtotal = Math.max(0, unitPrice * updatedQty - updatedDiscount);
        const updatedTax = pricing.taxRate > 0 ? updatedSubtotal * (pricing.taxRate / 100) : 0;

        await this.db.posCartLine.update({
          where: { id: existingLine.id },
          data: {
            quantity: updatedQty,
            unitPrice,
            discountAmount: updatedDiscount,
            taxRate: pricing.taxRate,
            taxAmount: updatedTax,
            subtotal: updatedSubtotal,
            isTakeAway: dto.isTakeAway ?? false,
            packagingFee: unitPackagingFee * updatedQty,
            notes: dto.notes ?? existingLine.notes,
            kitchenNotes: resolvedKitchenNotes ?? existingLine.kitchenNotes,
          },
        });
      } else {
        await this.db.posCartLine.create({
          data: {
            cartId: cart.id,
            productId: product.id,
            variantId: resolvedVariantId,
            lotId: null,
            uomId,
            parentLineId: dto.parentLineId ?? null,
            quantity,
            unitPrice,
            discountAmount,
            taxRate: pricing.taxRate,
            taxAmount,
            subtotal: lineSubtotal,
            isTakeAway: dto.isTakeAway ?? false,
            packagingFee: unitPackagingFee * quantity,
            kitchenStatus: 'UNSENT',
            kitchenNotes: resolvedKitchenNotes,
            batchRound: nextBatchRound,
            notes: dto.notes ?? null,
          },
        });
      }
    }

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // UPDATE CART LINE (M3-003)
  // -------------------------------------------------------------------------

  async updateCartLine(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    lineId: string,
    dto: UpdateCartLineDto,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new BadRequestException('Active cart not found');
    }

    const line = await this.db.posCartLine.findFirst({
      where: { id: lineId, cartId },
      include: { product: { include: { bomParent: true } } },
    });
    if (!line) {
      throw new NotFoundException('Cart line item not found');
    }

    // Protect lines already sent to kitchen (M12-014)
    if (line.kitchenStatus && line.kitchenStatus !== 'UNSENT') {
      if (dto.quantity !== undefined && dto.quantity < line.quantity) {
        throw new BadRequestException(
          'Pesanan ini sudah dikirim ke dapur (Terkunci). Pengurangan atau pembatalan item wajib melalui Void Supervisor.',
        );
      }
      if (dto.quantity !== undefined && dto.quantity > line.quantity) {
        // Automatically add the additional delta as a new UNSENT line for the next kitchen round!
        const deltaQty = dto.quantity - line.quantity;
        return this.addItemToCart(organizationId, cashierUserId, cartId, {
          productId: line.productId,
          variantId: line.variantId ?? undefined,
          lotId: line.lotId ?? undefined,
          uomId: line.uomId,
          quantity: deltaQty,
          parentLineId: line.parentLineId ?? undefined,
          kitchenNotes: dto.kitchenNotes ?? line.kitchenNotes ?? undefined,
          notes: dto.notes ?? line.notes ?? undefined,
        });
      }

      // Allow updating isTakeAway, packaging fee, and notes even if already sent to kitchen
      const unitPackagingFee = Number(line.product.takeawayPackagingFee || 0);
      const newIsTakeAway = dto.isTakeAway !== undefined ? dto.isTakeAway : line.isTakeAway;
      const isCartTakeAway = cart.diningType === 'TAKE_AWAY' || cart.diningType === 'DELIVERY';
      const effectiveIsTakeAway = Boolean(newIsTakeAway || isCartTakeAway);
      const linePackagingFee = effectiveIsTakeAway ? unitPackagingFee * line.quantity : 0;

      await this.db.posCartLine.update({
        where: { id: lineId },
        data: {
          notes: dto.notes !== undefined ? dto.notes : line.notes,
          kitchenNotes: dto.kitchenNotes !== undefined ? dto.kitchenNotes : line.kitchenNotes,
          ...(dto.isTakeAway !== undefined ? { isTakeAway: dto.isTakeAway, packagingFee: linePackagingFee } : {}),
        },
      });
      return this.getCartById(organizationId, cartId);
    }

    const newQty = dto.quantity !== undefined ? Math.max(0.0001, dto.quantity) : line.quantity;
    const newDiscount = dto.discountAmount !== undefined ? Math.max(0, dto.discountAmount) : line.discountAmount;
    const newUomId = dto.uomId ?? line.uomId;

    // Resolve conversion ratios for old and new quantities
    let oldQtyBase = line.quantity;
    if (line.uomId && line.uomId !== line.product.baseUomId) {
      const conv = await this.db.productUomConversion.findFirst({
        where: { productId: line.productId, fromUomId: line.uomId },
      });
      if (conv) oldQtyBase = line.quantity * (Number(conv.conversionRatio) || 1);
    }

    let conversionRatio = 1;
    let newQtyBase = newQty;
    if (newUomId && newUomId !== line.product.baseUomId) {
      const conv = await this.db.productUomConversion.findFirst({
        where: { productId: line.productId, fromUomId: newUomId },
      });
      if (!conv || Number(conv.conversionRatio) <= 0) {
        throw new BadRequestException(
          `Satuan yang dipilih tidak valid atau belum memiliki konversi untuk produk '${line.product.name}'. Hanya Satuan Utama dan konversi terdaftar yang diizinkan.`
        );
      }
      conversionRatio = Number(conv.conversionRatio);
      newQtyBase = newQty * conversionRatio;
    }

    const newLotId = dto.lotId !== undefined ? (dto.lotId || null) : line.lotId;

    const hasActiveKitBom = Boolean(
      (line.product as any).bomParent && (line.product as any).bomParent.bomType === 'KIT' && (line.product as any).bomParent.isActive
    );

    // Adjust reservation if quantity, uom, or lotId changed (always in Base UOM)
    if (
      !hasActiveKitBom &&
      (line.product.type === 'STORABLE' || line.product.type === 'COMBO') &&
      (newQtyBase !== oldQtyBase || newUomId !== line.uomId || newLotId !== line.lotId)
    ) {
      await this.inventoryService.releaseReservation(organizationId, {
        cartId: cart.id,
        productId: line.productId,
      });
      await this.inventoryService.reserveStock(organizationId, cashierUserId, {
        warehouseId: cart.warehouseId,
        productId: line.productId,
        lotId: newLotId ?? undefined,
        cartId: cart.id,
        qtyReserved: newQtyBase,
      });
    }

    // Recalculate price
    const pricing = await this.pricingService.calculateLineItem(organizationId, {
      productId: line.productId,
      warehouseId: cart.warehouseId,
      salesChannelId: cart.salesChannelId ?? undefined,
      uomId: newUomId,
      quantity: newQty,
    });

    const outletPriceOverride = await this.db.productOutletPrice.findFirst({
      where: {
        outletId: cart.outletId,
        productId: line.productId,
      },
    });

    let variantOutletPrice = null;
    if (line.variantId) {
      variantOutletPrice = await this.db.productVariantOutletPrice.findFirst({
        where: {
          outletId: cart.outletId,
          variantId: line.variantId,
        },
      });
    }

    const unitPrice = variantOutletPrice?.sellingPrice != null
      ? Number(variantOutletPrice.sellingPrice) * conversionRatio
      : outletPriceOverride?.sellingPrice != null
      ? Number(outletPriceOverride.sellingPrice) * conversionRatio
      : pricing.unitPriceWithMarkup;
    const subtotal = Math.max(0, unitPrice * newQty - newDiscount);
    const taxAmount = pricing.taxRate > 0 ? subtotal * (pricing.taxRate / 100) : 0;
    const unitPackagingFee = Number(line.product.takeawayPackagingFee || 0);
    const newIsTakeAway = dto.isTakeAway !== undefined ? dto.isTakeAway : line.isTakeAway;
    const isCartTakeAway = cart.diningType === 'TAKE_AWAY' || cart.diningType === 'DELIVERY';
    const effectiveIsTakeAway = Boolean(newIsTakeAway || isCartTakeAway);
    const linePackagingFee = effectiveIsTakeAway ? unitPackagingFee * newQty : 0;

    await this.db.posCartLine.update({
      where: { id: lineId },
      data: {
        quantity: newQty,
        lotId: newLotId,
        uomId: newUomId,
        unitPrice,
        discountAmount: newDiscount,
        taxRate: pricing.taxRate,
        taxAmount,
        subtotal,
        isTakeAway: newIsTakeAway,
        packagingFee: linePackagingFee,
        parentLineId: dto.parentLineId !== undefined ? dto.parentLineId : line.parentLineId,
        kitchenNotes: dto.kitchenNotes !== undefined ? dto.kitchenNotes : line.kitchenNotes,
        notes: dto.notes !== undefined ? dto.notes : line.notes,
      },
    });

    return this.getCartById(organizationId, cartId);
  }

  async splitLineForTakeaway(
    organizationId: string,
    _cashierUserId: string,
    cartId: string,
    lineId: string,
    takeAwayQty: number,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId },
      include: { lines: { include: { product: true } } },
    });
    if (!cart) throw new NotFoundException('Keranjang tidak ditemukan');

    const line = cart.lines.find((l) => l.id === lineId);
    if (!line) throw new NotFoundException('Baris pesanan tidak ditemukan');

    if (line.kitchenStatus && line.kitchenStatus !== 'UNSENT') {
      throw new BadRequestException('Item yang sudah dikirim ke dapur tidak dapat dipecah.');
    }

    if (takeAwayQty <= 0 || takeAwayQty >= line.quantity) {
      throw new BadRequestException(
        `Kuantitas bungkus harus lebih dari 0 dan kurang dari total porsi saat ini (${line.quantity}).`,
      );
    }

    const remainingDineInQty = line.quantity - takeAwayQty;
    const unitPrice = line.unitPrice;
    const unitPackagingFee = Number(line.product?.takeawayPackagingFee || 0);

    // Proportionally split discount if any
    const originalDiscount = line.discountAmount || 0;
    const remainingDiscount = (originalDiscount * remainingDineInQty) / line.quantity;
    const takeAwayDiscount = originalDiscount - remainingDiscount;

    const remainingSubtotal = Math.max(0, unitPrice * remainingDineInQty - remainingDiscount);
    const takeAwaySubtotal = Math.max(0, unitPrice * takeAwayQty - takeAwayDiscount);

    const remainingTax = line.taxRate > 0 ? remainingSubtotal * (line.taxRate / 100) : 0;
    const takeAwayTax = line.taxRate > 0 ? takeAwaySubtotal * (line.taxRate / 100) : 0;

    // 1. Update original line with remaining Dine-In quantity
    await this.db.posCartLine.update({
      where: { id: lineId },
      data: {
        quantity: remainingDineInQty,
        discountAmount: remainingDiscount,
        subtotal: remainingSubtotal,
        taxAmount: remainingTax,
        packagingFee: line.isTakeAway ? unitPackagingFee * remainingDineInQty : 0,
      },
    });

    // 2. Create new separate line for Take-Away
    const takeAwayKitchenNotes = line.kitchenNotes
      ? (line.kitchenNotes.includes('[BUNGKUS') ? line.kitchenNotes : `[BUNGKUS / TAKE-AWAY] ${line.kitchenNotes}`)
      : '[BUNGKUS / TAKE-AWAY]';

    await this.db.posCartLine.create({
      data: {
        cartId: cart.id,
        productId: line.productId,
        variantId: line.variantId,
        lotId: line.lotId,
        uomId: line.uomId,
        parentLineId: line.parentLineId,
        quantity: takeAwayQty,
        unitPrice,
        discountAmount: takeAwayDiscount,
        taxRate: line.taxRate,
        taxAmount: takeAwayTax,
        subtotal: takeAwaySubtotal,
        isTakeAway: true,
        packagingFee: unitPackagingFee * takeAwayQty,
        kitchenStatus: 'UNSENT',
        kitchenNotes: takeAwayKitchenNotes,
        batchRound: line.batchRound ?? 1,
        notes: line.notes,
      },
    });

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // REMOVE LINE & CLEAR CART (RELEASE RESERVATION)
  // -------------------------------------------------------------------------

  async removeCartLine(
    organizationId: string,
    _cashierUserId: string,
    cartId: string,
    lineId: string,
  ) {
    const line = await this.db.posCartLine.findFirst({
      where: { id: lineId, cartId },
    });
    if (!line) {
      throw new NotFoundException('Cart line item not found');
    }

    if (line.kitchenStatus && line.kitchenStatus !== 'UNSENT') {
      throw new BadRequestException(
        'Item ini sudah dikirim ke dapur (Terkunci) dan tidak dapat dihapus langsung. Gunakan Void Supervisor.',
      );
    }

    // Also remove any UNSENT child add-on lines attached to this parent line
    const childLines = await this.db.posCartLine.findMany({
      where: { cartId, parentLineId: lineId, kitchenStatus: 'UNSENT' },
    });
    for (const child of childLines) {
      await this.inventoryService.releaseReservation(organizationId, {
        cartId,
        productId: child.productId,
      });
      await this.db.posCartLine.delete({ where: { id: child.id } });
    }

    // Release reservation
    await this.inventoryService.releaseReservation(organizationId, {
      cartId,
      productId: line.productId,
    });

    await this.db.posCartLine.delete({ where: { id: lineId } });

    return this.getCartById(organizationId, cartId);
  }

  async clearCart(organizationId: string, _cashierUserId: string, cartId: string) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId },
      include: { lines: true, table: true, outlet: true },
    });
    if (!cart) {
      throw new NotFoundException('Keranjang tidak ditemukan');
    }

    const sentLinesCount = await this.db.posCartLine.count({
      where: { cartId, kitchenStatus: { not: 'UNSENT' } },
    });
    if (sentLinesCount > 0) {
      throw new BadRequestException(
        'Keranjang memiliki item yang sudah dikirim ke dapur (Open Bill). Tidak dapat mengosongkan keranjang tanpa proses Void.',
      );
    }

    // Release all reservations for this cart
    await this.inventoryService.releaseReservation(organizationId, { cartId });

    await this.db.posCartLine.deleteMany({ where: { cartId } });

    PosCartService.cartManualDiscountStore.delete(cartId);
    PosCartService.cartExcludedPromotionsStore.delete(cartId);
    PosCartService.cartForcedPromotionsStore.delete(cartId);

    // If a table is attached to this cart, release the table back to AVAILABLE if no unpaid sent orders exist
    if (cart.tableId) {
      const activeOrderOnTable = cart.table?.currentOrderId
        ? await this.db.salesOrder.findFirst({
            where: { id: cart.table.currentOrderId, organizationId },
            include: { lines: true },
          })
        : null;

      if (!activeOrderOnTable || activeOrderOnTable.lines.length === 0 || (activeOrderOnTable.status === 'DRAFT' && cart.lines.length === 0)) {
        if (activeOrderOnTable && activeOrderOnTable.lines.length === 0) {
          await this.db.salesOrder.delete({ where: { id: activeOrderOnTable.id } }).catch(() => {});
        } else if (activeOrderOnTable && activeOrderOnTable.status === 'DRAFT' && cart.lines.length === 0) {
          await this.db.salesOrder.update({
            where: { id: activeOrderOnTable.id },
            data: { status: 'VOIDED', tableOrderStatus: 'CANCELLED', voidReason: 'Keranjang kosong dibersihkan kasir' },
          }).catch(() => {});
        }
        await this.db.restaurantTable.update({
          where: { id: cart.tableId },
          data: {
            status: 'AVAILABLE',
            currentOrderId: null,
            occupiedSince: null,
          },
        }).catch(() => {});
      }

      // Free any other empty carts tied to this table
      const otherTableCarts = await this.db.posCart.findMany({
        where: {
          tableId: cart.tableId,
          organizationId,
          status: { in: ['ACTIVE', 'HOLD'] },
          NOT: { id: cartId },
        },
        include: { lines: true },
      });
      for (const otc of otherTableCarts) {
        if (otc.lines.length === 0) {
          await this.db.posCart.delete({ where: { id: otc.id } }).catch(() => {});
        } else {
          await this.db.posCart.update({ where: { id: otc.id }, data: { tableId: null } }).catch(() => {});
        }
      }
    }

    // Reset tableId, customer, and notes on this cart
    const isRestaurant = (cart as any).outlet?.outletType === 'RESTAURANT';
    await this.db.posCart.update({
      where: { id: cartId },
      data: {
        tableId: null,
        customerName: null,
        customerId: null,
        notes: null,
        voucherCode: null,
        queueNumber: null,
        diningType: isRestaurant ? 'DINE_IN' : null,
        guestCount: isRestaurant ? 1 : null,
      },
    });

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // HOLD & RESTORE CART (M3-003)
  // -------------------------------------------------------------------------

  async holdCart(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    dto?: HoldCartDto,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new BadRequestException('Active cart not found to hold');
    }

    // 1. Mark target cart as HOLD
    await this.db.posCart.update({
      where: { id: cartId },
      data: {
        status: 'HOLD',
        notes: dto?.notes ?? cart.notes,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.hold',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { cartNumber: cart.cartNumber, notes: dto?.notes },
    });

    // 2. Clean up any other lingering ACTIVE carts in this session:
    // If empty without table, delete. If has items, hold them so session is not polluted.
    const session = await this.db.posSession.findFirst({
      where: { id: cart.posSessionId, organizationId },
      include: { outlet: true },
    });
    const isRestaurantOutlet = session?.outlet?.outletType === 'RESTAURANT';

    const otherActiveCarts = await this.db.posCart.findMany({
      where: {
        organizationId,
        posSessionId: cart.posSessionId,
        status: 'ACTIVE',
      },
      include: { lines: true },
    });

    for (const ac of otherActiveCarts) {
      if (ac.lines.length === 0) {
        if (ac.tableId) {
          await this.db.restaurantTable.updateMany({
            where: { id: ac.tableId, currentOrderId: null },
            data: { status: 'AVAILABLE', occupiedSince: null },
          }).catch(() => {});
        }
        await this.db.posCart.delete({ where: { id: ac.id } });
      } else {
        await this.db.posCart.update({
          where: { id: ac.id },
          data: { status: 'HOLD' },
        });
      }
    }

    // 3. Create a fresh clean ACTIVE cart for this session immediately
    const targetOutletId = session ? session.outletId : cart.outletId;
    const outlet = await this.db.outlet.findFirst({
      where: { id: targetOutletId, organizationId },
      select: { timezone: true },
    });
    const { startOfDay, dateStr } = getStartAndEndOfDayInTimezone(new Date(), outlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
    const cartCount = await this.db.posCart.count({
      where: {
        organizationId,
        createdAt: { gte: startOfDay },
      },
    });
    const cartNumber = `CART-${dateStr}-${(cartCount + 1).toString().padStart(4, '0')}`;

    const newCart = await this.db.posCart.create({
      data: {
        organizationId,
        outletId: session ? session.outletId : cart.outletId,
        warehouseId: session ? session.warehouseId : cart.warehouseId,
        registerId: session ? session.registerId : cart.registerId,
        cashierUserId: session ? session.cashierUserId : cashierUserId,
        waiterUserId: isRestaurantOutlet ? cashierUserId : null,
        posSessionId: cart.posSessionId,
        cartNumber,
        status: 'ACTIVE',
      },
      include: {
        lines: {
          include: {
            product: { include: { baseUom: true } },
            variant: true,
            uom: true,
            lot: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        customer: true,
        salesChannel: true,
        outlet: true,
        table: { include: { section: true } },
        waiter: { select: { id: true, displayName: true, email: true } },
      },
    });

    return this.formatCartResponse(newCart);
  }

  async listHeldCarts(organizationId: string, posSessionId: string) {
    const heldCarts = await this.db.posCart.findMany({
      where: {
        organizationId,
        posSessionId,
        status: 'HOLD',
      },
      include: {
        lines: { include: { product: { include: { baseUom: true } }, variant: true, uom: true, lot: true } },
        customer: { include: { memberLevel: true } },
        salesChannel: true,
        outlet: true,
        table: { include: { section: true } },
        waiter: { select: { id: true, displayName: true, email: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return Promise.all(heldCarts.map((c) => this.formatCartResponse(c)));
  }

  async restoreCart(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'HOLD' },
    });
    if (!cart) {
      throw new NotFoundException('Held cart not found');
    }

    // Clean up any other active carts in this session:
    // If empty without table, delete. If has items, hold them.
    const otherActiveCarts = await this.db.posCart.findMany({
      where: {
        organizationId,
        posSessionId: cart.posSessionId,
        status: 'ACTIVE',
        NOT: { id: cartId },
      },
      include: { lines: true },
    });

    for (const ac of otherActiveCarts) {
      if (ac.lines.length === 0) {
        if (ac.tableId) {
          await this.db.restaurantTable.updateMany({
            where: { id: ac.tableId, currentOrderId: null },
            data: { status: 'AVAILABLE', occupiedSince: null },
          }).catch(() => {});
        }
        await this.db.posCart.delete({ where: { id: ac.id } });
      } else {
        await this.db.posCart.update({
          where: { id: ac.id },
          data: { status: 'HOLD' },
        });
      }
    }

    const restored = await this.db.posCart.update({
      where: { id: cartId },
      data: { status: 'ACTIVE' },
      include: {
        lines: { include: { product: { include: { baseUom: true } }, variant: true, uom: true, lot: true } },
        customer: true,
        salesChannel: true,
        outlet: true,
        table: { include: { section: true } },
        waiter: { select: { id: true, displayName: true, email: true } },
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.restore',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { cartNumber: cart.cartNumber },
    });

    return this.formatCartResponse(restored);
  }

  // -------------------------------------------------------------------------
  // CUSTOMER & SALES CHANNEL ASSIGNMENT (M3-004)
  // -------------------------------------------------------------------------

  async assignCustomer(
    organizationId: string,
    _cashierUserId: string,
    cartId: string,
    dto: AssignCartCustomerDto,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    if (dto.customerId) {
      const customer = await this.db.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) {
        throw new NotFoundException('Customer not found');
      }
      if (customer.status === 'BLOCKED') {
        throw new BadRequestException(
          `Pelanggan '${customer.name}' sedang DIBLOKIR (BLOCKED). Transaksi kasir tidak diizinkan.`,
        );
      }
      if (customer.isArchived) {
        throw new BadRequestException(
          `Pelanggan '${customer.name}' telah DIARSIPKAN (Archived). Transaksi kasir tidak diizinkan.`,
        );
      }
    }

    await this.db.posCart.update({
      where: { id: cartId },
      data: {
        customerId: dto.customerId ?? null,
        ...(dto.customerName !== undefined ? { customerName: dto.customerName ? dto.customerName.trim() : null } : {}),
      },
    });

    return this.getCartById(organizationId, cartId);
  }

  async assignSalesChannel(
    organizationId: string,
    _cashierUserId: string,
    cartId: string,
    dto: AssignCartSalesChannelDto,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    await this.db.posCart.update({
      where: { id: cartId },
      data: { salesChannelId: dto.salesChannelId ?? null },
    });

    // Recalculate all cart lines with channel markup
    const lines = await this.db.posCartLine.findMany({ where: { cartId } });
    for (const line of lines) {
      const pricing = await this.pricingService.calculateLineItem(organizationId, {
        productId: line.productId,
        warehouseId: cart.warehouseId,
        salesChannelId: dto.salesChannelId ?? undefined,
        uomId: line.uomId,
        quantity: line.quantity,
      });

      const unitPrice = pricing.unitPriceWithMarkup;
      const subtotal = Math.max(0, unitPrice * line.quantity - line.discountAmount);
      const taxAmount = pricing.taxRate > 0 ? subtotal * (pricing.taxRate / 100) : 0;

      await this.db.posCartLine.update({
        where: { id: line.id },
        data: {
          unitPrice,
          taxRate: pricing.taxRate,
          taxAmount,
          subtotal,
        },
      });
    }

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // VOUCHER & LOYALTY POINT REDEMPTION (M5-001, M5-007)
  // -------------------------------------------------------------------------

  async applyVoucher(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    voucherCode: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
      include: {
        lines: { include: { product: true } },
        customer: { include: { memberLevel: true } },
      },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    // Guard: cart sudah punya voucher aktif — harus dihapus dulu
    const cleanCode = voucherCode.trim().toUpperCase();
    if (cart.voucherCode && cart.voucherCode.trim().toUpperCase() !== cleanCode) {
      throw new BadRequestException(
        `Keranjang sudah memiliki voucher aktif (${cart.voucherCode}). Hapus voucher tersebut dulu sebelum menerapkan voucher baru.`,
      );
    }

    // Verify voucher validity: Check unique serials first, then fallback to shared voucherCode
    const uniqueVoucher = await this.db.promotionVoucherCode.findFirst({
      where: {
        organizationId,
        code: cleanCode,
      },
      include: {
        promotion: true,
      },
    });

    let voucherPromo: any = null;
    if (uniqueVoucher) {
      if (uniqueVoucher.status === 'REDEEMED') {
        const redeemedDateStr = uniqueVoucher.redeemedAt
          ? new Date(uniqueVoucher.redeemedAt).toLocaleString('id-ID')
          : '';
        throw new BadRequestException(
          `Nomor voucher '${cleanCode}' sudah pernah digunakan${redeemedDateStr ? ` pada ${redeemedDateStr}` : ''} dan tidak dapat digunakan lagi.`,
        );
      }
      if (uniqueVoucher.status === 'VOID') {
        throw new BadRequestException(`Nomor voucher '${cleanCode}' sudah dibatalkan (VOID) dan tidak berlaku.`);
      }
      if (uniqueVoucher.promotion.status !== 'ACTIVE') {
        throw new BadRequestException(`Promosi untuk nomor voucher '${cleanCode}' sudah tidak aktif.`);
      }
      voucherPromo = uniqueVoucher.promotion;
    } else {
      voucherPromo = await this.db.promotion.findFirst({
        where: {
          organizationId,
          voucherCode: cleanCode,
          status: 'ACTIVE',
        },
      });
    }

    if (!voucherPromo) {
      throw new BadRequestException(`Kode voucher '${cleanCode}' tidak valid atau sudah kadaluarsa.`);
    }

    await this.db.posCart.update({
      where: { id: cartId },
      data: { voucherCode: cleanCode },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.apply_voucher',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { voucherCode: cleanCode },
    });

    return this.getCartById(organizationId, cartId);
  }

  async removeVoucher(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    await this.db.posCart.update({
      where: { id: cartId },
      data: { voucherCode: null },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.remove_voucher',
      entityType: 'PosCart',
      entityId: cart.id,
    });

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // ADVANCED PROMOTION EXCLUSION & OVERRIDE MANAGEMENT
  // -------------------------------------------------------------------------

  async getAvailablePromotions(organizationId: string, cartId: string) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId },
      include: {
        lines: { include: { product: { include: { baseUom: true } }, variant: true, uom: true, lot: true } },
        customer: { include: { memberLevel: true } },
        salesChannel: true,
      },
    });
    if (!cart) {
      throw new NotFoundException(`Cart ${cartId} not found`);
    }

    let rawSubtotal = 0;
    let totalItemsCount = 0;
    const candidateLines = (cart.lines ?? []).map((l: any) => {
      rawSubtotal += l.subtotal;
      totalItemsCount += l.quantity;
      return {
        lineId: l.id,
        productId: l.productId,
        productName: l.product?.name,
        categoryId: l.product?.categoryId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        subtotal: l.subtotal,
      };
    });

    const excludedPromotionIds = Array.from(PosCartService.cartExcludedPromotionsStore.get(cart.id) || []);
    const forcedPromotionIds = Array.from(PosCartService.cartForcedPromotionsStore.get(cart.id) || []);

    const promoContext = {
      organizationId: cart.organizationId,
      outletId: cart.outletId,
      salesChannelId: cart.salesChannelId ?? undefined,
      customerId: cart.customerId ?? undefined,
      memberLevelId: cart.customer?.memberLevelId ?? undefined,
      voucherCode: cart.voucherCode ?? undefined,
      subtotal: rawSubtotal,
      totalQuantity: totalItemsCount,
      excludedPromotionIds,
      forcedPromotionIds,
      lines: candidateLines,
    };

    return this.promotionsService.getAvailablePromotionsForCartContext(organizationId, promoContext);
  }

  async excludePromotion(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    promotionId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    let excluded = PosCartService.cartExcludedPromotionsStore.get(cartId);
    if (!excluded) {
      excluded = new Set<string>();
      PosCartService.cartExcludedPromotionsStore.set(cartId, excluded);
    }
    excluded.add(promotionId);

    // Remove from forced if it was forced
    const forced = PosCartService.cartForcedPromotionsStore.get(cartId);
    if (forced) {
      forced.delete(promotionId);
    }

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.exclude_promotion',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { promotionId },
    });

    return this.getCartById(organizationId, cartId);
  }

  async restorePromotion(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    promotionId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    const excluded = PosCartService.cartExcludedPromotionsStore.get(cartId);
    if (excluded) {
      excluded.delete(promotionId);
    }

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.restore_promotion',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { promotionId },
    });

    return this.getCartById(organizationId, cartId);
  }

  async applyPromotionOverride(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    promotionId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    // 1. Un-exclude if it was excluded
    const excluded = PosCartService.cartExcludedPromotionsStore.get(cartId);
    if (excluded) {
      excluded.delete(promotionId);
    }

    // 2. Add to forced promotions
    let forced = PosCartService.cartForcedPromotionsStore.get(cartId);
    if (!forced) {
      forced = new Set<string>();
      PosCartService.cartForcedPromotionsStore.set(cartId, forced);
    }
    forced.add(promotionId);

    // 3. Find if there are conflicting promotions and exclude them to guarantee single promo per line
    const available = await this.getAvailablePromotions(organizationId, cartId);
    const targetPromo = available.find((p: any) => p.id === promotionId);
    if (targetPromo?.overriddenBy?.promotionId) {
      if (!excluded) {
        const newExcluded = new Set<string>();
        PosCartService.cartExcludedPromotionsStore.set(cartId, newExcluded);
        newExcluded.add(targetPromo.overriddenBy.promotionId);
      } else {
        excluded.add(targetPromo.overriddenBy.promotionId);
      }
    }

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.apply_promo_override',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { promotionId },
    });

    return this.getCartById(organizationId, cartId);
  }

  async resetPromotions(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    PosCartService.cartExcludedPromotionsStore.delete(cartId);
    PosCartService.cartForcedPromotionsStore.delete(cartId);

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.reset_promotions',
      entityType: 'PosCart',
      entityId: cart.id,
    });

    return this.getCartById(organizationId, cartId);
  }

  async applyLoyaltyRedemption(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    pointsToRedeem: number,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
      include: { customer: true },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    if (!cart.customerId || !cart.customer) {
      throw new BadRequestException('A customer must be assigned to the cart to redeem loyalty points');
    }

    if (cart.customer.redeemablePoints < pointsToRedeem) {
      throw new BadRequestException(
        `Insufficient points balance. Customer has ${cart.customer.redeemablePoints} points, requested ${pointsToRedeem}`,
      );
    }

    const config = await this.loyaltyService.getConfig(organizationId);
    if (!config.isActive) {
      throw new BadRequestException('Loyalty program is not active');
    }

    if (pointsToRedeem < config.minRedeemPoints) {
      throw new BadRequestException(`Minimum points to redeem is ${config.minRedeemPoints}`);
    }

    const discountAmount = pointsToRedeem * config.redeemRateValue;

    await this.db.posCart.update({
      where: { id: cartId },
      data: {
        loyaltyPointsRedeemed: pointsToRedeem,
        loyaltyDiscountAmount: discountAmount,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.redeem_points',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { pointsToRedeem, discountAmount },
    });

    return this.getCartById(organizationId, cartId);
  }

  async removeLoyaltyRedemption(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    await this.db.posCart.update({
      where: { id: cartId },
      data: {
        loyaltyPointsRedeemed: 0,
        loyaltyDiscountAmount: 0,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.remove_redeem_points',
      entityType: 'PosCart',
      entityId: cart.id,
    });

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // MANUAL CART DISCOUNT (KASIR / MANAGER DISCOUNT)
  // -------------------------------------------------------------------------

  async applyManualDiscount(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
    discountAmount: number,
    reason?: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    PosCartService.cartManualDiscountStore.set(cartId, {
      discountAmount: Math.max(0, discountAmount),
      reason: reason || 'Diskon Manual Kasir',
    });

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.apply_manual_discount',
      entityType: 'PosCart',
      entityId: cart.id,
      metadata: { discountAmount, reason },
    });

    return this.getCartById(organizationId, cartId);
  }

  async removeManualDiscount(
    organizationId: string,
    cashierUserId: string,
    cartId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: 'ACTIVE' },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    PosCartService.cartManualDiscountStore.delete(cartId);

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos_cart.remove_manual_discount',
      entityType: 'PosCart',
      entityId: cart.id,
    });

    return this.getCartById(organizationId, cartId);
  }

  // -------------------------------------------------------------------------
  // FAST PRODUCT SEARCH FOR POS (M3-003)
  // -------------------------------------------------------------------------

  async searchProductsForPos(
    organizationId: string,
    warehouseId: string,
    query?: string,
    categoryId?: string,
  ) {
    const warehouse = await this.db.warehouse.findFirst({
      where: { id: warehouseId, organizationId },
      select: { id: true, outletId: true },
    });
    const outletId = warehouse?.outletId ?? null;

    const where: any = {
      organizationId,
      isArchived: false,
    };

    if (query) {
      where.OR = [
        { name: { contains: query } },
        { sku: { contains: query } },
        { barcode: { contains: query } },
        { code: { contains: query } },
      ];
    }

    if (categoryId) {
      where.categoryId = categoryId;
    }

    const products = await this.db.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, code: true } },
        baseUom: { select: { id: true, name: true, code: true, symbol: true } },
        stockBalances: {
          where: { warehouseId },
          select: {
            qtyOnHand: true,
            qtyReserved: true,
            qtyAvailable: true,
            lotId: true,
          },
        },
        warehouseSettings: {
          where: { warehouseId },
          select: { sellingPrice: true },
        },
        ...(outletId
          ? {
              outletPrices: {
                where: { outletId },
                select: { sellingPrice: true, isSoldOut: true },
              },
            }
          : {}),
        bomParent: {
          include: {
            items: {
              include: {
                product: {
                  include: {
                    stockBalances: {
                      where: { warehouseId },
                      select: { qtyAvailable: true, qtyOnHand: true },
                    },
                  },
                },
              },
            },
          },
        },
        comboItems: {
          include: {
            componentProduct: {
              include: {
                stockBalances: {
                  where: { warehouseId },
                  select: {
                    qtyOnHand: true,
                    qtyReserved: true,
                    qtyAvailable: true,
                  },
                },
              },
            },
          },
        },
      },
      take: 60,
      orderBy: { name: 'asc' },
    });

    return products.map((p: any) => {
      const outletPriceRow = p.outletPrices?.[0];
      const warehousePrice = p.warehouseSettings[0]?.sellingPrice;
      const activeSellingPrice =
        outletPriceRow?.sellingPrice !== undefined && outletPriceRow?.sellingPrice !== null
          ? Number(outletPriceRow.sellingPrice)
          : warehousePrice !== undefined && warehousePrice !== null
          ? Number(warehousePrice)
          : Number(p.baseSellingPrice);

      let totalQtyOnHand = p.stockBalances.reduce((sum: number, b: any) => sum + b.qtyOnHand, 0);
      let totalQtyReserved = p.stockBalances.reduce((sum: number, b: any) => sum + b.qtyReserved, 0);
      let totalQtyAvailable = p.stockBalances.reduce((sum: number, b: any) => sum + b.qtyAvailable, 0);

      if (p.type === 'COMBO' && p.comboItems && p.comboItems.length > 0) {
        const comboBottlenecks = p.comboItems.map((ci: any) => {
          const compBalances = ci.componentProduct?.stockBalances || [];
          const compAvailable = compBalances.reduce((s: number, b: any) => s + b.qtyAvailable, 0);
          const compOnHand = compBalances.reduce((s: number, b: any) => s + b.qtyOnHand, 0);
          const compReserved = compBalances.reduce((s: number, b: any) => s + b.qtyReserved, 0);
          const reqQty = ci.quantity > 0 ? ci.quantity : 1;
          return {
            available: Math.floor(compAvailable / reqQty),
            onHand: Math.floor(compOnHand / reqQty),
            reserved: Math.floor(compReserved / reqQty),
          };
        });
        totalQtyAvailable = comboBottlenecks.length > 0 ? Math.max(0, Math.min(...comboBottlenecks.map((c: any) => c.available))) : 0;
        totalQtyOnHand = comboBottlenecks.length > 0 ? Math.max(0, Math.min(...comboBottlenecks.map((c: any) => c.onHand))) : 0;
        totalQtyReserved = comboBottlenecks.length > 0 ? Math.max(0, Math.min(...comboBottlenecks.map((c: any) => c.reserved))) : 0;
      }

      // If product has an active KIT BoM (masak dadakan), compute estimated portions from raw materials
      const kitBom =
        p.bomParent && p.bomParent.bomType === 'KIT' && p.bomParent.isActive ? p.bomParent : null;
      let hasActiveKitBom = false;
      let estimatedKitPortions: number | null = null;
      if (kitBom && kitBom.items && kitBom.items.length > 0) {
        hasActiveKitBom = true;
        const yieldQty = Number(kitBom.yieldQuantity || 1);
        const batchBottlenecks = kitBom.items.map((bi: any) => {
          const rawBalances = bi.product?.stockBalances || [];
          const rawAvail = rawBalances.reduce((s: number, b: any) => s + (b.qtyAvailable ?? b.qtyOnHand ?? 0), 0);
          const reqQty = Number(bi.quantity || 1);
          return reqQty > 0 ? Math.floor(rawAvail / reqQty) : 0;
        });
        estimatedKitPortions = Math.max(0, Math.min(...batchBottlenecks)) * yieldQty;
      }

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        type: p.type,
        isAddon: Boolean(p.isAddon),
        takeawayPackagingFee: Number(p.takeawayPackagingFee || 0),
        isSoldOut: Boolean(outletPriceRow?.isSoldOut),
        hasActiveKitBom,
        estimatedKitPortions,
        category: p.category,
        baseUom: p.baseUom,
        baseSellingPrice: p.baseSellingPrice,
        activeSellingPrice,
        isWarehousePriceOverride:
          (outletPriceRow?.sellingPrice !== undefined && outletPriceRow?.sellingPrice !== null) ||
          (warehousePrice !== undefined && warehousePrice !== null),
        stock: {
          qtyOnHand: hasActiveKitBom && estimatedKitPortions !== null ? estimatedKitPortions : totalQtyOnHand,
          qtyReserved: totalQtyReserved,
          qtyAvailable: hasActiveKitBom && estimatedKitPortions !== null ? estimatedKitPortions : totalQtyAvailable,
        },
      };
    });
  }

  // -------------------------------------------------------------------------
  // CUSTOMER DISPLAY LIVE STATE (M3-012)
  // -------------------------------------------------------------------------

  async getCustomerDisplayState(organizationId: string, registerId: string) {
    const register = await this.db.register.findFirst({
      where: { id: registerId },
      include: { outlet: true },
    });

    if (!register || register.outlet.organizationId !== organizationId) {
      throw new NotFoundException('Register not found');
    }

    const session = await this.db.posSession.findFirst({
      where: { registerId, organizationId, status: 'OPEN' },
      include: { cashier: { select: { displayName: true } } },
    });

    const storeInfo = {
      storeName: register.outlet.name,
      logoUrl: register.outlet.logoUrl,
      address: register.outlet.address,
      phone: register.outlet.phone,
      email: register.outlet.email,
      socialMedia: register.outlet.socialMedia,
      promoMediaUrl: register.outlet.promoMediaUrl,
      promoMediaType: register.outlet.promoMediaType ?? 'IMAGE',
      promoBannerText: register.outlet.promoBannerText,
      registerName: register.name,
      branding: 'Powered by RjPOS',
      enableCustomerRating: register.outlet.enableCustomerRating ?? true,
      customerRatingTimeoutSeconds: register.outlet.customerRatingTimeoutSeconds ?? 10,
    };

    if (!session) {
      return {
        status: 'IDLE',
        message: 'Welcome! Register is currently closed.',
        storeInfo,
        cart: null,
      };
    }

    const activeCart = await this.db.posCart.findFirst({
      where: { posSessionId: session.id, status: 'ACTIVE' },
      include: {
        lines: { include: { product: { include: { baseUom: true } }, uom: true } },
        customer: { include: { memberLevel: true } },
      },
    });

    // Check recent completed order for ratings
    const recentCompletedOrder = await this.db.salesOrder.findFirst({
      where: {
        posSessionId: session.id,
        createdAt: { gte: new Date(Date.now() - 120000) },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        orderNumber: true,
        totalAmount: true,
        ratingScore: true,
        customer: { select: { name: true } },
      },
    });

    if (!activeCart || activeCart.lines.length === 0) {
      return {
        status: 'WAITING_FOR_ITEMS',
        message: 'Welcome! Next customer please.',
        cashierName: session.cashier.displayName,
        storeInfo,
        cart: null,
        recentCompletedOrder: recentCompletedOrder ? {
          id: recentCompletedOrder.id,
          orderNumber: recentCompletedOrder.orderNumber,
          totalAmount: recentCompletedOrder.totalAmount,
          customerName: recentCompletedOrder.customer?.name ?? null,
          hasRated: !!recentCompletedOrder.ratingScore,
        } : null,
      };
    }

    const formattedCart = await this.formatCartResponse(activeCart);

    return {
      status: 'ACTIVE_TRANSACTION',
      cashierName: session.cashier.displayName,
      storeInfo,
      cart: {
        cartNumber: formattedCart.cartNumber,
        customerName: formattedCart.customer?.name ?? null,
        items: formattedCart.lines.map((l: any) => ({
          name: l.productName,
          quantity: l.quantity,
          uom: l.uomSymbol ?? l.uomName,
          unitPrice: l.unitPrice,
          subtotal: l.subtotal,
          discountAmount: l.totalDiscountAmount ?? ((l.manualDiscount || 0) + (l.promoDiscount || 0)),
          promoName: l.promoName || null,
        })),
        summary: formattedCart.summary,
      },
    };
  }

  // -------------------------------------------------------------------------
  // CUSTOMER SATISFACTION RATING SUBMISSION & REPORTING
  // -------------------------------------------------------------------------

  async submitCustomerRating(orderId: string, dto: { ratingScore: number; ratingFeedback?: string; ratingTags?: string[] | string }) {
    const order = await this.db.salesOrder.findUnique({
      where: { id: orderId },
      include: { outlet: true },
    });

    if (!order) {
      throw new NotFoundException('Transaction not found');
    }

    const score = Math.max(1, Math.min(5, Math.round(Number(dto.ratingScore) || 5)));
    const tagsString = Array.isArray(dto.ratingTags) ? dto.ratingTags.join(', ') : (dto.ratingTags || null);

    const updated = await this.db.salesOrder.update({
      where: { id: orderId },
      data: {
        ratingScore: score,
        ratingFeedback: dto.ratingFeedback ? String(dto.ratingFeedback).trim() : null,
        ratingTags: tagsString,
        ratingCreatedAt: new Date(),
      },
    });

    await this.audit.record({
      organizationId: order.organizationId,
      actorUserId: order.cashierUserId,
      action: 'pos.customer_rating.submit',
      entityType: 'SalesOrder',
      entityId: order.id,
      metadata: {
        orderNumber: order.orderNumber,
        score,
        tags: dto.ratingTags,
      },
    });

    return {
      success: true,
      message: 'Rating submitted successfully',
      ratingScore: score,
      orderNumber: updated.orderNumber,
    };
  }

  async getCustomerRatingsReport(
    organizationId: string,
    params: {
      outletId?: string;
      cashierUserId?: string;
      startDate?: string;
      endDate?: string;
      minScore?: number;
      maxScore?: number;
      ratingScore?: number;
      page?: number;
      limit?: number;
    },
  ) {
    const where: any = {
      organizationId,
      ratingScore: { not: null },
    };

    if (params.outletId && params.outletId !== 'ALL') {
      where.outletId = params.outletId;
    }
    if (params.cashierUserId && params.cashierUserId !== 'ALL') {
      where.cashierUserId = params.cashierUserId;
    }
    if (params.ratingScore) {
      where.ratingScore = Number(params.ratingScore);
    }

    const parseSafeDate = (val?: string, isEnd: boolean = false): Date | undefined => {
      if (!val) return undefined;
      let d = new Date(val);
      if (isNaN(d.getTime())) {
        d = new Date(isEnd ? `${val}T23:59:59.999Z` : `${val}T00:00:00.000Z`);
      }
      return isNaN(d.getTime()) ? undefined : d;
    };

    const startDateObj = parseSafeDate(params.startDate, false);
    const endDateObj = parseSafeDate(params.endDate, true);

    if (startDateObj || endDateObj) {
      where.createdAt = {};
      if (startDateObj) where.createdAt.gte = startDateObj;
      if (endDateObj) where.createdAt.lte = endDateObj;
    }

    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(params.limit) || 20));
    const skip = (page - 1) * limit;

    const [totalOrdersWithRating, totalCompletedOrders, orders, scoreGroups] = await Promise.all([
      this.db.salesOrder.count({ where }),
      this.db.salesOrder.count({
        where: {
          organizationId,
          status: 'COMPLETED',
          ...(params.outletId && params.outletId !== 'ALL' ? { outletId: params.outletId } : {}),
          ...(params.cashierUserId && params.cashierUserId !== 'ALL' ? { cashierUserId: params.cashierUserId } : {}),
          ...(startDateObj || endDateObj
            ? {
                createdAt: {
                  ...(startDateObj ? { gte: startDateObj } : {}),
                  ...(endDateObj ? { lte: endDateObj } : {}),
                },
              }
            : {}),
        },
      }),
      this.db.salesOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { ratingCreatedAt: 'desc' },
        include: {
          outlet: { select: { id: true, name: true, code: true } },
          cashier: { select: { id: true, displayName: true, email: true } },
          customer: { select: { id: true, name: true, phone: true } },
        },
      }),
      this.db.salesOrder.groupBy({
        by: ['ratingScore'],
        where,
        _count: { ratingScore: true },
      }),
    ]);

    const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sumScore = 0;
    scoreGroups.forEach((g) => {
      if (g.ratingScore && g.ratingScore >= 1 && g.ratingScore <= 5) {
        breakdown[g.ratingScore] = g._count.ratingScore;
        sumScore += g.ratingScore * g._count.ratingScore;
      }
    });

    const averageRating = totalOrdersWithRating > 0 ? Number((sumScore / totalOrdersWithRating).toFixed(2)) : 0;
    const responseRate = totalCompletedOrders > 0 ? Number(((totalOrdersWithRating / totalCompletedOrders) * 100).toFixed(1)) : 0;

    const starDistribution = {
      star5: { count: breakdown[5] || 0, percent: totalOrdersWithRating > 0 ? ((breakdown[5] || 0) / totalOrdersWithRating) * 100 : 0 },
      star4: { count: breakdown[4] || 0, percent: totalOrdersWithRating > 0 ? ((breakdown[4] || 0) / totalOrdersWithRating) * 100 : 0 },
      star3: { count: breakdown[3] || 0, percent: totalOrdersWithRating > 0 ? ((breakdown[3] || 0) / totalOrdersWithRating) * 100 : 0 },
      star2: { count: breakdown[2] || 0, percent: totalOrdersWithRating > 0 ? ((breakdown[2] || 0) / totalOrdersWithRating) * 100 : 0 },
      star1: { count: breakdown[1] || 0, percent: totalOrdersWithRating > 0 ? ((breakdown[1] || 0) / totalOrdersWithRating) * 100 : 0 },
    };

    const ratingsList = orders.map((o) => ({
      orderId: o.id,
      id: o.id,
      orderNumber: o.orderNumber,
      orderDate: o.orderDate,
      totalAmount: o.totalAmount,
      grandTotal: o.totalAmount,
      outletName: o.outlet?.name,
      cashierName: o.cashier?.displayName || o.cashier?.email,
      customerName: o.customer?.name,
      outlet: o.outlet,
      cashier: o.cashier,
      customer: o.customer,
      ratingScore: o.ratingScore,
      ratingFeedback: o.ratingFeedback,
      ratingTags: o.ratingTags,
      ratingCreatedAt: o.ratingCreatedAt || o.createdAt,
    }));

    return {
      summary: {
        averageRating,
        totalRatings: totalOrdersWithRating,
        ratedTransactions: totalOrdersWithRating,
        totalTransactions: totalCompletedOrders,
        totalCompletedOrders,
        responseRatePercent: responseRate,
        responseRate,
        breakdown,
        starDistribution,
      },
      ratings: ratingsList,
      data: ratingsList,
      pagination: {
        page,
        limit,
        total: totalOrdersWithRating,
        totalPages: Math.ceil(totalOrdersWithRating / limit) || 1,
      },
    };
  }

  // -------------------------------------------------------------------------
  // HELPER / TOTALS CALCULATION & PROMOTION RESOLUTION
  // -------------------------------------------------------------------------

  async formatCartResponse(cart: any) {
    // Ensure outlet & table are available when needed
    const outlet =
      cart.outlet ??
      (cart.outletId
        ? await this.db.outlet.findUnique({ where: { id: cart.outletId } })
        : null);
    const isRestaurantOutlet = outlet?.outletType === 'RESTAURANT';
    const diningType = isRestaurantOutlet ? (cart.diningType || 'DINE_IN') : null;
    const channelFoldsPackaging =
      (cart.salesChannel as any)?.basePriceMode === 'BASE_PLUS_TAKEAWAY_FEE';
    const isEligiblePackaging =
      isRestaurantOutlet &&
      (diningType === 'TAKE_AWAY' || diningType === 'DELIVERY') &&
      !channelFoldsPackaging;

    let rawSubtotal = 0;
    let manualLineDiscount = 0;
    let baseLinesTax = 0;
    let totalItemsCount = 0;
    let unsentItemsCount = 0;
    let sentItemsCount = 0;
    let maxBatchRound = 1;

    const candidateLines = (cart.lines ?? []).map((l: any) => {
      rawSubtotal += l.subtotal;
      manualLineDiscount += l.discountAmount;
      baseLinesTax += l.taxAmount;
      totalItemsCount += l.quantity;

      const kStatus = l.kitchenStatus ?? 'UNSENT';
      if (kStatus === 'UNSENT') {
        unsentItemsCount += l.quantity;
      } else if (kStatus !== 'VOIDED') {
        sentItemsCount += l.quantity;
      }
      if (l.batchRound && l.batchRound > maxBatchRound) {
        maxBatchRound = l.batchRound;
      }

      const isLineTakeAway = Boolean(l.isTakeAway);
      const linePackagingFee = (isEligiblePackaging || isLineTakeAway) && !channelFoldsPackaging
        ? Number(
            l.packagingFee !== undefined && l.packagingFee !== null && l.packagingFee > 0
              ? l.packagingFee
              : Number(l.product?.takeawayPackagingFee || 0) * l.quantity,
          )
        : 0;

      return {
        id: l.id,
        productId: l.productId,
        variantId: l.variantId ?? null,
        variantName: l.variant?.variantName ?? null,
        variant: l.variant ?? null,
        productName: l.variant?.variantName || l.product?.name,
        productCode: l.product?.code,
        barcode: l.variant?.barcode || l.product?.barcode,
        sku: l.variant?.sku || l.product?.sku,
        lotId: l.lotId,
        lotNumber: l.lot?.lotNumber,
        uomId: l.uomId,
        uomName: l.uom?.name || l.product?.baseUom?.name,
        uomSymbol: l.uom?.symbol || l.product?.baseUom?.symbol || l.product?.baseUom?.code,
        uom: l.uom || (l.product?.baseUom ? { id: l.product.baseUom.id, name: l.product.baseUom.name, code: l.product.baseUom.code } : undefined),
        product: l.product,
        categoryId: l.product?.categoryId,
        isAddon: Boolean(l.product?.isAddon),
        parentLineId: l.parentLineId ?? null,
        isTakeAway: isLineTakeAway,
        packagingFee: linePackagingFee,
        kitchenStatus: kStatus,
        kitchenNotes: l.kitchenNotes ?? null,
        batchRound: l.batchRound ?? 1,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount,
        taxRate: l.taxRate,
        taxAmount: l.taxAmount,
        subtotal: l.subtotal,
        notes: l.notes,
      };
    });

    // 1. Evaluate Promotions (and voucher if voucherCode present)
    const excludedPromotionIds = Array.from(PosCartService.cartExcludedPromotionsStore.get(cart.id) || []);
    const forcedPromotionIds = Array.from(PosCartService.cartForcedPromotionsStore.get(cart.id) || []);

    const isDelivery = cart.diningType === 'DELIVERY' || Boolean(cart.salesChannel?.name?.toLowerCase().includes('delivery') || cart.salesChannel?.code?.toLowerCase().includes('delivery'));
    const promoContext = {
      organizationId: cart.organizationId,
      outletId: cart.outletId,
      salesChannelId: cart.salesChannelId ?? undefined,
      customerId: cart.customerId ?? undefined,
      memberLevelId: cart.customer?.memberLevelId ?? undefined,
      voucherCode: cart.voucherCode ?? undefined,
      diningType: isRestaurantOutlet ? (cart.diningType ?? 'DINE_IN') : undefined,
      isDelivery,
      subtotal: rawSubtotal,
      totalQuantity: totalItemsCount,
      excludedPromotionIds,
      forcedPromotionIds,
      lines: candidateLines.map((l: any) => ({
        lineId: l.id,
        productId: l.productId,
        productName: l.productName,
        categoryId: l.categoryId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        subtotal: l.subtotal,
      })),
    };

    const promoResult = await this.promotionsService.evaluatePromotions(
      cart.organizationId,
      promoContext,
    );

    // Attach line-level promotion breakdown to candidateLines
    const enrichedLines = candidateLines.map((line: any) => {
      const matchingLineDisc = promoResult.lineDiscounts.find(
        (ld) => (ld.lineId && ld.lineId === line.id) || ld.productId === line.productId,
      );
      const promoDisc = matchingLineDisc ? matchingLineDisc.discountAmount : 0;
      const totalLineDisc = (line.discountAmount || 0) + promoDisc;
      const netSubtotal = Math.max(0, line.subtotal - totalLineDisc);
      return {
        ...line,
        manualDiscount: Number((line.discountAmount || 0).toFixed(4)),
        promoDiscount: Number(promoDisc.toFixed(4)),
        promoName: matchingLineDisc?.promotionName || null,
        promoCode: matchingLineDisc?.promotionCode || null,
        discountAmount: Number((line.discountAmount || 0).toFixed(4)),
        totalDiscountAmount: Number(totalLineDisc.toFixed(4)),
        netSubtotal: Number(netSubtotal.toFixed(4)),
      };
    });

    // 2. Evaluate Loyalty Point Redemption
    let loyaltyDiscount = 0;
    if (cart.loyaltyPointsRedeemed > 0) {
      const config = await this.loyaltyService.getConfig(cart.organizationId);
      if (config.isActive) {
        loyaltyDiscount = cart.loyaltyPointsRedeemed * config.redeemRateValue;
      }
    }

    // 3. Evaluate Cart-Level Manual Discount
    const manualDiscountEntry = PosCartService.cartManualDiscountStore.get(cart.id);
    const cartManualDiscount = manualDiscountEntry?.discountAmount || 0;
    const manualDiscountReason = manualDiscountEntry?.reason || null;

    const totalDiscount = manualLineDiscount + promoResult.totalDiscount + loyaltyDiscount + cartManualDiscount;
    const netSubtotal = Math.max(0, rawSubtotal - promoResult.totalDiscount - loyaltyDiscount - cartManualDiscount);

    // 4. Restaurant-Specific Charges (Zero Retail Regression: only active when outletType === 'RESTAURANT')
    let packagingFeeTotal = 0;
    let activeServiceChargeRate = 0;
    let serviceChargeAmount = 0;
    let totalTax = baseLinesTax;

    if (isRestaurantOutlet) {
      // 4a. Takeaway Packaging Fee (active for TAKE_AWAY or DELIVERY or any line marked isTakeAway, unless SalesChannel already folded it into base price)
      if (!channelFoldsPackaging) {
        packagingFeeTotal = candidateLines.reduce(
          (sum: number, l: any) => (l.kitchenStatus === 'VOIDED' ? sum : sum + Number(l.packagingFee || 0)),
          0,
        );
      }

      // 4b. Service Charge (respects enableServiceCharge, serviceChargeRate, and serviceChargeScope)
      if (outlet?.enableServiceCharge && Number(outlet?.serviceChargeRate || 0) > 0) {
        const scope = outlet.serviceChargeScope ?? 'DINE_IN_ONLY';
        const isEligibleDiningType =
          scope === 'DINE_IN_AND_TAKEAWAY'
            ? diningType === 'DINE_IN' || diningType === 'TAKE_AWAY'
            : diningType === 'DINE_IN';
        if (isEligibleDiningType) {
          activeServiceChargeRate = Number(outlet.serviceChargeRate);
          serviceChargeAmount = netSubtotal * (activeServiceChargeRate / 100);
        }
      }

      // 4c. Tax Calculation Base (AFTER_SERVICE_CHARGE vs BEFORE_SERVICE_CHARGE)
      const taxBaseMode = outlet?.taxCalculationBase ?? 'AFTER_SERVICE_CHARGE';
      if (taxBaseMode === 'AFTER_SERVICE_CHARGE' && serviceChargeAmount > 0 && rawSubtotal > 0) {
        // Effective tax rate across lines
        const effectiveTaxRate = (baseLinesTax / rawSubtotal) * 100;
        if (effectiveTaxRate > 0) {
          totalTax = baseLinesTax + serviceChargeAmount * (effectiveTaxRate / 100);
        }
      }
    }

    const grandTotal = netSubtotal + packagingFeeTotal + serviceChargeAmount + totalTax;

    return {
      id: cart.id,
      cartNumber: cart.cartNumber,
      status: cart.status,
      posSessionId: cart.posSessionId,
      warehouseId: cart.warehouseId,
      outletId: cart.outletId,
      outletType: outlet?.outletType ?? 'RETAIL',
      restaurantPaymentTiming: outlet?.restaurantPaymentTiming ?? 'PAY_LATER',
      registerId: cart.registerId,
      cashierUserId: cart.cashierUserId,
      diningType: isRestaurantOutlet ? diningType : null,
      tableId: isRestaurantOutlet ? (cart.tableId ?? null) : null,
      queueNumber: isRestaurantOutlet ? (cart.queueNumber ?? null) : null,
      formattedQueueNumber: isRestaurantOutlet && cart.queueNumber ? `#${String(cart.queueNumber).padStart(3, '0')}` : null,
      table: isRestaurantOutlet && cart.table
        ? {
            id: cart.table.id,
            name: cart.table.name,
            capacity: cart.table.capacity,
            status: cart.table.status,
            sectionName: cart.table.section?.name ?? null,
            occupiedSince: cart.table.occupiedSince ?? null,
          }
        : null,
      guestCount: isRestaurantOutlet ? (cart.guestCount ?? null) : null,
      customerName: cart.customerName ?? null,
      waiterUserId: isRestaurantOutlet ? (cart.waiterUserId ?? null) : null,
      waiter: isRestaurantOutlet ? (cart.waiter ?? null) : null,
      voucherCode: cart.voucherCode ?? null,
      loyaltyPointsRedeemed: cart.loyaltyPointsRedeemed ?? 0,
      customer: cart.customer
        ? {
            id: cart.customer.id,
            name: cart.customer.name,
            phone: cart.customer.phone,
            memberLevel: cart.customer.memberLevel?.name ?? null,
            redeemablePoints: cart.customer.redeemablePoints ?? 0,
          }
        : null,
      salesChannel: cart.salesChannel
        ? {
            id: cart.salesChannel.id,
            name: cart.salesChannel.name,
            code: cart.salesChannel.code,
            basePriceMode: cart.salesChannel.basePriceMode ?? 'STANDARD',
          }
        : null,
      notes: cart.notes,
      lines: enrichedLines,
      subtotal: Number(rawSubtotal.toFixed(4)),
      discountTotal: Number(totalDiscount.toFixed(4)),
      packagingFeeTotal: Number(packagingFeeTotal.toFixed(4)),
      serviceChargeRate: Number(activeServiceChargeRate.toFixed(2)),
      serviceChargeAmount: Number(serviceChargeAmount.toFixed(4)),
      taxCalculationBase: outlet?.taxCalculationBase ?? 'AFTER_SERVICE_CHARGE',
      taxTotal: Number(totalTax.toFixed(4)),
      grandTotal: Number(grandTotal.toFixed(4)),
      manualDiscount: Number(cartManualDiscount.toFixed(4)),
      manualDiscountReason: manualDiscountReason,
      unsentItemsCount,
      sentItemsCount,
      maxBatchRound,
      summary: {
        lineCount: candidateLines.length,
        totalItemsCount,
        unsentItemsCount,
        sentItemsCount,
        subtotalGross: Number(rawSubtotal.toFixed(4)),
        subtotal: Number(rawSubtotal.toFixed(4)),
        lineDiscountTotal: Number((promoResult.totalLineDiscount || 0).toFixed(4)),
        voucherDiscountTotal: Number((promoResult.totalHeaderDiscount || 0).toFixed(4)),
        manualDiscount: Number((manualLineDiscount + cartManualDiscount).toFixed(4)),
        cartManualDiscount: Number(cartManualDiscount.toFixed(4)),
        manualDiscountReason: manualDiscountReason,
        promotionDiscount: Number(promoResult.totalDiscount.toFixed(4)),
        loyaltyDiscount: Number(loyaltyDiscount.toFixed(4)),
        totalDiscount: Number(totalDiscount.toFixed(4)),
        packagingFeeTotal: Number(packagingFeeTotal.toFixed(4)),
        serviceChargeRate: Number(activeServiceChargeRate.toFixed(2)),
        serviceChargeAmount: Number(serviceChargeAmount.toFixed(4)),
        taxCalculationBase: outlet?.taxCalculationBase ?? 'AFTER_SERVICE_CHARGE',
        totalTax: Number(totalTax.toFixed(4)),
        grandTotal: Number(grandTotal.toFixed(4)),
      },
      appliedPromotions: promoResult.appliedPromotions,
      lineDiscounts: promoResult.lineDiscounts,
      headerDiscounts: promoResult.headerDiscounts,
      createdAt: cart.createdAt,
      updatedAt: cart.updatedAt,
    };
  }

  // -------------------------------------------------------------------------
  // RESTAURANT POS OPERATIONS: CONTEXT, TABLE BILLS, SEND TO KITCHEN & GUEST CHECK (M12-012 .. M12-015)
  // -------------------------------------------------------------------------

  /**
   * Generates the next sequential queue number for Take-Away / Delivery orders,
   * automatically resetting back to 1 every calendar day for each outlet.
   */
  async getNextDailyQueueNumber(organizationId: string, outletId: string): Promise<number> {
    const outlet = await this.db.outlet.findFirst({
      where: { id: outletId, organizationId },
      select: { timezone: true },
    });
    const outletTz = outlet?.timezone || DEFAULT_OUTLET_TIMEZONE;
    const { startOfDay, endOfDay } = getStartAndEndOfDayInTimezone(new Date(), outletTz);

    const [highestCart, highestOrder] = await Promise.all([
      this.db.posCart.findFirst({
        where: {
          organizationId,
          outletId,
          queueNumber: { not: null },
          OR: [
            // Any currently open or held cart in this outlet preserves its queue number
            { status: { in: ['ACTIVE', 'HOLD'] } },
            // Any cart created or updated within today's operational day
            { createdAt: { gte: startOfDay, lte: endOfDay } },
            { updatedAt: { gte: startOfDay, lte: endOfDay } },
          ],
        },
        orderBy: { queueNumber: 'desc' },
        select: { queueNumber: true },
      }),
      this.db.salesOrder.findFirst({
        where: {
          organizationId,
          outletId,
          queueNumber: { not: null },
          OR: [
            { status: 'DRAFT' },
            { orderDate: { gte: startOfDay, lte: endOfDay } },
            { createdAt: { gte: startOfDay, lte: endOfDay } },
            { updatedAt: { gte: startOfDay, lte: endOfDay } },
          ],
        },
        orderBy: { queueNumber: 'desc' },
        select: { queueNumber: true },
      }),
    ]);

    const maxQueue = Math.max(
      highestCart?.queueNumber || 0,
      highestOrder?.queueNumber || 0,
    );
    return maxQueue + 1;
  }

  async updateRestaurantContext(
    organizationId: string,
    actorUserId: string,
    cartId: string,
    dto: UpdateCartRestaurantContextDto,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: { in: ['ACTIVE', 'HOLD'] } },
      include: { outlet: true, table: true },
    });
    if (!cart) {
      throw new NotFoundException('Active cart not found');
    }

    const newDiningType = dto.diningType ?? cart.diningType;
    const newTableId =
      newDiningType !== 'DINE_IN'
        ? null
        : dto.tableId !== undefined
        ? dto.tableId || null
        : cart.tableId;

    if (newTableId && newTableId !== cart.tableId) {
      const targetTable = await this.db.restaurantTable.findFirst({
        where: { id: newTableId, organizationId, outletId: cart.outletId, isActive: true },
      });
      if (!targetTable) {
        throw new BadRequestException('Meja restoran tidak ditemukan di cabang ini.');
      }

      if (cart.tableId) {
        const sentLines = await this.db.posCartLine.count({
          where: { cartId, kitchenStatus: { not: 'UNSENT' } },
        });
        if (sentLines > 0) {
          throw new BadRequestException(
            'Pesanan sudah dikirim ke dapur. Pemindahan meja wajib dilakukan melalui fitur resmi Pindah Meja (Transfer Table).',
          );
        }
      }
    }

    // If unassigning or switching table, free the previous table if it has no active items
    if (cart.tableId && cart.tableId !== newTableId) {
      const prevTable = await this.db.restaurantTable.findFirst({
        where: { id: cart.tableId, organizationId },
      });
      if (prevTable) {
        const activeOrder = prevTable.currentOrderId
          ? await this.db.salesOrder.findFirst({
              where: { id: prevTable.currentOrderId, organizationId },
              include: { lines: true },
            })
          : null;

        if (!activeOrder || activeOrder.lines.length === 0) {
          if (activeOrder && activeOrder.lines.length === 0) {
            await this.db.salesOrder.delete({ where: { id: activeOrder.id } }).catch(() => {});
          }
          await this.db.restaurantTable.update({
            where: { id: cart.tableId },
            data: { status: 'AVAILABLE', currentOrderId: null, occupiedSince: null },
          }).catch(() => {});
        }
      }
    }

    let newQueueNumber = cart.queueNumber;
    if (dto.queueNumber !== undefined) {
      newQueueNumber = dto.queueNumber;
    } else if (newDiningType === 'TAKE_AWAY' || newDiningType === 'DELIVERY') {
      if (!newQueueNumber) {
        newQueueNumber = await this.getNextDailyQueueNumber(organizationId, cart.outletId);
      }
    } else if (newDiningType === 'DINE_IN') {
      newQueueNumber = null;
    }

    await this.db.posCart.update({
      where: { id: cartId },
      data: {
        diningType: newDiningType,
        tableId: newTableId,
        queueNumber: newQueueNumber,
        guestCount: dto.guestCount !== undefined ? dto.guestCount : cart.guestCount,
        customerName: dto.customerName !== undefined ? dto.customerName : cart.customerName,
        waiterUserId: dto.waiterUserId !== undefined ? dto.waiterUserId : (cart.waiterUserId ?? actorUserId),
        notes: dto.notes !== undefined ? dto.notes : cart.notes,
      },
    });

    return this.getCartById(organizationId, cartId);
  }

  async listRestaurantTablesForPos(organizationId: string, outletId: string) {
    const sections = await this.db.restaurantSection.findMany({
      where: { organizationId, outletId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        tables: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
      },
    });

    // Find all open carts (ACTIVE or HOLD) linked to tables in this outlet
    const openTableCarts = await this.db.posCart.findMany({
      where: {
        organizationId,
        outletId,
        tableId: { not: null },
        status: { in: ['ACTIVE', 'HOLD'] },
      },
      include: {
        lines: { include: { product: true } },
        waiter: { select: { id: true, displayName: true } },
        customer: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    // Find all open SalesOrders (DRAFT + ORDERED / SERVED) linked to tables in this outlet
    const openTableOrders = await this.db.salesOrder.findMany({
      where: {
        organizationId,
        outletId,
        tableId: { not: null },
        status: 'DRAFT',
      },
      include: {
        kitchenTickets: {
          select: { id: true, ticketNumber: true, roundNumber: true, items: { select: { id: true, status: true } } },
        },
      },
    });

    const cartByTableId = new Map<string, any>();
    for (const c of openTableCarts) {
      if (c.tableId && !cartByTableId.has(c.tableId)) {
        cartByTableId.set(c.tableId, c);
      }
    }

    const orderByTableId = new Map<string, any>();
    for (const o of openTableOrders) {
      if (o.tableId && !orderByTableId.has(o.tableId)) {
        orderByTableId.set(o.tableId, o);
      }
    }

    const nowMs = Date.now();
    const enrichedSections = await Promise.all(
      sections.map(async (sec) => {
        const tables = await Promise.all(
          sec.tables.map(async (t) => {
            const tableCart = cartByTableId.get(t.id);
            const tableOrder = orderByTableId.get(t.id);
            let cartSummary: any = null;
            if (tableCart) {
              const formatted = await this.formatCartResponse(tableCart);
              cartSummary = {
                cartId: formatted.id,
                cartNumber: formatted.cartNumber,
                guestCount: formatted.guestCount ?? 1,
                customerName: formatted.customerName || formatted.customer?.name || null,
                waiterName: formatted.waiter?.displayName || null,
                grandTotal: formatted.grandTotal,
                lineCount: formatted.summary.lineCount,
                unsentItemsCount: formatted.unsentItemsCount,
                sentItemsCount: formatted.sentItemsCount,
                maxBatchRound: formatted.maxBatchRound,
              };
            }
            const occupiedSince = t.occupiedSince || tableOrder?.createdAt || (tableCart?.lines?.length > 0 ? tableCart.createdAt : null);
            const occupiedMinutes = occupiedSince
              ? Math.max(0, Math.floor((nowMs - new Date(occupiedSince).getTime()) / 60000))
              : 0;

            return {
              ...t,
              occupiedMinutes,
              activeCart: cartSummary,
              activeOrder: tableOrder
                ? {
                    id: tableOrder.id,
                    orderNumber: tableOrder.orderNumber,
                    tableOrderStatus: tableOrder.tableOrderStatus,
                    totalAmount: tableOrder.totalAmount,
                    tickets: tableOrder.kitchenTickets,
                  }
                : null,
            };
          }),
        );
        return {
          ...sec,
          tables,
        };
      }),
    );

    return enrichedSections;
  }

  async openOrSwitchTableCart(
    organizationId: string,
    actorUserId: string,
    dto: OpenTableCartDto,
  ) {
    const table = await this.db.restaurantTable.findFirst({
      where: { id: dto.tableId, organizationId, isActive: true },
      include: { section: true, outlet: true },
    });
    if (!table) {
      throw new NotFoundException('Meja restoran tidak ditemukan');
    }

    // Resolve POS Session: use dto.posSessionId or find an open session at this outlet
    let session = dto.posSessionId
      ? await this.db.posSession.findFirst({
          where: { id: dto.posSessionId, organizationId, status: 'OPEN' },
        })
      : null;

    if (!session) {
      session = await this.db.posSession.findFirst({
        where: { organizationId, outletId: table.outletId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      });
    }

    if (!session) {
      throw new BadRequestException(
        'Belum ada Shift Kasir (POS Session) yang aktif di cabang restoran ini. Kasir wajib membuka shift terlebih dahulu.',
      );
    }

    // Hold any other ACTIVE cart in this session that is NOT for this table
    const otherActiveCarts = await this.db.posCart.findMany({
      where: {
        organizationId,
        posSessionId: session.id,
        status: 'ACTIVE',
        NOT: { tableId: table.id },
      },
      include: { lines: true },
    });

    for (const oc of otherActiveCarts) {
      if (oc.lines.length === 0 && !oc.tableId) {
        await this.db.posCart.delete({ where: { id: oc.id } });
      } else {
        await this.db.posCart.update({
          where: { id: oc.id },
          data: { status: 'HOLD' },
        });
      }
    }

    // Check if there is already an ACTIVE or HOLD cart for this table
    const existingTableCart = await this.db.posCart.findFirst({
      where: {
        organizationId,
        outletId: table.outletId,
        tableId: table.id,
        status: { in: ['ACTIVE', 'HOLD'] },
      },
      orderBy: { updatedAt: 'desc' },
    });

    if (existingTableCart) {
      await this.db.posCart.update({
        where: { id: existingTableCart.id },
        data: {
          status: 'ACTIVE',
          posSessionId: session.id,
          diningType: 'DINE_IN',
          guestCount: dto.guestCount ?? existingTableCart.guestCount ?? 2,
          customerName: dto.customerName ?? existingTableCart.customerName,
          waiterUserId: existingTableCart.waiterUserId ?? actorUserId,
        },
      });
      return this.getCartById(organizationId, existingTableCart.id);
    }

    // Otherwise create a new cart bound to this table
    const { startOfDay, dateStr } = getStartAndEndOfDayInTimezone(new Date(), table.outlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
    const cartCount = await this.db.posCart.count({
      where: {
        organizationId,
        createdAt: { gte: startOfDay },
      },
    });
    const cartNumber = `CART-${dateStr}-${(cartCount + 1).toString().padStart(4, '0')}`;

    const newCart = await this.db.posCart.create({
      data: {
        organizationId,
        outletId: table.outletId,
        warehouseId: session.warehouseId,
        registerId: session.registerId,
        cashierUserId: session.cashierUserId,
        waiterUserId: actorUserId,
        posSessionId: session.id,
        cartNumber,
        status: 'ACTIVE',
        diningType: 'DINE_IN',
        tableId: table.id,
        guestCount: dto.guestCount ?? Math.min(2, table.capacity || 2),
        customerName: dto.customerName ?? null,
        salesChannelId: dto.salesChannelId ?? null,
      },
    });

    if (table.status === 'CLEANING') {
      await this.db.restaurantTable.update({
        where: { id: table.id },
        data: { status: 'AVAILABLE', occupiedSince: null, currentOrderId: null },
      });
    }

    return this.getCartById(organizationId, newCart.id);
  }

  async sendCartToKitchen(
    organizationId: string,
    actorUserId: string,
    cartId: string,
  ) {
    const cart = await this.db.posCart.findFirst({
      where: { id: cartId, organizationId, status: { in: ['ACTIVE', 'HOLD'] } },
      include: {
        lines: {
          include: {
            product: {
              include: {
                baseUom: true,
                bomParent: {
                  include: { items: { include: { product: true } } },
                },
              },
            },
            variant: true,
            uom: true,
            lot: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        outlet: true,
        table: { include: { section: true } },
        customer: { include: { memberLevel: true } },
        salesChannel: true,
      },
    });

    if (!cart) {
      throw new NotFoundException('Keranjang pesanan tidak ditemukan');
    }

    const unsentLines = cart.lines.filter((l) => !l.kitchenStatus || l.kitchenStatus === 'UNSENT');
    if (unsentLines.length === 0) {
      throw new BadRequestException(
        'Semua item di keranjang ini sudah dikirim ke dapur. Tambahkan menu baru terlebih dahulu untuk mengirim pesanan tambahan (Round berikutnya).',
      );
    }

    if (cart.diningType === 'DINE_IN' && !cart.tableId) {
      throw new BadRequestException(
        'Untuk pesanan Makan di Tempat (Dine-in), pilih Nomor Meja terlebih dahulu sebelum mengirim pesanan ke dapur.',
      );
    }

    // Auto-generate daily queue number for Take-away or Delivery if not yet assigned
    let activeQueueNumber = cart.queueNumber;
    if ((cart.diningType === 'TAKE_AWAY' || cart.diningType === 'DELIVERY') && !activeQueueNumber) {
      activeQueueNumber = await this.getNextDailyQueueNumber(organizationId, cart.outletId);
      await this.db.posCart.update({ where: { id: cart.id }, data: { queueNumber: activeQueueNumber } });
      cart.queueNumber = activeQueueNumber;
    }

    // Format cart to get accurate totals (service charge, packaging fee, tax, etc.)
    const formatted = await this.formatCartResponse(cart);

    const txResult = await this.db.$transaction(async (tx) => {
      // 1. Find existing open SalesOrder for this table/cart if any
      let openOrder: any = cart.table?.currentOrderId
        ? await tx.salesOrder.findFirst({
            where: { id: cart.table.currentOrderId, organizationId, status: 'DRAFT' },
            include: { kitchenTickets: true },
          })
        : null;

      if (!openOrder) {
        openOrder = await tx.salesOrder.findFirst({
          where: {
            organizationId,
            outletId: cart.outletId,
            posSessionId: cart.posSessionId,
            status: 'DRAFT',
            ...(cart.tableId ? { tableId: cart.tableId } : { notes: { contains: cart.cartNumber } }),
          },
          include: { kitchenTickets: true },
          orderBy: { createdAt: 'desc' },
        });
      }

      const existingMaxRound =
        openOrder?.kitchenTickets && openOrder.kitchenTickets.length > 0
          ? Math.max(...openOrder.kitchenTickets.map((kt: any) => kt.roundNumber))
          : 0;
      const currentRound = existingMaxRound + 1;
      const isAdditional = currentRound > 1;

      const { startOfDay: outletStartOfDay, dateStr } = getStartAndEndOfDayInTimezone(
        new Date(),
        cart.outlet?.timezone || DEFAULT_OUTLET_TIMEZONE,
      );

      if (!openOrder) {
        const orderCount = await tx.salesOrder.count({
          where: {
            organizationId,
            createdAt: { gte: outletStartOfDay },
          },
        });
        const orderNumber = `ORD-${dateStr}-${(orderCount + 1).toString().padStart(4, '0')}`;

        openOrder = await tx.salesOrder.create({
          data: {
            organizationId,
            outletId: cart.outletId,
            warehouseId: cart.warehouseId,
            registerId: cart.registerId,
            posSessionId: cart.posSessionId,
            cashierUserId: cart.cashierUserId,
            waiterUserId: cart.waiterUserId ?? actorUserId,
            customerId: cart.customerId,
            salesChannelId: cart.salesChannelId,
            orderNumber,
            orderDate: new Date(),
            status: 'DRAFT',
            orderType: 'POS_DIRECT',
            diningType: cart.diningType,
            tableId: cart.tableId,
            queueNumber: activeQueueNumber ?? null,
            guestCount: cart.guestCount ?? 1,
            customerName: cart.customerName ?? cart.customer?.name ?? null,
            tableOrderStatus: 'ORDERED',
            subtotal: formatted.subtotal,
            discountAmount: formatted.discountTotal,
            serviceChargeAmount: formatted.serviceChargeAmount,
            packagingFeeAmount: formatted.packagingFeeTotal,
            taxAmount: formatted.taxTotal,
            roundingAmount: 0,
            totalAmount: formatted.grandTotal,
            paidAmount: 0,
            changeAmount: 0,
            paymentStatus: 'UNPAID',
            notes: cart.notes ? `${cart.notes} [${cart.cartNumber}]` : `[${cart.cartNumber}]`,
          },
          include: { kitchenTickets: true },
        });
      } else {
        openOrder = await tx.salesOrder.update({
          where: { id: openOrder.id },
          data: {
            diningType: cart.diningType,
            tableId: cart.tableId,
            queueNumber: activeQueueNumber ?? openOrder.queueNumber ?? null,
            guestCount: cart.guestCount ?? openOrder.guestCount,
            customerName: cart.customerName ?? openOrder.customerName,
            tableOrderStatus: 'ORDERED',
            subtotal: formatted.subtotal,
            discountAmount: formatted.discountTotal,
            serviceChargeAmount: formatted.serviceChargeAmount,
            packagingFeeAmount: formatted.packagingFeeTotal,
            taxAmount: formatted.taxTotal,
            totalAmount: formatted.grandTotal,
          },
          include: { kitchenTickets: true },
        });
      }

      // 2. Create SalesOrderLine records for the newly sent UNSENT lines & lock PosCartLines
      // Map PosCartLine.id -> SalesOrderLine.id so child add-ons preserve parentLineId
      const cartLineToOrderLineMap = new Map<string, string>();
      const createdOrderLines: Array<{ orderLine: any; cartLine: any }> = [];

      // First create main lines (without parentLineId)
      const mainUnsent = unsentLines.filter((l) => !l.parentLineId);
      const addonUnsent = unsentLines.filter((l) => !!l.parentLineId);

      for (const cl of mainUnsent) {
        const uomId = cl.uomId || cl.product.baseUomId;
        const ol = await tx.salesOrderLine.create({
          data: {
            salesOrderId: openOrder.id,
            productId: cl.productId,
            variantId: cl.variantId ?? null,
            lotId: cl.lotId ?? null,
            uomId,
            parentLineId: null,
            quantity: cl.quantity,
            unitPrice: cl.unitPrice,
            unitCost: cl.product.basePurchasePrice,
            discountAmount: cl.discountAmount,
            isTakeAway: cl.isTakeAway ?? false,
            packagingFee: cl.packagingFee ?? 0,
            taxRate: cl.taxRate,
            taxAmount: cl.taxAmount,
            subtotal: cl.subtotal,
            kitchenStatus: 'SENT',
            kitchenNotes: cl.isTakeAway && (!cl.kitchenNotes || !cl.kitchenNotes.includes('[BUNGKUS'))
              ? `[BUNGKUS / TAKE-AWAY] ${cl.kitchenNotes ?? cl.notes ?? ''}`.trim()
              : (cl.kitchenNotes ?? cl.notes ?? null),
            batchRound: currentRound,
            notes: cl.notes,
          },
        });
        cartLineToOrderLineMap.set(cl.id, ol.id);
        createdOrderLines.push({ orderLine: ol, cartLine: cl });

        await tx.posCartLine.update({
          where: { id: cl.id },
          data: {
            kitchenStatus: 'SENT',
            batchRound: currentRound,
          },
        });
      }

      // Next create child add-on lines
      for (const cl of addonUnsent) {
        const uomId = cl.uomId || cl.product.baseUomId;
        const mappedParentOrderLineId = cl.parentLineId
          ? cartLineToOrderLineMap.get(cl.parentLineId) ?? null
          : null;

        const ol = await tx.salesOrderLine.create({
          data: {
            salesOrderId: openOrder.id,
            productId: cl.productId,
            variantId: cl.variantId ?? null,
            lotId: cl.lotId ?? null,
            uomId,
            parentLineId: mappedParentOrderLineId,
            quantity: cl.quantity,
            unitPrice: cl.unitPrice,
            unitCost: cl.product.basePurchasePrice,
            discountAmount: cl.discountAmount,
            isTakeAway: cl.isTakeAway ?? false,
            packagingFee: cl.packagingFee ?? 0,
            taxRate: cl.taxRate,
            taxAmount: cl.taxAmount,
            subtotal: cl.subtotal,
            kitchenStatus: 'SENT',
            kitchenNotes: cl.isTakeAway && (!cl.kitchenNotes || !cl.kitchenNotes.includes('[BUNGKUS'))
              ? `[BUNGKUS / TAKE-AWAY] ${cl.kitchenNotes ?? cl.notes ?? ''}`.trim()
              : (cl.kitchenNotes ?? cl.notes ?? null),
            batchRound: currentRound,
            notes: cl.notes,
          },
        });
        cartLineToOrderLineMap.set(cl.id, ol.id);
        createdOrderLines.push({ orderLine: ol, cartLine: cl });

        await tx.posCartLine.update({
          where: { id: cl.id },
          data: {
            kitchenStatus: 'SENT',
            batchRound: currentRound,
          },
        });
      }

      // 3. Update RestaurantTable status to OCCUPIED
      if (cart.tableId) {
        await tx.restaurantTable.update({
          where: { id: cart.tableId },
          data: {
            status: 'OCCUPIED',
            currentOrderId: openOrder.id,
            occupiedSince: cart.table?.occupiedSince ?? new Date(),
          },
        });
      }

      // 4. Route newly sent lines to KitchenStations -> KitchenTickets
      const stations = await tx.kitchenStation.findMany({
        where: { organizationId, outletId: cart.outletId, isActive: true },
        orderBy: { name: 'asc' },
      });

      const ancestorsMap = await this.restaurantService.buildCategoryAncestorsMap(organizationId);
      const stationBuckets = new Map<string, { station: any; items: Array<{ orderLine: any; cartLine: any }> }>();

      if (stations.length > 0) {
        // Separate production/cooking stations from checker/monitoring stations.
        // Each order line is placed into at most ONE production station bucket so that exactly 1 KitchenTicketItem is created!
        const productionStations = stations.filter((s) => !s.isChecker);
        const eligibleStations = productionStations.length > 0 ? productionStations : stations;

        for (const st of eligibleStations) {
          stationBuckets.set(st.id, { station: st, items: [] });
        }

        // Route main lines: place each line into exactly ONE station bucket
        const parentStationMap = new Map<string, string>();

        for (const entry of createdOrderLines.filter((e) => !e.cartLine.parentLineId)) {
          for (const st of eligibleStations) {
            if (this.restaurantService.doesProductMatchStation(entry.cartLine.product, st, ancestorsMap).matched) {
              stationBuckets.get(st.id)!.items.push(entry);
              parentStationMap.set(entry.cartLine.id, st.id);
              break; // Ensure each line is placed in only ONE station!
            }
          }
        }

        // Route child Add-on lines to the same station as their parent main dish
        for (const entry of createdOrderLines.filter((e) => !!e.cartLine.parentLineId)) {
          const targetStationId =
            entry.cartLine.parentLineId && parentStationMap.get(entry.cartLine.parentLineId);
          if (targetStationId && stationBuckets.has(targetStationId)) {
            stationBuckets.get(targetStationId)!.items.push(entry);
          }
        }
      }

      // Collect line IDs that are routed to any KITCHEN station (where cook starts cooking)
      const linesWithKitchenCookingTrigger = new Set<string>();
      for (const [, bucket] of stationBuckets.entries()) {
        if (bucket.station.stationType === 'KITCHEN' || bucket.station.deductTrigger === 'ON_START_COOKING') {
          for (const item of bucket.items) {
            linesWithKitchenCookingTrigger.add(item.orderLine.id);
          }
        }
      }

      const createdTickets: any[] = [];
      let ticketCounter = await tx.kitchenTicket.count({
        where: {
          salesOrder: { organizationId },
          createdAt: { gte: outletStartOfDay },
        },
      });

      for (const [, bucket] of stationBuckets.entries()) {
        if (bucket.items.length === 0) continue;
        ticketCounter += 1;
        const ticketNumber = `KT-${dateStr}-${ticketCounter.toString().padStart(4, '0')}`;
        const isKitchenPrintChecker = bucket.station.stationType === 'KITCHEN_PRINT';

        const ticket = await tx.kitchenTicket.create({
          data: {
            salesOrderId: openOrder.id,
            stationId: bucket.station.id,
            ticketNumber,
            roundNumber: currentRound,
            isAdditional,
            items: {
              create: bucket.items.map((item) => ({
                salesOrderLineId: item.orderLine.id,
                productId: item.cartLine.productId,
                variantId: item.cartLine.variantId ?? null,
                parentLineId: item.orderLine.parentLineId ?? null,
                quantity: item.cartLine.quantity,
                status: isKitchenPrintChecker ? 'DONE' : 'NEW',
                notes: item.cartLine.kitchenNotes ?? item.cartLine.notes ?? null,
              })),
            },
          },
          include: {
            station: {
              select: {
                id: true,
                name: true,
                code: true,
                stationType: true,
                printerInterface: true,
                printerDeviceName: true,
                printerIp: true,
                printerPort: true,
                printerPaperWidth: true,
                printerAutoCut: true,
                printerBeep: true,
                printerFeedLines: true,
              },
            },
            items: {
              include: {
                salesOrderLine: {
                  include: {
                    product: { select: { name: true, sku: true } },
                    variant: { select: { variantName: true, sku: true } },
                  },
                },
              },
            },
          },
        });
        createdTickets.push(ticket);

        // 5. If KitchenStation has deductTrigger === 'ON_SEND_ORDER', deduct KIT BoM raw ingredients immediately
        // BUT if the same item is also routed to a KITCHEN station, prioritize ON_START_COOKING!
        if (bucket.station.deductTrigger === 'ON_SEND_ORDER') {
          const targetWhId = bucket.station.warehouseId || cart.warehouseId;
          for (const item of bucket.items) {
            // Prioritize KITCHEN station (ON_START_COOKING) when cook starts cooking on KDS
            if (linesWithKitchenCookingTrigger.has(item.orderLine.id)) {
              continue;
            }

            // Avoid double deduction if same SalesOrderLine routed to multiple stations
            const alreadyDeducted = await tx.stockMovement.findFirst({
              where: {
                organizationId,
                referenceType: 'KITCHEN_CONSUME',
                referenceId: item.orderLine.id,
              },
            });
            if (alreadyDeducted) continue;

            const rawBom = item.cartLine.product?.bomParent;
            const kitBom = rawBom && rawBom.bomType === 'KIT' && rawBom.isActive ? rawBom : null;
            if (kitBom && kitBom.items && kitBom.items.length > 0) {
              const yieldQty = Number(kitBom.yieldQuantity || 1);
              let parentRatio = 1;
              if (item.cartLine.uomId && item.cartLine.product?.baseUomId && item.cartLine.uomId !== item.cartLine.product.baseUomId) {
                const pConv = await tx.productUomConversion.findFirst({
                  where: { productId: item.cartLine.productId, fromUomId: item.cartLine.uomId },
                });
                if (pConv && Number(pConv.conversionRatio) > 0) {
                  parentRatio = Number(pConv.conversionRatio);
                }
              }
              const parentQtyInBase = Number(item.cartLine.quantity) * parentRatio;

              for (const bomItem of kitBom.items) {
                let bomItemRatio = 1;
                if (bomItem.uomId && (bomItem as any).product?.baseUomId && bomItem.uomId !== (bomItem as any).product.baseUomId) {
                  const conv = await tx.productUomConversion.findFirst({
                    where: { productId: bomItem.productId, fromUomId: bomItem.uomId },
                  });
                  if (conv && Number(conv.conversionRatio) > 0) {
                    bomItemRatio = Number(conv.conversionRatio);
                  }
                }
                const rawQtyNeeded = ((Number(bomItem.quantity || 0) * bomItemRatio) / yieldQty) * parentQtyInBase;
                if (rawQtyNeeded <= 0) continue;
                const rawCost = Number(bomItem.product?.basePurchasePrice || 0);

                const rawBalance = await tx.stockBalance.findFirst({
                  where: {
                    organizationId,
                    warehouseId: targetWhId,
                    productId: bomItem.productId,
                  },
                  orderBy: { qtyOnHand: 'desc' },
                });

                if (rawBalance) {
                  const newOnHand = rawBalance.qtyOnHand - rawQtyNeeded;
                  await tx.stockBalance.update({
                    where: { id: rawBalance.id },
                    data: {
                      qtyOnHand: newOnHand,
                      qtyAvailable: newOnHand - rawBalance.qtyReserved,
                    },
                  });
                }

                await tx.stockMovement.create({
                  data: {
                    organizationId,
                    warehouseId: targetWhId,
                    productId: bomItem.productId,
                    movementType: 'KITCHEN_CONSUME' as any,
                    quantity: -Math.abs(rawQtyNeeded),
                    unitCost: rawCost,
                    totalCost: rawQtyNeeded * rawCost,
                    referenceType: 'KITCHEN_CONSUME',
                    referenceId: item.orderLine.id,
                    notes: `Potong Resep BoM KiT (ON_SEND_ORDER) ${item.cartLine.product.name} x${item.cartLine.quantity} [${ticket.ticketNumber}]`,
                    actorUserId,
                  },
                });
              }
            } else if (item.cartLine.product?.type === 'STORABLE') {
              // Direct Storable item without BoM KiT (e.g. Canned Drink, Bottled Beverage, Retail Snack)
              let lineQtyInBase = Number(item.cartLine.quantity);
              if (item.cartLine.uomId && item.cartLine.uomId !== item.cartLine.product.baseUomId) {
                const conversion = await tx.productUomConversion.findFirst({
                  where: {
                    productId: item.cartLine.productId,
                    fromUomId: item.cartLine.uomId,
                  },
                });
                if (conversion) {
                  const ratio = Number(conversion.conversionRatio) || 1;
                  lineQtyInBase = item.cartLine.quantity * ratio;
                }
              }

              const rawBalance = await tx.stockBalance.findFirst({
                where: {
                  organizationId,
                  warehouseId: targetWhId,
                  productId: item.cartLine.productId,
                },
                orderBy: { qtyOnHand: 'desc' },
              });

              if (rawBalance) {
                const newOnHand = rawBalance.qtyOnHand - lineQtyInBase;
                await tx.stockBalance.update({
                  where: { id: rawBalance.id },
                  data: {
                    qtyOnHand: newOnHand,
                    qtyAvailable: newOnHand - rawBalance.qtyReserved,
                  },
                });
              } else {
                await tx.stockBalance.create({
                  data: {
                    organizationId,
                    warehouseId: targetWhId,
                    productId: item.cartLine.productId,
                    qtyOnHand: -lineQtyInBase,
                    qtyReserved: 0,
                    qtyAvailable: -lineQtyInBase,
                    avgCost: Number(item.cartLine.product?.basePurchasePrice || 0),
                  },
                });
              }

              const rawCost = Number(item.cartLine.product?.basePurchasePrice || 0);
              await tx.stockMovement.create({
                data: {
                  organizationId,
                  warehouseId: targetWhId,
                  productId: item.cartLine.productId,
                  movementType: 'KITCHEN_CONSUME' as any,
                  quantity: -Math.abs(lineQtyInBase),
                  unitCost: rawCost,
                  totalCost: lineQtyInBase * rawCost,
                  referenceType: 'KITCHEN_CONSUME',
                  referenceId: item.orderLine.id,
                  notes: `Potong Stok Menu (ON_SEND_ORDER) ${item.cartLine.product.name} x${item.cartLine.quantity} [${ticket.ticketNumber}]`,
                  actorUserId,
                },
              });
            }
          }
        }
      }

      // 6. Handle Unrouted Items: If not mapped to any station, deduct according to outlet default settings
      const allRoutedLineIds = new Set<string>();
      for (const [, bucket] of stationBuckets.entries()) {
        for (const item of bucket.items) {
          allRoutedLineIds.add(item.orderLine.id);
        }
      }

      const outletSettings = await tx.outlet.findUnique({
        where: { id: cart.outletId },
        select: {
          unroutedStockDeductTrigger: true,
          unroutedStockWarehouseId: true,
          printTableRunnerSlip: true,
          tableRunnerPrinterInterface: true,
          tableRunnerPrinterDeviceName: true,
          tableRunnerPrinterIp: true,
          tableRunnerPrinterPort: true,
          tableRunnerPaperWidth: true,
          tableRunnerAutoCut: true,
          tableRunnerFeedLines: true,
        },
      });

      const unroutedEntries = createdOrderLines.filter((e) => !allRoutedLineIds.has(e.orderLine.id));
      if (unroutedEntries.length > 0) {
        const unroutedTrigger = outletSettings?.unroutedStockDeductTrigger ?? 'ON_SEND_ORDER';
        const unroutedWhId = outletSettings?.unroutedStockWarehouseId || cart.warehouseId;

        if (unroutedTrigger === 'ON_SEND_ORDER') {
          for (const unrouted of unroutedEntries) {
            const alreadyDeducted = await tx.stockMovement.findFirst({
              where: {
                organizationId,
                referenceType: 'KITCHEN_CONSUME',
                referenceId: unrouted.orderLine.id,
              },
            });
            if (alreadyDeducted) continue;

            const rawBom = unrouted.cartLine.product?.bomParent;
            const kitBom = rawBom && rawBom.bomType === 'KIT' && rawBom.isActive ? rawBom : null;
            if (kitBom && kitBom.items && kitBom.items.length > 0) {
              const yieldQty = Number(kitBom.yieldQuantity || 1);
              let parentRatio = 1;
              if (unrouted.cartLine.uomId && unrouted.cartLine.product?.baseUomId && unrouted.cartLine.uomId !== unrouted.cartLine.product.baseUomId) {
                const pConv = await tx.productUomConversion.findFirst({
                  where: { productId: unrouted.cartLine.productId, fromUomId: unrouted.cartLine.uomId },
                });
                if (pConv && Number(pConv.conversionRatio) > 0) {
                  parentRatio = Number(pConv.conversionRatio);
                }
              }
              const parentQtyInBase = Number(unrouted.cartLine.quantity) * parentRatio;

              for (const bomItem of kitBom.items) {
                let bomItemRatio = 1;
                if (bomItem.uomId && (bomItem as any).product?.baseUomId && bomItem.uomId !== (bomItem as any).product.baseUomId) {
                  const conv = await tx.productUomConversion.findFirst({
                    where: { productId: bomItem.productId, fromUomId: bomItem.uomId },
                  });
                  if (conv && Number(conv.conversionRatio) > 0) {
                    bomItemRatio = Number(conv.conversionRatio);
                  }
                }
                const rawQtyNeeded = ((Number(bomItem.quantity || 0) * bomItemRatio) / yieldQty) * parentQtyInBase;
                if (rawQtyNeeded <= 0) continue;
                const rawCost = Number(bomItem.product?.basePurchasePrice || 0);

                const rawBalance = await tx.stockBalance.findFirst({
                  where: {
                    organizationId,
                    warehouseId: unroutedWhId,
                    productId: bomItem.productId,
                  },
                  orderBy: { qtyOnHand: 'desc' },
                });

                if (rawBalance) {
                  const newOnHand = rawBalance.qtyOnHand - rawQtyNeeded;
                  await tx.stockBalance.update({
                    where: { id: rawBalance.id },
                    data: {
                      qtyOnHand: newOnHand,
                      qtyAvailable: newOnHand - rawBalance.qtyReserved,
                    },
                  });
                }

                await tx.stockMovement.create({
                  data: {
                    organizationId,
                    warehouseId: unroutedWhId,
                    productId: bomItem.productId,
                    movementType: 'KITCHEN_CONSUME' as any,
                    quantity: -Math.abs(rawQtyNeeded),
                    unitCost: rawCost,
                    totalCost: rawQtyNeeded * rawCost,
                    referenceType: 'KITCHEN_CONSUME',
                    referenceId: unrouted.orderLine.id,
                    notes: `Potong Resep BoM KiT (UNROUTED ON_SEND_ORDER) ${unrouted.cartLine.product.name} x${unrouted.cartLine.quantity}`,
                    actorUserId,
                  },
                });
              }
            } else if (unrouted.cartLine.product?.type === 'STORABLE') {
              // Direct Storable item without BoM KiT (Unrouted)
              let lineQtyInBase = Number(unrouted.cartLine.quantity);
              if (unrouted.cartLine.uomId && unrouted.cartLine.uomId !== unrouted.cartLine.product.baseUomId) {
                const conversion = await tx.productUomConversion.findFirst({
                  where: {
                    productId: unrouted.cartLine.productId,
                    fromUomId: unrouted.cartLine.uomId,
                  },
                });
                if (conversion) {
                  const ratio = Number(conversion.conversionRatio) || 1;
                  lineQtyInBase = unrouted.cartLine.quantity * ratio;
                }
              }

              const rawBalance = await tx.stockBalance.findFirst({
                where: {
                  organizationId,
                  warehouseId: unroutedWhId,
                  productId: unrouted.cartLine.productId,
                },
                orderBy: { qtyOnHand: 'desc' },
              });

              if (rawBalance) {
                const newOnHand = rawBalance.qtyOnHand - lineQtyInBase;
                await tx.stockBalance.update({
                  where: { id: rawBalance.id },
                  data: {
                    qtyOnHand: newOnHand,
                    qtyAvailable: newOnHand - rawBalance.qtyReserved,
                  },
                });
              } else {
                await tx.stockBalance.create({
                  data: {
                    organizationId,
                    warehouseId: unroutedWhId,
                    productId: unrouted.cartLine.productId,
                    qtyOnHand: -lineQtyInBase,
                    qtyReserved: 0,
                    qtyAvailable: -lineQtyInBase,
                    avgCost: Number(unrouted.cartLine.product?.basePurchasePrice || 0),
                  },
                });
              }

              const rawCost = Number(unrouted.cartLine.product?.basePurchasePrice || 0);
              await tx.stockMovement.create({
                data: {
                  organizationId,
                  warehouseId: unroutedWhId,
                  productId: unrouted.cartLine.productId,
                  movementType: 'KITCHEN_CONSUME' as any,
                  quantity: -Math.abs(lineQtyInBase),
                  unitCost: rawCost,
                  totalCost: lineQtyInBase * rawCost,
                  referenceType: 'KITCHEN_CONSUME',
                  referenceId: unrouted.orderLine.id,
                  notes: `Potong Stok Menu (UNROUTED ON_SEND_ORDER) ${unrouted.cartLine.product.name} x${unrouted.cartLine.quantity}`,
                  actorUserId,
                },
              });
            }
          }
        }
      }

      let tableRunnerSlip: any = null;
      if (outletSettings?.printTableRunnerSlip) {
        const tableName = openOrder.table?.name ?? openOrder.table?.code ?? 'Tanpa Meja';
        const sectionName = openOrder.table?.section?.name ?? '';
        const waiterName = openOrder.waiter?.displayName ?? 'Kasir / Waiter';
        const diningTypeLabel =
          openOrder.diningType === 'DINE_IN'
            ? 'Dine In'
            : openOrder.diningType === 'TAKE_AWAY'
            ? 'Take Away'
            : 'Delivery';

        const linesFormatted = createdOrderLines.map((entry) => {
          const isTakeAway = entry.cartLine.isTakeAway;
          const notes = entry.cartLine.kitchenNotes ?? entry.cartLine.notes;
          return {
            name: `${entry.cartLine.quantity}x ${entry.cartLine.product.name}${isTakeAway ? ' [BUNGKUS]' : ''}`,
            notes: notes ? `Catatan: ${notes}` : null,
          };
        });

        tableRunnerSlip = {
          orderNumber: openOrder.orderNumber,
          tableName: sectionName ? `${tableName} (${sectionName})` : tableName,
          diningType: diningTypeLabel,
          roundNumber: currentRound,
          isAdditional,
          guestCount: openOrder.guestCount ?? 1,
          customerName: openOrder.customerName || 'Tamu Umum',
          waiterName,
          orderTime: new Date().toLocaleTimeString('id-ID'),
          printerInterface: outletSettings.tableRunnerPrinterInterface ?? 'CASHIER_ACTIVE',
          printerDeviceName: outletSettings.tableRunnerPrinterDeviceName,
          printerIp: outletSettings.tableRunnerPrinterIp,
          printerPort: outletSettings.tableRunnerPrinterPort ?? 9100,
          paperWidth: outletSettings.tableRunnerPaperWidth ?? 80,
          autoCut: outletSettings.tableRunnerAutoCut ?? true,
          feedLines: outletSettings.tableRunnerFeedLines ?? 3,
          items: linesFormatted,
        };
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'pos_cart.send_to_kitchen',
        entityType: 'SalesOrder',
        entityId: openOrder.id,
        metadata: {
          cartId: cart.id,
          orderNumber: openOrder.orderNumber,
          roundNumber: currentRound,
          isAdditional,
          sentLinesCount: unsentLines.length,
          ticketsCount: createdTickets.length,
        },
      });

      return {
        salesOrder: {
          id: openOrder.id,
          orderNumber: openOrder.orderNumber,
          tableOrderStatus: openOrder.tableOrderStatus,
        },
        roundNumber: currentRound,
        isAdditional,
        sentItemsCount: unsentLines.length,
        tickets: createdTickets,
        tableRunnerSlip,
      };
    });

    // 6. Fetch updatedCart AFTER the transaction is fully committed to MySQL
    // This ensures all lines reflect kitchenStatus: 'SENT' and unsentItemsCount: 0
    const updatedCart = await this.getCartById(organizationId, cartId);

    return {
      cart: updatedCart,
      ...txResult,
    };
  }

  async getGuestCheckBill(organizationId: string, cartId: string) {
    const formatted = await this.getCartById(organizationId, cartId);
    const outlet = await this.db.outlet.findFirst({
      where: { id: formatted.outletId, organizationId },
    });

    const occupiedSince = formatted.table?.occupiedSince || formatted.createdAt;
    const occupiedMinutes = occupiedSince
      ? Math.max(1, Math.floor((Date.now() - new Date(occupiedSince).getTime()) / 60000))
      : 1;

    return {
      isGuestCheck: true,
      watermark: 'TAGIHAN SEMENTARA - BUKAN BUKTI BAYAR',
      printedAt: new Date().toISOString(),
      store: {
        name: outlet?.name ?? 'RjPOS Restaurant',
        address: outlet?.address ?? null,
        phone: outlet?.phone ?? null,
        receiptHeader: outlet?.promoBannerText ?? null,
        receiptFooter: 'Silakan lakukan pembayaran di Kasir. Terima kasih!',
      },
      orderInfo: {
        cartId: formatted.id,
        cartNumber: formatted.cartNumber,
        diningType: formatted.diningType,
        queueNumber: formatted.queueNumber ?? null,
        formattedQueueNumber: formatted.formattedQueueNumber ?? null,
        tableName: formatted.table?.name ?? (formatted.diningType === 'TAKE_AWAY' ? 'Take-Away' : formatted.diningType === 'DELIVERY' ? 'Delivery' : 'Tanpa Meja'),
        sectionName: formatted.table?.sectionName ?? null,
        guestCount: formatted.guestCount ?? 1,
        customerName: formatted.customerName || formatted.customer?.name || 'Tamu Umum',
        waiterName: formatted.waiter?.displayName ?? 'Waiter / Kasir',
        occupiedMinutes,
      },
      lines: formatted.lines,
      summary: formatted.summary,
    };
  }
}
