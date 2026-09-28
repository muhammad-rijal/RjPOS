import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Read Logo as base64
let logoBase64 = '';
const logoPath = path.join(rootDir, 'Logo RjPOS.png');
if (fs.existsSync(logoPath)) {
  const logoBuffer = fs.readFileSync(logoPath);
  logoBase64 = `data:image/png;base64,${logoBuffer.toString('base64')}`;
}

const htmlContent = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RjPOS - Dokumen Spesifikasi Fitur & Katalog Laporan Sistem</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Outfit:wght@400;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4;
      margin: 12mm 12mm 12mm 12mm;
      @bottom-right {
        content: counter(page) " / " counter(pages);
        font-family: 'Plus Jakarta Sans', sans-serif;
        font-size: 8pt;
        color: #64748b;
      }
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      color: #1e293b;
      background-color: #ffffff;
      line-height: 1.45;
      font-size: 9pt;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    h1, h2, h3, h4 {
      font-family: 'Outfit', sans-serif;
      color: #0f172a;
      line-height: 1.2;
    }

    .page {
      position: relative;
      page-break-after: always;
      padding-bottom: 8px;
    }

    .page:last-child {
      page-break-after: avoid;
    }

    /* Header Bar */
    .header-band {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      border-bottom: 2px solid #e2e8f0;
      margin-bottom: 12px;
    }

    .logo-container {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .logo-img {
      height: 38px;
      width: auto;
      object-fit: contain;
    }

    .brand-title {
      font-size: 16pt;
      font-weight: 800;
      color: #1e40af;
      letter-spacing: -0.5px;
    }

    .brand-subtitle {
      font-size: 7.5pt;
      color: #64748b;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.8px;
    }

    .doc-badge {
      background: #0f172a;
      color: #ffffff;
      padding: 5px 12px;
      border-radius: 6px;
      font-size: 7.5pt;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }

    /* Hero Banner */
    .hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
      color: white;
      border-radius: 10px;
      padding: 16px 20px;
      margin-bottom: 12px;
    }

    .hero h1 {
      color: white;
      font-size: 17pt;
      font-weight: 800;
      margin-bottom: 6px;
      letter-spacing: -0.3px;
    }

    .hero-desc {
      font-size: 8.5pt;
      color: #cbd5e1;
      line-height: 1.45;
    }

    .hero-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }

    .hero-tag {
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.2);
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 7pt;
      font-weight: 600;
      color: #f1f5f9;
    }

    /* Section Titles */
    .section-title {
      font-size: 11pt;
      font-weight: 700;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 10px;
      padding-bottom: 4px;
      border-bottom: 2px solid #2563eb;
    }

    .section-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      background: #eff6ff;
      color: #2563eb;
      border-radius: 4px;
      font-weight: bold;
      font-size: 8.5pt;
    }

    /* Grid Layouts */
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin-bottom: 10px;
    }

    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 10px;
    }

    /* Cards */
    .card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
    }

    .card.blue-accent {
      border-left: 3.5px solid #2563eb;
    }

    .card.emerald-accent {
      border-left: 3.5px solid #059669;
    }

    .card.amber-accent {
      border-left: 3.5px solid #d97706;
    }

    .card.purple-accent {
      border-left: 3.5px solid #7c3aed;
    }

    .card-title {
      font-size: 9pt;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .card-badge {
      font-size: 6.5pt;
      background: #f1f5f9;
      color: #475569;
      font-weight: 700;
      padding: 2px 5px;
      border-radius: 3px;
      text-transform: uppercase;
    }

    .card-list {
      list-style: none;
      font-size: 8pt;
      color: #334155;
    }

    .card-list li {
      position: relative;
      padding-left: 13px;
      margin-bottom: 4px;
      line-height: 1.35;
    }

    .card-list li::before {
      content: "•";
      position: absolute;
      left: 2px;
      color: #2563eb;
      font-weight: bold;
      font-size: 10pt;
      line-height: 1;
    }

    /* Architecture Table */
    .module-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      margin-bottom: 10px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      overflow: hidden;
    }

    .module-table th {
      background: #0f172a;
      color: #ffffff;
      text-align: left;
      padding: 6px 8px;
      font-weight: 600;
      font-size: 7.5pt;
      letter-spacing: 0.3px;
    }

    .module-table td {
      padding: 6px 8px;
      border-bottom: 1px solid #e2e8f0;
      color: #334155;
      vertical-align: top;
    }

    .module-table tr:nth-child(even) {
      background: #f8fafc;
    }

    .module-table tr:last-child td {
      border-bottom: none;
    }

    .badge-scope {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 3px;
      font-size: 6.5pt;
      font-weight: 700;
      background: #e2e8f0;
      color: #334155;
    }

    /* Tables */
    .report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      margin-bottom: 10px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      overflow: hidden;
    }

    .report-table th {
      background: #1e293b;
      color: #ffffff;
      text-align: left;
      padding: 6px 8px;
      font-weight: 600;
      font-size: 7.5pt;
    }

    .report-table td {
      padding: 5.5px 8px;
      border-bottom: 1px solid #e2e8f0;
      color: #334155;
      vertical-align: top;
    }

    .report-table tr:nth-child(even) {
      background: #f8fafc;
    }

    .report-table tr:last-child td {
      border-bottom: none;
    }

    .tag-blue { background: #dbeafe; color: #1e40af; }
    .tag-green { background: #dcfce7; color: #166534; }
    .tag-amber { background: #fef3c7; color: #92400e; }
    .tag-purple { background: #f3e8ff; color: #6b21a8; }

    .tag-pill {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 3px;
      font-size: 6.5pt;
      font-weight: 700;
    }

    /* Comparison Table */
    .matrix-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 7.5pt;
      margin-bottom: 10px;
      border: 1px solid #cbd5e1;
    }

    .matrix-table th {
      background: #0f172a;
      color: white;
      padding: 6px 8px;
      text-align: left;
      font-weight: 700;
    }

    .matrix-table th.highlight-col {
      background: #1e40af;
      text-align: center;
    }

    .matrix-table td {
      padding: 5px 8px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }

    .matrix-table td.highlight-col {
      background: #f0f7ff;
      font-weight: 600;
      color: #1e40af;
      text-align: center;
    }

    .matrix-table td.other-col {
      background: #ffffff;
      color: #64748b;
      text-align: center;
    }

    /* Callout */
    .note-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 3.5px solid #0284c7;
      border-radius: 6px;
      padding: 8px 10px;
      font-size: 8pt;
      line-height: 1.4;
      margin-bottom: 10px;
      color: #1e293b;
    }

    /* Footer */
    .footer-band {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.5pt;
      color: #64748b;
    }

    .footer-left {
      font-weight: 600;
      color: #334155;
    }

    .footer-right {
      color: #2563eb;
      font-weight: 600;
    }
  </style>
</head>
<body>

  <!-- ==================== HALAMAN 1: SPESIFIKASI SISTEM & ARSITEKTUR DOMAIN ==================== -->
  <div class="page">
    <div class="header-band">
      <div class="logo-container">
        ${logoBase64 ? `<img src="${logoBase64}" class="logo-img" alt="RjPOS Logo">` : ''}
        <div>
          <div class="brand-title">RjPOS</div>
          <div class="brand-subtitle">Platform Retail & Point of Sale Multi-Outlet</div>
        </div>
      </div>
      <div class="doc-badge">Dokumen Spesifikasi Fitur & Laporan</div>
    </div>

    <div class="hero">
      <h1>Spesifikasi Lengkap & Kapabilitas Sistem RjPOS</h1>
      <div class="hero-desc">
        RjPOS adalah platform manajemen ritel, kasir (POS), multi-outlet, multi-gudang, dan pelaporan keuangan terintegrasi. Sistem dibangun dengan arsitektur <i>Immutable Transactional Ledger</i> untuk memastikan integritas data persediaan, ketepatan kalkulasi HPP, pengelolaan piutang tempo, dan keandalan audit trail operasional secara menyeluruh.
      </div>
      <div class="hero-tags">
        <span class="hero-tag">Arsitektur: Modular Monolith API</span>
        <span class="hero-tag">Frontend: Next.js Responsive (Desktop/Tablet/Mobile)</span>
        <span class="hero-tag">Database: MySQL InnoDB ACID</span>
        <span class="hero-tag">Keamanan: UU PDP & ISO 27001 Ready</span>
      </div>
    </div>

    <div class="section-title">
      <span class="section-icon">🏛️</span> Ikhtisar Modul & Cakupan Fungsional Sistem
    </div>

    <table class="module-table">
      <thead>
        <tr>
          <th style="width: 25%;">Modul Sistem</th>
          <th style="width: 25%;">Cakupan Fungsional</th>
          <th style="width: 50%;">Fitur Kunci & Penerapan Bisnis</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><b>1. Master Data & Organisasi</b></td>
          <td><span class="badge-scope">Multi-Outlet & Multi-Gudang</span></td>
          <td>Manajemen multi-cabang, multi-gudang, register kasir, produk bertipe <i>STORABLE / CONSUMABLE / SERVICE</i>, multi-UOM, konversi satuan, barcode alias, dan profil identitas outlet.</td>
        </tr>
        <tr>
          <td><b>2. Point of Sale (POS Core)</b></td>
          <td><span class="badge-scope">Terminal Kasir & Display</span></td>
          <td>Kasir kilat (barcode/touch/keyboard F2/F4/F8), multi-tender payment (Cash, Card, QRIS, Point), hold/restore cart, multi-cashier stock reservation, dan live Customer Display.</td>
        </tr>
        <tr>
          <td><b>3. Inventory & Batch/Lot</b></td>
          <td><span class="badge-scope">Supply Chain & Gudang</span></td>
          <td>Immutable stock movement ledger, alokasi batch/lot FEFO/FIFO/LIFO, kontrol tanggal kadaluarsa, stock opname variansi, transfer antar gudang (in-transit), dan adjustment terotorisasi.</td>
        </tr>
        <tr>
          <td><b>4. Procurement (Pembelian)</b></td>
          <td><span class="badge-scope">Penerimaan & Hutang (AP)</span></td>
          <td>Purchase Order (PO), penerimaan barang bertahap (GRN multi-lot), 3-Way Matching Tagihan Supplier (Vendor Bill), Retur Pembelian (Debit Note), dan pelunasan hutang dagang.</td>
        </tr>
        <tr>
          <td><b>5. Promosi & Voucher</b></td>
          <td><span class="badge-scope">Engine Aturan Promo</span></td>
          <td>Diskon %, nominal, Buy X Get Y (BXGY), tiered volume discount, bundle price, kategori berjenjang (parent/child), kuota periodik (harian/mingguan/bulanan/tahunan), dan simulator promo.</td>
        </tr>
        <tr>
          <td><b>6. Loyalty & Membership</b></td>
          <td><span class="badge-scope">Dual Ledger Member</span></td>
          <td>Pencatatan poin ganda (Poin Kualifikasi Tier vs Poin Redeemable Belanja), evaluasi level member otomatis (Upgrade/Maintain/Downgrade), dan penukaran poin di kasir.</td>
        </tr>
        <tr>
          <td><b>7. B2B Sales & Piutang (AR)</b></td>
          <td><span class="badge-scope">Terms of Payment (TOP)</span></td>
          <td>Penjualan tempo (NET 7/14/30/60 & Rekap Bulanan), otorisasi kredit via Email OTP & PIN Supervisor, faktur penjualan konsolidasi, alokasi pelunasan multi-faktur, dan Credit Note.</td>
        </tr>
        <tr>
          <td><b>8. Keuangan & Pelaporan</b></td>
          <td><span class="badge-scope">Business Intelligence</span></td>
          <td>Laporan Laba Rugi (P&L - Realized COGS/Moving Average), analisis margin produk, rekonsiliasi sesi kasir (Z-Report), matriks umur piutang/hutang (AR/AP Aging), dan ekspor CSV/Excel/PDF.</td>
        </tr>
        <tr>
          <td><b>9. Keamanan & Kepatuhan</b></td>
          <td><span class="badge-scope">UU PDP & Audit</span></td>
          <td>Penyamaran data sensitif (masking HP/email), otentikasi 2FA OTP Email, RBAC (Role-Based Access) & RBEC (Entity/Branch Scope), serta Append-only Audit Trail log aktivitas pengguna.</td>
        </tr>
      </tbody>
    </table>

    <div class="note-box">
      <b>📌 Standar Antarmuka:</b> Aplikasi Next.js mendukung <b>Dual Language</b> (Bahasa Inggris & Bahasa Indonesia), <b>Dual Theme</b> (Light Mode & Dark Mode), serta tata letak <b>Responsive Penuh</b> (Desktop, Laptop, Tablet, dan Mobile).
    </div>

    <div class="footer-band">
      <div class="footer-left">RjPOS - Dokumen Spesifikasi Fitur & Laporan Sistem</div>
      <div class="footer-right">Halaman 1 dari 4</div>
    </div>
  </div>

  <!-- ==================== HALAMAN 2: DETAIL FITUR KASIR (POS) & INVENTORY ==================== -->
  <div class="page">
    <div class="header-band">
      <div class="logo-container">
        ${logoBase64 ? `<img src="${logoBase64}" class="logo-img" alt="RjPOS Logo">` : ''}
        <div>
          <div class="brand-title">RjPOS</div>
          <div class="brand-subtitle">Modul Transaksi Kasir & Manajemen Persediaan</div>
        </div>
      </div>
      <div class="doc-badge">Detail Fitur Kasir & Stok</div>
    </div>

    <div class="section-title">
      <span class="section-icon">🛒</span> 1. Rincian Fitur Terminal Kasir (Point of Sale)
    </div>

    <div class="grid-2">
      <div class="card blue-accent">
        <div class="card-title">
          <span>Alur Kasir & Operasional Transaksi</span>
          <span class="card-badge">POS Core</span>
        </div>
        <ul class="card-list">
          <li><b>Multi-Kasir Stock Reservation:</b> Sistem membedakan <i>Stock On-Hand</i> (fisik) dan <i>Stock Available</i> (dapat dijual). Keranjang aktif kasir mengunci reservasi stok sementara sehingga kasir lain tidak dapat menjual barang yang sama melebihi stok fisik gudang.</li>
          <li><b>Pencarian Cepat & Keyboard Shortcuts:</b> Dukungan pemindaian barcode instan, SKU, pencarian nama produk, filter kategori visual, dan tombol cepat (F2 Cari Produk, F4 Bayar/Checkout, F8 Hold Cart, ESC Batal).</li>
          <li><b>Hold & Restore Keranjang:</b> Kemampuan menunda beberapa transaksi belanja yang belum selesai dan melanjutkan antrean kasir berikutnya tanpa kehilangan data transaksi.</li>
          <li><b>Override Harga & Diskon Manual:</b> Kasir dapat memberikan diskon per baris atau subtotal dengan batasan hak akses (permission-gated) dan verifikasi PIN Supervisor.</li>
        </ul>
      </div>

      <div class="card blue-accent">
        <div class="card-title">
          <span>Sesi Kasir, Pembayaran & Struk</span>
          <span class="card-badge">Cash & Print</span>
        </div>
        <ul class="card-list">
          <li><b>Siklus Sesi Kasir & Rekonsiliasi:</b> Pembukaan sesi wajib menginput modal awal kas (<i>Opening Cash Float</i>). Saat penutupan sesi, sistem mencatat <i>Expected vs Actual Cash</i> dan mendokumentasikan selisih kas (<i>Cash Discrepancy</i>) ke log audit.</li>
          <li><b>Supervisor Closing Guard:</b> Jika hanya tersisa satu kasir aktif di cabang, penutupan sesi memerlukan otorisasi Supervisor untuk memastikan operasional toko tetap terpantau.</li>
          <li><b>Multi-Tender & Split Payment:</b> Mendukung pembayaran gabungan Tunai, Kartu Debit/Kredit, QRIS, dan Penukaran Poin Loyalitas Member dalam satu nota belanja.</li>
          <li><b>Struk Standar Internasional & Salinan:</b> Template struk thermal (58mm/80mm) Bahasa Inggris, Struk Proforma ("PROFORMA / COPY"), serta pencatatan otomatis hitungan cetak ulang ("COPY 1", "COPY 2").</li>
        </ul>
      </div>
    </div>

    <div class="section-title" style="margin-top: 6px;">
      <span class="section-icon">📦</span> 2. Rincian Fitur Persediaan (Inventory) & Pengadaan (Procurement)
    </div>

    <div class="grid-2">
      <div class="card emerald-accent">
        <div class="card-title">
          <span>Manajemen Stok, Batch/Lot & Kadaluarsa</span>
          <span class="card-badge">Inventory</span>
        </div>
        <ul class="card-list">
          <li><b>Immutable Stock Movement Ledger:</b> Seluruh mutasi persediaan dicatat secara append-only (IN, OUT, ADJUSTMENT, TRANSFER_IN, TRANSFER_OUT, RESERVATION_HOLD, RESERVATION_RELEASE). Histori pergerakan stok tidak dapat dimanipulasi.</li>
          <li><b>Kebijakan Alokasi FEFO/FIFO/LIFO:</b> Pengeluaran stok otomatis memilih lot dengan tanggal kadaluarsa terdekat (FEFO) untuk produk yang memiliki masa simpan terbatas.</li>
          <li><b>Penyesuaian Stok (Stock Adjustment):</b> Penyesuaian kuantitas masuk/keluar terikat alasan penyesuaian (Reason Code) dan memerlukan persetujuan Supervisor.</li>
          <li><b>Stock Opname Terstruktur:</b> Formulir penghitungan fisik per gudang, kalkulasi selisih (variansi expected vs actual), dan posting penyesuaian otomatis yang terhubung ke dokumen opname.</li>
        </ul>
      </div>

      <div class="card emerald-accent">
        <div class="card-title">
          <span>Pengadaan, Faktur Supplier & Transfer Gudang</span>
          <span class="card-badge">Procurement</span>
        </div>
        <ul class="card-list">
          <li><b>Purchase Order & Penerimaan Multi-Lot (GRN):</b> Pembuatan PO terstruktur dan penerimaan barang sebagian (Partial Receipt) dengan pemecahan multi-lot dan tanggal kadaluarsa berbeda per item.</li>
          <li><b>3-Way Matching & Vendor Bill:</b> Pembuatan tagihan pembelian dari PO atau GRN dengan verifikasi kesesuaian harga dan kuantitas sebelum pembayaran hutang supplier.</li>
          <li><b>Retur Pembelian (Purchase Return):</b> Pengembalian barang ke supplier yang mengurangi saldo stok dan menerbitkan Debit Note untuk memotong kewajiban hutang.</li>
          <li><b>Transfer Antar Cabang/Gudang:</b> Pengiriman stok antar lokasi dengan status Draft, Approval, In-Transit, dan Konfirmasi Penerimaan Parsial/Penuh di lokasi tujuan.</li>
        </ul>
      </div>
    </div>

    <div class="card" style="margin-top: 6px; background: #f8fafc;">
      <div style="font-size: 8pt; color: #1e293b; line-height: 1.4;">
        <b>🖥️ Integrasi Layar Pelanggan (Customer Display / Second Monitor):</b> Mendukung tampilan fullscreen di layar kedua yang menghadap pelanggan secara real-time via WebSocket. Menampilkan daftar item belanjaan, harga, diskon, total belanja, QRIS pembayaran dinamis, dan ucapan terima kasih.
      </div>
    </div>

    <div class="footer-band">
      <div class="footer-left">RjPOS - Dokumen Spesifikasi Fitur & Laporan Sistem</div>
      <div class="footer-right">Halaman 2 dari 4</div>
    </div>
  </div>

  <!-- ==================== HALAMAN 3: DETAIL PROMOSI, LOYALTY, B2B & KEAMANAN ==================== -->
  <div class="page">
    <div class="header-band">
      <div class="logo-container">
        ${logoBase64 ? `<img src="${logoBase64}" class="logo-img" alt="RjPOS Logo">` : ''}
        <div>
          <div class="brand-title">RjPOS</div>
          <div class="brand-subtitle">Promosi, Loyalitas Member, Penjualan B2B & Keamanan</div>
        </div>
      </div>
      <div class="doc-badge">Detail Promosi, B2B & Audit</div>
    </div>

    <div class="section-title">
      <span class="section-icon">🎁</span> 3. Mesin Promosi, Kupon Voucher & Program Loyalitas Member
    </div>

    <div class="grid-2">
      <div class="card amber-accent">
        <div class="card-title">
          <span>Mesin Promosi & Generator Voucher</span>
          <span class="card-badge">Promo Engine</span>
        </div>
        <ul class="card-list">
          <li><b>Tipe Kalkulasi Diskon:</b> Diskon Persentase (dengan batas diskon maksimum), Potongan Nominal Tetap, Beli X Gratis Y (BXGY), Diskon Grosir Bertingkat (Volume Tiered), dan Paket Bundle.</li>
          <li><b>Kategori Berjenjang (Hierarchical Resolver):</b> Kondisi promo pada kategori induk (misal: "Makanan") otomatis berlaku untuk seluruh sub-kategori turunannya secara rekursif.</li>
          <li><b>Batasan Periode & Kuota Pemakaian:</b> Konfigurasi kuota klaim voucher harian, mingguan, bulanan, tahunan, serta pembatasan satu kali pakai per pelanggan.</li>
          <li><b>Simulator Promosi Interaktif:</b> Endpoint dan UI simulator keranjang belanja (<code>/promotions/simulator</code>) untuk menguji kelayakan voucher & kombinasi promo sebelum dipublikasikan.</li>
        </ul>
      </div>

      <div class="card amber-accent">
        <div class="card-title">
          <span>Membership & Dual-Ledger Poin Loyalitas</span>
          <span class="card-badge">Loyalty Engine</span>
        </div>
        <ul class="card-list">
          <li><b>Pencatatan Poin Ganda (Dual Ledger):</b> Memisahkan mutasi Poin Akumulasi Kualifikasi Level (<i>tierPeriodPoints</i>) dengan Saldo Poin Belanja yang Dapat Ditukarkan (<i>redeemablePoints</i>).</li>
          <li><b>Evaluasi Level Member Otomatis:</b> Siklus evaluasi berkala (Tahunan, Semester, atau Rolling) untuk menaikkan tier (Upgrade), mempertahankan (Maintain), atau menurunkan tier (Downgrade).</li>
          <li><b>Penukaran Poin di Kasir:</b> Pelanggan dapat memotong total tagihan kasir dengan menukarkan poin loyalitas yang langsung dicatat pada buku besar poin (<i>LoyaltyPointLedger</i>).</li>
          <li><b>Multi-Tier Dinamis:</b> Kustomisasi tingkatan member (Reguler, Silver, Gold, Platinum) dengan aturan earning multiplier dan diskon eksklusif per tier.</li>
        </ul>
      </div>
    </div>

    <div class="section-title" style="margin-top: 6px;">
      <span class="section-icon">💼</span> 4. Penjualan B2B (TOP), Manajemen Piutang & Keamanan Sistem
    </div>

    <div class="grid-2">
      <div class="card purple-accent">
        <div class="card-title">
          <span>Penjualan Tempo (TOP) & Penagihan B2B</span>
          <span class="card-badge">AR / Debt</span>
        </div>
        <ul class="card-list">
          <li><b>Syarat Pembayaran Fleksibel (TOP):</b> Dukungan transaksi tempo Cash on Delivery, Bayar Rekap Bulanan, NET 7, NET 14, NET 30, dan NET 60 dengan kalkulasi tanggal jatuh tempo otomatis.</li>
          <li><b>Otorisasi Kredit via Email OTP & PIN:</b> Transaksi piutang kasir memvalidasi batas kredit pelanggan (<i>creditLimit</i>) dan mewajibkan verifikasi kode OTP ke email pelanggan atau otorisasi Supervisor.</li>
          <li><b>Faktur Tagihan Konsolidasi:</b> Penggabungan beberapa faktur penjualan terbuka menjadi satu lembar tagihan konsolidasi (<i>ConsolidatedBilling</i>) untuk penagihan korporat bulanan.</li>
          <li><b>Alokasi Pelunasan Multi-Invoice:</b> Satu bukti penerimaan pembayaran dapat dialokasikan ke banyak faktur terbuka secara FIFO atau alokasi spesifik baris faktur.</li>
        </ul>
      </div>

      <div class="card purple-accent">
        <div class="card-title">
          <span>Keamanan, UU PDP & Audit Log</span>
          <span class="card-badge">Security & PDP</span>
        </div>
        <ul class="card-list">
          <li><b>Kepatuhan UU PDP (Perlindungan Data):</b> Penyamaran otomatis (*data masking*) pada nomor telepon dan alamat email pelanggan/supplier untuk staf tanpa hak akses sensitif.</li>
          <li><b>RBAC & RBEC (Entity Scope):</b> Pembatasan hak akses menu, aksi tombol, serta isolasi data transaksi hanya pada cabang toko atau gudang yang diizinkan untuk pengguna tersebut.</li>
          <li><b>Autentikasi 2FA / OTP Email:</b> Perlindungan login akun menggunakan OTP email dengan opsi penyimpanan perangkat terpercaya (*Trusted Device Cookie*).</li>
          <li><b>Append-Only Audit Trail:</b> Pencatatan log seluruh aktivitas login, perubahan data master, pembatalan transaksi (void), dan otorisasi supervisor dengan identitas pelaku, IP, dan timestamp.</li>
        </ul>
      </div>
    </div>

    <div class="card" style="margin-top: 6px; background: #f8fafc;">
      <div style="font-size: 8pt; color: #1e293b; line-height: 1.4;">
        <b>⚙️ Konfigurasi Pajak & Saluran Penjualan:</b> Mendukung kalkulasi PPN <i>INCLUSIVE</i> (termasuk harga) maupun <i>EXCLUSIVE</i> (ditambahkan di atas subtotal), serta aturan pembulatan transaksi (<i>NEAREST / UP / DOWN</i>) dan penyesuaian harga jual (markup % atau nominal) per saluran penjualan (Toko, Shopee, Tokopedia, TikTok Shop).
      </div>
    </div>

    <div class="footer-band">
      <div class="footer-left">RjPOS - Dokumen Spesifikasi Fitur & Laporan Sistem</div>
      <div class="footer-right">Halaman 3 dari 4</div>
    </div>
  </div>

  <!-- ==================== HALAMAN 4: KATALOG LAPORAN & MATRIKS KAPABILITAS ==================== -->
  <div class="page">
    <div class="header-band">
      <div class="logo-container">
        ${logoBase64 ? `<img src="${logoBase64}" class="logo-img" alt="RjPOS Logo">` : ''}
        <div>
          <div class="brand-title">RjPOS</div>
          <div class="brand-subtitle">Katalog Laporan Eksekutif & Matriks Kapabilitas</div>
        </div>
      </div>
      <div class="doc-badge">Katalog Laporan Sistem</div>
    </div>

    <div class="section-title">
      <span class="section-icon">📊</span> 5. Katalog Laporan Eksekutif, Finansial & Operasional
    </div>

    <table class="report-table">
      <thead>
        <tr>
          <th style="width: 25%;">Nama Laporan</th>
          <th style="width: 20%;">Kategori & Frekuensi</th>
          <th style="width: 55%;">Parameter Analisis & Informasi yang Dihasilkan</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><b>Laporan Laba Rugi (P&L Realtime)</b></td>
          <td><span class="tag-pill tag-green">Finansial / Realtime</span></td>
          <td>Pendapatan kotor, potongan diskon voucher/promo, <b>HPP aktual (Realized COGS berbasis Moving Average)</b>, Laba Kotor (Gross Profit), dan persentase Gross Margin per outlet, kategori, dan produk.</td>
        </tr>
        <tr>
          <td><b>Laporan Penjualan Multidimensi</b></td>
          <td><span class="tag-pill tag-blue">Penjualan / Harian</span></td>
          <td>Analisis volume penjualan dan omzet dengan filter tanggal, cabang/outlet, kasir, saluran penjualan (In-Store, Marketplace), kategori produk, kuantitas terjual, dan ringkasan metode pembayaran.</td>
        </tr>
        <tr>
          <td><b>Rekonsiliasi Kasir & Sesi (Z-Report)</b></td>
          <td><span class="tag-pill tag-amber">Kasir / Per Sesi</span></td>
          <td>Modal awal (Opening Float), rincian penerimaan per metode pembayaran (Tunai, Kartu, QRIS, Poin), total transaksi batal/void, dan <b>pencatatan selisih kas fisik vs saldo sistem (Discrepancy)</b>.</td>
        </tr>
        <tr>
          <td><b>Matriks Umur Piutang (AR Aging)</b></td>
          <td><span class="tag-pill tag-purple">Keuangan / Berkala</span></td>
          <td>Rekapitulasi saldo piutang pelanggan B2B berdasarkan kelompok umur jatuh tempo: <i>Current (0-30 hari)</i>, <i>31-60 hari</i>, <i>61-90 hari</i>, dan <i>>90 hari (Overdue)</i> beserta rincian nomor faktur.</td>
        </tr>
        <tr>
          <td><b>Matriks Umur Hutang (AP Aging)</b></td>
          <td><span class="tag-pill tag-purple">Keuangan / Berkala</span></td>
          <td>Rekapitulasi kewajiban tagihan supplier berdasarkan tanggal jatuh tempo untuk perencanaan arus kas (cashflow management) dan penjadwalan pembayaran tagihan pembelian.</td>
        </tr>
        <tr>
          <td><b>Kartu Mutasi Stok (Stock Card)</b></td>
          <td><span class="tag-pill tag-blue">Persediaan / Kronologis</span></td>
          <td>Buku besar mutasi persediaan kronologis per gudang dan per SKU/nomor lot, mencatat pergerakan masuk (GRN, Transfer In, Return), keluar (Sales, Transfer Out), saldo berjalan, dan unit cost.</td>
        </tr>
        <tr>
          <td><b>Valuasi Stok & Near-Expiry Alert</b></td>
          <td><span class="tag-pill tag-amber">Persediaan / Mingguan</span></td>
          <td>Nilai total aset persediaan per gudang (Moving Average Valuation), daftar batch/lot yang mendekati tanggal kadaluarsa (peringatan 30/60/90 hari), dan daftar produk bergerak lambat (<i>slow moving</i>).</td>
        </tr>
        <tr>
          <td><b>Efektivitas Promo & Liabilitas Poin</b></td>
          <td><span class="tag-pill tag-green">Pemasaran / Bulanan</span></td>
          <td>Analisis total pengeluaran biaya diskon per voucher/kampanye promo terhadap perolehan omzet, serta rekapitulasi total kewajiban saldo poin loyalitas member yang belum ditebus.</td>
        </tr>
        <tr>
          <td><b>Laporan Audit Aktivitas Sistem</b></td>
          <td><span class="tag-pill tag-purple">Keamanan / Realtime</span></td>
          <td>Log aktivitas pengguna terperinci mencatat waktu transaksi, IP address, user actor, jenis aksi (Create, Edit, Void, Approval), entitas data, serta perbandingan data sebelum dan sesudah perubahan.</td>
        </tr>
      </tbody>
    </table>

    <div class="section-title" style="margin-top: 10px;">
      <span class="section-icon">⚙️</span> 6. Fitur Filter, Format Ekspor & Integrasi Perangkat Kasir
    </div>

    <div class="grid-2">
      <div class="card blue-accent">
        <div class="card-title">
          <span>Dimensi Filter & Kustomisasi Laporan</span>
          <span class="card-badge">Reporting Tools</span>
        </div>
        <ul class="card-list">
          <li><b>Multi-Dimensi Filter:</b> Seluruh laporan dapat difilter secara fleksibel berdasarkan rentang tanggal (Date Range), cabang/outlet, gudang, kasir, saluran penjualan, kategori produk, supplier, dan metode pembayaran.</li>
          <li><b>Format Ekspor Lengkap:</b> Data laporan dan mutasi transaksi dapat diekspor langsung ke format <b>Microsoft Excel (.xlsx)</b>, <b>CSV terstruktur</b> untuk kebutuhan akuntansi, serta <b>Dokumen PDF</b> siap cetak.</li>
          <li><b>Laporan Terjadwal (Scheduled Jobs):</b> Proses komputasi ekspor laporan besar berjalan di background worker asinkron sehingga tidak membebani transaksi kasir POS yang sedang berjalan.</li>
        </ul>
      </div>

      <div class="card blue-accent">
        <div class="card-title">
          <span>Dukungan Perangkat Keras & Arsitektur</span>
          <span class="card-badge">Hardware & Tech</span>
        </div>
        <ul class="card-list">
          <li><b>Printer Kasir Thermal ESC/POS:</b> Kompatibel dengan printer struk thermal USB, LAN/Ethernet, dan Bluetooth (ukuran kertas standar 58mm dan 80mm).</li>
          <li><b>Laci Uang & Barcode Scanner:</b> Integrasi pembukaan laci kas otomatis (Cash Drawer RJ11/RJ12) dan pemindai barcode 1D/2D / QR Code.</li>
          <li><b>Layar Sentuh & Keyboard POS:</b> Dioptimalkan untuk navigasi layar sentuh (Touchscreen Monitor / Tablet) maupun penggunaan keyboard kasir penuh.</li>
        </ul>
      </div>
    </div>

    <div class="card" style="margin-top: 8px; padding: 10px 14px; background: #0f172a; color: white;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <div>
          <div style="font-size: 8.5pt; font-weight: 700; color: #ffffff;">Arsitektur Berbasis Standar Industri:</div>
          <div style="font-size: 7.5pt; color: #94a3b8;">NestJS API Monolith Modular, Next.js App Router, MySQL InnoDB ACID Transactions, dan Kepatuhan Prinsip UU PDP.</div>
        </div>
        <div style="text-align: right; font-size: 7.5pt; color: #93c5fd;">
          Dokumentasi Sistem RjPOS: <b>docs/decisions.md</b>
        </div>
      </div>
    </div>

    <div class="footer-band">
      <div class="footer-left">RjPOS - Dokumen Spesifikasi Fitur & Laporan Sistem</div>
      <div class="footer-right">Halaman 4 dari 4</div>
    </div>
  </div>

</body>
</html>
`;

// Save HTML to docs/RjPOS_Marketing_Product_Catalog.html
const htmlOutputDir = path.join(rootDir, 'docs');
if (!fs.existsSync(htmlOutputDir)) {
  fs.mkdirSync(htmlOutputDir, { recursive: true });
}
const htmlFilePath = path.join(htmlOutputDir, 'RjPOS_Marketing_Product_Catalog.html');
fs.writeFileSync(htmlFilePath, htmlContent, 'utf-8');
console.log('HTML document generated at:', htmlFilePath);

// Generate PDF using headless Chrome or Edge
const targetPdfFiles = [
  path.join(rootDir, 'RjPOS_Spesifikasi_Fitur_dan_Laporan.pdf'),
  path.join(rootDir, 'RjPOS_Marketing_Product_Catalog.pdf'),
];

const browsers = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

let browserExec = browsers.find(b => fs.existsSync(b));

if (browserExec) {
  console.log('Found browser executable:', browserExec);
  const fileUrl = 'file:///' + htmlFilePath.replace(/\\/g, '/');

  for (const pdfPath of targetPdfFiles) {
    console.log(`Generating PDF: ${pdfPath}...`);
    const cmd = `"${browserExec}" --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf="${pdfPath}" "${fileUrl}"`;
    try {
      execSync(cmd, { stdio: 'inherit' });
      if (fs.existsSync(pdfPath)) {
        const stats = fs.statSync(pdfPath);
        console.log(`SUCCESS: PDF successfully generated! Size: ${(stats.size / 1024).toFixed(1)} KB at: ${pdfPath}`);
      }
    } catch (err) {
      console.warn(`Could not generate ${pdfPath} (file may be open in viewer):`, err.message);
    }
  }
} else {
  console.log('No supported browser found for headless PDF generation.');
}
