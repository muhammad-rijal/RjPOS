import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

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
  };
  items: Array<{
    name: string;
    quantity: number;
    uom: string;
    unitPrice: number;
    discountAmount: number;
    taxRate: number;
    lineTotal: number;
  }>;
  financials: {
    subtotal: number;
    totalDiscount: number;
    taxRateSummary: number;
    taxAmount: number;
    roundingAmount: number;
    total: number;
    paidAmount: number;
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

    // Header profile (Outlet takes priority, warehouse fallback)
    const storeName = order.outlet.name;
    const logoUrl = order.outlet.logoUrl ?? order.warehouse.logoUrl;
    const address = order.outlet.address ?? order.warehouse.address;
    const phone = order.outlet.phone ?? order.warehouse.phone;
    const email = order.outlet.email ?? order.warehouse.email;
    const website = order.outlet.website ?? order.warehouse.website;
    const socialMedia = order.outlet.socialMedia ?? order.warehouse.socialMedia;
    const receiptHeaderNotes = order.outlet.receiptHeaderNotes ?? order.warehouse.receiptHeaderNotes;
    const receiptFooter = order.outlet.receiptFooter ?? order.warehouse.receiptFooter;

    const invoiceNumber = order.invoices[0]?.invoiceNumber ?? order.orderNumber;
    const isProforma = order.paymentStatus !== 'PAID' && order.status !== 'COMPLETED';

    const watermark = isProforma ? 'PROFORMA / COPY' : isReprint ? 'COPY' : undefined;
    const copyLabel = printCount > 0 ? `COPY ${printCount}` : undefined;

    const items = order.lines.map((l) => ({
      name: l.product.name,
      quantity: l.quantity,
      uom: l.uom.symbol ?? l.uom.name,
      unitPrice: l.unitPrice,
      discountAmount: l.discountAmount,
      taxRate: l.taxRate,
      lineTotal: l.subtotal,
      isCombo: l.product.type === 'COMBO',
      comboItems:
        l.product.type === 'COMBO' && l.product.comboItems && l.product.comboItems.length > 0
          ? l.product.comboItems.map((ci) => ({
              id: ci.id,
              name: ci.componentProduct.name,
              quantity: ci.quantity * l.quantity,
              unitQty: ci.quantity,
              uom: ci.componentProduct.baseUom?.symbol ?? ci.componentProduct.baseUom?.name ?? 'Pcs',
            }))
          : [],
    }));

    const payments = order.payments.map((p) => ({
      methodName: p.paymentMethod.name,
      methodType: p.paymentMethod.type,
      amount: p.amount,
      referenceNumber: p.referenceNumber,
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

    if (watermark) {
      textLines.push(`       *** [ ${watermark} ] ***`);
    }
    if (copyLabel) {
      textLines.push(`             *** ${copyLabel} ***`);
    }

    textLines.push(`TAX INVOICE: ${invoiceNumber}`);
    textLines.push(`ORDER NO   : ${order.orderNumber}`);
    textLines.push(`DATE       : ${order.orderDate.toISOString().replace('T', ' ').slice(0, 19)}`);
    textLines.push(`CASHIER    : ${order.cashier.displayName}`);
    textLines.push(`REGISTER   : ${order.register.name}`);
    if (order.customer) textLines.push(`CUSTOMER   : ${order.customer.name}`);
    if (order.salesChannel) textLines.push(`CHANNEL    : ${order.salesChannel.name}`);
    textLines.push('----------------------------------------');
    textLines.push('ITEM               QTY    PRICE    TOTAL');
    textLines.push('----------------------------------------');

    for (const item of items) {
      const nameLine = item.name.length > 38 ? item.name.slice(0, 35) + '...' : item.name;
      textLines.push(nameLine);
      const qtyPrice = `${item.quantity} ${item.uom} @ ${item.unitPrice.toLocaleString('id-ID')}`;
      const totalStr = item.lineTotal.toLocaleString('id-ID');
      textLines.push(`  ${qtyPrice.padEnd(24)} ${totalStr.padStart(12)}`);
      if (item.comboItems && item.comboItems.length > 0) {
        for (const ci of item.comboItems) {
          textLines.push(`    • ${ci.quantity}x ${ci.name}`);
        }
      }
      if (item.discountAmount > 0) {
        textLines.push(`  (Disc: -Rp ${item.discountAmount.toLocaleString('id-ID')})`);
      }
    }

    textLines.push('----------------------------------------');
    textLines.push(`SUBTOTAL   : ${order.subtotal.toLocaleString('id-ID').padStart(25)}`);
    if (order.discountAmount > 0) {
      textLines.push(`DISCOUNT   : ${(-order.discountAmount).toLocaleString('id-ID').padStart(25)}`);
    }
    if (order.taxAmount > 0) {
      textLines.push(`TAX        : ${order.taxAmount.toLocaleString('id-ID').padStart(25)}`);
    }
    if (order.roundingAmount !== 0) {
      textLines.push(`ROUNDING   : ${order.roundingAmount.toLocaleString('id-ID').padStart(25)}`);
    }
    textLines.push('========================================');
    textLines.push(`TOTAL      : ${order.totalAmount.toLocaleString('id-ID').padStart(25)}`);
    textLines.push('----------------------------------------');

    for (const p of payments) {
      const ref = p.referenceNumber ? ` (${p.referenceNumber})` : '';
      textLines.push(`${(p.methodName + ref).padEnd(15)}: ${p.amount.toLocaleString('id-ID').padStart(23)}`);
    }

    textLines.push(`CHANGE     : ${order.changeAmount.toLocaleString('id-ID').padStart(25)}`);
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
        date: order.orderDate.toISOString(),
        cashierName: order.cashier.displayName,
        registerName: order.register.name,
        outletName: order.outlet.name,
        warehouseName: order.warehouse.name,
        customerName: order.customer?.name ?? null,
        salesChannelName: order.salesChannel?.name ?? null,
      },
      items,
      financials: {
        subtotal: order.subtotal,
        totalDiscount: order.discountAmount,
        taxRateSummary: order.lines[0]?.taxRate ?? 0,
        taxAmount: order.taxAmount,
        roundingAmount: order.roundingAmount,
        total: order.totalAmount,
        paidAmount: order.paidAmount,
        changeAmount: order.changeAmount,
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
