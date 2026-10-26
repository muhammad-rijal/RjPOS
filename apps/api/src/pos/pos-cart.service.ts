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
import {
  AddCartItemDto,
  AssignCartCustomerDto,
  AssignCartSalesChannelDto,
  HoldCartDto,
  UpdateCartLineDto,
} from './pos.dto';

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
    });
    if (!session) {
      throw new BadRequestException('Active POS session not found or already closed');
    }

    // 1b. Enforce session ownership (BR: session aktif tidak boleh diakses/dipilih user lain)
    if (session.cashierUserId !== cashierUserId) {
      throw new BadRequestException('Sesi kasir aktif ini milik pengguna lain dan tidak dapat diakses atau digunakan oleh Anda.');
    }

    // 2. Look for existing ACTIVE cart for this session & cashier
    const existingCart = await this.db.posCart.findFirst({
      where: {
        organizationId,
        posSessionId,
        cashierUserId,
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
        },
        customer: true,
        salesChannel: true,
      },
    });

    if (existingCart) {
      return this.formatCartResponse(existingCart);
    }

    // 3. Create new cart
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const cartCount = await this.db.posCart.count({
      where: {
        organizationId,
        createdAt: {
          gte: new Date(new Date().setHours(0, 0, 0, 0)),
        },
      },
    });
    const cartNumber = `CART-${dateStr}-${(cartCount + 1).toString().padStart(4, '0')}`;

    const newCart = await this.db.posCart.create({
      data: {
        organizationId,
        outletId: session.outletId,
        warehouseId: session.warehouseId,
        registerId: session.registerId,
        cashierUserId,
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
        },
        customer: true,
        salesChannel: true,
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
        },
        customer: true,
        salesChannel: true,
        posSession: true,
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
        include: { baseUom: true },
      });
      if (dto.variantId) {
        resolvedVariant = await this.db.productVariant.findFirst({
          where: { id: dto.variantId, productId: dto.productId, organizationId, isActive: true },
        });
      }
    } else if (dto.barcode) {
      product = await this.db.product.findFirst({
        where: { barcode: dto.barcode, organizationId, isArchived: false },
        include: { baseUom: true },
      });
      if (!product) {
        resolvedVariant = await this.db.productVariant.findFirst({
          where: { barcode: dto.barcode, organizationId, isActive: true },
          include: { product: { include: { baseUom: true } } },
        });
        if (resolvedVariant) {
          product = resolvedVariant.product;
        }
      }
    } else if (dto.sku) {
      product = await this.db.product.findFirst({
        where: { sku: dto.sku, organizationId, isArchived: false },
        include: { baseUom: true },
      });
      if (!product) {
        resolvedVariant = await this.db.productVariant.findFirst({
          where: { sku: dto.sku, organizationId, isActive: true },
          include: { product: { include: { baseUom: true } } },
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

    // Calculate quantity in Base UOM for reservation
    let qtyInBase = quantity;
    if (uomId && uomId !== product.baseUomId) {
      const conv = await this.db.productUomConversion.findFirst({
        where: { productId: product.id, fromUomId: uomId },
      });
      if (conv) {
        qtyInBase = quantity * (Number(conv.conversionRatio) || 1);
      }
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

    if (dto.lotId) {
      // 1. Specific lot requested by cashier
      if (product.type === 'STORABLE' || product.type === 'COMBO') {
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
      const unitPrice = Math.max(0, pricing.unitPriceWithMarkup + variantExtraPrice);
      const lineSubtotal = Math.max(0, unitPrice * quantity - discountAmount);
      const taxAmount = pricing.taxRate > 0 ? lineSubtotal * (pricing.taxRate / 100) : 0;

      const existingLine = await this.db.posCartLine.findFirst({
        where: {
          cartId: cart.id,
          productId: product.id,
          variantId: resolvedVariantId,
          lotId: dto.lotId,
          uomId,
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
            notes: dto.notes ?? existingLine.notes,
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
            quantity,
            unitPrice,
            discountAmount,
            taxRate: pricing.taxRate,
            taxAmount,
            subtotal: lineSubtotal,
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
        const unitPrice = Math.max(0, pricing.unitPriceWithMarkup + variantExtraPrice);
        const lineSubtotal = Math.max(0, unitPrice * lineQty - discountAmount);
        const taxAmount = pricing.taxRate > 0 ? lineSubtotal * (pricing.taxRate / 100) : 0;

        const existingLine = await this.db.posCartLine.findFirst({
          where: {
            cartId: cart.id,
            productId: product.id,
            variantId: resolvedVariantId,
            lotId: alloc.lotId ?? null,
            uomId,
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
              notes: dto.notes ?? existingLine.notes,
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
              quantity: lineQty,
              unitPrice,
              discountAmount,
              taxRate: pricing.taxRate,
              taxAmount,
              subtotal: lineSubtotal,
              notes: dto.notes ?? null,
            },
          });
        }
      }
    } else {
      // 3. Standard Non-Lot Product
      if (product.type === 'STORABLE' || product.type === 'COMBO') {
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
      const unitPrice = Math.max(0, pricing.unitPriceWithMarkup + variantExtraPrice);
      const lineSubtotal = Math.max(0, unitPrice * quantity - discountAmount);
      const taxAmount = pricing.taxRate > 0 ? lineSubtotal * (pricing.taxRate / 100) : 0;

      const existingLine = await this.db.posCartLine.findFirst({
        where: {
          cartId: cart.id,
          productId: product.id,
          variantId: resolvedVariantId,
          lotId: null,
          uomId,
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
            notes: dto.notes ?? existingLine.notes,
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
            quantity,
            unitPrice,
            discountAmount,
            taxRate: pricing.taxRate,
            taxAmount,
            subtotal: lineSubtotal,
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
      include: { product: true },
    });
    if (!line) {
      throw new NotFoundException('Cart line item not found');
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

    let newQtyBase = newQty;
    if (newUomId && newUomId !== line.product.baseUomId) {
      const conv = await this.db.productUomConversion.findFirst({
        where: { productId: line.productId, fromUomId: newUomId },
      });
      if (conv) newQtyBase = newQty * (Number(conv.conversionRatio) || 1);
    }

    const newLotId = dto.lotId !== undefined ? (dto.lotId || null) : line.lotId;

    // Adjust reservation if quantity, uom, or lotId changed (always in Base UOM)
    if (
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

    const unitPrice = pricing.unitPriceWithMarkup;
    const subtotal = Math.max(0, unitPrice * newQty - newDiscount);
    const taxAmount = pricing.taxRate > 0 ? subtotal * (pricing.taxRate / 100) : 0;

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
        notes: dto.notes !== undefined ? dto.notes : line.notes,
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

    // Release reservation
    await this.inventoryService.releaseReservation(organizationId, {
      cartId,
      productId: line.productId,
    });

    await this.db.posCartLine.delete({ where: { id: lineId } });

    return this.getCartById(organizationId, cartId);
  }

  async clearCart(organizationId: string, _cashierUserId: string, cartId: string) {
    // Release all reservations for this cart
    await this.inventoryService.releaseReservation(organizationId, { cartId });

    await this.db.posCartLine.deleteMany({ where: { cartId } });

    PosCartService.cartManualDiscountStore.delete(cartId);
    PosCartService.cartExcludedPromotionsStore.delete(cartId);
    PosCartService.cartForcedPromotionsStore.delete(cartId);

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

    const updated = await this.db.posCart.update({
      where: { id: cartId },
      data: {
        status: 'HOLD',
        notes: dto?.notes ?? cart.notes,
      },
      include: {
        lines: { include: { product: { include: { baseUom: true } }, variant: true, uom: true, lot: true } },
        customer: true,
        salesChannel: true,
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

    return this.formatCartResponse(updated);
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

    // Check if cashier has an empty active cart, if so delete it
    const activeEmptyCart = await this.db.posCart.findFirst({
      where: {
        organizationId,
        posSessionId: cart.posSessionId,
        cashierUserId,
        status: 'ACTIVE',
      },
      include: { lines: true },
    });
    if (activeEmptyCart && activeEmptyCart.lines.length === 0) {
      await this.db.posCart.delete({ where: { id: activeEmptyCart.id } });
    } else if (activeEmptyCart && activeEmptyCart.lines.length > 0) {
      // Automatically hold the current active cart
      await this.db.posCart.update({
        where: { id: activeEmptyCart.id },
        data: { status: 'HOLD' },
      });
    }

    const restored = await this.db.posCart.update({
      where: { id: cartId },
      data: { status: 'ACTIVE' },
      include: {
        lines: { include: { product: { include: { baseUom: true } }, variant: true, uom: true, lot: true } },
        customer: true,
        salesChannel: true,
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
      data: { customerId: dto.customerId ?? null },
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

    // Verify voucher validity via PromotionsService
    const voucherPromo = await this.db.promotion.findFirst({
      where: {
        organizationId,
        voucherCode: cleanCode,
        status: 'ACTIVE',
      },
    });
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
      take: 50,
      orderBy: { name: 'asc' },
    });

    return products.map((p) => {
      const warehousePrice = p.warehouseSettings[0]?.sellingPrice;
      const activeSellingPrice =
        warehousePrice !== undefined && warehousePrice !== null
          ? Number(warehousePrice)
          : Number(p.baseSellingPrice);

      let totalQtyOnHand = p.stockBalances.reduce((sum, b) => sum + b.qtyOnHand, 0);
      let totalQtyReserved = p.stockBalances.reduce((sum, b) => sum + b.qtyReserved, 0);
      let totalQtyAvailable = p.stockBalances.reduce((sum, b) => sum + b.qtyAvailable, 0);

      if (p.type === 'COMBO' && p.comboItems && p.comboItems.length > 0) {
        const comboBottlenecks = p.comboItems.map((ci) => {
          const compBalances = ci.componentProduct?.stockBalances || [];
          const compAvailable = compBalances.reduce((s, b) => s + b.qtyAvailable, 0);
          const compOnHand = compBalances.reduce((s, b) => s + b.qtyOnHand, 0);
          const compReserved = compBalances.reduce((s, b) => s + b.qtyReserved, 0);
          const reqQty = ci.quantity > 0 ? ci.quantity : 1;
          return {
            available: Math.floor(compAvailable / reqQty),
            onHand: Math.floor(compOnHand / reqQty),
            reserved: Math.floor(compReserved / reqQty),
          };
        });
        totalQtyAvailable = comboBottlenecks.length > 0 ? Math.max(0, Math.min(...comboBottlenecks.map((c) => c.available))) : 0;
        totalQtyOnHand = comboBottlenecks.length > 0 ? Math.max(0, Math.min(...comboBottlenecks.map((c) => c.onHand))) : 0;
        totalQtyReserved = comboBottlenecks.length > 0 ? Math.max(0, Math.min(...comboBottlenecks.map((c) => c.reserved))) : 0;
      }

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        type: p.type,
        category: p.category,
        baseUom: p.baseUom,
        baseSellingPrice: p.baseSellingPrice,
        activeSellingPrice,
        isWarehousePriceOverride: warehousePrice !== undefined && warehousePrice !== null,
        stock: {
          qtyOnHand: totalQtyOnHand,
          qtyReserved: totalQtyReserved,
          qtyAvailable: totalQtyAvailable,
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
    let rawSubtotal = 0;
    let manualLineDiscount = 0;
    let totalTax = 0;
    let totalItemsCount = 0;

    const candidateLines = (cart.lines ?? []).map((l: any) => {
      rawSubtotal += l.subtotal;
      manualLineDiscount += l.discountAmount;
      totalTax += l.taxAmount;
      totalItemsCount += l.quantity;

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
    const grandTotal = netSubtotal + totalTax;

    return {
      id: cart.id,
      cartNumber: cart.cartNumber,
      status: cart.status,
      posSessionId: cart.posSessionId,
      warehouseId: cart.warehouseId,
      outletId: cart.outletId,
      registerId: cart.registerId,
      cashierUserId: cart.cashierUserId,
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
        ? { id: cart.salesChannel.id, name: cart.salesChannel.name, code: cart.salesChannel.code }
        : null,
      notes: cart.notes,
      lines: enrichedLines,
      subtotal: Number(rawSubtotal.toFixed(4)),
      discountTotal: Number(totalDiscount.toFixed(4)),
      taxTotal: Number(totalTax.toFixed(4)),
      grandTotal: Number(grandTotal.toFixed(4)),
      manualDiscount: Number(cartManualDiscount.toFixed(4)),
      manualDiscountReason: manualDiscountReason,
      summary: {
        lineCount: candidateLines.length,
        totalItemsCount,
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
}
