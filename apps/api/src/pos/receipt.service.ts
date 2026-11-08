import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { formatDateTimeInTimezone, DEFAULT_OUTLET_TIMEZONE } from '../common/timezone.util';

export type ReceiptPayload = {
  header: {
    storeName: string;
    logoUrl?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    socialMedia?: string | null;
    receiptHeaderNotes?: string | null;
  };
  metadata: {
    receiptType: string;
    watermark?: string; // 'PROFORMA / COPY' or null
    copyLabel?: string; // 'COPY 1', 'COPY 2', etc.
    orderNumber: string;
    invoiceNumber: string;
    date: string;
    cashierName: string;
    registerName: string;
    outletName: string;
    warehouseName: string;
    customerName?: string | null;
    salesChannelName?: string | null;
    diningType?: string | null;
    tableName?: string | null;
    queueNumber?: number | null;
    formattedQueueNumber?: string | null;
  };
  items: Array<{
    name: string;
    quantity: number;
    originalQuantity?: number;
    returnedQuantity?: number;
    uom: string;
    unitPrice: number;
    discountAmount: number;
    taxRate: number;
    lineTotal: number;
    comboItems?: Array<{ name: string; quantity: number }>;
  }>;
  financials: {
    subtotal: number;
    totalDiscount: number;
    taxRateSummary: number;
    taxAmount: number;
    roundingAmount: number;
    total: number;
    originalTotal?: number;
    totalRefund?: number;
    paidAmount: number;
    netPaidAmount?: number;
    changeAmount: number;
    paymentStatus: string;
    payments: Array<{
      methodName: string;
      methodType: string;
      amount: number;
      referenceNumber?: string | null;
    }>;
  };
  footer: {
    notes?: string | null;
    branding: string; // 'Powered by RjPOS'
  };
  rawText: string;
};

