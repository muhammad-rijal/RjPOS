import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PricingService } from '../catalog/pricing.service';
import { PromotionsService } from '../promotions/promotions.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PosCartService } from './pos-cart.service';
import { ReceiptService } from './receipt.service';
import { CompanyService } from '../company/company.service';
import { InventoryService } from '../inventory/inventory.service';
import { CustomerCreditService } from '../finance/customer-credit.service';
import { resolveBackofficeSalesContext } from './backoffice-context.util';
import {
  CheckoutPosCartDto,
  CreateBackOfficeInvoiceDto,
  CreateInvoiceFromOrdersDto,
  CreateSalesOrderDto,
  PaySalesInvoiceDto,
  ReprintReceiptDto,
  ReturnSaleDto,
  VoidInvoiceDto,
  VoidPaymentDto,
  VoidSaleDto,
} from './pos.dto';
import { getStartAndEndOfDayInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';

@Injectable()
export class SalesService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PricingService) private readonly pricingService: PricingService,
    @Inject(PromotionsService) private readonly promotionsService: PromotionsService,
    @Inject(LoyaltyService) private readonly loyaltyService: LoyaltyService,
    @Inject(ReceiptService) private readonly receiptService: ReceiptService,
    @Inject(CompanyService) private readonly companyService: CompanyService,
    @Inject(InventoryService) private readonly inventoryService: InventoryService,
    @Inject(PosCartService) private readonly posCartService: PosCartService,
    @Inject(CustomerCreditService) private readonly customerCredit: CustomerCreditService,
  ) {}


  // -------------------------------------------------------------------------
  // ATOMIC CHECKOUT (M3-005, M3-006, M3-007)
  // -------------------------------------------------------------------------

  async checkout(organizationId: string, cashierUserId: string, dto: CheckoutPosCartDto) {
    // 0. Guard: Block pure WAITER role from settling payments (M12-015)
    const userRoles = await this.db.userRole.findMany({
      where: { userId: cashierUserId },
      include: { role: true },
    });
    const roleCodes = userRoles.map((ur) => ur.role.code.toUpperCase());
    if (
      roleCodes.length > 0 &&
      roleCodes.every((c) => c === 'WAITER' || c === 'KITCHEN_STAFF')
    ) {
      throw new ForbiddenException(
        'Role Waiter / Kitchen tidak memiliki wewenang untuk memproses pelunasan pembayaran (Checkout). Silakan arahkan pembayaran ke Kasir.',
      );
    }

    // 0b. Pre-check if cart belongs to a RESTAURANT outlet and has UNSENT items (e.g. PAY_FIRST or last-minute additions)
    const preCart = await this.db.posCart.findFirst({
      where: { id: dto.cartId, organizationId, status: { in: ['ACTIVE', 'HOLD'] } },
      include: { outlet: true, lines: true },
    });
    if (
      preCart &&
      preCart.outlet?.outletType === 'RESTAURANT' &&
      preCart.lines.some((l) => !l.kitchenStatus || l.kitchenStatus === 'UNSENT')
    ) {
      await this.posCartService.sendCartToKitchen(organizationId, cashierUserId, dto.cartId);
    }

    return this.db.$transaction(async (tx) => {
      // 1. Fetch and lock active cart
      const cart = await tx.posCart.findFirst({
        where: { id: dto.cartId, organizationId, status: { in: ['ACTIVE', 'HOLD'] } },
        include: {
          lines: {
            include: {
              product: {
                include: {
                  comboItems: {
                    include: {
                      componentProduct: true,
                    },
                  },
                  bomParent: {
                    include: { items: { include: { product: true } } },
                  },
                },
              },
              uom: true,
              lot: true,
            },
          },
          outlet: true,
          table: true,
          salesChannel: true,
          warehouse: true,
          register: true,
          posSession: true,
          customer: true,
        },
      });

      if (!cart) {
        throw new BadRequestException('Active cart not found for checkout');
      }

      if (cart.lines.length === 0) {
        throw new BadRequestException('Cannot checkout an empty cart');
      }

      if (cart.posSession.status !== 'OPEN') {
        throw new BadRequestException('POS Session is not open');
      }

      const isRestaurantOutlet = cart.outlet?.outletType === 'RESTAURANT';
      if (cart.posSession.cashierUserId !== cashierUserId && !isRestaurantOutlet) {
        throw new BadRequestException('Sesi POS aktif ini milik pengguna lain dan tidak dapat digunakan untuk menyelesaikan transaksi.');
      }

      // RESTAURANT INVARIANT: Pembayaran pesanan Makan di Tempat (Dine-In) wajib mengikat nomor meja aktif
      if (isRestaurantOutlet) {
        const diningType = cart.diningType ?? 'DINE_IN';
        if (diningType === 'DINE_IN' && !cart.tableId) {
          throw new BadRequestException(
            'Meja belum dipilih. Untuk pesanan makan di tempat (Dine-In) pada outlet restoran, meja wajib dipilih sebelum pembayaran dapat diproses.',
          );
        }
      }

      if (!cart.warehouse?.isSalesWarehouse) {
        throw new BadRequestException('Hanya gudang penjualan (Sales Warehouse) yang dapat digunakan untuk transaksi penjualan.');
      }

      if (cart.customer?.status === 'BLOCKED') {
        throw new BadRequestException(
          `Pelanggan '${cart.customer.name}' sedang DIBLOKIR (BLOCKED). Transaksi kasir tidak dapat diselesaikan.`,
        );
      }
      if (cart.customer?.isArchived) {
        throw new BadRequestException(
          `Pelanggan '${cart.customer.name}' telah DIARSIPKAN. Transaksi kasir tidak dapat diselesaikan.`,
        );
      }

      // 2. Evaluate Promotions and Loyalty Redemption
      let rawSubtotal = 0;
      let manualLineDiscount = 0;
      let baseLinesTax = 0;
      let totalItemsCount = 0;

      for (const line of cart.lines) {
        if (line.kitchenStatus === 'VOIDED') continue;
        rawSubtotal += line.subtotal;
        manualLineDiscount += line.discountAmount;
        baseLinesTax += line.taxAmount;
        totalItemsCount += line.quantity;
      }

      const promoContext = {
        organizationId,
        outletId: cart.outletId,
        salesChannelId: cart.salesChannelId ?? undefined,
        customerId: cart.customerId ?? undefined,
        memberLevelId: cart.customer?.memberLevelId ?? undefined,
        voucherCode: cart.voucherCode ?? undefined,
        subtotal: rawSubtotal,
        totalQuantity: totalItemsCount,
        lines: cart.lines.map((l: any) => ({
          lineId: l.id,
          productId: l.productId,
          categoryId: l.product?.categoryId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          subtotal: l.subtotal,
        })),
      };

      const promoResult = await this.promotionsService.evaluatePromotions(organizationId, promoContext);

      let loyaltyDiscount = 0;
      if (cart.loyaltyPointsRedeemed > 0) {
        const config = await this.loyaltyService.getConfig(organizationId);
        if (config.isActive) {
          loyaltyDiscount = cart.loyaltyPointsRedeemed * config.redeemRateValue;
        }
      }

      const manualDiscountEntry = PosCartService.cartManualDiscountStore.get(cart.id);
      const cartManualDiscount = manualDiscountEntry?.discountAmount || 0;

      const totalDiscount = manualLineDiscount + promoResult.totalDiscount + loyaltyDiscount + cartManualDiscount;
      const netSubtotal = Math.max(0, rawSubtotal - promoResult.totalDiscount - loyaltyDiscount - cartManualDiscount);

      // Restaurant-specific Packaging Fee, Service Charge & Tax Base (Zero Retail Regression)
      let packagingFeeAmount = 0;
      let serviceChargeAmount = 0;
      let totalTax = baseLinesTax;

      if (isRestaurantOutlet) {
        const diningType = cart.diningType ?? 'DINE_IN';
        const channelFoldsPackaging = cart.salesChannel?.basePriceMode === 'BASE_PLUS_TAKEAWAY_FEE';
        if ((diningType === 'TAKE_AWAY' || diningType === 'DELIVERY') && !channelFoldsPackaging) {
          packagingFeeAmount = cart.lines.reduce(
            (sum, l) => (l.kitchenStatus === 'VOIDED' ? sum : sum + Number(l.packagingFee ?? (Number(l.product?.takeawayPackagingFee || 0) * l.quantity))),
            0,
          );
        }

        if (cart.outlet?.enableServiceCharge && Number(cart.outlet?.serviceChargeRate || 0) > 0) {
          const scope = cart.outlet.serviceChargeScope ?? 'DINE_IN_ONLY';
          const isEligibleDiningType =
            scope === 'DINE_IN_AND_TAKEAWAY'
              ? diningType === 'DINE_IN' || diningType === 'TAKE_AWAY'
              : diningType === 'DINE_IN';
          if (isEligibleDiningType) {
            serviceChargeAmount = netSubtotal * (Number(cart.outlet.serviceChargeRate) / 100);
          }
        }

        const taxBaseMode = cart.outlet?.taxCalculationBase ?? 'AFTER_SERVICE_CHARGE';
        if (taxBaseMode === 'AFTER_SERVICE_CHARGE' && serviceChargeAmount > 0 && rawSubtotal > 0) {
          const effectiveTaxRate = (baseLinesTax / rawSubtotal) * 100;
          if (effectiveTaxRate > 0) {
            totalTax = baseLinesTax + serviceChargeAmount * (effectiveTaxRate / 100);
          }
        }
      }

      let grandTotal = netSubtotal + packagingFeeAmount + serviceChargeAmount + totalTax;
      let roundingAmount = 0;

      if (dto.roundingPrecision && dto.roundingPrecision > 0) {
        const roundingResult = this.pricingService.applyRounding({
          amount: grandTotal,
          precision: dto.roundingPrecision,
          mode: dto.roundingMode ?? 'NEAREST',
        });
        grandTotal = roundingResult.roundedAmount;
        roundingAmount = roundingResult.roundingDifference;
      }

      // 3. Validate Payments (M3-005, M3-007, M4-002 credit sales)
      const payments = dto.payments ?? [];
      if (payments.length === 0 && !cart.customer?.allowTop) {
        throw new BadRequestException('At least one payment method is required for checkout unless customer has TOP credit terms');
      }

      const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
      const changeAmount = Math.max(0, totalPaid - grandTotal);
      const isFullyPaid = totalPaid >= grandTotal;
      const paymentStatus = isFullyPaid ? 'PAID' : totalPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
      const orderStatus = 'COMPLETED';
      const invoiceStatus = isFullyPaid ? 'PAID' : totalPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

      // 4. Generate Document Numbers (Collision-Proof) using outlet timezone
      const outletTz = cart.outlet?.timezone || DEFAULT_OUTLET_TIMEZONE;
      const { dateStr } = getStartAndEndOfDayInTimezone(new Date(), outletTz);
      const ordPrefix = `ORD-${dateStr}-`;
      const invPrefix = `INV-${dateStr}-`;

      const latestOrder = await tx.salesOrder.findFirst({
        where: { organizationId, orderNumber: { startsWith: ordPrefix } },
        orderBy: { orderNumber: 'desc' },
        select: { orderNumber: true },
      });
      let nextOrdSeq = 1;
      if (latestOrder?.orderNumber) {
        const parts = latestOrder.orderNumber.split('-');
        const n = parseInt(parts[parts.length - 1] ?? '', 10);
        if (!isNaN(n)) nextOrdSeq = n + 1;
      }
      let orderNumber = `${ordPrefix}${nextOrdSeq.toString().padStart(4, '0')}`;
      while (await tx.salesOrder.findFirst({ where: { organizationId, orderNumber }, select: { id: true } })) {
        nextOrdSeq += 1;
        orderNumber = `${ordPrefix}${nextOrdSeq.toString().padStart(4, '0')}`;
      }

      const latestInv = await tx.salesInvoice.findFirst({
        where: { organizationId, invoiceNumber: { startsWith: invPrefix } },
        orderBy: { invoiceNumber: 'desc' },
        select: { invoiceNumber: true },
      });
      let nextInvSeq = 1;
      if (latestInv?.invoiceNumber) {
        const parts = latestInv.invoiceNumber.split('-');
        const n = parseInt(parts[parts.length - 1] ?? '', 10);
        if (!isNaN(n)) nextInvSeq = n + 1;
      }
      let invoiceNumber = `${invPrefix}${nextInvSeq.toString().padStart(4, '0')}`;
      while (await tx.salesInvoice.findFirst({ where: { organizationId, invoiceNumber }, select: { id: true } })) {
        nextInvSeq += 1;
        invoiceNumber = `${invPrefix}${nextInvSeq.toString().padStart(4, '0')}`;
      }

      const payPrefix = `PAY-${dateStr}-`;
      const latestPay = await tx.salesPayment.findFirst({
        where: { organizationId, paymentNumber: { startsWith: payPrefix } },
        orderBy: { paymentNumber: 'desc' },
        select: { paymentNumber: true },
      });
      let nextPaySeq = 1;
      if (latestPay?.paymentNumber) {
        const parts = latestPay.paymentNumber.split('-');
        const n = parseInt(parts[2] ?? '', 10);
        if (!isNaN(n)) nextPaySeq = n + 1;
      }

      // 5. Check if an Open SalesOrder already exists for this Restaurant Table / Cart
      let existingOpenOrder = isRestaurantOutlet
        ? await tx.salesOrder.findFirst({
            where: {
              organizationId,
              outletId: cart.outletId,
              status: 'DRAFT',
              ...(cart.table?.currentOrderId
                ? { id: cart.table.currentOrderId }
                : cart.tableId
                ? { tableId: cart.tableId }
                : { notes: { contains: cart.cartNumber } }),
            },
          })
        : null;

      let queueNumber = isRestaurantOutlet ? cart.queueNumber : null;
      if (isRestaurantOutlet && (cart.diningType === 'TAKE_AWAY' || cart.diningType === 'DELIVERY') && !queueNumber) {
        queueNumber = await this.posCartService.getNextDailyQueueNumber(organizationId, cart.outletId);
      }

      let salesOrder: any;
      if (existingOpenOrder) {
        salesOrder = await tx.salesOrder.update({
          where: { id: existingOpenOrder.id },
          data: {
            cashierUserId,
            customerId: cart.customerId,
            salesChannelId: cart.salesChannelId,
            status: orderStatus,
            tableOrderStatus: isRestaurantOutlet ? 'COMPLETED' : null,
            queueNumber: isRestaurantOutlet ? (queueNumber ?? existingOpenOrder.queueNumber ?? null) : null,
            subtotal: rawSubtotal,
            discountAmount: totalDiscount,
            serviceChargeAmount,
            packagingFeeAmount,
            taxAmount: totalTax,
            roundingAmount,
            totalAmount: grandTotal,
            paidAmount: totalPaid,
            changeAmount,
            voucherCode: cart.voucherCode ?? null,
            loyaltyPointsRedeemed: cart.loyaltyPointsRedeemed,
            loyaltyDiscountAmount: loyaltyDiscount,
            paymentStatus,
            notes: dto.notes ?? cart.notes,
          },
        });

        // Also persist any newly added UNSENT lines that were added right before checkout
        const unsentLines = cart.lines.filter(
          (l) => !l.kitchenStatus || l.kitchenStatus === 'UNSENT',
        );
        for (const line of unsentLines) {
          const matchingLineDisc = promoResult.lineDiscounts.find(
            (ld) => (ld.lineId && ld.lineId === line.id) || ld.productId === line.productId,
          );
          const linePromoDisc = matchingLineDisc ? matchingLineDisc.discountAmount : 0;
          const totalLineDisc = (line.discountAmount || 0) + linePromoDisc;
          const lineNetSubtotal = Math.max(0, line.subtotal - totalLineDisc);
          const lineUomId: string = line.uomId || line.product.baseUomId;

          await tx.salesOrderLine.create({
            data: {
              salesOrderId: salesOrder.id,
              productId: line.productId,
              variantId: line.variantId ?? null,
              lotId: line.lotId ?? null,
              uomId: lineUomId,
              uomRatio: await this.inventoryService.lineUomRatio(tx, line.product, lineUomId),
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              unitCost: line.product.basePurchasePrice,
              discountAmount: totalLineDisc,
              isTakeAway: line.isTakeAway ?? false,
              packagingFee: line.packagingFee ?? 0,
              taxRate: line.taxRate,
              taxAmount: line.taxAmount,
              subtotal: lineNetSubtotal,
              kitchenStatus: 'SERVED',
              kitchenNotes: line.kitchenNotes ?? null,
              batchRound: line.batchRound ?? 1,
              notes: line.notes,
            },
          });
        }
      } else {
        salesOrder = await tx.salesOrder.create({
          data: {
            organizationId,
            outletId: cart.outletId,
            warehouseId: cart.warehouseId,
            registerId: cart.registerId,
            posSessionId: cart.posSessionId,
            cashierUserId,
            waiterUserId: isRestaurantOutlet ? (cart.waiterUserId ?? null) : null,
            customerId: cart.customerId,
            salesChannelId: cart.salesChannelId,
            orderNumber,
            orderDate: new Date(),
            status: orderStatus,
            orderType: 'POS_DIRECT',
            diningType: isRestaurantOutlet ? (cart.diningType ?? 'DINE_IN') : null,
            tableId: isRestaurantOutlet ? (cart.tableId ?? null) : null,
            queueNumber: isRestaurantOutlet ? (queueNumber ?? null) : null,
            guestCount: isRestaurantOutlet ? (cart.guestCount ?? null) : null,
            customerName: cart.customerName ?? null,
            tableOrderStatus: isRestaurantOutlet ? 'COMPLETED' : null,
            subtotal: rawSubtotal,
            discountAmount: totalDiscount,
            serviceChargeAmount: isRestaurantOutlet ? serviceChargeAmount : 0,
            packagingFeeAmount: isRestaurantOutlet ? packagingFeeAmount : 0,
            taxAmount: totalTax,
            roundingAmount,
            totalAmount: grandTotal,
            paidAmount: totalPaid,
            changeAmount,
            voucherCode: cart.voucherCode ?? null,
            loyaltyPointsRedeemed: cart.loyaltyPointsRedeemed,
            loyaltyDiscountAmount: loyaltyDiscount,
            paymentStatus,
            notes: dto.notes ?? cart.notes,
            receiptPrintCount: 0,
          },
        });

        // 6. Create SalesOrderLines (when not already created by sendCartToKitchen)
        for (const line of cart.lines) {
          const matchingLineDisc = promoResult.lineDiscounts.find(
            (ld) => (ld.lineId && ld.lineId === line.id) || ld.productId === line.productId,
          );
          const linePromoDisc = matchingLineDisc ? matchingLineDisc.discountAmount : 0;
          const totalLineDisc = (line.discountAmount || 0) + linePromoDisc;
          const lineNetSubtotal = Math.max(0, line.subtotal - totalLineDisc);

          const lineUomId: string = line.uomId || line.product.baseUomId;
          await tx.salesOrderLine.create({
            data: {
              salesOrderId: salesOrder.id,
              productId: line.productId,
              variantId: line.variantId ?? null,
              lotId: line.lotId ?? null,
              uomId: lineUomId,
              uomRatio: await this.inventoryService.lineUomRatio(tx, line.product, lineUomId),
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              unitCost: line.product.basePurchasePrice,
              discountAmount: totalLineDisc,
              isTakeAway: line.isTakeAway ?? false,
              packagingFee: line.packagingFee ?? 0,
              taxRate: line.taxRate,
              taxAmount: line.taxAmount,
              subtotal: lineNetSubtotal,
              kitchenStatus: line.kitchenStatus ?? 'SERVED',
              kitchenNotes: line.kitchenNotes ?? null,
              batchRound: line.batchRound ?? 1,
              notes: line.notes,
            },
          });
        }
      }

      // 7. Create SalesInvoice & Invoice Lines (M3-006)
      const salesInvoice = await tx.salesInvoice.create({
        data: {
          organizationId,
          outletId: cart.outletId,
          warehouseId: cart.warehouseId,
          salesOrderId: salesOrder.id,
          customerId: cart.customerId,
          invoiceNumber,
          invoiceDate: new Date(),
          status: invoiceStatus,
          subtotal: rawSubtotal,
          discountAmount: totalDiscount,
          taxAmount: totalTax,
          roundingAmount,
          totalAmount: grandTotal,
          paidAmount: isFullyPaid ? grandTotal : totalPaid,
          outstandingAmount: isFullyPaid ? 0 : grandTotal - totalPaid,
          notes: dto.notes ?? null,
        },
      });

      // Create Promotion Usages & increment usage count
      for (const applied of promoResult.appliedPromotions) {
        await tx.promotionUsage.create({
          data: {
            organizationId,
            promotionId: applied.id,
            salesOrderId: salesOrder.id,
            salesInvoiceId: salesInvoice.id,
            customerId: cart.customerId,
            discountAmount: applied.discountAmount,
          },
        });
        await tx.promotion.update({
          where: { id: applied.id },
          data: { currentUsageCount: { increment: 1 } },
        });
      }

      // If a unique voucher serial code was used, mark it as REDEEMED
      if (cart.voucherCode) {
        const cleanVchCode = cart.voucherCode.trim().toUpperCase();
        const voucherRec = await tx.promotionVoucherCode.findFirst({
          where: {
            organizationId,
            code: cleanVchCode,
            status: 'AVAILABLE',
          },
        });
        if (voucherRec) {
          await tx.promotionVoucherCode.update({
            where: { id: voucherRec.id },
            data: {
              status: 'REDEEMED',
              redeemedAt: new Date(),
              redeemedByCustomerId: cart.customerId || null,
              salesOrderId: salesOrder.id,
              salesInvoiceId: salesInvoice.id,
              posCartId: cart.id,
            },
          });
        }
      }

      for (const line of cart.lines) {
        if (line.kitchenStatus === 'VOIDED') continue;
        const matchingLineDisc = promoResult.lineDiscounts.find(
          (ld) => (ld.lineId && ld.lineId === line.id) || ld.productId === line.productId,
        );
        const linePromoDisc = matchingLineDisc ? matchingLineDisc.discountAmount : 0;
        const totalLineDisc = (line.discountAmount || 0) + linePromoDisc;
        const lineNetSubtotal = Math.max(0, line.subtotal - totalLineDisc);
        const lineUomId: string = line.uomId || line.product.baseUomId;

        await tx.salesInvoiceLine.create({
          data: {
            salesInvoiceId: salesInvoice.id,
            productId: line.productId,
            variantId: line.variantId ?? null,
            lotId: line.lotId ?? null,
            uomId: lineUomId,
            uomRatio: await this.inventoryService.lineUomRatio(tx, line.product, lineUomId),
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate,
            taxAmount: line.taxAmount,
            subtotal: lineNetSubtotal,
          },
        });
      }

      // 8. Create SalesPayments
      let paymentIndex = 1;
      for (const p of dto.payments) {
        let paymentNumber = `PAY-${dateStr}-${nextPaySeq.toString().padStart(4, '0')}-${paymentIndex}`;
        while (await tx.salesPayment.findFirst({ where: { organizationId, paymentNumber }, select: { id: true } })) {
          nextPaySeq += 1;
          paymentNumber = `PAY-${dateStr}-${nextPaySeq.toString().padStart(4, '0')}-${paymentIndex}`;
        }
        await tx.salesPayment.create({
          data: {
            organizationId,
            outletId: cart.outletId,
            salesOrderId: salesOrder.id,
            salesInvoiceId: salesInvoice.id,
            paymentMethodId: p.paymentMethodId,
            posSessionId: cart.posSessionId,
            cashierUserId,
            paymentNumber,
            amount: p.amount,
            paymentDate: new Date(),
            referenceNumber: p.referenceNumber ?? null,
            status: 'COMPLETED',
          },
        });
        paymentIndex += 1;
      }

      // 9. Convert Stock Reservations into Immutable Append-Only Stock Movements (POS_SALE)
      //    & for Restaurant outlets, deduct any remaining KIT BoM raw ingredients (ON_PAYMENT / Pay-First)
      if (isRestaurantOutlet) {
        const orderLinesForBom = await tx.salesOrderLine.findMany({
          where: {
            salesOrderId: salesOrder.id,
            kitchenStatus: { not: 'VOIDED' as any },
          },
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
        });

        for (const ol of orderLinesForBom) {
          const rawBom = ol.product?.bomParent;
          const kitBom = rawBom && rawBom.bomType === 'KIT' && rawBom.isActive ? rawBom : null;
          if (!kitBom || !kitBom.items || kitBom.items.length === 0) continue;

          const alreadyDeducted = await tx.stockMovement.findFirst({
            where: {
              organizationId,
              referenceType: 'KITCHEN_CONSUME',
              referenceId: ol.id,
            },
          });
          if (alreadyDeducted) continue;

          // Jalur tunggal: konversi UoM master + alokasi lot FEFO/FIFO + kebijakan stok minus (InventoryService.consumeStock)
          const yieldQty = Math.max(0.0001, Number(kitBom.yieldQuantity || 1));
          const parentRatio = await this.inventoryService.resolveUomRatio(tx, ol.product, ol.uomId);
          const parentQtyInBase = Number(ol.quantity || 1) * parentRatio;

          for (const bomItem of kitBom.items) {
            const qtyInBomUom = (Number(bomItem.quantity || 0) / yieldQty) * parentQtyInBase;
            if (qtyInBomUom <= 0) continue;
            await this.inventoryService.consumeStock(tx, organizationId, cashierUserId, {
              warehouseId: cart.warehouseId,
              productId: bomItem.productId,
              variantId: bomItem.variantId ?? null,
              uomId: bomItem.uomId ?? null,
              quantity: qtyInBomUom,
              movementType: 'KITCHEN_CONSUME',
              referenceType: 'KITCHEN_CONSUME',
              referenceId: ol.id,
              notes: `Potong Resep BoM KiT (ON_PAYMENT) ${ol.product.name} x${ol.quantity} [${salesOrder.orderNumber}]`,
            });
          }
        }
      }

      // In Restaurant outlets, track prior kitchen deductions (ON_SEND_ORDER or ON_START_COOKING)
      // to ensure storable items without BoM KiT are not deducted twice upon payment.
      const priorKitchenMovements = isRestaurantOutlet
        ? await tx.stockMovement.findMany({
            where: {
              organizationId,
              referenceType: 'KITCHEN_CONSUME',
              referenceId: {
                in: (
                  await tx.salesOrderLine.findMany({
                    where: { salesOrderId: salesOrder.id },
                    select: { id: true },
                  })
                ).map((ol) => ol.id),
              },
            },
            select: { productId: true, quantity: true },
          })
        : [];

      const alreadyDeductedQtyByProduct = new Map<string, number>();
      for (const m of priorKitchenMovements) {
        const cur = alreadyDeductedQtyByProduct.get(m.productId) || 0;
        alreadyDeductedQtyByProduct.set(m.productId, cur + Math.abs(Number(m.quantity)));
      }

      for (const line of cart.lines) {
        if (line.kitchenStatus === 'VOIDED') continue;
        const hasActiveKitBom =
          isRestaurantOutlet &&
          Boolean(
            (line.product as any)?.bomParent &&
              (line.product as any).bomParent.bomType === 'KIT' &&
              (line.product as any).bomParent.isActive,
          );

        if (line.product.type === 'STORABLE' && !hasActiveKitBom) {
          // Resolve conversion to Base UOM (Stock ledger & balances are ALWAYS recorded in Base UOM)
          // ANM-05: rasio sama dengan snapshot di SalesOrderLine (master; tolak bila konversi hilang)
          let lineQtyInBase =
            line.quantity * (await this.inventoryService.resolveUomRatio(tx, line.product, line.uomId || line.product.baseUomId));

          // In restaurant outlet, check if this storable product was already deducted earlier
          // (e.g. via ON_SEND_ORDER or ON_START_COOKING)
          if (isRestaurantOutlet) {
            const alreadyDeductedQty = alreadyDeductedQtyByProduct.get(line.productId) || 0;
            if (alreadyDeductedQty >= lineQtyInBase) {
              // Entire quantity was already deducted in the kitchen!
              alreadyDeductedQtyByProduct.set(line.productId, alreadyDeductedQty - lineQtyInBase);
              continue;
            } else if (alreadyDeductedQty > 0) {
              // Partial quantity was already deducted, only deduct the remaining
              lineQtyInBase -= alreadyDeductedQty;
              alreadyDeductedQtyByProduct.set(line.productId, 0);
            }
          }

          // 1. Release & Fulfill all active reservations for this cart line
          const activeReservations = await tx.stockReservation.findMany({
            where: {
              cartId: cart.id,
              productId: line.productId,
              status: 'ACTIVE',
            },
          });

          for (const r of activeReservations) {
            await tx.stockReservation.update({
              where: { id: r.id },
              data: { status: 'RELEASED' },
            });


            const resBalance = await tx.stockBalance.findFirst({
              where: {
                organizationId,
                warehouseId: r.warehouseId,
                productId: r.productId,
                lotId: r.lotId,
              },
            });

            if (resBalance) {
              const newQtyReserved = Math.max(0, resBalance.qtyReserved - r.qtyReserved);
              await tx.stockBalance.update({
                where: { id: resBalance.id },
                data: {
                  qtyReserved: newQtyReserved,
                  qtyAvailable: resBalance.qtyOnHand - newQtyReserved,
                },
              });
            }
          }

          // 2. Deduct physical on-hand stock (from matching lot or existing balances)
          let remainingToDeduct = lineQtyInBase;

          if (line.lotId) {
            const balance = await tx.stockBalance.findFirst({
              where: {
                organizationId,
                warehouseId: cart.warehouseId,
                productId: line.productId,
                lotId: line.lotId,
              },
            });

            if (balance) {
              const newQtyOnHand = balance.qtyOnHand - lineQtyInBase;
              const newQtyAvailable = newQtyOnHand - balance.qtyReserved;
              await tx.stockBalance.update({
                where: { id: balance.id },
                data: {
                  qtyOnHand: newQtyOnHand,
                  qtyAvailable: newQtyAvailable,
                },
              });
            }

            await tx.stockMovement.create({
              data: {
                organizationId,
                warehouseId: cart.warehouseId,
                productId: line.productId,
                variantId: line.variantId ?? null,
                lotId: line.lotId,
                movementType: 'OUT',
                quantity: -Math.abs(lineQtyInBase),
                unitCost: line.product.basePurchasePrice,
                totalCost: lineQtyInBase * line.product.basePurchasePrice,
                referenceType: 'POS_SALE',
                referenceId: salesOrder.orderNumber,
                notes: `POS checkout ${salesOrder.orderNumber}${line.uomId && line.uomId !== line.product.baseUomId ? ` (${line.quantity} non-base -> ${lineQtyInBase} base)` : ''}`,
                actorUserId: cashierUserId,
              },
            });
          } else {
            const balances = await tx.stockBalance.findMany({
              where: {
                organizationId,
                warehouseId: cart.warehouseId,
                productId: line.productId,
                variantId: line.variantId ?? null,
              },
              orderBy: [{ qtyOnHand: 'desc' }],
            });

            if (balances.length === 0) {
              await tx.stockBalance.create({
                data: {
                  organizationId,
                  warehouseId: cart.warehouseId,
                  productId: line.productId,
                  variantId: line.variantId ?? null,
                  lotId: null,
                  qtyOnHand: -lineQtyInBase,
                  qtyReserved: 0,
                  qtyAvailable: -lineQtyInBase,
                  avgCost: line.product.basePurchasePrice || 0,
                },
              });

              await tx.stockMovement.create({
                data: {
                  organizationId,
                  warehouseId: cart.warehouseId,
                  productId: line.productId,
                  variantId: line.variantId ?? null,
                  lotId: null,
                  movementType: 'OUT',
                  quantity: -Math.abs(lineQtyInBase),
                  unitCost: line.product.basePurchasePrice,
                  totalCost: lineQtyInBase * line.product.basePurchasePrice,
                  referenceType: 'POS_SALE',
                  referenceId: salesOrder.orderNumber,
                  notes: `POS checkout ${salesOrder.orderNumber}`,
                  actorUserId: cashierUserId,
                },
              });
            } else {
              for (const b of balances) {
                if (remainingToDeduct <= 0) break;
                const deductFromThis = Math.min(remainingToDeduct, Math.max(0, b.qtyOnHand));
                const actualDeduct = deductFromThis > 0 ? deductFromThis : remainingToDeduct;

                const newQtyOnHand = b.qtyOnHand - actualDeduct;
                const newQtyAvailable = newQtyOnHand - b.qtyReserved;

                await tx.stockBalance.update({
                  where: { id: b.id },
                  data: {
                    qtyOnHand: newQtyOnHand,
                    qtyAvailable: newQtyAvailable,
                  },
                });

                await tx.stockMovement.create({
                  data: {
                    organizationId,
                    warehouseId: cart.warehouseId,
                    productId: line.productId,
                    variantId: line.variantId ?? null,
                    lotId: b.lotId,
                    movementType: 'OUT',
                    quantity: -Math.abs(actualDeduct),
                    unitCost: line.product.basePurchasePrice,
                    totalCost: actualDeduct * line.product.basePurchasePrice,
                    referenceType: 'POS_SALE',
                    referenceId: salesOrder.orderNumber,
                    notes: `POS checkout ${salesOrder.orderNumber}`,
                    actorUserId: cashierUserId,
                  },
                });

                remainingToDeduct -= actualDeduct;
              }

              if (remainingToDeduct > 0 && balances.length > 0) {
                const primary = balances[0]!;
                const newQtyOnHand = primary.qtyOnHand - remainingToDeduct;
                const newQtyAvailable = newQtyOnHand - primary.qtyReserved;
                await tx.stockBalance.update({
                  where: { id: primary.id },
                  data: {
                    qtyOnHand: newQtyOnHand,
                    qtyAvailable: newQtyAvailable,
                  },
                });
                remainingToDeduct = 0;
              }
            }
          }
        } else if (line.product.type === 'COMBO' && line.product.comboItems && line.product.comboItems.length > 0) {
          for (const ci of line.product.comboItems) {
            const compTotalQty = line.quantity * ci.quantity;
            const compUnitCost = ci.componentProduct.basePurchasePrice;

            const compRes = await tx.stockReservation.findMany({
              where: {
                cartId: cart.id,
                productId: ci.componentProductId,
                status: 'ACTIVE',
              },
            });

            for (const r of compRes) {
              await tx.stockReservation.update({
                where: { id: r.id },
                data: { status: 'RELEASED' },
              });

              const resBalance = await tx.stockBalance.findFirst({
                where: {
                  organizationId,
                  warehouseId: r.warehouseId,
                  productId: r.productId,
                  lotId: r.lotId,
                },
              });
              if (resBalance) {
                const newReserved = Math.max(0, resBalance.qtyReserved - r.qtyReserved);
                await tx.stockBalance.update({
                  where: { id: resBalance.id },
                  data: {
                    qtyReserved: newReserved,
                    qtyAvailable: resBalance.qtyOnHand - newReserved,
                  },
                });
              }
            }

            const compBalances = await tx.stockBalance.findMany({
              where: {
                organizationId,
                warehouseId: cart.warehouseId,
                productId: ci.componentProductId,
              },
              orderBy: [{ qtyOnHand: 'desc' }],
            });

            if (compBalances.length > 0) {
              const primary = compBalances[0]!;
              const newQtyOnHand = primary.qtyOnHand - compTotalQty;
              const newQtyAvailable = newQtyOnHand - primary.qtyReserved;
              await tx.stockBalance.update({
                where: { id: primary.id },
                data: {
                  qtyOnHand: newQtyOnHand,
                  qtyAvailable: newQtyAvailable,
                },
              });
            }

            await tx.stockMovement.create({
              data: {
                organizationId,
                warehouseId: cart.warehouseId,
                productId: ci.componentProductId,
                movementType: 'OUT',
                quantity: -Math.abs(compTotalQty),
                unitCost: compUnitCost,
                totalCost: compTotalQty * compUnitCost,
                referenceType: 'POS_SALE',
                referenceId: salesOrder.orderNumber,
                notes: `POS checkout ${salesOrder.orderNumber} (Combo Component: ${line.product.name} -> ${ci.componentProduct.name})`,
                actorUserId: cashierUserId,
              },
            });
          }
        }
      }

      // 10. Update Cart to CHECKED_OUT & Release Restaurant Table to CLEANING
      await tx.posCart.update({
        where: { id: cart.id },
        data: { status: 'CHECKED_OUT' },
      });

      if (isRestaurantOutlet && cart.tableId) {
        await tx.restaurantTable.update({
          where: { id: cart.tableId },
          data: {
            status: 'CLEANING',
            currentOrderId: null,
            occupiedSince: null,
          },
        });
      }

      // 10b. Create / Sync Customer Debt (AR) if customer is assigned
      if (cart.customerId) {
        const remainingOutstanding = isFullyPaid ? 0 : Math.max(0, grandTotal - totalPaid);
        const arStatus =
          remainingOutstanding <= 0.001
            ? 'PAID'
            : totalPaid > 0
            ? 'PARTIALLY_PAID'
            : 'OPEN';

        await tx.customerDebt.create({
          data: {
            organizationId,
            customerId: cart.customerId,
            salesInvoiceId: salesInvoice.id,
            invoiceNumber: salesInvoice.invoiceNumber,
            totalAmount: grandTotal,
            paidAmount: Math.min(grandTotal, totalPaid),
            remainingAmount: remainingOutstanding,
            status: arStatus,
          },
        });

        // 10c. Process Loyalty Points Redemption (M5-007)
        if (cart.loyaltyPointsRedeemed > 0) {
          const cust = await tx.customer.findUniqueOrThrow({ where: { id: cart.customerId } });
          const newRedeemable = Math.max(0, cust.redeemablePoints - cart.loyaltyPointsRedeemed);
          const newLifetimeRedeemed = cust.lifetimeRedeemedPoints + cart.loyaltyPointsRedeemed;

          await tx.loyaltyPointLedger.create({
            data: {
              organizationId,
              customerId: cart.customerId,
              salesOrderId: salesOrder.id,
              type: 'REDEEM',
              points: -cart.loyaltyPointsRedeemed,
              pointBalanceAfter: newRedeemable,
              tierPeriodBalanceAfter: cust.tierPeriodPoints, // Keep qualification points intact
              referenceDocNumber: orderNumber,
              notes: `Redeemed ${cart.loyaltyPointsRedeemed} points for Rp ${loyaltyDiscount} discount on ${orderNumber}`,
            },
          });

          await tx.customer.update({
            where: { id: cart.customerId },
            data: {
              redeemablePoints: newRedeemable,
              lifetimeRedeemedPoints: newLifetimeRedeemed,
              loyaltyPoints: Math.round(newRedeemable),
            },
          });
        }

        // 10d. Award Loyalty Points & Auto-Upgrade Check (M5-007)
        if (isFullyPaid) {
          const pointsEarned = await this.loyaltyService.calculatePointsToEarn(
            organizationId,
            grandTotal,
            cart.customerId,
          );

          if (pointsEarned > 0) {
            const cust = await tx.customer.findUniqueOrThrow({
              where: { id: cart.customerId },
              include: { memberLevel: true },
            });

            const newRedeemable = cust.redeemablePoints + pointsEarned;
            const newTierPeriod = cust.tierPeriodPoints + pointsEarned;
            const newTotalEarned = cust.totalEarnedPoints + pointsEarned;

            await tx.loyaltyPointLedger.create({
              data: {
                organizationId,
                customerId: cart.customerId,
                salesOrderId: salesOrder.id,
                type: 'EARN',
                points: pointsEarned,
                pointBalanceAfter: newRedeemable,
                tierPeriodBalanceAfter: newTierPeriod,
                referenceDocNumber: orderNumber,
                notes: `Earned ${pointsEarned} points on order ${orderNumber}`,
              },
            });

            // Check for immediate Auto-Upgrade if newTierPeriod satisfies higher tier
            let newMemberLevelId = cust.memberLevelId;
            const allTiers = await tx.memberLevel.findMany({
              where: { organizationId },
              orderBy: { tierOrder: 'asc' },
            });
            const eligibleTiers = allTiers.filter(
              (t) => t.upgradeMinPoints > 0 && newTierPeriod >= t.upgradeMinPoints,
            );
            if (eligibleTiers.length > 0) {
              const highestTier = eligibleTiers[eligibleTiers.length - 1];
              if (highestTier && (!cust.memberLevel || highestTier.tierOrder > (cust.memberLevel.tierOrder || 0))) {
                newMemberLevelId = highestTier.id;
                await tx.loyaltyPointLedger.create({
                  data: {
                    organizationId,
                    customerId: cart.customerId,
                    salesOrderId: salesOrder.id,
                    type: 'TIER_UPGRADE',
                    points: 0,
                    pointBalanceAfter: newRedeemable,
                    tierPeriodBalanceAfter: newTierPeriod,
                    referenceDocNumber: orderNumber,
                    notes: `Auto-upgraded to tier '${highestTier.name}' (${newTierPeriod} points >= ${highestTier.upgradeMinPoints})`,
                  },
                });
              }
            }

            await tx.customer.update({
              where: { id: cart.customerId },
              data: {
                redeemablePoints: newRedeemable,
                tierPeriodPoints: newTierPeriod,
                totalEarnedPoints: newTotalEarned,
                loyaltyPoints: Math.round(newRedeemable),
                memberLevelId: newMemberLevelId,
              },
            });

            await tx.salesOrder.update({
              where: { id: salesOrder.id },
              data: { loyaltyPointsEarned: pointsEarned },
            });
          }
        }
      }

      // 11. Audit Log
      await this.audit.record({
        organizationId,
        actorUserId: cashierUserId,
        action: 'pos.sale.checkout',
        entityType: 'SalesOrder',
        entityId: salesOrder.id,
        metadata: {
          orderNumber,
          invoiceNumber,
          grandTotal,
          totalPaid,
          changeAmount,
          itemCount: cart.lines.length,
          paymentStatus,
        },
      });

      // Clean up cart manual discount
      PosCartService.cartManualDiscountStore.delete(cart.id);

      return {
        salesOrderId: salesOrder.id,
        orderNumber: salesOrder.orderNumber,
        invoiceNumber: salesInvoice.invoiceNumber,
        status: salesOrder.status,
        paymentStatus: salesOrder.paymentStatus,
        totalAmount: salesOrder.totalAmount,
        grandTotal: salesOrder.totalAmount,
        paidAmount: salesOrder.paidAmount,
        diningType: isRestaurantOutlet ? salesOrder.diningType : null,
        queueNumber: isRestaurantOutlet ? salesOrder.queueNumber : null,
        formattedQueueNumber: (isRestaurantOutlet && salesOrder.queueNumber) ? `#${String(salesOrder.queueNumber).padStart(3, '0')}` : null,
        outstandingAmount: salesInvoice.outstandingAmount,
        changeAmount: salesOrder.changeAmount,
        cartId: cart.id,
      };
    });
  }

  // -------------------------------------------------------------------------
  // VOID SALE (M3-010)
  // -------------------------------------------------------------------------

  async voidSale(organizationId: string, cashierUserId: string, dto: VoidSaleDto, activeOutletId?: string, actorPermissions?: string[]) {
    let supervisorAuth: { authorized: boolean; supervisor?: { id: string; displayName: string } } = { authorized: true };
    // ANM-30/31: kebijakan POS & pemberi persetujuan mengikuti outlet pesanan
    const voidScope = await this.db.salesOrder.findFirst({ where: { id: dto.salesOrderId, organizationId }, select: { outletId: true } });
    const policy = await this.companyService.getPosAuthorizationPolicy(organizationId, voidScope?.outletId);
    // Izin RBAC `pos.void` = boleh void mandiri bila kebijakan tidak mewajibkan PIN; tanpa izin itu
    // (mis. kasir) void tetap bisa, tetapi selalu wajib PIN pemberi persetujuan.
    const lacksVoidPermission = Array.isArray(actorPermissions) && !actorPermissions.includes('pos.void');
    if (policy.voidRefund?.required || lacksVoidPermission || dto.supervisorPin) {
      if (lacksVoidPermission && !policy.voidRefund?.required && !dto.supervisorPin) {
        throw new ForbiddenException('Void Transaksi Gagal: Anda tidak memiliki izin void (pos.void). Minta PIN supervisor/pemberi persetujuan untuk melanjutkan.');
      }
      const allowedRoles = policy.voidRefund?.allowedRoleCodes || ['OWNER', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
      supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { outletId: voidScope?.outletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Void Transaksi Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
    }

    return this.db.$transaction(async (tx) => {
      const order = await tx.salesOrder.findFirst({
        where: { id: dto.salesOrderId, organizationId },
        include: {
          outlet: true,
          lines: {
            include: {
              product: {
                include: {
                  bomParent: {
                    include: { items: { include: { product: true } } },
                  },
                },
              },
            },
          },
          invoices: {
            include: {
              payments: { select: { id: true, paymentNumber: true, status: true, salesOrderId: true, amount: true } },
              arAllocations: { select: { id: true, amount: true, creditNoteId: true, salesPayment: { select: { salesOrderId: true } } } },
            },
          },
          payments: true,
          returns: { include: { lines: true } },
          salesChannel: true,
          kitchenTickets: true,
        },
      });

      if (!order) {
        throw new NotFoundException(`Sales order ${dto.salesOrderId} not found`);
      }

      if (activeOutletId && activeOutletId !== 'ALL' && order.outletId && order.outletId !== activeOutletId) {
        throw new BadRequestException(
          `Pesanan Penjualan ${order.orderNumber} diterbitkan di outlet lain. Pembatalan/Void hanya dapat diproses pada outlet aktif yang bersangkutan.`,
        );
      }

      if (order.status === 'VOIDED') {
        throw new BadRequestException('Pesanan Penjualan ini sudah berstatus VOIDED (Dibatalkan).');
      }

      // ANM-39: faktur order yang masih punya pembayaran piutang (dicatat pada faktur, bukan pada order) atau
      // alokasi nota kredit tidak boleh ikut di-void diam-diam; dulu faktur jadi VOIDED sementara pembayarannya
      // tetap COMPLETED. Pembayaran yang terikat ke order (POS / pembayaran awal penjualan langsung) tetap di-void
      // otomatis seperti sebelumnya. Selaras dengan aturan void faktur (Batal Bayar dulu).
      const blockingInvoices = (order.invoices || [])
        .filter((inv) => inv.status !== 'VOIDED')
        .map((inv) => {
          const arPayments = (inv.payments || []).filter((p) => p.status === 'COMPLETED' && p.salesOrderId !== order.id);
          const allocations = (inv.arAllocations || []).filter(
            (a) => a.creditNoteId || a.salesPayment?.salesOrderId !== order.id,
          );
          return { inv, arPayments, allocations };
        })
        .filter((x) => x.arPayments.length > 0 || x.allocations.length > 0);
      if (blockingInvoices.length > 0) {
        const detail = blockingInvoices
          .map(({ inv, arPayments, allocations }) => {
            const parts: string[] = [];
            if (arPayments.length > 0) parts.push(`pembayaran ${arPayments.map((p) => p.paymentNumber).join(', ')}`);
            const cnCount = allocations.filter((a) => a.creditNoteId).length;
            if (cnCount > 0) parts.push(`${cnCount} alokasi nota kredit`);
            return `${inv.invoiceNumber} (${parts.join('; ') || 'alokasi pembayaran'})`;
          })
          .join(', ');
        throw new BadRequestException(
          `Pesanan ${order.orderNumber} tidak dapat di-void karena fakturnya masih memiliki pembayaran/alokasi aktif: ${detail}. Lakukan Batal Bayar (Void Payment) / lepas alokasi nota kredit terlebih dahulu.`,
        );
      }

      if (order.status === 'REFUNDED' || (order.returns && order.returns.length > 0)) {
        throw new BadRequestException(
          `Pesanan Penjualan ${order.orderNumber} tidak dapat di-VOID karena telah memiliki riwayat retur/refund barang. Silakan lakukan proses retur sisa barang jika ingin mengembalikan barang lainnya.`,
        );
      }

      // 2. Void Order, Invoices, Payments
      const voidBy = supervisorAuth.supervisor?.displayName || cashierUserId;
      await tx.salesOrder.update({
        where: { id: order.id },
        data: {
          status: 'VOIDED',
          paymentStatus: 'UNPAID',
          // Preserve discountAmount, loyaltyDiscountAmount, voucherCode for audit and history tracking
          voidReason: dto.reason,
          voidedById: supervisorAuth.supervisor?.id ?? cashierUserId,
          notes: `${order.notes || ''} [BATAL/VOID: ${dto.reason} oleh ${voidBy}]`,
        },
      });

      // Revert promotion usages quota without deleting historical record
      const promoUsages = await tx.promotionUsage.findMany({
        where: { salesOrderId: order.id },
      });
      for (const u of promoUsages) {
        await tx.promotion.update({
          where: { id: u.promotionId },
          data: { currentUsageCount: { decrement: 1 } },
        }).catch(() => {});
      }

      // Revert unique voucher serial if one was redeemed
      await tx.promotionVoucherCode.updateMany({
        where: { organizationId, salesOrderId: order.id, status: 'REDEEMED' },
        data: {
          status: 'AVAILABLE',
          redeemedAt: null,
          redeemedByCustomerId: null,
          salesOrderId: null,
          salesInvoiceId: null,
          posCartId: null,
        },
      });

      // Rollback Member Loyalty Points (Both Earned and Redeemed)
      if (order.customerId) {
        let cust = await tx.customer.findUnique({ where: { id: order.customerId } });
        if (cust) {
          // A. Rollback EARNED points (deduct points given on this transaction)
          if (order.loyaltyPointsEarned && order.loyaltyPointsEarned > 0) {
            const ptsEarned = Number(order.loyaltyPointsEarned);
            const newRedeemable = Math.max(0, cust.redeemablePoints - ptsEarned);
            const newTierPeriod = Math.max(0, cust.tierPeriodPoints - ptsEarned);
            const newTotalEarned = Math.max(0, cust.totalEarnedPoints - ptsEarned);

            cust = await tx.customer.update({
              where: { id: cust.id },
              data: {
                redeemablePoints: newRedeemable,
                tierPeriodPoints: newTierPeriod,
                totalEarnedPoints: newTotalEarned,
                loyaltyPoints: Math.round(newRedeemable),
              },
            });

            await tx.loyaltyPointLedger.create({
              data: {
                organizationId,
                customerId: cust.id,
                salesOrderId: order.id,
                type: 'MANUAL_ADJUSTMENT',
                points: -ptsEarned,
                pointBalanceAfter: newRedeemable,
                tierPeriodBalanceAfter: newTierPeriod,
                referenceDocNumber: order.orderNumber,
                notes: `Pembatalan (Void) perolehan ${ptsEarned} poin dari transaksi #${order.orderNumber}`,
              },
            });
          }

          // B. Rollback REDEEMED points (restore points redeemed back to member balance)
          const redeemLedgers = await tx.loyaltyPointLedger.findMany({
            where: {
              salesOrderId: order.id,
              type: 'REDEEM',
            },
          });
          const totalPointsRedeemed = redeemLedgers.reduce((sum, l) => sum + Math.abs(l.points), 0);

          if (totalPointsRedeemed > 0) {
            const newRedeemable = cust.redeemablePoints + totalPointsRedeemed;
            const newLifetimeRedeemed = Math.max(0, cust.lifetimeRedeemedPoints - totalPointsRedeemed);

            cust = await tx.customer.update({
              where: { id: cust.id },
              data: {
                redeemablePoints: newRedeemable,
                lifetimeRedeemedPoints: newLifetimeRedeemed,
                loyaltyPoints: Math.round(newRedeemable),
              },
            });

            await tx.loyaltyPointLedger.create({
              data: {
                organizationId,
                customerId: cust.id,
                salesOrderId: order.id,
                type: 'MANUAL_ADJUSTMENT',
                points: totalPointsRedeemed,
                pointBalanceAfter: newRedeemable,
                tierPeriodBalanceAfter: cust.tierPeriodPoints,
                referenceDocNumber: order.orderNumber,
                notes: `Pengembalian ${totalPointsRedeemed} poin loyalti yang terpotong karena Void transaksi #${order.orderNumber}`,
              },
            });
          }
        }
      }

      if (order.invoices && order.invoices.length > 0) {
        const invIds = order.invoices.map((i) => i.id);
        for (const inv of order.invoices) {
          await tx.salesInvoice.update({
            where: { id: inv.id },
            data: {
              status: 'VOIDED',
              outstandingAmount: 0,
              // Keep invoice discountAmount for history and reporting
              notes: `${inv.notes || ''} [BATAL/VOID: ${dto.reason} oleh ${voidBy}]`,
            },
          });
        }
        await tx.customerDebt.updateMany({
          where: { salesInvoiceId: { in: invIds } },
          data: { status: 'VOIDED', remainingAmount: 0 },
        });
      }

      await tx.salesPayment.updateMany({
        where: { salesOrderId: order.id },
        data: {
          status: 'VOIDED',
        },
      });

      // ANM-37: aturan restoran (tanpa restock, catat food waste) hanya untuk order POS restoran.
      // Order backoffice (SO TOP / penjualan langsung) berupa barang jadi yang tidak masuk dapur, jadi stoknya
      // dikembalikan seperti retail.
      const isBackofficeOrder = order.orderType === 'TOP_CREDIT' || order.orderType === 'DIRECT_SALE';
      const isRestaurantOrder = order.outlet?.outletType === 'RESTAURANT' && !isBackofficeOrder;

      if (isRestaurantOrder) {
        // Mark any kitchen ticket items & salesOrderLines as VOIDED
        if (order.kitchenTickets && order.kitchenTickets.length > 0) {
          const ticketIds = order.kitchenTickets.map((kt) => kt.id);
          await tx.kitchenTicketItem.updateMany({
            where: { ticketId: { in: ticketIds } },
            data: { status: 'VOIDED' },
          });
        }
        await tx.salesOrderLine.updateMany({
          where: { salesOrderId: order.id },
          data: { kitchenStatus: 'VOIDED' },
        });
        if (order.tableId) {
          await tx.restaurantTable.updateMany({
            where: { id: order.tableId, currentOrderId: order.id },
            data: {
              status: 'CLEANING',
              currentOrderId: null,
              occupiedSince: null,
            },
          });
        }

        // M12-019: RESTAURANT NO AUTO-RESTOCK RULE
        // Do NOT auto-restock inventory on Restaurant Void after payment/cooking; log to FoodWasteLog instead.
        for (const line of order.lines) {
          if (line.quantity <= 0 || line.kitchenStatus === 'VOIDED') continue;

          let unitCost = Number(line.unitCost || line.product?.basePurchasePrice || 0);
          const rawBom = (line.product as any)?.bomParent;
          if (rawBom && rawBom.bomType === 'KIT' && rawBom.items?.length) {
            const bomCost = await this.inventoryService.kitBomUnitCost(tx, rawBom);
            if (bomCost > 0) unitCost = bomCost;
          }

          await tx.foodWasteLog.create({
            data: {
              organizationId,
              outletId: order.outletId,
              warehouseId: order.warehouseId,
              salesOrderId: order.orderNumber,
              productId: line.productId,
              variantId: line.variantId ?? null,
              lotId: await this.inventoryService.resolveConsumedLotId(tx, organizationId, line.id, line.productId, line.lotId),
              quantity: line.quantity,
              unitCost,
              totalCost: line.quantity * unitCost,
              reason: `[VOID TRANSAKSI #${order.orderNumber}] ${dto.reason}`,
              loggedByUserId: supervisorAuth.supervisor?.id ?? cashierUserId,
            },
          });
        }
      } else {
        // 3. ANM-38: balik mutasi keluar yang benar-benar dicatat untuk order ini (per lot, termasuk alokasi FEFO
        // yang terpecah & komponen KIT), menggantikan restock per baris yang hanya memakai line.lotId.
        await this.inventoryService.reverseDocumentOutflows(tx, organizationId, cashierUserId, {
          warehouseId: order.warehouseId,
          referenceId: order.orderNumber,
          sourceReferenceTypes: ['POS_SALE', 'SALES_ORDER'],
          reversalReferenceType: 'POS_VOID',
          notes: `Void order ${order.orderNumber}: ${dto.reason}`,
        });
        // Data seed lama mencatat referensi mutasi dengan ID order (bukan nomor order).
        await this.inventoryService.reverseDocumentOutflows(tx, organizationId, cashierUserId, {
          warehouseId: order.warehouseId,
          referenceId: order.id,
          sourceReferenceTypes: ['POS_SALE', 'SALES_ORDER'],
          reversalReferenceType: 'POS_VOID',
          notes: `Void order ${order.orderNumber}: ${dto.reason}`,
        });
        // Penjualan langsung: stok dimiliki faktur. Faktur yang ikut di-void bersama order dikembalikan stoknya di sini
        // (dulu faktur hanya ditandai VOIDED tanpa restock).
        for (const inv of order.invoices || []) {
          if (inv.status === 'VOIDED' || !inv.warehouseId) continue;
          await this.inventoryService.reverseDocumentOutflows(tx, organizationId, cashierUserId, {
            warehouseId: inv.warehouseId,
            referenceId: inv.invoiceNumber,
            sourceReferenceTypes: ['SALES_INVOICE'],
            reversalReferenceType: 'VOID_SALES_INVOICE',
            notes: `Batal Faktur ${inv.invoiceNumber} via void order ${order.orderNumber} (Restock)`,
          });
        }
      }

      await this.audit.record({
        organizationId,
        actorUserId: cashierUserId,
        action: 'pos.sale.void',
        entityType: 'SalesOrder',
        entityId: order.id,
        metadata: {
          orderNumber: order.orderNumber,
          reason: dto.reason,
          authorizedBy: supervisorAuth.supervisor?.displayName,
        },
      });

      return {
        message: `Order ${order.orderNumber} successfully voided`,
        salesOrderId: order.id,
        orderNumber: order.orderNumber,
        status: 'VOIDED',
      };
    });
  }

  // -------------------------------------------------------------------------
  // PROCESS RETURN / REFUND (M3-010)
  // -------------------------------------------------------------------------

  async processReturn(organizationId: string, cashierUserId: string, dto: ReturnSaleDto, activeOutletId?: string, actorPermissions?: string[]) {
    let supervisorAuth: { authorized: boolean; supervisor?: { id: string; displayName: string } } = { authorized: true };
    // ANM-30/31: kebijakan & pemberi persetujuan mengikuti outlet pesanan yang diretur
    const returnScope = await this.db.salesOrder.findFirst({ where: { id: dto.salesOrderId, organizationId }, select: { outletId: true, orderType: true } });
    const approvalPolicy = await this.companyService.getApprovalSettingsPolicy(organizationId, returnScope?.outletId);
    // ANM-41: retur atas transaksi kasir POS mengikuti kartu "Void Transaksi & Retur Kasir" (posAuth.voidRefund);
    // retur atas pesanan backoffice (SO TOP / penjualan langsung) mengikuti kartu "Retur Penjualan" (salesReturn).
    const isBackofficeOrder = returnScope?.orderType === 'TOP_CREDIT' || returnScope?.orderType === 'DIRECT_SALE';
    const returnRule = isBackofficeOrder
      ? approvalPolicy.salesReturn
      : (await this.companyService.getPosAuthorizationPolicy(organizationId, returnScope?.outletId))?.voidRefund;
    const returnRequired = !!returnRule?.required;
    // Izin RBAC `pos.return` = boleh retur mandiri bila kebijakan tidak mewajibkan PIN; tanpa izin itu tetap wajib PIN.
    const lacksReturnPermission = Array.isArray(actorPermissions) && !actorPermissions.includes('pos.return');

    if (returnRequired || lacksReturnPermission || dto.supervisorPin) {
      if (lacksReturnPermission && !returnRequired && !dto.supervisorPin) {
        throw new ForbiddenException('Retur Penjualan Gagal: Anda tidak memiliki izin retur (pos.return). Minta PIN supervisor/pemberi persetujuan untuk melanjutkan.');
      }
      const allowedRoles: string[] = returnRule?.allowedRoleCodes?.length ? returnRule.allowedRoleCodes : ['OWNER', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
      supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { outletId: returnScope?.outletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Retur Penjualan Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
    }

    return this.db.$transaction(async (tx) => {
      const order = await tx.salesOrder.findFirst({
        where: { id: dto.salesOrderId, organizationId, status: 'COMPLETED' },
        include: {
          outlet: true,
          lines: {
            include: {
              product: {
                include: {
                  bomParent: {
                    include: { items: { include: { product: true } } },
                  },
                },
              },
            },
          },
          invoices: true,
          payments: true,
          returns: { include: { lines: true } },
          salesChannel: true,
        },
      });

      if (!order) {
        throw new NotFoundException(`Sales order ${dto.salesOrderId} not found or not eligible for return`);
      }

      if (activeOutletId && activeOutletId !== 'ALL' && order.outletId && order.outletId !== activeOutletId) {
        throw new BadRequestException(
          `Pesanan Penjualan ${order.orderNumber} dibuat di outlet lain. Retur penjualan hanya dapat diproses pada outlet aktif yang bersangkutan.`,
        );
      }

      let totalRefundAmount = 0;
      const outletTz = order.outlet?.timezone || DEFAULT_OUTLET_TIMEZONE;
      const { dateStr } = getStartAndEndOfDayInTimezone(new Date(), outletTz);
      const returnCount = await tx.salesReturn.count({ where: { organizationId } });
      const returnNumber = `RET-${dateStr}-${(returnCount + 1).toString().padStart(4, '0')}`;

      // Create SalesReturn header
      const salesReturn = await tx.salesReturn.create({
        data: {
          organizationId,
          outletId: order.outletId,
          warehouseId: order.warehouseId,
          salesOrderId: order.id,
          posSessionId: order.posSessionId,
          cashierUserId,
          returnNumber,
          returnDate: new Date(),
          reason: dto.reason,
          refundPaymentMethodId: dto.refundPaymentMethodId ?? null,
          authorizedBySupervisorId: supervisorAuth.supervisor?.id ?? null,
          status: 'COMPLETED',
        },
      });

      // Create Return Lines & reverse inventory
      for (const retItem of dto.lines) {
        const orderLine = order.lines.find((l) => l.id === retItem.salesOrderLineId);
        if (!orderLine) {
          throw new BadRequestException(`Order line ${retItem.salesOrderLineId} not found on this order`);
        }

        const alreadyReturned = (order.returns || []).reduce((sum, ret) => {
          const lineReturns =
            ret.lines?.filter(
              (rl) =>
                rl.productId === orderLine.productId &&
                (rl.variantId || null) === (orderLine.variantId || null) &&
                (rl.lotId || null) === (orderLine.lotId || null),
            ) || [];
          return sum + lineReturns.reduce((s, rl) => s + rl.quantity, 0);
        }, 0);

        const maxReturnable = Math.max(0, orderLine.quantity - alreadyReturned);

        if (retItem.quantity > maxReturnable) {
          throw new BadRequestException(
            `Jumlah retur (${retItem.quantity}) melebihi sisa Qty yang dapat di-retur (${maxReturnable}) untuk produk ${orderLine.product.name}.`,
          );
        }

        // Calculate effective unit refund amount (including tax and discounts)
        const lineTotalWithTax = (Number(orderLine.subtotal) || 0) + (Number(orderLine.taxAmount) || 0);
        const unitEffectivePrice = orderLine.quantity > 0 ? (lineTotalWithTax / orderLine.quantity) : orderLine.unitPrice;
        const lineRefund = Number((unitEffectivePrice * retItem.quantity).toFixed(2));
        totalRefundAmount += lineRefund;

        // ANM-38: baris tanpa lot (alokasi FEFO otomatis) → lot diambil dari mutasi keluar asli order/faktur,
        // supaya retur kembali ke lot yang dipotong (bukan "tanpa lot").
        let returnLotId: string | null = orderLine.lotId ?? null;
        if (!returnLotId && (orderLine.product as any)?.isLotTracked) {
          const consumedMv = await tx.stockMovement.findFirst({
            where: {
              organizationId,
              warehouseId: order.warehouseId,
              productId: orderLine.productId,
              variantId: orderLine.variantId ?? null,
              referenceId: { in: [order.orderNumber, order.id, ...(order.invoices || []).map((i) => i.invoiceNumber)] },
              quantity: { lt: 0 },
              lotId: { not: null },
            },
            orderBy: { createdAt: 'desc' },
            select: { lotId: true },
          });
          returnLotId = consumedMv?.lotId ?? null;
        }

        await tx.salesReturnLine.create({
          data: {
            salesReturnId: salesReturn.id,
            productId: orderLine.productId,
            variantId: orderLine.variantId || null,
            lotId: returnLotId,
            uomId: orderLine.uomId,
            quantity: retItem.quantity,
            unitPrice: orderLine.unitPrice,
            subtotal: lineRefund,
          },
        });

        // ANM-37: aturan restoran (tanpa restock) hanya untuk order POS restoran, bukan SO TOP / penjualan langsung.
        const isRestaurantOrder =
          order.outlet?.outletType === 'RESTAURANT' && order.orderType !== 'TOP_CREDIT' && order.orderType !== 'DIRECT_SALE';

        if (isRestaurantOrder) {
          // M12-019: RESTAURANT NO AUTO-RESTOCK RULE ON RETURN
          // Do NOT auto-restock inventory on Restaurant Return; log to FoodWasteLog instead.
          let unitCost = Number(orderLine.unitCost || orderLine.product?.basePurchasePrice || 0);
          const rawBom = (orderLine.product as any)?.bomParent;
          if (rawBom && rawBom.bomType === 'KIT' && rawBom.items?.length) {
            const bomCost = await this.inventoryService.kitBomUnitCost(tx, rawBom);
            if (bomCost > 0) unitCost = bomCost;
          }

          await tx.foodWasteLog.create({
            data: {
              organizationId,
              outletId: order.outletId,
              warehouseId: order.warehouseId,
              salesOrderId: order.orderNumber,
              productId: orderLine.productId,
              variantId: orderLine.variantId ?? null,
              lotId: await this.inventoryService.resolveConsumedLotId(tx, organizationId, orderLine.id, orderLine.productId, orderLine.lotId),
              quantity: retItem.quantity,
              unitCost,
              totalCost: retItem.quantity * unitCost,
              reason: `[RETUR PELANGGAN #${returnNumber}] ${dto.reason}`,
              loggedByUserId: supervisorAuth.supervisor?.id ?? cashierUserId,
            },
          });
        } else if (orderLine.product.type === 'STORABLE') {
          // Restock inventory via append-only StockMovement in Base UOM (RETAIL MODE ONLY)
          // ANM-05: pakai snapshot rasio baris (data lama: master)
          const returnQtyInBase =
            retItem.quantity *
            (await this.inventoryService.lineUomRatio(tx, orderLine.product, orderLine.uomId, (orderLine as any).uomRatio));

          // ANM-38: lewat recordMovement → saldo lot dibuat bila belum ada & HPP rata-rata diperbarui
          // (dulu saldo hanya diperbarui bila baris saldo sudah ada, sehingga stok bisa "hilang" dari saldo).
          await this.inventoryService.recordMovement(
            organizationId,
            cashierUserId,
            {
              warehouseId: order.warehouseId,
              productId: orderLine.productId,
              variantId: orderLine.variantId ?? undefined,
              lotId: returnLotId ?? undefined,
              movementType: 'IN',
              quantity: returnQtyInBase,
              unitCost: Number(orderLine.unitCost || 0),
              referenceType: 'POS_RETURN',
              referenceId: returnNumber,
              notes: `Customer return ${returnNumber}: ${dto.reason}`,
            } as any,
            tx,
          );
        }
      }

      // Update total refund amount on header
      await tx.salesReturn.update({
        where: { id: salesReturn.id },
        data: {
          refundAmount: totalRefundAmount,
        },
      });

      // Check if all items on the order have been returned
      const totalOrderedQty = order.lines.reduce((s, l) => s + l.quantity, 0);
      const allReturns = await tx.salesReturn.findMany({
        where: { salesOrderId: order.id },
        include: { lines: true },
      });
      const totalReturnedQty = allReturns.reduce((sum, r) => {
        return sum + (r.lines?.reduce((s, l) => s + l.quantity, 0) || 0);
      }, 0);

      const isFullReturn = totalReturnedQty >= totalOrderedQty;

      if (isFullReturn) {
        await tx.salesOrder.update({
          where: { id: order.id },
          data: {
            status: 'REFUNDED',
            paymentStatus: 'UNPAID',
            discountAmount: 0,
            loyaltyDiscountAmount: 0,
            voucherCode: null,
          },
        });

        await tx.salesOrderLine.updateMany({
          where: { salesOrderId: order.id },
          data: { discountAmount: 0 },
        });

        // Revert promotion / discount usages upon full refund
        const promoUsages = await tx.promotionUsage.findMany({
          where: { salesOrderId: order.id },
        });
        for (const u of promoUsages) {
          await tx.promotion.update({
            where: { id: u.promotionId },
            data: { currentUsageCount: { decrement: 1 } },
          }).catch(() => {});
        }
        await tx.promotionUsage.deleteMany({
          where: { salesOrderId: order.id },
        });

        // Revert unique voucher serial if one was redeemed
        await tx.promotionVoucherCode.updateMany({
          where: { organizationId, salesOrderId: order.id, status: 'REDEEMED' },
          data: {
            status: 'AVAILABLE',
            redeemedAt: null,
            redeemedByCustomerId: null,
            salesOrderId: null,
            salesInvoiceId: null,
            posCartId: null,
          },
        });

        // Revert redeemed loyalty points if any
        if (order.customerId && (order as any).loyaltyPointsRedeemed && (order as any).loyaltyPointsRedeemed > 0) {
          const cust = await tx.customer.findUnique({ where: { id: order.customerId } });
          if (cust) {
            const pts = Number((order as any).loyaltyPointsRedeemed);
            await tx.customer.update({
              where: { id: cust.id },
              data: {
                redeemablePoints: cust.redeemablePoints + pts,
                lifetimeRedeemedPoints: Math.max(0, cust.lifetimeRedeemedPoints - pts),
              },
            });
            await tx.loyaltyPointLedger.create({
              data: {
                organizationId,
                customerId: cust.id,
                salesOrderId: order.id,
                type: 'MANUAL_ADJUSTMENT',
                points: pts,
                pointBalanceAfter: cust.redeemablePoints + pts,
                notes: `Pengembalian ${pts} poin loyalti karena pembatalan/retur penuh transaksi #${order.orderNumber}`,
              },
            });
          }
        }

        // For POS direct sales, mark linked invoice as VOIDED / REFUNDED and clear discount
        if (order.invoices && order.invoices.length > 0) {
          for (const inv of order.invoices) {
            await tx.salesInvoice.update({
              where: { id: inv.id },
              data: {
                status: 'VOIDED',
                outstandingAmount: 0,
                discountAmount: 0,
                notes: `${inv.notes || ''} [RETUR PENUH #${returnNumber}: ${dto.reason}]`,
              },
            });
            await tx.customerDebt.updateMany({
              where: { salesInvoiceId: inv.id },
              data: { status: 'CANCELLED' as any, remainingAmount: 0 },
            });
          }
        }
      } else {
        // Partial Return: Zero out remaining discounts to protect promo integrity
        await tx.salesOrder.update({
          where: { id: order.id },
          data: {
            discountAmount: 0,
            loyaltyDiscountAmount: 0,
            voucherCode: null,
          },
        });
        await tx.salesOrderLine.updateMany({
          where: { salesOrderId: order.id },
          data: { discountAmount: 0 },
        });

        if (order.invoices && order.invoices.length > 0) {
          for (const inv of order.invoices) {
            await tx.salesInvoice.update({
              where: { id: inv.id },
              data: {
                discountAmount: 0,
                notes: `${inv.notes || ''} [RETUR SEBAGIAN #${returnNumber}: -Rp ${totalRefundAmount.toLocaleString('id-ID')}]`,
              },
            });

            const debts = await tx.customerDebt.findMany({ where: { salesInvoiceId: inv.id } });
            for (const d of debts) {
              const newRem = Math.max(0, d.remainingAmount - totalRefundAmount);
              const newStat = newRem <= 0 ? 'PAID' : d.status;
              await tx.customerDebt.update({
                where: { id: d.id },
                data: {
                  remainingAmount: newRem,
                  status: newStat as any,
                  notes: `${d.notes || ''} [RETUR SEBAGIAN #${returnNumber}: -Rp ${totalRefundAmount.toLocaleString('id-ID')}]`,
                },
              });
            }
          }
        }
      }

      // Record refund payment line for cashier shift reconciliation if paid via payment method
      if (!dto.refundAsCreditNote) {
        let refundPmId = dto.refundPaymentMethodId;
        if (!refundPmId) {
          refundPmId = order.payments?.[0]?.paymentMethodId;
        }
        if (!refundPmId) {
          const defaultCash = await tx.paymentMethod.findFirst({
            where: { organizationId, type: 'CASH', isActive: true },
          });
          refundPmId = defaultCash?.id;
        }

        if (refundPmId) {
          const payCount = await tx.salesPayment.count({ where: { organizationId } });
          const refPayNumber = `PAY-REF-${dateStr}-${(payCount + 1).toString().padStart(4, '0')}`;
          await tx.salesPayment.create({
            data: {
              organizationId,
              outletId: order.outletId,
              salesOrderId: order.id,
              salesInvoiceId: order.invoices?.[0]?.id || null,
              paymentMethodId: refundPmId,
              cashierUserId,
              posSessionId: order.posSessionId,
              paymentNumber: refPayNumber,
              paymentDate: new Date(),
              amount: -Math.abs(totalRefundAmount),
              status: 'COMPLETED',
              notes: `Pengembalian Dana Retur #${returnNumber} (${dto.reason})`,
            },
          });
        }
      }

      let creditNoteCreated = null;
      if (dto.refundAsCreditNote && order.customerId) {
        const cnCount = await tx.creditNote.count({ where: { organizationId } });
        const creditNoteNumber = `CN-${dateStr}-${(cnCount + 1).toString().padStart(4, '0')}`;
        creditNoteCreated = await tx.creditNote.create({
          data: {
            organizationId,
            outletId: order.outletId,
            customerId: order.customerId,
            salesInvoiceId: order.invoices?.[0]?.id ?? null,
            creditNoteNumber,
            creditDate: new Date(),
            reason: `Refund Retur Penjualan ${returnNumber}: ${dto.reason}`,
            subtotal: totalRefundAmount,
            taxAmount: 0,
            totalAmount: totalRefundAmount,
            appliedAmount: 0,
            remainingAmount: totalRefundAmount,
            status: 'APPROVED',
            approvedBySupervisorId: supervisorAuth.supervisor?.id ?? null,
            notes: `Auto-generated from sales return ${returnNumber}`,
            lines: {
              create: dto.lines.map((l) => ({
                description: `Retur Produk (Order #${order.orderNumber})`,
                quantity: l.quantity,
                unitPrice: totalRefundAmount / (l.quantity || 1),
                subtotal: totalRefundAmount,
              })),
            },
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId: cashierUserId,
        action: 'pos.sale.return',
        entityType: 'SalesReturn',
        entityId: salesReturn.id,
        metadata: {
          returnNumber,
          orderNumber: order.orderNumber,
          refundAmount: totalRefundAmount,
          reason: dto.reason,
          creditNoteId: creditNoteCreated?.id ?? null,
          creditNoteNumber: creditNoteCreated?.creditNoteNumber ?? null,
        },
      });

      return {
        salesReturnId: salesReturn.id,
        returnNumber,
        orderNumber: order.orderNumber,
        refundAmount: totalRefundAmount,
        creditNoteId: creditNoteCreated?.id ?? null,
        creditNoteNumber: creditNoteCreated?.creditNoteNumber ?? null,
        status: 'COMPLETED',
      };
    });
  }

  // -------------------------------------------------------------------------
  // REPRINT RECEIPT WITH AUDIT (M3-011, M3-018)
  // -------------------------------------------------------------------------

  async reprintReceipt(organizationId: string, cashierUserId: string, dto: ReprintReceiptDto) {
    const receipt = await this.receiptService.generateReceipt(organizationId, dto.salesOrderId, true);

    await this.audit.record({
      organizationId,
      actorUserId: cashierUserId,
      action: 'pos.receipt.reprint',
      entityType: 'SalesOrder',
      entityId: dto.salesOrderId,
      metadata: {
        orderNumber: receipt.metadata.orderNumber,
        copyLabel: receipt.metadata.copyLabel,
        reason: dto.reason,
      },
    });

    return receipt;
  }

  // -------------------------------------------------------------------------
  // QUERY SALES ORDERS
  // -------------------------------------------------------------------------

  async getOrderById(organizationId: string, orderId: string) {
    const order = await this.db.salesOrder.findFirst({
      where: { id: orderId, organizationId },
      include: {
        outlet: true,
        warehouse: true,
        register: true,
        cashier: { select: { id: true, displayName: true, email: true } },
        customer: true,
        salesChannel: true,
        lines: {
          include: {
            product: true,
            uom: true,
            lot: true,
            variant: {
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
              },
            },
          },
        },
        invoices: {
          include: {
            creditNotes: true,
          },
        },
        payments: {
          include: { paymentMethod: true },
        },
        returns: {
          include: {
            lines: { include: { product: true } },
            refundPaymentMethod: true,
            authorizedBySupervisor: { select: { id: true, displayName: true, email: true } },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    if (order.status === 'COMPLETED' && order.returns && order.returns.length > 0) {
      const totalOrderedQty = order.lines.reduce((s, l) => s + l.quantity, 0);
      const totalReturnedQty = order.returns.reduce((sum, r) => sum + (r.lines?.reduce((s, l) => s + l.quantity, 0) || 0), 0);
      if (totalReturnedQty >= totalOrderedQty && totalOrderedQty > 0) {
        order.status = 'REFUNDED' as any;
        this.db.salesOrder.update({ where: { id: order.id }, data: { status: 'REFUNDED' } }).catch(() => {});
      }
    }

    return order;
  }

  async listOrders(organizationId: string, query?: any) {
    const where: any = { organizationId };

    if (query?.customerId && query.customerId !== 'ALL' && query.customerId !== '') {
      where.customerId = query.customerId;
    }
    if (query?.warehouseId) where.warehouseId = query.warehouseId;
    if (query?.posSessionId) where.posSessionId = query.posSessionId;
    if (query?.status && query.status !== 'ALL') where.status = query.status;
    if (query?.outletId) {
      where.outletId = query.outletId;
    } else if (query?.allowedOutletIds && query.allowedOutletIds.length > 0) {
      where.outletId = { in: query.allowedOutletIds };
    }

    if (query?.orderType && query.orderType !== 'ALL') {
      where.orderType = query.orderType;
    }

    if (query?.uninvoicedOnly === 'true' || query?.uninvoicedOnly === true) {
      if (!where.status) {
        where.status = { not: 'VOIDED' };
      }
      where.invoices = {
        none: {
          status: { not: 'VOIDED' },
        },
      };
      // Only include TOP orders or UNPAID/PARTIALLY_PAID orders
      where.OR = [
        { orderType: 'TOP_CREDIT' },
        { paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] } },
      ];
    }

    const orders = await this.db.salesOrder.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        register: { select: { id: true, name: true } },
        cashier: { select: { id: true, displayName: true } },
        salesChannel: { select: { id: true, name: true, code: true, channelType: true } },
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            allowTop: true,
            paymentTerm: { select: { name: true, dueDays: true } },
          },
        },
        payments: { include: { paymentMethod: true } },
        returns: { include: { lines: true } },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            totalAmount: true,
            paidAmount: true,
            outstandingAmount: true,
            dueDate: true,
          },
        },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            uom: { select: { id: true, name: true } },
            lot: { select: { id: true, lotNumber: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return orders.map((order) => {
      if (order.status === 'COMPLETED' && order.returns && order.returns.length > 0) {
        const totalOrderedQty = order.lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
        const totalReturnedQty = order.returns.reduce(
          (sum, r) => sum + (r.lines ? r.lines.reduce((sl, l) => sl + (Number(l.quantity) || 0), 0) : 0),
          0,
        );
        if (totalReturnedQty >= totalOrderedQty && totalOrderedQty > 0) {
          return { ...order, status: 'REFUNDED' as const };
        }
      }
      return order;
    });
  }


  // -------------------------------------------------------------------------
  // BACK-OFFICE INVOICES & PAYMENTS (M7.3)
  // -------------------------------------------------------------------------

  async listInvoices(organizationId: string, query?: any) {
    const where: any = { organizationId };

    if (query?.customerId) where.customerId = query.customerId;
    if (query?.status && query.status !== 'ALL') where.status = query.status;
    if (query?.outletId) {
      where.outletId = query.outletId;
    } else if (query?.allowedOutletIds && query.allowedOutletIds.length > 0) {
      where.outletId = { in: query.allowedOutletIds };
    }


    const invoices = await this.db.salesInvoice.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, phone: true, email: true, creditLimit: true, allowTop: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            uom: { select: { id: true, name: true } },
          },
        },
        payments: {
          include: {
            paymentMethod: { select: { id: true, name: true, type: true } },
            cashier: { select: { id: true, displayName: true } },
          },
          orderBy: { paymentDate: 'asc' },
        },
        arAllocations: {
          include: {
            salesPayment: {
              include: {
                paymentMethod: { select: { id: true, name: true, type: true } },
                cashier: { select: { id: true, displayName: true } },
              },
            },
          },
          orderBy: { allocatedAt: 'asc' },
        },
        customerDebts: true,
        creditNotes: true,
      },
      orderBy: { invoiceDate: 'desc' },
      take: 100,
    });

    return invoices.map((inv) => {
      const paymentsList = [...(inv.payments || [])];
      const existingPaymentIds = new Set(paymentsList.map((p) => p.id));
      if (inv.arAllocations) {
        for (const alloc of inv.arAllocations) {
          if (alloc.salesPayment && !existingPaymentIds.has(alloc.salesPayment.id)) {
            existingPaymentIds.add(alloc.salesPayment.id);
            paymentsList.push({
              ...alloc.salesPayment,
              amount: alloc.amount || alloc.salesPayment.amount,
            });
          }
        }
      }
      return {
        ...inv,
        payments: paymentsList,
      };
    });
  }

  async getInvoiceById(organizationId: string, id: string) {
    const invoice = await this.db.salesInvoice.findFirst({
      where: { id, organizationId },
      include: {
        outlet: true,
        warehouse: true,
        customer: {
          include: {
            paymentTerm: true,
            memberLevel: true,
          },
        },
        salesOrder: {
          include: {
            cashier: { select: { id: true, displayName: true, email: true } },
            returns: {
              include: {
                lines: { include: { product: true, uom: true } },
              },
            },
            payments: {
              include: {
                paymentMethod: true,
                cashier: { select: { id: true, displayName: true, email: true } },
              },
            },
          },
        },
        lines: {
          include: {
            product: true,
            uom: true,
            lot: true,
          },
        },
        payments: {
          include: {
            paymentMethod: true,
            cashier: { select: { id: true, displayName: true, email: true } },
          },
          orderBy: { paymentDate: 'asc' },
        },
        arAllocations: {
          include: {
            salesPayment: {
              include: {
                paymentMethod: true,
                cashier: { select: { id: true, displayName: true, email: true } },
              },
            },
          },
          orderBy: { allocatedAt: 'asc' },
        },
        customerDebts: {
          include: {
            allocations: true,
          },
        },
        creditNotes: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Sales Invoice ${id} not found`);
    }

    const paymentsList = [...(invoice.payments || [])];
    const existingPaymentIds = new Set(paymentsList.map((p) => p.id));

    if (invoice.salesOrder?.payments) {
      for (const p of invoice.salesOrder.payments) {
        if (!existingPaymentIds.has(p.id)) {
          existingPaymentIds.add(p.id);
          paymentsList.push(p);
        }
      }
    }

    if (invoice.arAllocations) {
      for (const alloc of invoice.arAllocations) {
        if (alloc.salesPayment && !existingPaymentIds.has(alloc.salesPayment.id)) {
          existingPaymentIds.add(alloc.salesPayment.id);
          paymentsList.push({
            ...alloc.salesPayment,
            amount: alloc.amount || alloc.salesPayment.amount,
          });
        }
      }
    }

    const netPaid = paymentsList.reduce((s, p) => s + (p.status !== 'VOIDED' ? Number(p.amount || 0) : 0), 0);
    return {
      ...invoice,
      paidAmount: paymentsList.length > 0 ? Math.max(0, netPaid) : invoice.paidAmount,
      payments: paymentsList,
    };
  }

  async createBackOfficeInvoice(organizationId: string, actorUserId: string, dto: CreateBackOfficeInvoiceDto) {
    // ANM-42: faktur yang menyisakan tagihan = penjualan kredit (piutang) → wajib pelanggan berizin TOP,
    // dalam limit kredit, dan mengikuti kebijakan approval `topTransaction` (sama seperti SO TOP / ANM-34).
    const invoiceTotal = dto.lines.reduce((sum, line) => {
      const lineSubtotal = line.quantity * line.unitPrice - (line.discountAmount || 0);
      const lineTax = line.taxRate ? (lineSubtotal * line.taxRate) / 100 : 0;
      return sum + lineSubtotal + lineTax;
    }, 0);
    const creditAmount = Math.max(0, invoiceTotal - (dto.paidAmount || 0));
    if (creditAmount > 0.01) {
      if (!dto.customerId) {
        throw new BadRequestException('Faktur yang belum lunas (piutang) wajib memilih pelanggan berizin kredit (TOP).');
      }
      await this.customerCredit.assertCreditPurchaseAllowed(organizationId, actorUserId, dto.customerId, creditAmount, {
        outletId: dto.outletId,
        supervisorPin: dto.supervisorPin,
        supervisorUserId: dto.supervisorUserId,
        documentRef: 'DIRECT_INVOICE_CREDIT',
      });
    }

    return this.db.$transaction(async (tx) => {
      if (dto.customerId) {
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, organizationId },
        });
        if (!customer) {
          throw new NotFoundException('Pelanggan tidak ditemukan');
        }
        if (customer.status === 'BLOCKED') {
          throw new BadRequestException(
            `Pelanggan '${customer.name}' sedang DIBLOKIR (BLOCKED). Transaksi penjualan tidak diizinkan.`,
          );
        }
        if (customer.isArchived) {
          throw new BadRequestException(
            `Pelanggan '${customer.name}' telah DIARSIPKAN. Transaksi penjualan tidak diizinkan.`,
          );
        }
      }

      // ANM-36: gudang wajib milik organisasi & outlet transaksi (tanpa cadangan gudang outlet/organisasi lain).
      const boCtx = await resolveBackofficeSalesContext(tx, {
        organizationId,
        actorUserId,
        outletId: dto.outletId,
        warehouseId: dto.warehouseId,
      });
      const resolvedWarehouseId = boCtx.warehouseId;
      const warehouse = { name: boCtx.warehouseName };

      // 1. Calculate line totals
      let subtotal = 0;
      let totalTax = 0;
      let totalDiscount = 0;

      for (const line of dto.lines) {
        const prod = await tx.product.findFirst({
          where: { id: line.productId, organizationId },
          include: { variants: { where: { isActive: true } } },
        });
        // ANM-36: produk wajib milik organisasi (dulu dicari hanya berdasarkan ID).
        if (!prod) {
          throw new BadRequestException('Produk pada baris pesanan tidak ditemukan di organisasi ini.');
        }
        if (prod.canBeSold === false) {
          throw new BadRequestException(`Produk "${prod.name}" tidak diatur sebagai produk yang dapat dijual.`);
        }
        if (prod?.hasVariants && prod.variants.length > 0 && !line.variantId) {
          throw new BadRequestException(
            `Produk "${prod.name}" memiliki varian. Pemilihan varian wajib dilakukan.`,
          );
        }
        const lineSubtotal = line.quantity * line.unitPrice - (line.discountAmount || 0);
        const lineTax = line.taxRate ? (lineSubtotal * line.taxRate) / 100 : 0;
        subtotal += lineSubtotal;
        totalTax += lineTax;
        totalDiscount += line.discountAmount || 0;
      }

      const totalAmount = subtotal + totalTax;
      const paidAmount = dto.paidAmount || 0;
      const outstandingAmount = Math.max(0, totalAmount - paidAmount);

      const status =
        outstandingAmount === 0
          ? 'PAID'
          : paidAmount > 0
          ? 'PARTIALLY_PAID'
          : 'UNPAID';

      // 2. Determine due date from payment terms
      let dueDate: Date | null = null;
      if (dto.dueDate) {
        dueDate = new Date(dto.dueDate);
      } else if (dto.termsOfPayment) {
        const now = new Date();
        if (dto.termsOfPayment === 'NET_7') dueDate = new Date(now.setDate(now.getDate() + 7));
        else if (dto.termsOfPayment === 'NET_14') dueDate = new Date(now.setDate(now.getDate() + 14));
        else if (dto.termsOfPayment === 'NET_30') dueDate = new Date(now.setDate(now.getDate() + 30));
        else if (dto.termsOfPayment === 'NET_60') dueDate = new Date(now.setDate(now.getDate() + 60));
        else if (dto.termsOfPayment === 'MONTHLY_RECAP') {
          // End of current month
          dueDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        }
      }

      const outlet = dto.outletId
        ? await tx.outlet.findFirst({ where: { id: dto.outletId, organizationId }, select: { timezone: true } })
        : null;
      const { dateStr } = getStartAndEndOfDayInTimezone(new Date(), outlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
      const invoiceCount = await tx.salesInvoice.count({ where: { organizationId } });
      const invoiceNumber = `INV-${dateStr}-${(invoiceCount + 1).toString().padStart(4, '0')}`;

      const orderCount = await tx.salesOrder.count({ where: { organizationId } });
      const orderNumber = `SO-${dateStr}-${(orderCount + 1).toString().padStart(4, '0')}`;

      // ANM-36: register & sesi hanya dari outlet/gudang transaksi; selalu sesi penampung backoffice, bukan shift kasir.
      const register = { id: boCtx.registerId };
      const session = { id: boCtx.posSessionId };

      // 3a. Create Sales Order Header so Direct Orders are recorded in Sales Orders history
      const defaultUom = await tx.uom.findFirst({ where: { organizationId } });
      const backOfficeProdIds = dto.lines.map((l) => l.productId);
      const backOfficeProds = await tx.product.findMany({
        where: { id: { in: backOfficeProdIds } },
        select: { id: true, baseUomId: true },
      });
      const backOfficeProdMap = new Map(backOfficeProds.map((p) => [p.id, p]));

      const salesOrder = await tx.salesOrder.create({
        data: {
          organizationId,
          outletId: dto.outletId,
          warehouseId: resolvedWarehouseId,
          registerId: register.id,
          posSessionId: session.id,
          cashierUserId: actorUserId,
          customerId: dto.customerId || null,
          orderNumber,
          orderDate: new Date(),
          status: 'COMPLETED',
          orderType: 'DIRECT_SALE',
          paymentStatus: status as any,
          subtotal,
          discountAmount: totalDiscount,
          taxAmount: totalTax,
          roundingAmount: 0,
          totalAmount,
          paidAmount,
          changeAmount: 0,
          notes: dto.notes || `Penjualan Direct / Back-Office (${dto.termsOfPayment || 'CASH'})`,
          lines: {
            create: dto.lines.map((l) => {
              const lineSubtotal = l.quantity * l.unitPrice - (l.discountAmount || 0);
              const lineTax = l.taxRate ? (lineSubtotal * l.taxRate) / 100 : 0;
              const pInfo = backOfficeProdMap.get(l.productId);
              return {
                productId: l.productId,
                variantId: l.variantId || null,
                lotId: l.lotId || null,
                uomId: l.uomId || pInfo?.baseUomId || defaultUom?.id || '',
                quantity: l.quantity,
                unitPrice: l.unitPrice,
                discountAmount: l.discountAmount || 0,
                taxAmount: lineTax,
                subtotal: lineSubtotal + lineTax,
              };
            }),
          },
        },
      });

      // 3b. Create Sales Invoice Header linked to Sales Order
      const salesInvoice = await tx.salesInvoice.create({
        data: {
          organizationId,
          outletId: dto.outletId,
          warehouseId: resolvedWarehouseId,
          customerId: dto.customerId || null,
          salesOrderId: salesOrder.id,
          invoiceNumber,
          invoiceDate: new Date(),
          dueDate,
          status,
          subtotal,
          discountAmount: totalDiscount,
          taxAmount: totalTax,
          roundingAmount: 0,
          totalAmount,
          paidAmount,
          outstandingAmount,
          notes: dto.notes || `Back-office Sales Invoice (${dto.termsOfPayment || 'COD'})`,
        },
      });

      const org = await tx.organization.findUnique({
        where: { id: organizationId },
      });

      // 4. Create Invoice Lines & deduct stock with strict negative stock validation
      for (const line of dto.lines) {
        const lineSubtotal = line.quantity * line.unitPrice - (line.discountAmount || 0);
        const lineTax = line.taxRate ? (lineSubtotal * line.taxRate) / 100 : 0;

        const product = await tx.product.findUnique({ where: { id: line.productId } });
        const lineUomId = line.uomId || product?.baseUomId || defaultUom?.id;

        if (!lineUomId) {
          throw new BadRequestException(`Satuan (UoM) untuk produk ${product?.name || line.productId} tidak ditemukan.`);
        }

        // ANM-05: rasio dari master (tolak bila konversi tidak ada) + snapshot di baris faktur
        const lineRatio = product ? await this.inventoryService.resolveUomRatio(tx, product, lineUomId) : 1;

        await tx.salesInvoiceLine.create({
          data: {
            salesInvoiceId: salesInvoice.id,
            productId: line.productId,
            variantId: line.variantId || null,
            lotId: line.lotId || null,
            uomId: lineUomId,
            uomRatio: lineRatio,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate || 0,
            taxAmount: lineTax,
            subtotal: lineSubtotal + lineTax,
          },
        });

        // Stock deduction in Base UOM
        if (product && product.type === 'STORABLE' && resolvedWarehouseId) {
          const invoiceQtyInBase = line.quantity * lineRatio;

          // Effective blockNegativeStock setting: Outlet policy override > Product policy > Organization policy
          const outlet = dto.outletId
            ? await tx.outlet.findUnique({ where: { id: dto.outletId } })
            : null;
          let blockNegativeStock = org?.blockNegativeStock ?? true;
          if (outlet?.allowNegativeStockMode === 'ALLOW') {
            blockNegativeStock = false;
          } else if (outlet?.allowNegativeStockMode === 'BLOCK') {
            blockNegativeStock = true;
          } else if (product.blockNegativeStock !== null && product.blockNegativeStock !== undefined) {
            blockNegativeStock = product.blockNegativeStock;
          }

          // Check if product is lot-tracked or has lots in this warehouse
          const lotBalances = await tx.stockBalance.findMany({
            where: {
              organizationId,
              warehouseId: resolvedWarehouseId,
              productId: line.productId,
              ...(line.variantId ? { variantId: line.variantId } : {}),
              lotId: { not: null },
              qtyOnHand: { gt: 0 },
            },
            include: { lot: true },
          });

          const isLotManaged = product.isLotTracked || lotBalances.length > 0;

          if (line.lotId) {
            // Explicit lot provided
            const balance = await tx.stockBalance.findFirst({
              where: {
                organizationId,
                warehouseId: resolvedWarehouseId,
                productId: line.productId,
                variantId: line.variantId || null,
                lotId: line.lotId,
              },
            });

            const currentAvailable = balance?.qtyAvailable ?? (balance?.qtyOnHand ?? 0);
            if (blockNegativeStock && currentAvailable < invoiceQtyInBase) {
              throw new BadRequestException(
                `Stok produk "${product.name}" pada lot terpilih tidak mencukupi di gudang ${warehouse?.name || 'terpilih'}. Tersedia: ${currentAvailable}, Diminta: ${invoiceQtyInBase}.`,
              );
            }

            const effUnitCost = Number(balance?.avgCost ?? product.basePurchasePrice ?? 0);

            await tx.stockMovement.create({
              data: {
                organizationId,
                warehouseId: resolvedWarehouseId,
                productId: line.productId,
                variantId: line.variantId || null,
                lotId: line.lotId,
                movementType: 'OUT',
                quantity: -Math.abs(invoiceQtyInBase),
                unitCost: effUnitCost,
                totalCost: Math.abs(invoiceQtyInBase) * effUnitCost,
                referenceType: 'SALES_INVOICE',
                referenceId: invoiceNumber,
                notes: `Faktur Penjualan ${invoiceNumber}`,
                actorUserId,
              },
            });

            if (balance) {
              const newQty = balance.qtyOnHand - invoiceQtyInBase;
              await tx.stockBalance.update({
                where: { id: balance.id },
                data: {
                  qtyOnHand: newQty,
                  qtyAvailable: newQty - balance.qtyReserved,
                },
              });
            }
          } else if (isLotManaged) {
            const totalAvailableLots = lotBalances.reduce((sum, lb) => sum + (lb.qtyAvailable ?? lb.qtyOnHand), 0);
            if (blockNegativeStock && totalAvailableLots < invoiceQtyInBase) {
              throw new BadRequestException(
                `Stok produk "${product.name}" tidak mencukupi di gudang ${warehouse?.name || 'terpilih'}. Tersedia: ${totalAvailableLots}, Diminta: ${invoiceQtyInBase}.`,
              );
            }

            // Auto FEFO / FIFO allocation across lots
            const allocations = await this.inventoryService.allocateStock(
              organizationId,
              resolvedWarehouseId,
              product.id,
              invoiceQtyInBase,
              line.variantId,
            );

            for (const alloc of allocations) {
              await tx.stockMovement.create({
                data: {
                  organizationId,
                  warehouseId: resolvedWarehouseId,
                  productId: line.productId,
                  variantId: line.variantId || null,
                  lotId: alloc.lotId,
                  movementType: 'OUT',
                  quantity: -Math.abs(alloc.qtyAllocated),
                  unitCost: alloc.avgCost || 0,
                  totalCost: (alloc.avgCost || 0) * alloc.qtyAllocated,
                  referenceType: 'SALES_INVOICE',
                  referenceId: invoiceNumber,
                  notes: `Faktur Penjualan ${invoiceNumber} (Alokasi Lot FEFO)`,
                  actorUserId,
                },
              });

              if (alloc.lotId) {
                const balance = await tx.stockBalance.findFirst({
                  where: {
                    organizationId,
                    warehouseId: resolvedWarehouseId,
                    productId: line.productId,
                    variantId: line.variantId || null,
                    lotId: alloc.lotId,
                  },
                });

                if (balance) {
                  const newQty = balance.qtyOnHand - alloc.qtyAllocated;
                  await tx.stockBalance.update({
                    where: { id: balance.id },
                    data: {
                      qtyOnHand: newQty,
                      qtyAvailable: newQty - balance.qtyReserved,
                    },
                  });
                }
              }
            }
          } else {
            // Standard non-lot deduction
            const balance = await tx.stockBalance.findFirst({
              where: {
                organizationId,
                warehouseId: resolvedWarehouseId,
                productId: line.productId,
                variantId: line.variantId || null,
                lotId: null,
              },
            });

            const currentAvailable = balance?.qtyAvailable ?? (balance?.qtyOnHand ?? 0);
            if (blockNegativeStock && currentAvailable < invoiceQtyInBase) {
              throw new BadRequestException(
                `Stok produk "${product.name}" tidak mencukupi di gudang ${warehouse?.name || 'terpilih'}. Tersedia: ${currentAvailable}, Diminta: ${invoiceQtyInBase}.`,
              );
            }

            const effUnitCost = Number(balance?.avgCost ?? product.basePurchasePrice ?? 0);

            await tx.stockMovement.create({
              data: {
                organizationId,
                warehouseId: resolvedWarehouseId,
                productId: line.productId,
                variantId: line.variantId || null,
                lotId: null,
                movementType: 'OUT',
                quantity: -Math.abs(invoiceQtyInBase),
                unitCost: effUnitCost,
                totalCost: Math.abs(invoiceQtyInBase) * effUnitCost,
                referenceType: 'SALES_INVOICE',
                referenceId: invoiceNumber,
                notes: `Faktur Penjualan ${invoiceNumber}`,
                actorUserId,
              },
            });

            if (balance) {
              const newQty = balance.qtyOnHand - invoiceQtyInBase;
              await tx.stockBalance.update({
                where: { id: balance.id },
                data: {
                  qtyOnHand: newQty,
                  qtyAvailable: newQty - balance.qtyReserved,
                },
              });
            } else if (!blockNegativeStock) {
              await tx.stockBalance.create({
                data: {
                  organizationId,
                  warehouseId: resolvedWarehouseId,
                  productId: line.productId,
                  variantId: line.variantId || null,
                  lotId: null,
                  qtyOnHand: -invoiceQtyInBase,
                  qtyReserved: 0,
                  qtyAvailable: -invoiceQtyInBase,
                },
              });
            }
          }
        }
      }

      // 5. If outstanding > 0 and customer exists, record CustomerDebt (AR)
      if (outstandingAmount > 0 && dto.customerId) {
        await tx.customerDebt.create({
          data: {
            organizationId,
            customerId: dto.customerId,
            salesInvoiceId: salesInvoice.id,
            invoiceNumber,
            totalAmount,
            paidAmount,
            remainingAmount: outstandingAmount,
            dueDate,
            status: status === 'PARTIALLY_PAID' ? 'PARTIALLY_PAID' : 'OPEN',
            notes: `Tagihan Piutang Faktur ${invoiceNumber}`,
          },
        });
      }

      // 6. If paid immediately with paymentMethodId, record SalesPayment
      if (paidAmount > 0 && dto.paymentMethodId) {
        let nextSeq = (await tx.salesPayment.count({ where: { organizationId } })) + 1;
        let paymentNumber = `PAY-${dateStr}-${nextSeq.toString().padStart(4, '0')}`;
        while (await tx.salesPayment.findFirst({ where: { organizationId, paymentNumber }, select: { id: true } })) {
          nextSeq += 1;
          paymentNumber = `PAY-${dateStr}-${nextSeq.toString().padStart(4, '0')}`;
        }

        await tx.salesPayment.create({
          data: {
            organizationId,
            outletId: dto.outletId,
            salesOrderId: salesOrder.id,
            salesInvoiceId: salesInvoice.id,
            paymentMethodId: dto.paymentMethodId,
            posSessionId: session.id,
            cashierUserId: actorUserId,
            paymentNumber,
            amount: paidAmount,
            status: 'COMPLETED',
            notes: `Pembayaran Awal Faktur ${invoiceNumber}`,
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'sales.invoice.create',
        entityType: 'SalesInvoice',
        entityId: salesInvoice.id,
        metadata: {
          invoiceNumber,
          totalAmount,
          outstandingAmount,
          termsOfPayment: dto.termsOfPayment,
          customerId: dto.customerId,
        },
      });

      return {
        salesInvoiceId: salesInvoice.id,
        invoiceNumber,
        status,
        totalAmount,
        outstandingAmount,
        dueDate,
      };
    });
  }

  async listReturns(organizationId: string, query?: any) {
    const where: any = { organizationId };
    if (query?.salesOrderId) where.salesOrderId = query.salesOrderId;
    if (query?.status) where.status = query.status;
    if (query?.outletId) {
      where.outletId = query.outletId;
    } else if (query?.allowedOutletIds && query.allowedOutletIds.length > 0) {
      where.outletId = { in: query.allowedOutletIds };
    }

    return this.db.salesReturn.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        salesOrder: { select: { id: true, orderNumber: true, customer: true } },
        cashier: { select: { id: true, displayName: true } },
        authorizedBySupervisor: { select: { id: true, displayName: true, email: true } },
        refundPaymentMethod: { select: { id: true, name: true, type: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async listPayments(organizationId: string, query?: any) {
    const where: any = { organizationId };
    if (query?.salesOrderId) where.salesOrderId = query.salesOrderId;
    if (query?.salesInvoiceId) where.salesInvoiceId = query.salesInvoiceId;
    if (query?.outletId) {
      where.outletId = query.outletId;
    } else if (query?.allowedOutletIds && query.allowedOutletIds.length > 0) {
      where.outletId = { in: query.allowedOutletIds };
    }

    return this.db.salesPayment.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        paymentMethod: { select: { id: true, name: true, type: true } },
        cashier: { select: { id: true, displayName: true } },
        salesOrder: {
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            customer: true,
            returns: {
              include: {
                lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
              },
            },
          },
        },
        salesInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            paidAmount: true,
            status: true,
            customer: true,
          },
        },
        arAllocations: {
          include: {
            customerDebt: { select: { id: true, invoiceNumber: true, remainingAmount: true } },
          },
        },
      },
      orderBy: { paymentDate: 'desc' },
      take: 100,
    });
  }

  // =========================================================================
  // SALES ORDER TOP CREATION (M7.4)
  // Orders can be created repeatedly by/for customer without immediate invoice
  // =========================================================================

  async createSalesOrder(organizationId: string, actorUserId: string, dto: CreateSalesOrderDto) {
    // ANM-34: SO TOP selalu tempo (orderType TOP_CREDIT, UNPAID) → wajib pelanggan berizin TOP,
    // dalam limit kredit, dan mengikuti kebijakan approval `topTransaction` outlet.
    if (!dto.customerId) {
      throw new BadRequestException('Sales Order TOP wajib memilih pelanggan berizin kredit (TOP).');
    }
    const customer = await this.db.customer.findFirst({
      where: { id: dto.customerId, organizationId },
      select: { name: true, status: true, isArchived: true },
    });
    if (!customer) {
      throw new NotFoundException('Pelanggan tidak ditemukan');
    }
    if (customer.status === 'BLOCKED') {
      throw new BadRequestException(
        `Pelanggan '${customer.name}' sedang DIBLOKIR (BLOCKED). Transaksi Sales Order tidak diizinkan.`,
      );
    }
    if (customer.isArchived) {
      throw new BadRequestException(
        `Pelanggan '${customer.name}' telah DIARSIPKAN. Transaksi Sales Order tidak diizinkan.`,
      );
    }
    // Total dihitung dengan rumus yang sama seperti saat membuat order di bawah.
    const creditAmount = dto.lines.reduce((sum, line) => {
      const lineSubtotal = line.quantity * line.unitPrice - (line.discountAmount || 0);
      const lineTax = line.taxRate ? (lineSubtotal * line.taxRate) / 100 : 0;
      return sum + lineSubtotal + lineTax;
    }, 0);
    await this.customerCredit.assertCreditPurchaseAllowed(organizationId, actorUserId, dto.customerId, creditAmount, {
      outletId: dto.outletId,
      supervisorPin: dto.supervisorPin,
      supervisorUserId: dto.supervisorUserId,
      documentRef: 'SALES_ORDER_TOP',
    });

    return this.db.$transaction(async (tx) => {
      // ANM-36: gudang wajib milik organisasi & outlet transaksi (tanpa cadangan gudang outlet/organisasi lain).
      const boCtx = await resolveBackofficeSalesContext(tx, {
        organizationId,
        actorUserId,
        outletId: dto.outletId,
        warehouseId: dto.warehouseId,
      });
      const resolvedWarehouseId = boCtx.warehouseId;

      let subtotal = 0;
      let totalTax = 0;
      let totalDiscount = 0;

      for (const line of dto.lines) {
        const prod = await tx.product.findFirst({
          where: { id: line.productId, organizationId },
          include: { variants: { where: { isActive: true } } },
        });
        // ANM-36: produk wajib milik organisasi (dulu dicari hanya berdasarkan ID).
        if (!prod) {
          throw new BadRequestException('Produk pada baris pesanan tidak ditemukan di organisasi ini.');
        }
        if (prod.canBeSold === false) {
          throw new BadRequestException(`Produk "${prod.name}" tidak diatur sebagai produk yang dapat dijual.`);
        }
        if (prod?.hasVariants && prod.variants.length > 0 && !line.variantId) {
          throw new BadRequestException(
            `Produk "${prod.name}" memiliki varian. Pemilihan varian wajib dilakukan.`,
          );
        }
        const lineSubtotal = line.quantity * line.unitPrice - (line.discountAmount || 0);
        const lineTax = line.taxRate ? (lineSubtotal * line.taxRate) / 100 : 0;
        subtotal += lineSubtotal;
        totalTax += lineTax;
        totalDiscount += line.discountAmount || 0;
      }

      const totalAmount = subtotal + totalTax;
      const outlet = dto.outletId
        ? await tx.outlet.findFirst({ where: { id: dto.outletId, organizationId }, select: { timezone: true } })
        : null;
      const { dateStr } = getStartAndEndOfDayInTimezone(new Date(), outlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
      const orderCount = await tx.salesOrder.count({ where: { organizationId } });
      const orderNumber = `SO-${dateStr}-${(orderCount + 1).toString().padStart(4, '0')}`;

      // ANM-36: register & sesi hanya dari outlet/gudang transaksi; selalu sesi penampung backoffice, bukan shift kasir.
      const register = { id: boCtx.registerId };
      const session = { id: boCtx.posSessionId };

      const productIds = dto.lines.map((l) => l.productId);
      const prods = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, baseUomId: true },
      });
      const prodMap = new Map(prods.map((p) => [p.id, p]));

      const salesOrder = await tx.salesOrder.create({
        data: {
          organizationId,
          outletId: dto.outletId,
          warehouseId: resolvedWarehouseId,
          registerId: register.id,
          posSessionId: session.id,
          cashierUserId: actorUserId,
          customerId: dto.customerId,
          salesChannelId: dto.salesChannelId || null,
          orderNumber,
          orderDate: new Date(),
          status: 'COMPLETED',
          orderType: 'TOP_CREDIT',
          paymentStatus: 'UNPAID',
          subtotal,
          discountAmount: totalDiscount,
          taxAmount: totalTax,
          roundingAmount: 0,
          totalAmount,
          paidAmount: 0,
          changeAmount: 0,
          notes: dto.notes || `Pesanan Penjualan TOP (${dto.termsOfPayment || 'TOP'})`,
          lines: {
            create: dto.lines.map((l) => {
              const lineSubtotal = l.quantity * l.unitPrice - (l.discountAmount || 0);
              const lineTax = l.taxRate ? (lineSubtotal * l.taxRate) / 100 : 0;
              const p = prodMap.get(l.productId);
              return {
                productId: l.productId,
                variantId: l.variantId || null,
                lotId: l.lotId || null,
                uomId: l.uomId || p?.baseUomId || '',
                quantity: l.quantity,
                unitPrice: l.unitPrice,
                discountAmount: l.discountAmount || 0,
                taxRate: l.taxRate || 0,
                taxAmount: lineTax,
                subtotal: lineSubtotal + lineTax,
                notes: l.notes || null,
              };
            }),
          },
        },
        include: {
          customer: true,
          lines: { include: { product: true, uom: true } },
        },
      });

      // ANM-06: SO TOP langsung terkonfirmasi (status COMPLETED) -> stok dipotong saat itu juga,
      // memakai lot pilihan (atau FEFO/FIFO), konversi UoM master, dan kebijakan stok minus.
      // Void/retur SO mengembalikan stok ke line.lotId, sehingga lot & unitCost baris diperbarui di sini.
      if (!resolvedWarehouseId) {
        throw new BadRequestException('Gudang untuk Sales Order tidak ditemukan; stok tidak dapat dipotong.');
      }
      for (const line of salesOrder.lines) {
        const res = await this.inventoryService.consumeStock(tx, organizationId, actorUserId, {
          warehouseId: resolvedWarehouseId,
          productId: line.productId,
          variantId: line.variantId ?? null,
          uomId: line.uomId || null,
          quantity: Number(line.quantity),
          lotId: line.lotId ?? null,
          movementType: 'OUT',
          referenceType: 'SALES_ORDER',
          referenceId: orderNumber,
          notes: `Sales Order TOP ${orderNumber}`,
        });
        if (res.movements === 0) continue;
        const firstLotId = res.allocations.find((a) => a.lotId)?.lotId ?? null;
        await tx.salesOrderLine.update({
          where: { id: line.id },
          data: {
            unitCost: res.qtyInBase > 0 ? res.totalCost / res.qtyInBase : 0,
            uomRatio: Number(line.quantity) > 0 ? res.qtyInBase / Number(line.quantity) : null,
            ...(!line.lotId && firstLotId ? { lotId: firstLotId } : {}),
          },
        });
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'sales.order.create',
        entityType: 'SalesOrder',
        entityId: salesOrder.id,
        metadata: {
          orderNumber,
          totalAmount,
          customerId: dto.customerId,
          termsOfPayment: dto.termsOfPayment,
        },
      });

      return salesOrder;
    });
  }

  // =========================================================================
  // CONSOLIDATED SALES INVOICE FROM MULTIPLE ORDERS (M7.4)
  // Generates 1 consolidated Sales Invoice from multiple customer Sales Orders
  // =========================================================================

  async createInvoiceFromOrders(organizationId: string, actorUserId: string, dto: CreateInvoiceFromOrdersDto) {
    if (!dto.salesOrderIds || !Array.isArray(dto.salesOrderIds) || dto.salesOrderIds.length === 0) {
      throw new BadRequestException('Pilih minimal 1 pesanan penjualan (Sales Order) untuk membuat faktur');
    }

    return this.db.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
        include: { paymentTerm: true },
      });
      if (!customer) {
        throw new NotFoundException(`Customer ${dto.customerId} tidak ditemukan`);
      }
      if (customer.status === 'BLOCKED') {
        throw new BadRequestException(
          `Pelanggan '${customer.name}' sedang DIBLOKIR (BLOCKED). Penerbitan faktur baru tidak diizinkan.`,
        );
      }
      if (customer.isArchived) {
        throw new BadRequestException(
          `Pelanggan '${customer.name}' telah DIARSIPKAN. Penerbitan faktur baru tidak diizinkan.`,
        );
      }

      // Fetch all selected orders including returns
      const orders = await tx.salesOrder.findMany({
        where: {
          id: { in: dto.salesOrderIds },
          customerId: dto.customerId,
          organizationId,
        },
        include: {
          lines: { include: { product: true, uom: true } },
          returns: { include: { lines: true } },
          invoices: { where: { status: { not: 'VOIDED' } } },
        },
      });

      if (orders.length !== dto.salesOrderIds.length || orders.length === 0) {
        throw new BadRequestException('Satu atau lebih pesanan yang dipilih tidak valid atau bukan milik pelanggan ini');
      }

      const firstOrder = orders[0]!;

      for (const ord of orders) {
        if (ord.status === 'VOIDED') {
          throw new BadRequestException(`Pesanan ${ord.orderNumber} sudah berstatus VOIDED (Dibatalkan)`);
        }
        if (ord.status === 'REFUNDED') {
          throw new BadRequestException(`Pesanan ${ord.orderNumber} sudah berstatus REFUNDED (Retur Penuh) dan tidak dapat difakturkan`);
        }
        if (ord.invoices && ord.invoices.length > 0) {
          const inv = ord.invoices[0]!;
          throw new BadRequestException(`Pesanan ${ord.orderNumber} sudah memiliki Faktur Penjualan (${inv.invoiceNumber})`);
        }
      }

      const targetOutletId = dto.outletId || firstOrder.outletId;
      const targetWarehouseId = dto.warehouseId || firstOrder.warehouseId;

      // ANM-45: tanggal nomor faktur mengikuti zona waktu outlet (sebelumnya UTC).
      const invOutlet = await tx.outlet.findFirst({ where: { id: dto.outletId, organizationId }, select: { timezone: true } });
      const { dateStr } = getStartAndEndOfDayInTimezone(new Date(), invOutlet?.timezone || DEFAULT_OUTLET_TIMEZONE);

      // Determine due date from customer TOP or dto
      let dueDate: Date | null = null;
      if (dto.dueDate) {
        dueDate = new Date(dto.dueDate);
      } else if (dto.termsOfPayment || customer.paymentTerm?.dueDays) {
        const now = new Date();
        const top = dto.termsOfPayment;
        if (top === 'NET_7') dueDate = new Date(now.setDate(now.getDate() + 7));
        else if (top === 'NET_14') dueDate = new Date(now.setDate(now.getDate() + 14));
        else if (top === 'NET_30') dueDate = new Date(now.setDate(now.getDate() + 30));
        else if (top === 'NET_60') dueDate = new Date(now.setDate(now.getDate() + 60));
        else if (top === 'MONTHLY_RECAP') dueDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        else if (customer.paymentTerm?.dueDays) dueDate = new Date(now.setDate(now.getDate() + customer.paymentTerm.dueDays));
      }

      const createdInvoices: any[] = [];
      let baseCount = await tx.salesInvoice.count({ where: { organizationId } });

      for (let i = 0; i < orders.length; i++) {
        const ord = orders[i]!;
        baseCount++;
        const invNum = `INV-${dateStr}-${baseCount.toString().padStart(4, '0')}`;

        // Compute net unreturned lines and totals
        let netSubtotal = 0;
        let netTax = 0;
        const validInvoiceLines: any[] = [];

        for (const l of ord.lines) {
          const lineProdId = l.productId || l.product?.id;
          let returnedQty = 0;
          if (ord.returns && ord.returns.length > 0) {
            for (const ret of ord.returns) {
              if (ret.lines) {
                for (const rl of ret.lines) {
                  if ((lineProdId && rl.productId === lineProdId) || (rl as any).salesOrderLineId === l.id) {
                    returnedQty += rl.quantity || 0;
                  }
                }
              }
            }
          }

          const netQty = Math.max(0, l.quantity - returnedQty);
          if (netQty > 0) {
            const lineGross = netQty * l.unitPrice;
            const lineDisc = l.discountAmount ? (l.discountAmount * (netQty / l.quantity)) : 0;
            const lineSub = Math.max(0, lineGross - lineDisc);
            const lineTax = l.taxRate ? (lineSub * l.taxRate) / 100 : (l.taxAmount ? (l.taxAmount * (netQty / l.quantity)) : 0);
            netSubtotal += lineSub;
            netTax += lineTax;

            validInvoiceLines.push({
              productId: l.productId,
              variantId: l.variantId || null,
              lotId: l.lotId || null,
              uomId: l.uomId,
              quantity: netQty,
              unitPrice: l.unitPrice,
              taxRate: l.taxRate,
              taxAmount: lineTax,
              subtotal: lineSub + lineTax,
            });
          }
        }

        const netTotal = netSubtotal + netTax;
        if (validInvoiceLines.length === 0 || netTotal <= 0) {
          throw new BadRequestException(`Pesanan ${ord.orderNumber} seluruh barangnya telah diretur dan tidak dapat difakturkan.`);
        }

        const invoice = await tx.salesInvoice.create({
          data: {
            organizationId,
            outletId: targetOutletId,
            warehouseId: targetWarehouseId,
            customerId: dto.customerId,
            salesOrderId: ord.id,
            invoiceNumber: invNum,
            invoiceDate: new Date(),
            dueDate,
            status: 'UNPAID',
            subtotal: netSubtotal,
            discountAmount: ord.discountAmount || 0,
            taxAmount: netTax,
            roundingAmount: ord.roundingAmount || 0,
            totalAmount: netTotal,
            paidAmount: 0,
            outstandingAmount: netTotal,
            notes: dto.notes
              ? `${dto.notes} (Pesanan #${ord.orderNumber})`
              : `Faktur dari Pesanan Penjualan #${ord.orderNumber}`,
            lines: {
              create: validInvoiceLines,
            },
          },
        });

        // Update sales order payment status to UNPAID
        await tx.salesOrder.update({
          where: { id: ord.id },
          data: {
            paymentStatus: 'UNPAID',
          },
        });

        // Create CustomerDebt (AR) record
        await tx.customerDebt.create({
          data: {
            organizationId,
            customerId: dto.customerId,
            salesInvoiceId: invoice.id,
            invoiceNumber: invNum,
            totalAmount: netTotal,
            paidAmount: 0,
            remainingAmount: netTotal,
            dueDate,
            status: 'OPEN',
            notes: `Tagihan Piutang Faktur ${invNum} (Pesanan ${ord.orderNumber})`,
          },
        });

        createdInvoices.push(invoice);
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'sales.invoice.create_from_orders',
        entityType: 'SalesInvoice',
        entityId: createdInvoices[0]?.id || '',
        metadata: {
          invoiceNumbers: createdInvoices.map((inv) => inv.invoiceNumber),
          totalAmount: createdInvoices.reduce((s, inv) => s + inv.totalAmount, 0),
          customerId: dto.customerId,
          orderNumbers: orders.map((o) => o.orderNumber),
        },
      });

      return {
        salesInvoiceId: createdInvoices[0]?.id,
        invoiceNumber: createdInvoices.map((inv) => inv.invoiceNumber).join(', '),
        status: 'UNPAID',
        totalAmount: createdInvoices.reduce((s, inv) => s + inv.totalAmount, 0),
        outstandingAmount: createdInvoices.reduce((s, inv) => s + inv.outstandingAmount, 0),
        dueDate,
        orderCount: orders.length,
        orderNumbers: orders.map((o) => o.orderNumber),
        invoices: createdInvoices,
      };
    });
  }

  // =========================================================================
  // PAYMENT VOID (BATAL BAYAR) WITH SUPERVISOR PIN & AUDIT (M7.4)
  // =========================================================================

  async voidSalesPayment(
    organizationId: string,
    actorUserId: string,
    paymentId: string,
    dto: VoidPaymentDto,
  ) {
    // 1. Verify supervisor PIN against dynamic approval policy (ANM-30/31: per outlet pembayaran)
    const paymentScope = await this.db.salesPayment.findFirst({ where: { id: paymentId, organizationId }, select: { outletId: true } });
    const approvalPolicy = await this.companyService.getApprovalSettingsPolicy(organizationId, paymentScope?.outletId);
    const allowedRoles: string[] = (approvalPolicy.topInvoiceVoid?.allowedRoleCodes && approvalPolicy.topInvoiceVoid.allowedRoleCodes.length > 0)
      ? approvalPolicy.topInvoiceVoid.allowedRoleCodes.map((r: string) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'FINANCE', 'ACCOUNTING'];

    let authorizedByName = actorUserId;
    if (approvalPolicy.topInvoiceVoid?.required !== false || dto.supervisorPin) {
      const supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { outletId: paymentScope?.outletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Batal Bayar Piutang Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
      authorizedByName = supervisorAuth.supervisor?.displayName || actorUserId;
    }

    return this.db.$transaction(async (tx) => {
      const payment = await tx.salesPayment.findFirst({
        where: { id: paymentId, organizationId },
        include: {
          salesInvoice: true,
          arAllocations: {
            include: { customerDebt: true },
          },
        },
      });

      if (!payment) {
        throw new NotFoundException(`Pembayaran dengan ID ${paymentId} tidak ditemukan`);
      }

      if (payment.status === 'VOIDED') {
        throw new BadRequestException(`Pembayaran ${payment.paymentNumber} sudah berstatus VOIDED (Dibatalkan)`);
      }

      // 2. Mark SalesPayment as VOIDED
      await tx.salesPayment.update({
        where: { id: payment.id },
        data: {
          status: 'VOIDED',
          notes: `${payment.notes || ''} [VOIDED: ${dto.reason} oleh ${authorizedByName}]`,
        },
      });

      // 3. Rollback direct SalesInvoice if linked directly
      if (payment.salesInvoiceId && payment.salesInvoice) {
        const inv = payment.salesInvoice;
        const newPaidAmount = Math.max(0, inv.paidAmount - payment.amount);
        const newOutstanding = Math.min(inv.totalAmount, inv.outstandingAmount + payment.amount);
        const newStatus = newOutstanding >= inv.totalAmount ? 'UNPAID' : newPaidAmount > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

        await tx.salesInvoice.update({
          where: { id: inv.id },
          data: {
            paidAmount: newPaidAmount,
            outstandingAmount: newOutstanding,
            status: newStatus as any,
          },
        });
      }

      // 4. Rollback CustomerDebt via AR allocations
      if (payment.arAllocations && payment.arAllocations.length > 0) {
        for (const alloc of payment.arAllocations) {
          const debt = alloc.customerDebt;
          if (debt) {
            const newPaid = Math.max(0, debt.paidAmount - alloc.amount);
            const newRemaining = Math.min(debt.totalAmount, debt.remainingAmount + alloc.amount);
            const newDebtStatus = newRemaining >= debt.totalAmount ? 'OPEN' : 'PARTIALLY_PAID';

            await tx.customerDebt.update({
              where: { id: debt.id },
              data: {
                paidAmount: newPaid,
                remainingAmount: newRemaining,
                status: newDebtStatus as any,
              },
            });

            // Update associated invoice outstanding balance as well
            const assocInvoice = await tx.salesInvoice.findUnique({
              where: { id: debt.salesInvoiceId },
            });
            if (assocInvoice) {
              const invPaid = Math.max(0, assocInvoice.paidAmount - alloc.amount);
              const invOut = Math.min(assocInvoice.totalAmount, assocInvoice.outstandingAmount + alloc.amount);
              const invStat = invOut >= assocInvoice.totalAmount ? 'UNPAID' : 'PARTIALLY_PAID';
              await tx.salesInvoice.update({
                where: { id: assocInvoice.id },
                data: {
                  paidAmount: invPaid,
                  outstandingAmount: invOut,
                  status: invStat as any,
                },
              });
            }
          }

          // Remove allocation record
          await tx.arPaymentAllocation.delete({
            where: { id: alloc.id },
          });
        }
      }

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'sales.payment.void',
        entityType: 'SalesPayment',
        entityId: payment.id,
        metadata: {
          paymentNumber: payment.paymentNumber,
          amount: payment.amount,
          reason: dto.reason,
          authorizedBy: authorizedByName,
        },
      });

      return {
        success: true,
        message: `Pembayaran ${payment.paymentNumber} sebesar Rp ${payment.amount.toLocaleString()} berhasil dibatalkan (VOID). Tagihan faktur telah dikembalikan.`,
      };
    });
  }

  // =========================================================================
  // SALES INVOICE VOID (BATAL FAKTUR) WITH ZERO-PAYMENT SAFETY GUARD (M7.4)
  // =========================================================================

  async voidSalesInvoice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
    dto: VoidInvoiceDto,
  ) {
    // 1. Verify supervisor PIN against dynamic approval policy (ANM-30/31: per outlet faktur)
    const invoiceScope = await this.db.salesInvoice.findFirst({ where: { id: invoiceId, organizationId }, select: { outletId: true } });
    const approvalPolicy = await this.companyService.getApprovalSettingsPolicy(organizationId, invoiceScope?.outletId);
    const allowedRoles: string[] = (approvalPolicy.topInvoiceVoid?.allowedRoleCodes && approvalPolicy.topInvoiceVoid.allowedRoleCodes.length > 0)
      ? approvalPolicy.topInvoiceVoid.allowedRoleCodes.map((r: string) => r.toUpperCase())
      : ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'FINANCE', 'ACCOUNTING'];

    let authorizedByName = actorUserId;
    if (approvalPolicy.topInvoiceVoid?.required !== false || dto.supervisorPin) {
      const supervisorAuth = await this.companyService.verifyRolePin(
        organizationId,
        dto.supervisorPin,
        allowedRoles,
        dto.supervisorUserId,
        { outletId: invoiceScope?.outletId },
      );
      if (!supervisorAuth.authorized) {
        throw new ForbiddenException(
          `Batal Faktur Gagal: PIN Supervisor tidak valid atau tidak memiliki wewenang dari role [${allowedRoles.join(', ')}].`,
        );
      }
      authorizedByName = supervisorAuth.supervisor?.displayName || actorUserId;
    }

    return this.db.$transaction(async (tx) => {
      const invoice = await tx.salesInvoice.findFirst({
        where: { id: invoiceId, organizationId },
        include: {
          payments: true,
          arAllocations: true,
          customerDebts: true,
          lines: true,
          salesOrder: { select: { orderType: true } },
        },
      });

      if (!invoice) {
        throw new NotFoundException(`Faktur dengan ID ${invoiceId} tidak ditemukan`);
      }

      if (invoice.status === 'VOIDED') {
        throw new BadRequestException(`Faktur ${invoice.invoiceNumber} sudah berstatus VOIDED (Dibatalkan)`);
      }

      // CRITICAL ZERO-PAYMENT SAFETY GUARD:
      // Active payment check
      const activePayments = invoice.payments.filter((p) => p.status === 'COMPLETED');
      const hasActiveAllocations = invoice.arAllocations.length > 0;
      const totalActivePaid = invoice.paidAmount;

      if (activePayments.length > 0 || hasActiveAllocations || totalActivePaid > 0.001) {
        throw new BadRequestException(
          `Faktur ${invoice.invoiceNumber} tidak dapat dibatalkan karena masih memiliki pembayaran aktif sebesar Rp ${totalActivePaid.toLocaleString()}. Silakan lakukan Batal Bayar (Void Payment) pada menu Pembayaran terlebih dahulu.`,
        );
      }

      // 2. Mark invoice as VOIDED
      await tx.salesInvoice.update({
        where: { id: invoice.id },
        data: {
          status: 'VOIDED',
          outstandingAmount: 0,
          notes: `${invoice.notes || ''} [BATAL FAKTUR: ${dto.reason} oleh ${authorizedByName}]`,
        },
      });

      // 3. Cancel related customer debts
      for (const debt of invoice.customerDebts) {
        await tx.customerDebt.update({
          where: { id: debt.id },
          data: {
            remainingAmount: 0,
            status: 'CANCELLED' as any,
          },
        });
      }

      // 4. ANM-38: kembalikan stok dengan membalik mutasi keluar yang benar-benar dicatat faktur ini
      // (per lot hasil alokasi FEFO, saldo dibuat bila belum ada). Faktur dari SO TOP / order POS tidak memotong
      // stok sendiri (stok milik order), sehingga tidak ada yang dibalik; pengembalian stok lewat void/retur order.
      const restock = invoice.warehouseId
        ? await this.inventoryService.reverseDocumentOutflows(tx, organizationId, actorUserId, {
            warehouseId: invoice.warehouseId,
            referenceId: invoice.invoiceNumber,
            sourceReferenceTypes: ['SALES_INVOICE'],
            reversalReferenceType: 'VOID_SALES_INVOICE',
            notes: `Batal Faktur ${invoice.invoiceNumber} (Restock)`,
          })
        : { movements: 0, qty: 0 };
      const invoiceOwnsStock = restock.movements > 0;

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'sales.invoice.void',
        entityType: 'SalesInvoice',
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
        message: invoiceOwnsStock
          ? `Faktur ${invoice.invoiceNumber} berhasil dibatalkan (VOID). Stok barang telah dikembalikan ke gudang.`
          : `Faktur ${invoice.invoiceNumber} berhasil dibatalkan (VOID). Stok tetap tercatat pada pesanan asal; batalkan pesanan untuk mengembalikan stok.`,
      };
    });
  }

  async paySalesInvoice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
    dto: PaySalesInvoiceDto,
    activeOutletId?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const invoice = await tx.salesInvoice.findFirst({
        where: { id: invoiceId, organizationId },
        include: {
          customer: true,
          customerDebts: true,
        },
      });

      if (!invoice) {
        throw new NotFoundException('Faktur Penjualan tidak ditemukan');
      }

      if (activeOutletId && activeOutletId !== 'ALL' && invoice.outletId && invoice.outletId !== activeOutletId) {
        throw new BadRequestException(
          `Faktur ${invoice.invoiceNumber} milik outlet lain. Pembayaran faktur hanya dapat diproses jika outlet aktif pada header sesuai dengan outlet faktur.`,
        );
      }

      if (invoice.outstandingAmount <= 0 || invoice.status === 'PAID') {
        throw new BadRequestException('Faktur ini sudah lunas');
      }

      const payAmount = Number(dto.amount);
      if (payAmount <= 0) {
        throw new BadRequestException('Nominal pembayaran harus lebih dari Rp 0');
      }

      if (payAmount > invoice.outstandingAmount + 0.001) {
        throw new BadRequestException(
          `Nominal pembayaran (Rp ${payAmount.toLocaleString()}) melebihi sisa tagihan faktur (Rp ${invoice.outstandingAmount.toLocaleString()})`,
        );
      }

      const paymentMethod = await tx.paymentMethod.findFirst({
        where: { id: dto.paymentMethodId, organizationId },
      });
      if (!paymentMethod) {
        throw new NotFoundException('Metode pembayaran tidak valid');
      }

      // Ensure CustomerDebt exists
      let customerDebt = invoice.customerDebts?.[0];
      if (!customerDebt) {
        customerDebt = await tx.customerDebt.create({
          data: {
            organizationId,
            customerId: invoice.customerId || '',
            salesInvoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            totalAmount: invoice.totalAmount,
            paidAmount: invoice.paidAmount,
            remainingAmount: invoice.outstandingAmount,
            status: 'OPEN',
          },
        });
      }

      // ANM-36: sesi pembayaran piutang hanya dari outlet faktur; selalu sesi penampung backoffice (bukan shift kasir),
      // tidak lagi memakai sesi/register outlet atau organisasi lain.
      const boCtx = await resolveBackofficeSalesContext(tx, {
        organizationId,
        actorUserId,
        outletId: invoice.outletId,
        warehouseId: invoice.warehouseId,
        strictWarehouse: false,
      });
      const session = { id: boCtx.posSessionId };

      // Generate paymentNumber
      // ANM-45: tanggal nomor pembayaran mengikuti zona waktu outlet (sebelumnya UTC).
      const payOutlet = invoice.outletId ? await tx.outlet.findFirst({ where: { id: invoice.outletId, organizationId }, select: { timezone: true } }) : null;
      const { dateStr } = getStartAndEndOfDayInTimezone(new Date(), payOutlet?.timezone || DEFAULT_OUTLET_TIMEZONE);
      const payCount = await tx.salesPayment.count({ where: { organizationId } });
      const paymentNumber = dto.referenceNumber || `PAY-AR-${dateStr}-${(payCount + 1).toString().padStart(4, '0')}`;

      // Create SalesPayment
      const payment = await tx.salesPayment.create({
        data: {
          organizationId,
          outletId: invoice.outletId,
          posSessionId: session.id,
          cashierUserId: actorUserId,
          salesInvoiceId: invoice.id,
          paymentMethodId: paymentMethod.id,
          paymentNumber,
          paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
          amount: payAmount,
          referenceNumber: dto.referenceNumber || null,
          status: 'COMPLETED',
          notes: dto.notes || `Pembayaran Faktur #${invoice.invoiceNumber}`,
        },
      });

      // Create ArPaymentAllocation
      await tx.arPaymentAllocation.create({
        data: {
          organizationId,
          salesPaymentId: payment.id,
          customerDebtId: customerDebt.id,
          salesInvoiceId: invoice.id,
          amount: payAmount,
        },
      });

      // Update CustomerDebt
      const newDebtPaid = customerDebt.paidAmount + payAmount;
      const newDebtRemaining = Math.max(0, customerDebt.remainingAmount - payAmount);
      const newDebtStatus = newDebtRemaining <= 0.001 ? 'PAID' : 'PARTIALLY_PAID';

      await tx.customerDebt.update({
        where: { id: customerDebt.id },
        data: {
          paidAmount: newDebtPaid,
          remainingAmount: newDebtRemaining,
          status: newDebtStatus as any,
        },
      });

      // Update SalesInvoice
      const newInvPaid = invoice.paidAmount + payAmount;
      const newInvOutstanding = Math.max(0, invoice.outstandingAmount - payAmount);
      const newInvStatus = newInvOutstanding <= 0.001 ? 'PAID' : 'PARTIALLY_PAID';

      await tx.salesInvoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: newInvPaid,
          outstandingAmount: newInvOutstanding,
          status: newInvStatus as any,
        },
      });

      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'sales.invoice.pay',
        entityType: 'SalesInvoice',
        entityId: invoice.id,
        metadata: {
          invoiceNumber: invoice.invoiceNumber,
          paymentNumber,
          amount: payAmount,
          customerName: invoice.customer?.name,
        },
      });

      return {
        success: true,
        paymentNumber,
        paidAmount: payAmount,
        remainingOutstanding: newInvOutstanding,
        status: newInvStatus,
        message: `Pembayaran Faktur #${invoice.invoiceNumber} sebesar Rp ${payAmount.toLocaleString()} berhasil dicatat.`,
      };
    });
  }
}



