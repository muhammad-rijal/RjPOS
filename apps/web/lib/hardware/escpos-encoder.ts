// ESC/POS Binary Command Encoder for 58mm / 80mm Thermal Printers

export interface ReceiptItem {
  name: string;
  qty: number;
  unitPrice: number;
  originalPrice?: number;
  subtotal: number;
  discount?: number;
  note?: string;
  isAddon?: boolean;
  isCombo?: boolean;
  comboItems?: Array<{ name: string; qty?: number }>;
  modifiers?: Array<{ name: string; price: number }>;
}

export interface PaymentBreakdown {
  method: string;
  amount: number;
  reference?: string;
}

export interface ReceiptData {
  storeName: string;
  outletName?: string;
  address?: string;
  phone?: string;
  taxId?: string;
  orderNumber: string;
  date: string;
  cashierName: string;
  waiterName?: string;
  diningType?: string;
  channelName?: string;
  customerName?: string;
  tableOrRef?: string;
  isReprint?: boolean;
  copyLabel?: string;
  items: ReceiptItem[];
  subtotal: number;
  discountTotal?: number;
  taxAmount?: number;
  serviceCharge?: number;
  packagingFee?: number;
  rounding?: number;
  grandTotal: number;
  payments: PaymentBreakdown[];
  tenderedAmount?: number;
  changeAmount?: number;
  footerNotes?: string[];
  qrCodeContent?: string;
  barcodeContent?: string;
  locale?: 'id' | 'en';
}

export interface KitchenStationTicketItem {
  name: string;
  qty: number;
  uom?: string;
  modifiers?: string[];
  notes?: string | null;
}

export interface KitchenStationTicketData {
  stationName: string;
  stationCode?: string;
  orderNumber: string;
  tableName?: string;
  diningType?: string;
  channelName?: string;
  customerName?: string;
  waiterName?: string;
  orderTime: string;
  roundNumber?: number;
  isAdditional?: boolean;
  items: KitchenStationTicketItem[];
  paperWidth?: 58 | 80;
  beep?: boolean;
  autoCut?: boolean;
}

export interface GuestCheckBillData {
  storeName: string;
  outletName?: string;
  address?: string;
  phone?: string;
  taxId?: string;
  orderNumber: string;
  date: string;
  cashierName?: string;
  customerName?: string;
  tableName?: string;
  diningType?: string;
  guestCount?: number;
  items: ReceiptItem[];
  subtotal: number;
  discountTotal?: number;
  packagingFee?: number;
  serviceCharge?: number;
  taxAmount?: number;
  rounding?: number;
  grandTotal: number;
  locale?: 'id' | 'en';
  paperWidth?: 58 | 80;
}

export interface TableRunnerSlipItem {
  name: string;
  notes?: string | null;
}

export interface TableRunnerSlipData {
  orderNumber: string;
  tableName: string;
  diningType: string;
  roundNumber: number;
  isAdditional: boolean;
  guestCount: number;
  customerName: string;
  waiterName: string;
  orderTime: string;
  items: TableRunnerSlipItem[];
  printerInterface?: string;
  printerDeviceName?: string | null;
  printerIp?: string | null;
  printerPort?: number;
  paperWidth?: number;
  autoCut?: boolean;
  feedLines?: number;
}

export class EscPosEncoder {
  private buffer: number[] = [];
  private paperWidth: 58 | 80 = 80;
  private maxChars: number = 48; // 32 for 58mm, 48 for 80mm

  constructor(paperWidth: 58 | 80 = 80) {
    this.setPaperWidth(paperWidth);
    this.init();
  }

  public setPaperWidth(width: 58 | 80): this {
    this.paperWidth = width;
    this.maxChars = width === 58 ? 32 : 48;
    return this;
  }

  public init(): this {
    // ESC @: Initialize printer
    this.buffer.push(0x1b, 0x40);
    return this;
  }

  public alignLeft(): this {
    // ESC a 0: Align Left
    this.buffer.push(0x1b, 0x61, 0x00);
    return this;
  }

  public alignCenter(): this {
    // ESC a 1: Align Center
    this.buffer.push(0x1b, 0x61, 0x01);
    return this;
  }

  public alignRight(): this {
    // ESC a 2: Align Right
    this.buffer.push(0x1b, 0x61, 0x02);
    return this;
  }

