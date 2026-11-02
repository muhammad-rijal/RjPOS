// ESC/POS Binary Command Encoder for 58mm / 80mm Thermal Printers

export interface ReceiptItem {
  name: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  discount?: number;
  note?: string;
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
  customerName?: string;
  tableOrRef?: string;
  isReprint?: boolean;
  copyLabel?: string;
  items: ReceiptItem[];
  subtotal: number;
  discountTotal?: number;
  taxAmount?: number;
  serviceCharge?: number;
  rounding?: number;
  grandTotal: number;
  payments: PaymentBreakdown[];
  tenderedAmount?: number;
  changeAmount?: number;
  footerNotes?: string[];
  qrCodeContent?: string;
  barcodeContent?: string;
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

  public itemRow(name: string, qty: number, price: number, total: number, discount: number = 0): this {
    const formattedTotal = this.formatCurrency(total);
    const qtyPriceStr = `${qty} x ${this.formatCurrency(price)}`;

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
      //   2 x Rp 15.000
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

  public buildReceipt(data: ReceiptData, openDrawer: boolean = false): this {
    this.init();

    if (openDrawer) {
      this.kickCashDrawer(2);
    }

    // Header
    this.alignCenter();
    if (data.isReprint) {
      this.invert(true).bold(true).textLine(` *** ${data.copyLabel || 'SALINAN STRUK'} *** `).invert(false).bold(false);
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
    this.twoColumnLine(`Kasir: ${data.cashierName}`, data.customerName ? `Cust: ${data.customerName}` : '');
    if (data.tableOrRef) {
      this.textLine(`Ref/Meja: ${data.tableOrRef}`);
    }

    this.divider();

    // Line items
    for (const item of data.items) {
      this.itemRow(item.name, item.qty, item.unitPrice, item.subtotal, item.discount || 0);
      if (item.note) {
        this.textLine(`  * ${item.note}`);
      }
    }

    this.divider();

    // Totals
    this.alignLeft();
    this.twoColumnLine('Subtotal', this.formatCurrency(data.subtotal));

    if (data.discountTotal && data.discountTotal > 0) {
      this.twoColumnLine('Diskon Total', `-${this.formatCurrency(data.discountTotal)}`);
    }
    if (data.taxAmount && data.taxAmount > 0) {
      this.twoColumnLine('PPN / Pajak', this.formatCurrency(data.taxAmount));
    }
    if (data.serviceCharge && data.serviceCharge > 0) {
      this.twoColumnLine('Service Charge', this.formatCurrency(data.serviceCharge));
    }
    if (data.rounding && data.rounding !== 0) {
      this.twoColumnLine('Pembulatan', this.formatCurrency(data.rounding));
    }

    this.doubleDivider();
    this.bold(true).twoColumnLine('GRAND TOTAL', this.formatCurrency(data.grandTotal)).bold(false);
    this.doubleDivider();

    // Payments
    for (const pay of data.payments) {
      const refStr = pay.reference ? ` (${pay.reference})` : '';
      this.twoColumnLine(`Bayar: ${pay.method}${refStr}`, this.formatCurrency(pay.amount));
    }

    if (data.tenderedAmount !== undefined) {
      this.twoColumnLine('Uang Diterima', this.formatCurrency(data.tenderedAmount));
    }
    if (data.changeAmount !== undefined) {
      this.bold(true).twoColumnLine('Kembalian', this.formatCurrency(data.changeAmount)).bold(false);
    }

    this.divider();

    // Footer & QR / Barcode
    this.alignCenter();
    if (data.qrCodeContent) {
      this.textLine('Pindai untuk Validasi Transaksi:');
      this.qrCode(data.qrCodeContent, this.paperWidth === 58 ? 5 : 6);
    } else if (data.barcodeContent) {
      this.barcode(data.barcodeContent, 50);
    }

    if (data.footerNotes && data.footerNotes.length > 0) {
      for (const note of data.footerNotes) {
        this.textLine(note);
      }
    } else {
      this.textLine('Terima Kasih Atas Kunjungan Anda!');
      this.textLine('Barang yang sudah dibeli tidak dapat ditukar/dikembalikan');
      this.textLine('kecuali dengan perjanjian khusus.');
    }

    this.textLine('Powered by RjPOS Cloud POS System');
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

  public buildTestReceipt(paperWidth: 58 | 80 = 80): this {
    this.setPaperWidth(paperWidth);
    this.init();
    this.alignCenter();
    this.bold(true).doubleSize(true).textLine('RjPOS HARDWARE TEST').doubleSize(false).bold(false);
    this.textLine(`Thermal Printer Mode: ${paperWidth}mm`);
    this.textLine(`Waktu Uji: ${new Date().toLocaleString('id-ID')}`);
    this.divider();
    this.alignLeft();
    this.twoColumnLine('Status WebUSB/BT', 'TERHUBUNG (OK)');
    this.twoColumnLine('Lebar Karakter Baris', `${this.maxChars} Karakter`);
    this.twoColumnLine('Printer Head Test', 'PASS 100%');
    this.divider();
    this.alignCenter();
    this.textLine('Pengujian QR Code & Barcode:');
    this.qrCode('https://rjpos.id/verify-test', paperWidth === 58 ? 4 : 6);
    this.textLine('Direct ESC/POS Raw Streaming Sukses!');
    this.textLine('=== TEST SELESAI ===');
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