@Injectable()
export class ReceiptService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async generateReceipt(
    organizationId: string,
    salesOrderId: string,
    isReprint = false,
  ): Promise<ReceiptPayload> {
    const order = await this.db.salesOrder.findFirst({
      where: { id: salesOrderId, organizationId },
      include: {
        outlet: true,
        warehouse: true,
        register: true,
        cashier: { select: { displayName: true, email: true } },
        customer: true,
        salesChannel: true,
        table: true,
        lines: {
          include: {
            product: {
              include: {
                comboItems: {
                  include: {
                    componentProduct: {
                      include: { baseUom: true },
                    },
                  },
                },
              },
            },
            uom: true,
          },
        },
        invoices: true,
        payments: {
          include: { paymentMethod: true },
        },
        returns: {
          include: { lines: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Sales order ${salesOrderId} not found`);
    }

    let printCount = order.receiptPrintCount;
    if (isReprint) {
      printCount += 1;
      await this.db.salesOrder.update({
        where: { id: salesOrderId },
        data: { receiptPrintCount: printCount },
      });
    }

    const storeName = order.outlet?.name ?? order.warehouse?.name ?? 'RjPOS ENTERPRISE';
    const logoUrl = order.outlet?.logoUrl ?? order.warehouse?.logoUrl;
    const address = order.outlet?.address ?? order.warehouse?.address;
    const phone = order.outlet?.phone ?? order.warehouse?.phone;
    const email = order.outlet?.email ?? order.warehouse?.email;
    const website = order.outlet?.website ?? order.warehouse?.website;
    const socialMedia = order.outlet?.socialMedia ?? order.warehouse?.socialMedia;
    const receiptHeaderNotes = order.outlet?.receiptHeaderNotes ?? order.warehouse?.receiptHeaderNotes;
    const receiptFooter = order.outlet?.receiptFooter ?? order.warehouse?.receiptFooter;

    const invoiceNumber = order.invoices?.[0]?.invoiceNumber ?? order.orderNumber;
    const isProforma = order.paymentStatus !== 'PAID' && order.status !== 'COMPLETED';

    const totalRefund = (order.returns || []).reduce((s, r) => s + (Number(r.refundAmount) || 0), 0);
    const hasReturns = totalRefund > 0;

    // Calculate active items and deduct returned quantities
    const items = (order.lines || []).map((l) => {
      let returnedQty = 0;
      for (const ret of order.returns || []) {
        if (ret.lines) {
          for (const rl of ret.lines) {
            if (rl.productId === l.productId) {
              returnedQty += Number(rl.quantity) || 0;
            }
          }
        }
      }

      const origQty = Number(l.quantity) || 0;
      const activeQty = Math.max(0, origQty - returnedQty);
      const unitPrice = Number(l.unitPrice) || 0;
      const lineDiscount = Number(l.discountAmount) || 0;
      const lineTax = Number(l.taxAmount) || 0;

      const unitDiscount = origQty > 0 ? lineDiscount / origQty : 0;
      const unitTax = origQty > 0 ? lineTax / origQty : 0;
      const activeLineDiscount = unitDiscount * activeQty;
      const activeLineTax = unitTax * activeQty;
      const activeLineSubtotal = Math.max(0, (activeQty * unitPrice) - activeLineDiscount);

      return {
        name: l.product?.name ?? 'Produk',
        quantity: activeQty,
        originalQuantity: origQty,
        returnedQuantity: returnedQty,
        uom: l.uom?.symbol ?? l.uom?.name ?? 'Pcs',
        unitPrice,
        discountAmount: activeLineDiscount,
        taxRate: Number(l.taxRate) || 0,
        taxAmount: activeLineTax,
        lineTotal: activeLineSubtotal,
        isCombo: l.product?.type === 'COMBO',
        comboItems:
          l.product?.type === 'COMBO' && l.product.comboItems && l.product.comboItems.length > 0
            ? l.product.comboItems.map((ci) => ({
                id: ci.id,
                name: ci.componentProduct?.name ?? 'Item',
                quantity: (Number(ci.quantity) || 1) * activeQty,
                unitQty: Number(ci.quantity) || 1,
                uom: ci.componentProduct?.baseUom?.symbol ?? ci.componentProduct?.baseUom?.name ?? 'Pcs',
              }))
            : [],
      };
    });

    const isVoided = order.status === 'VOIDED';
    const isRefunded = order.status === 'REFUNDED' || (order.lines.length > 0 && items.every((it) => it.quantity === 0));
    const isPartialReturn = !isRefunded && hasReturns;

    const watermark = isVoided
      ? 'VOIDED / DIBATALKAN'
      : isRefunded
      ? 'REFUNDED / TELAH DIRETUR TOTAL'
      : isPartialReturn
      ? 'PARTIAL RETUR'
      : isProforma
      ? 'PROFORMA / COPY'
      : isReprint
      ? 'COPY / SALINAN'
      : undefined;
    const copyLabel = printCount > 0 ? `COPY ${printCount}` : undefined;

    // Active items to display (items with activeQty > 0 or all if none returned yet)
    const activeItems = (hasReturns || isVoided || isRefunded) ? items.filter((it) => it.quantity > 0) : items;
    const displayedItems = activeItems.length > 0 ? activeItems : items;

    const subtotalNum = activeItems.reduce((s, it) => s + (it.quantity * it.unitPrice), 0);
    const discountNum = activeItems.reduce((s, it) => s + it.discountAmount, 0);
    const taxNum = activeItems.reduce((s, it) => s + it.taxAmount, 0);
    const roundingNum = Number(order.roundingAmount) || 0;
    const grandTotalNum = (isVoided || isRefunded)
      ? 0
      : hasReturns
      ? Math.max(0, Number(order.totalAmount) - totalRefund)
      : Number(order.totalAmount) || 0;
    const paidNum = Number(order.paidAmount) || 0;
    const changeNum = Number(order.changeAmount) || 0;

    const payments = (order.payments || []).map((p) => ({
      methodName: p.paymentMethod?.name ?? 'Cash',
      methodType: p.paymentMethod?.type ?? 'CASH',
      amount: Number(p.amount) || 0,
      referenceNumber: p.referenceNumber ?? null,
    }));

    // Build plain-text thermal printout representation
    const textLines: string[] = [];
    textLines.push('========================================');
    textLines.push(`            ${storeName.toUpperCase()}`);
    if (address) textLines.push(`     ${address}`);
    if (phone) textLines.push(`           Tel: ${phone}`);
    if (website) textLines.push(`         ${website}`);
    if (socialMedia) textLines.push(`      ${socialMedia}`);
    if (receiptHeaderNotes) textLines.push(`     ${receiptHeaderNotes}`);
    textLines.push('----------------------------------------');

    if (isVoided) {
      textLines.push('****************************************');
      textLines.push('    *** TRANSAKSI INI TELAH VOID ***    ');
      textLines.push('        (DIBATALKAN / TIDAK SAH)        ');
      textLines.push('****************************************');
    } else if (isRefunded) {
      textLines.push('****************************************');
      textLines.push('  *** TRANSAKSI TELAH DIRETUR FULL ***  ');
      textLines.push('       (REFUNDED / TIDAK BERLAKU)       ');
      textLines.push('****************************************');
    } else if (isPartialReturn) {
      textLines.push('****************************************');
      textLines.push('   *** CETAKAN SETELAH RETUR ***        ');
      textLines.push('    (HANYA MEMUAT ITEM YANG AKTIF)      ');
      textLines.push('****************************************');
    } else if (watermark) {
      textLines.push(`       *** [ ${watermark} ] ***`);
    }

    if (copyLabel) {
      textLines.push(`             *** ${copyLabel} ***`);
    }

    const outletTz = order.outlet?.timezone || DEFAULT_OUTLET_TIMEZONE;
    const orderDateStr = formatDateTimeInTimezone(order.orderDate, outletTz);
    textLines.push(`TAX INVOICE: ${invoiceNumber}`);
    textLines.push(`ORDER NO   : ${order.orderNumber}`);
    textLines.push(`DATE       : ${orderDateStr}`);
    textLines.push(`CASHIER    : ${order.cashier?.displayName ?? order.cashier?.email ?? 'Kasir'}`);
    textLines.push(`REGISTER   : ${order.register?.name ?? 'POS'}`);
    const isRestaurant = order.outlet?.outletType === 'RESTAURANT';
    if (isRestaurant && order.diningType) {
      const diningLabel = order.diningType === 'TAKE_AWAY' ? 'TAKE-AWAY' : order.diningType === 'DELIVERY' ? 'DELIVERY' : 'DINE-IN';
      textLines.push(`SERVICE    : ${diningLabel}`);
    }
    if (isRestaurant && ((order as any).table?.name || order.tableId)) {
      textLines.push(`TABLE      : Meja ${(order as any).table?.name ?? order.tableId}`);
    }
    if (isRestaurant && order.queueNumber) {
      textLines.push('========================================');
      textLines.push(`      *** NO. ANTREAN: #${String(order.queueNumber).padStart(3, '0')} ***`);
      textLines.push('========================================');
    }
    if (order.customer) textLines.push(`CUSTOMER   : ${order.customer.name}`);
    if (order.salesChannel) textLines.push(`CHANNEL    : ${order.salesChannel.name}`);
    textLines.push('----------------------------------------');
    textLines.push('ITEM               QTY    PRICE    TOTAL');
    textLines.push('----------------------------------------');

    if (activeItems.length === 0) {
      textLines.push(' (TIDAK ADA ITEM AKTIF / SUDAH DIRETUR)');
    } else {
      for (const item of activeItems) {
        const nameLine = item.name.length > 38 ? item.name.slice(0, 35) + '...' : item.name;
        textLines.push(nameLine);
        const qtyPrice = `${item.quantity} ${item.uom} @ ${(item.unitPrice || 0).toLocaleString('id-ID')}`;
        const totalStr = (item.lineTotal || 0).toLocaleString('id-ID');
        textLines.push(`  ${qtyPrice.padEnd(24)} ${totalStr.padStart(12)}`);
        if (item.comboItems && item.comboItems.length > 0) {
          for (const ci of item.comboItems) {
            textLines.push(`    • ${ci.quantity}x ${ci.name}`);
          }
        }
        if (item.returnedQuantity > 0) {
          textLines.push(`  (Beli Awal: ${item.originalQuantity}, Retur: -${item.returnedQuantity})`);
        }
        if (item.discountAmount > 0) {
          textLines.push(`  (Disc: -Rp ${item.discountAmount.toLocaleString('id-ID')})`);
        }
      }
    }

    textLines.push('----------------------------------------');
    textLines.push(`SUBTOTAL   : ${subtotalNum.toLocaleString('id-ID').padStart(25)}`);
    if (discountNum > 0) {
      textLines.push(`DISCOUNT   : ${(-discountNum).toLocaleString('id-ID').padStart(25)}`);
    }
    if (isRestaurant && Number(order.packagingFeeAmount || 0) > 0) {
      textLines.push(`PACKAGING  : ${Number(order.packagingFeeAmount).toLocaleString('id-ID').padStart(25)}`);
    }
    if (isRestaurant && Number(order.serviceChargeAmount || 0) > 0) {
      textLines.push(`SVC CHARGE : ${Number(order.serviceChargeAmount).toLocaleString('id-ID').padStart(25)}`);
    }
    if (taxNum > 0) {
      textLines.push(`TAX        : ${taxNum.toLocaleString('id-ID').padStart(25)}`);
    }
    if (roundingNum !== 0) {
      textLines.push(`ROUNDING   : ${roundingNum.toLocaleString('id-ID').padStart(25)}`);
    }
    textLines.push('========================================');
    textLines.push(`TOTAL NET  : ${grandTotalNum.toLocaleString('id-ID').padStart(25)}`);
    textLines.push('----------------------------------------');

    for (const p of payments) {
      const ref = p.referenceNumber ? ` (${p.referenceNumber})` : '';
      textLines.push(`${(p.methodName + ref).padEnd(15)}: ${p.amount.toLocaleString('id-ID').padStart(23)}`);
    }

    if (totalRefund > 0) {
      textLines.push(`REFUND RETUR   : ${(-totalRefund).toLocaleString('id-ID').padStart(21)}`);
      textLines.push(`NET DITERIMA   : ${Math.max(0, paidNum - totalRefund).toLocaleString('id-ID').padStart(21)}`);
    }

    textLines.push(`CHANGE     : ${changeNum.toLocaleString('id-ID').padStart(25)}`);
    textLines.push('========================================');
    if (receiptFooter) {
      textLines.push(`     ${receiptFooter}`);
    }
    textLines.push('     Thank you for your business!');
    textLines.push('          Powered by RjPOS');
    textLines.push('========================================\n');

    return {
      header: {
        storeName,
        logoUrl,
        address,
        phone,
        email,
        website,
        socialMedia,
        receiptHeaderNotes,
      },
      metadata: {
        receiptType: isProforma ? 'PROFORMA' : 'FINAL_TAX_INVOICE',
        watermark,
        copyLabel,
        orderNumber: order.orderNumber,
        invoiceNumber,
        date: formatDateTimeInTimezone(order.orderDate || new Date(), outletTz),
        cashierName: order.cashier?.displayName ?? order.cashier?.email ?? 'Kasir',
        registerName: order.register?.name ?? 'POS',
        outletName: order.outlet?.name ?? 'RjPOS Outlet',
        warehouseName: order.warehouse?.name ?? 'Gudang Utama',
        customerName: order.customer?.name ?? (order as any).customerName ?? null,
        salesChannelName: order.salesChannel?.name ?? null,
        diningType: isRestaurant ? (order.diningType ?? null) : null,
        tableName: isRestaurant ? ((order as any).table?.name ?? null) : null,
        queueNumber: isRestaurant ? (order.queueNumber ?? null) : null,
        formattedQueueNumber: (isRestaurant && order.queueNumber) ? `#${String(order.queueNumber).padStart(3, '0')}` : null,
      },
      items: displayedItems,
      financials: {
        subtotal: subtotalNum,
        totalDiscount: discountNum,
        taxRateSummary: Number(order.lines?.[0]?.taxRate) || 0,
        taxAmount: taxNum,
        roundingAmount: roundingNum,
        total: grandTotalNum,
        originalTotal: Number(order.totalAmount) || 0,
        totalRefund,
        paidAmount: paidNum,
        netPaidAmount: Math.max(0, paidNum - totalRefund),
        changeAmount: changeNum,
        paymentStatus: order.paymentStatus,
        payments,
      },
      footer: {
        notes: receiptFooter,
        branding: 'Powered by RjPOS',
      },
      rawText: textLines.join('\n'),
    };
  }
}