  public bold(enable: boolean = true): this {
    // ESC E n: Bold font
    this.buffer.push(0x1b, 0x45, enable ? 0x01 : 0x00);
    return this;
  }

  public doubleSize(enable: boolean = true): this {
    // GS ! n: Character size (0x11 = 2x width & height, 0x00 = normal)
    this.buffer.push(0x1d, 0x21, enable ? 0x11 : 0x00);
    return this;
  }

  public invert(enable: boolean = true): this {
    // GS B n: Turn white/black reverse print mode on/off
    this.buffer.push(0x1d, 0x42, enable ? 0x01 : 0x00);
    return this;
  }

  public lineFeed(lines: number = 1): this {
    for (let i = 0; i < lines; i++) {
      this.buffer.push(0x0a);
    }
    return this;
  }

  public rawText(text: string): this {
    // Encode string to ASCII / Latin-1 bytes
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code < 128) {
        this.buffer.push(code);
      } else {
        // Fallback or replace non-ascii
        this.buffer.push(0x3f); // '?'
      }
    }
    return this;
  }

  public textLine(text: string = ''): this {
    this.rawText(text);
    this.buffer.push(0x0a);
    return this;
  }

  public divider(char: string = '-'): this {
    const line = char.repeat(this.maxChars).slice(0, this.maxChars);
    return this.textLine(line);
  }

  public doubleDivider(): this {
    return this.divider('=');
  }

  public twoColumnLine(left: string, right: string): this {
    const targetLen = this.maxChars;
    const rightTrimmed = right.trim();
    let leftAvailable = targetLen - rightTrimmed.length - 1;
    if (leftAvailable < 4) leftAvailable = 4;

    const leftTrimmed = left.length > leftAvailable ? left.slice(0, leftAvailable) : left;
    const spaces = Math.max(1, targetLen - leftTrimmed.length - rightTrimmed.length);
    const line = leftTrimmed + ' '.repeat(spaces) + rightTrimmed;
    return this.textLine(line);
  }

  public itemRow(name: string, qty: number, price: number, total: number, discount: number = 0, originalPrice?: number): this {
    const formattedTotal = this.formatCurrency(total);
    const hasPromo = originalPrice && originalPrice > price;
    const promoSuffix = hasPromo ? ` (Normal: ${this.formatCurrency(originalPrice)})` : '';
    const qtyPriceStr = `${qty} x ${this.formatCurrency(price)}${promoSuffix}`;

    if (this.paperWidth === 58) {
      // 58mm (32 chars) format:
      // Line 1: Item Name
      // Line 2: Qty x Price          Total
      this.textLine(name);
      this.twoColumnLine(`  ${qtyPriceStr}`, formattedTotal);
      if (discount > 0) {
        this.twoColumnLine(`  (Diskon)`, `-${this.formatCurrency(discount)}`);
      }
    } else {
      // 80mm (48 chars) format:
      // Item Name                    Total
      //   2 x Rp 15.000 (Normal: Rp 20.000)
      this.twoColumnLine(name, formattedTotal);
      if (discount > 0) {
        this.twoColumnLine(`  ${qtyPriceStr} (Disc -${this.formatCurrency(discount)})`, '');
      } else {
        this.textLine(`  ${qtyPriceStr}`);
      }
    }
    return this;
  }

  public cut(full: boolean = false): this {
    // Feed and cut paper (GS V m n)
    this.lineFeed(3);
    this.buffer.push(0x1d, 0x56, full ? 0x00 : 0x01);
    return this;
  }

  public kickCashDrawer(pin: 2 | 5 = 2): this {
    // ESC p m t1 t2: Generate pulse to open cash drawer
    // pin 2: m = 0; pin 5: m = 1
    const m = pin === 2 ? 0x00 : 0x01;
    this.buffer.push(0x1b, 0x70, m, 0x19, 0xfa);
    return this;
  }

  public qrCode(content: string, size: number = 6): this {
    if (!content) return this;
    const strLen = content.length + 3;
    const pL = strLen % 256;
    const pH = Math.floor(strLen / 256);

    // 1. Model: QR Code Model 2 (GS ( k 4 0 49 65 50 0)
    this.buffer.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);

    // 2. Size: (GS ( k 3 0 49 67 size)
    const validSize = Math.max(1, Math.min(16, size));
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, validSize);

    // 3. Error correction: Level M (GS ( k 3 0 49 69 49)
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);

    // 4. Store data in symbol storage (GS ( k pL pH 49 80 48 <data>)
    this.buffer.push(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30);
    for (let i = 0; i < content.length; i++) {
      this.buffer.push(content.charCodeAt(i));
    }

    // 5. Print QR symbol (GS ( k 3 0 49 81 48)
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
    this.lineFeed(1);
    return this;
  }

  public barcode(content: string, height: number = 60): this {
    if (!content) return this;
    // Set barcode height (GS h n)
    this.buffer.push(0x1d, 0x68, height);
    // Set barcode width (GS w n)
    this.buffer.push(0x1d, 0x77, 0x02);
    // Set HRI position below (GS H 2)
    this.buffer.push(0x1d, 0x48, 0x02);
    // Print Code128 (GS k 73 len <data>)
    this.buffer.push(0x1d, 0x6b, 0x49, content.length);
    for (let i = 0; i < content.length; i++) {
      this.buffer.push(content.charCodeAt(i));
    }
    this.lineFeed(1);
    return this;
  }

  public beep(count: number = 2): this {
    // ESC B n t (Buzzer sound on compatible thermal printers)
    this.buffer.push(0x1b, 0x42, Math.max(1, Math.min(9, count)), 0x02);
    // Also send standard ASCII BEL (0x07)
    this.buffer.push(0x07);
    return this;
  }

  public buildReceipt(data: ReceiptData, openDrawer: boolean = false): this {
    this.init();

    if (openDrawer) {
      this.kickCashDrawer(2);
    }

    const isEn = data.locale === 'en';

    // Header
    this.alignCenter();
    if (data.isReprint) {
      const copyText = data.copyLabel || (isEn ? 'RECEIPT COPY' : 'SALINAN STRUK');
      this.invert(true).bold(true).textLine(` *** ${copyText} *** `).invert(false).bold(false);
    }
    this.doubleSize(true).bold(true).textLine(data.storeName).doubleSize(false).bold(false);
    
    if (data.outletName) {
      this.bold(true).textLine(data.outletName).bold(false);
    }
    if (data.address) {
      this.textLine(data.address);
    }
    if (data.phone) {
      this.textLine(`Telp: ${data.phone}`);
    }
    if (data.taxId) {
      this.textLine(`NPWP: ${data.taxId}`);
    }

    this.divider();

    // Order Info
    this.alignLeft();
    this.twoColumnLine(`No: ${data.orderNumber}`, data.date);
    this.twoColumnLine(
      `${isEn ? 'Cashier' : 'Kasir'}: ${data.cashierName}`,
      data.waiterName ? `${isEn ? 'Waiter' : 'Pramusaji'}: ${data.waiterName}` : (data.customerName ? `Cust: ${data.customerName}` : '')
    );
    if (data.waiterName && data.customerName) {
      this.textLine(`Cust: ${data.customerName}`);
    }
    if (data.diningType || data.channelName) {
      this.twoColumnLine(
        data.diningType ? `${isEn ? 'Service' : 'Layanan'}: ${data.diningType}` : '',
        data.channelName ? `Channel: ${data.channelName}` : ''
      );
    }
    if (data.tableOrRef) {
      this.textLine(`${isEn ? 'Table/Ref' : 'Meja/Ref'}: ${data.tableOrRef}`);
    }

    this.divider();

    // Line items
    for (const item of data.items) {
      const displayName = item.isAddon ? `  ↳ + ${item.name}` : item.name;
      this.itemRow(displayName, item.qty, item.unitPrice, item.subtotal, item.discount || 0, item.originalPrice);

      // ONLY show components if item is a COMBO bundle. Never show raw kit ingredients on POS receipt!
      if (item.isCombo && item.comboItems && item.comboItems.length > 0) {
        for (const ci of item.comboItems) {
          this.textLine(`    ↳ Isi Combo: ${ci.name}${ci.qty && ci.qty > 1 ? ` x${ci.qty}` : ''}`);
        }
      }

      if (item.modifiers && item.modifiers.length > 0) {
        for (const mod of item.modifiers) {
          const modPrice = mod.price > 0 ? ` (+${this.formatCurrency(mod.price)})` : '';
          this.textLine(`    ↳ + ${mod.name}${modPrice}`);
        }
      }

      if (item.note) {
        this.textLine(`    * ${item.note}`);
      }
    }

    this.divider();

    // Totals
    this.alignLeft();
    this.twoColumnLine(isEn ? 'Subtotal' : 'Subtotal', this.formatCurrency(data.subtotal));

    if (data.discountTotal && data.discountTotal > 0) {
      this.twoColumnLine(isEn ? 'Total Discount' : 'Diskon Total', `-${this.formatCurrency(data.discountTotal)}`);
    }
    if (data.packagingFee && data.packagingFee > 0) {
      this.twoColumnLine(isEn ? 'Packaging Fee' : 'Biaya Kemasan', this.formatCurrency(data.packagingFee));
    }
    if (data.serviceCharge && data.serviceCharge > 0) {
      this.twoColumnLine(isEn ? 'Service Charge' : 'Biaya Layanan', this.formatCurrency(data.serviceCharge));
    }
    if (data.taxAmount && data.taxAmount > 0) {
      this.twoColumnLine(isEn ? 'Tax (PPN/PB1)' : 'Pajak (PPN/PB1)', this.formatCurrency(data.taxAmount));
    }
    if (data.rounding && data.rounding !== 0) {
      this.twoColumnLine(isEn ? 'Rounding' : 'Pembulatan', this.formatCurrency(data.rounding));
    }

    this.doubleDivider();
    this.bold(true).twoColumnLine('GRAND TOTAL', this.formatCurrency(data.grandTotal)).bold(false);
    this.doubleDivider();

    // Payments
    for (const pay of data.payments) {
      const refStr = pay.reference ? ` (${pay.reference})` : '';
      const payLabel = isEn ? 'Paid' : 'Bayar';
      this.twoColumnLine(`${payLabel}: ${pay.method}${refStr}`, this.formatCurrency(pay.amount));
    }

    if (data.tenderedAmount !== undefined) {
      this.twoColumnLine(isEn ? 'Cash Tendered' : 'Uang Diterima', this.formatCurrency(data.tenderedAmount));
    }
    if (data.changeAmount !== undefined) {
      this.bold(true).twoColumnLine(isEn ? 'Change' : 'Kembalian', this.formatCurrency(data.changeAmount)).bold(false);
    }

    this.divider();

    // Footer & QR / Barcode
    this.alignCenter();
    if (data.qrCodeContent) {
      this.textLine(isEn ? 'Scan to Verify Transaction:' : 'Pindai untuk Validasi Transaksi:');
      this.qrCode(data.qrCodeContent, this.paperWidth === 58 ? 5 : 6);
    } else if (data.barcodeContent) {
      this.barcode(data.barcodeContent, 50);
    }

    if (data.footerNotes && data.footerNotes.length > 0) {
      for (const note of data.footerNotes) {
        this.textLine(note);
      }
    } else {
      if (isEn) {
        this.textLine('Thank You for Your Visit!');
        this.textLine('Goods sold cannot be returned or refunded');
        this.textLine('unless prior agreement.');
      } else {
        this.textLine('Terima Kasih Atas Kunjungan Anda!');
        this.textLine('Barang yang sudah dibeli tidak dapat ditukar/dikembalikan');
        this.textLine('kecuali dengan perjanjian khusus.');
      }
    }

    this.textLine('Powered by RjPOS Cloud POS System');
    this.cut(false);

    return this;
  }

  public buildKitchenStationTicket(data: KitchenStationTicketData): this {
    if (data.paperWidth === 58 || data.paperWidth === 80) {
      this.setPaperWidth(data.paperWidth);
    }
    this.init();

    if (data.beep !== false) {
      this.beep(2);
    }

    // Header: Station Banner
    this.alignCenter();
    this.invert(true).bold(true).textLine(` [ STASIUN: ${data.stationName.toUpperCase()} ] `).invert(false).bold(false);
    
    // Large Table / Order Mode
    this.lineFeed(1);
    this.bold(true).doubleSize(true).textLine(data.tableName ? `MEJA: ${data.tableName}` : (data.diningType || 'TAKEAWAY')).doubleSize(false).bold(false);
    
    this.divider('=');

    // Metadata
    this.alignLeft();
    this.twoColumnLine(`Order: ${data.orderNumber}`, data.orderTime || new Date().toLocaleTimeString('id-ID'));
    const roundLabel = data.roundNumber ? `Round #${data.roundNumber}${data.isAdditional ? ' [TAMBAHAN]' : ' [AWAL]'}` : 'Order Baru';
    this.twoColumnLine(`Tipe: ${data.diningType || 'Dine-In'}`, roundLabel);
    if (data.customerName) {
      this.twoColumnLine(`Tamu: ${data.customerName}`, data.waiterName ? `Waiter: ${data.waiterName}` : '');
    } else if (data.waiterName) {
      this.textLine(`Waiter: ${data.waiterName}`);
    }

    this.divider('-');

    // Items list (High visibility for chefs)
    for (const item of data.items) {
      const uomSuffix = item.uom ? ` ${item.uom}` : '';
      this.bold(true).doubleSize(true).textLine(`[ ${item.qty}x ] ${item.name}${uomSuffix}`).doubleSize(false).bold(false);
      
      if (item.modifiers && item.modifiers.length > 0) {
        for (const mod of item.modifiers) {
          this.bold(true).textLine(`   ↳ + ${mod}`).bold(false);
        }
      }

      if (item.notes) {
        this.bold(true).textLine(`   * CATATAN: ${item.notes.toUpperCase()}`).bold(false);
      }
      this.lineFeed(1);
    }

    this.divider('-');
    this.alignCenter();
    this.textLine(`Total: ${data.items.length} Menu Stasiun`);
    this.textLine('=== TIKET PESANAN DAPUR ===');
    this.lineFeed(3);

    if (data.autoCut !== false) {
      this.cut(false);
    }

    return this;
  }

  public buildGuestCheckBill(data: GuestCheckBillData): this {
    if (data.paperWidth === 58 || data.paperWidth === 80) {
      this.setPaperWidth(data.paperWidth);
    }
    this.init();

    const isEn = data.locale === 'en';

    // Header
    this.alignCenter();
    this.doubleSize(true).bold(true).textLine(data.storeName).doubleSize(false).bold(false);
    if (data.outletName) {
      this.bold(true).textLine(data.outletName).bold(false);
    }
    if (data.address) {
      this.textLine(data.address);
    }
    if (data.phone) {
      this.textLine(`Telp: ${data.phone}`);
    }

    this.divider('=');
    this.invert(true).bold(true).textLine(isEn ? ' *** GUEST CHECK BILL *** ' : ' *** TAGIHAN SEMENTARA *** ').invert(false).bold(false);
    this.bold(true).textLine(isEn ? 'BUKAN BUKTI PEMBAYARAN SAH' : 'BUKAN BUKTI PEMBAYARAN SAH').bold(false);
    this.divider('=');

    // Details
    this.alignLeft();
    this.twoColumnLine(`No: ${data.orderNumber}`, data.date);
    if (data.tableName) {
      this.twoColumnLine(`${isEn ? 'Table' : 'Meja'}: ${data.tableName}`, data.guestCount ? `${data.guestCount} ${isEn ? 'Guests' : 'Tamu'}` : '');
    }
    if (data.customerName) {
      this.twoColumnLine(`Tamu: ${data.customerName}`, data.cashierName ? `Kasir: ${data.cashierName}` : '');
    }

    this.divider('-');

    // Items
    for (const item of data.items) {
      const displayName = item.isAddon ? `  ↳ + ${item.name}` : item.name;
      this.itemRow(displayName, item.qty, item.unitPrice, item.subtotal, item.discount || 0);
      if (item.modifiers && item.modifiers.length > 0) {
        for (const mod of item.modifiers) {
          const modPrice = mod.price > 0 ? ` (+${this.formatCurrency(mod.price)})` : '';
          this.textLine(`    ↳ + ${mod.name}${modPrice}`);
        }
      }
      if (item.note) {
        this.textLine(`    * ${item.note}`);
      }
    }

    this.divider('-');

    // Totals
    this.alignLeft();
    this.twoColumnLine('Subtotal', this.formatCurrency(data.subtotal));

    if (data.discountTotal && data.discountTotal > 0) {
      this.twoColumnLine(isEn ? 'Total Discount' : 'Diskon Total', `-${this.formatCurrency(data.discountTotal)}`);
    }
    if (data.packagingFee && data.packagingFee > 0) {
      this.twoColumnLine(isEn ? 'Packaging Fee' : 'Biaya Kemasan', this.formatCurrency(data.packagingFee));
    }
    if (data.serviceCharge && data.serviceCharge > 0) {
      this.twoColumnLine(isEn ? 'Service Charge' : 'Biaya Layanan', this.formatCurrency(data.serviceCharge));
    }
    if (data.taxAmount && data.taxAmount > 0) {
      this.twoColumnLine(isEn ? 'Tax (PPN/PB1)' : 'Pajak (PPN/PB1)', this.formatCurrency(data.taxAmount));
    }
    if (data.rounding && data.rounding !== 0) {
      this.twoColumnLine(isEn ? 'Rounding' : 'Pembulatan', this.formatCurrency(data.rounding));
    }

    this.doubleDivider();
    this.bold(true).twoColumnLine(isEn ? 'TOTAL ESTIMATE' : 'ESTIMASI TOTAL', this.formatCurrency(data.grandTotal)).bold(false);
    this.doubleDivider();

    // Footer instruction
    this.alignCenter();
    this.textLine(isEn ? 'Please make payment at the cashier counter' : 'Silakan lakukan pembayaran di meja kasir');
    this.textLine(isEn ? 'or notify the service waiter.' : 'atau panggil pramusaji yang bertugas.');
    this.textLine('=== TERIMA KASIH ===');
    this.lineFeed(3);
    this.cut(false);

    return this;
  }

  public buildTableRunnerSlip(data: TableRunnerSlipData): this {
    if (data.paperWidth === 58 || data.paperWidth === 80) {
      this.setPaperWidth(data.paperWidth);
    }
    this.init();
    this.alignCenter();
    this.bold(true).doubleSize(true).textLine('SLIP REKAP MEJA').doubleSize(false).bold(false);
    this.textLine('(Table Runner / Waiter Slip)');
    this.divider('=');

    this.alignLeft();
    this.twoColumnLine('Meja', data.tableName || '-');
    this.twoColumnLine('No Order', data.orderNumber || '-');
    this.twoColumnLine('Tipe', `${data.diningType || 'Dine In'} (${data.guestCount || 1} Tamu)`);
    const roundStr = data.isAdditional ? `Round #${data.roundNumber} [TAMBAHAN]` : `Round #${data.roundNumber} [AWAL]`;
    this.twoColumnLine('Round', roundStr);
    this.twoColumnLine('Waiter/Kasir', data.waiterName || '-');
    this.twoColumnLine('Waktu', data.orderTime || new Date().toLocaleTimeString('id-ID'));
    this.divider('-');

    // Checklist Items
    for (const item of data.items) {
      this.bold(true).textLine(`[ ] ${item.name}`).bold(false);
      if (item.notes) {
        this.textLine(`    ${item.notes}`);
      }
    }

    this.divider('-');
    this.alignCenter();
    this.textLine(`Total: ${data.items.length} Baris Menu`);
    this.textLine('Tandai [v] saat disajikan ke meja');
    this.divider('=');

    const feed = data.feedLines ?? 3;
    if (feed > 0) {
      this.lineFeed(feed);
    }

    if (data.autoCut !== false) {
      this.cut(false);
    }

    return this;
  }

  public buildTestReceipt(paperWidth: 58 | 80 = 80, isRestaurant: boolean = false): this {
    this.setPaperWidth(paperWidth);
    this.init();
    this.alignCenter();
    this.bold(true).doubleSize(true).textLine('OUTLET SAMPLE RJPOS').doubleSize(false).bold(false);
    this.textLine('Jl. Sample No. XX, Kota Sample');
    this.textLine('Telp: 08XX-XXXX-XXXX');
    this.divider();
    this.alignLeft();
    this.twoColumnLine('Waktu Uji:', new Date().toLocaleString('id-ID'));
    this.twoColumnLine('No. Struk:', 'SAMPLE-STRUK-#001');
    this.twoColumnLine('Kasir:', 'Kasir Sample');
    if (isRestaurant) {
      this.twoColumnLine('Waiter / Pramusaji:', 'Waiter Sample');
      this.twoColumnLine('Meja / Tamu:', 'Meja Sample #XX');
      this.twoColumnLine('Tipe Layanan:', 'Dine In (Makan di Tempat)');
    }
    this.twoColumnLine('Channel:', 'POS Kasir');
    this.divider();

    // Sample Items (No real product or real prices)
    // 1. Promo item showing Promo price and Normal price per line
    this.twoColumnLine('Product Sample A [PROMO]', 'Rp. XX.XXX');
    this.textLine('  1 x Rp. XX.XXX (Normal: Rp. XX.XXX)');
    this.textLine('  ↳ + Add-on Sample (Rp. XX.XXX)');

    // 2. Kit Sample: BoM internal manufacturing -> NO components shown on receipt!
    this.twoColumnLine('Kit Sample B', 'Rp. XX.XXX');
    this.textLine('  1 x Rp. XX.XXX');

    // 3. Combo Sample: Bundle Package -> Shows child components on receipt!
    this.twoColumnLine('Combo Paket Sample C', 'Rp. XX.XXX');
    this.textLine('  1 x Rp. XX.XXX');
    this.textLine('  ↳ Isi Combo: 1x Sample Ayam Goreng');
    this.textLine('  ↳ Isi Combo: 1x Sample Nasi Putih');
    this.textLine('  ↳ Isi Combo: 1x Sample Es Teh Manis');
    this.divider();

    // Financial Breakdown Sample
    this.twoColumnLine('Subtotal:', 'Rp. XX.XXX');
    this.twoColumnLine('Diskon Promo Sample:', '-Rp. XX.XXX');
    if (isRestaurant) {
      this.twoColumnLine('Biaya Kemasan Sample:', 'Rp. XX.XXX');
      this.twoColumnLine('Service Charge Sample:', 'Rp. XX.XXX');
      this.twoColumnLine('Pajak PB1 Sample (10%):', 'Rp. XX.XXX');
    } else {
      this.twoColumnLine('Pajak PPN Sample (11%):', 'Rp. XX.XXX');
    }
    this.twoColumnLine('Pembulatan Sample:', 'Rp. XX.XXX');
    this.divider();

    this.bold(true);
    this.twoColumnLine('TOTAL TAGIHAN:', 'Rp. XX.XXX');
    this.bold(false);
    this.twoColumnLine('Bayar Tunai:', 'Rp. XX.XXX');
    this.twoColumnLine('Kembalian:', 'Rp. XX.XXX');
    this.divider();

    this.alignCenter();
    this.textLine('Barcode Sample:');
    this.barcode('SAMPLE-12345', 40);
    this.textLine('*** UJI CETAK STRUK BERHASIL ***');
    this.textLine('*** TEST PRINT SUCCEEDED ***');
    this.beep();
    this.cut(false);
    return this;
  }

  public buildTestKitchenTicket(stationName: string = 'STASIUN SAMPLE', paperWidth: 58 | 80 = 80): this {
    this.setPaperWidth(paperWidth);
    this.init();
    this.alignCenter();
    this.bold(true).doubleSize(true).textLine(`[ STASIUN: ${stationName.toUpperCase()} ]`).doubleSize(false).bold(false);
    this.textLine('*** TIKET DAPUR SAMPLE ***');
    this.divider();
    this.alignLeft();
    this.twoColumnLine('Nomor Pesanan:', 'ORDER #SAMPLE - ROUND #1');
    this.twoColumnLine('Meja / Area:', 'MEJA SAMPLE #XX');
    this.twoColumnLine('Tipe Pesanan:', '[ DINE IN ]');
    this.twoColumnLine('Channel Penjualan:', 'POS KASIR');
    this.twoColumnLine('Pramusaji / Waiter:', 'Waiter Sample');
    this.twoColumnLine('Waktu Order:', new Date().toLocaleTimeString('id-ID'));
    this.divider();

    // No prices or monetary values in Kitchen Ticket!
    this.bold(true);
    this.textLine('1x Product Sample A (Goreng)');
    this.bold(false);
    this.textLine('   * Catatan: Sample Pedas Level XX');

    this.bold(true);
    this.textLine('2x Kit Sample B (Rebus)');
    this.bold(false);
    this.textLine('   * Catatan: Sample Tanpa Bawang');
    this.divider();

    this.alignCenter();
    this.textLine('*** TIKET DAPUR SAMPLE BERHASIL ***');
    this.textLine('*** KITCHEN TEST SUCCEEDED ***');
    this.beep();
    this.cut(false);
    return this;
  }

  public getBytes(): Uint8Array {
    return new Uint8Array(this.buffer);
  }

  private formatCurrency(amount: number): string {
    return 'Rp ' + Math.round(amount).toLocaleString('id-ID');
  }
}
