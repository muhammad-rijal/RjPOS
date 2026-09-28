# RjPOS Business Decisions & System Architecture (ADR)

Dokumen ini mencatat keputusan arsitektur dan keputusan aturan bisnis utama hasil dari fase **F0 - Discovery dan Keputusan Bisnis**.

---

## 1. Governance & Architecture Decisions (ADR)

| ID | Keputusan | Alasan | Dampak | Status | Approved by |
|---|---|---|---|---|---|
| ADR-001 | Menggunakan modular monolith pada fase awal. | Menjaga konsistensi transaksi POS/inventory dan mengurangi kompleksitas deployment. | Module boundary harus ditegakkan di source code (`apps/api/src/*`). | Accepted | Project Owner |
| ADR-002 | Baseline keamanan: UU PDP (Indonesia) dan ISO/IEC 27001. | Perlindungan data pribadi pelanggan/supplier dan pemenuhan audit keamanan. | Sensitive data masking, RBEC, audit trail immutable, dan hashing Argon2. | Accepted | Project Owner |
| ADR-003 | Repository npm workspaces (`apps/` dan `packages/`). | Memisahkan API, Web UI, dan kontrak TypeScript (`@rjpos/contracts`). | Semua agent mengikuti struktur dan dependency direction di `plan.md`. | Accepted | Project Owner |
| ADR-004 | Database utama: MySQL 8.4 LTS dengan Prisma ORM. | Performa tinggi, fitur transaksi ACID InnoDB, dan ketersediaan luas. | Gunakan InnoDB, migration Prisma, dan indeks yang optimal. | Accepted | Project Owner |
| ADR-005 | Environment lokal: Laragon (MySQL 8.4 LTS, Node.js). | Setup ringan, stabil di Windows lokal, tanpa overhead containerization. | Laragon untuk dev lokal; Docker untuk CI/Staging. | Accepted | Project Owner |

---

## 2. Business Rules Decisions (F0.2)

### BR-001: Product Types & Stock Tracking Scope
- **Product Types (Enum):**
  1. `STORABLE` (Barang Fisik / Inventaris): Diukur dan ditrack stoknya secara realtime di ledger.
  2. `CONSUMABLE` (Barang Konsumsi / Perlengkapan): Tidak di-track stoknya di POS checkout (bebas dijual/dipakai tanpa pengecekan kuantitas).
  3. `SERVICE` (Jasa / Layanan): Tidak ada stok fisik (misal: ongkir, biaya cetak, jahit, garansi).
- **Aturan:** Hanya produk ber-tipe `STORABLE` yang memperbarui ledger stok (`StockMovement`) dan diperiksa saldo stoknya saat penjualan.

### BR-002: Inventory Allocation Policy (FIFO, FEFO, LIFO)
- **Konfigurasi:** Ditentukan pada level **Kategori Produk** (`Category.allocationPolicy`), dan dapat diturunkan ke Produk.
- **Pilihan Alokasi:**
  - `FIFO` (First In, First Out) - *Default*: Batch/Lot terlama yang masuk akan dipotong terlebih dahulu.
  - `FEFO` (First Expired, First Out): Diaktifkan otomatis untuk produk dengan `isExpiryTracked = true`. Lot yang paling mendekati tanggal kadaluarsa dipotong terlebih dahulu.
  - `LIFO` (Last In, First Out): Untuk kategori khusus yang memerlukan alokasi stok terbaru.

### BR-003: Negative Stock Policy
- **Konfigurasi Bertingkat (Hierarki):**
  1. **Tingkat General / Organisasi:** `Organization.blockNegativeStock: boolean` (Default: `true`).
  2. **Tingkat Produk (Override):** `Product.blockNegativeStock: boolean | null`.
- **Aturan Resolusi:**
  - Jika pengaturan pada Produk bernilai `null` / `undefined`, sistem otomatis **mengikuti pengaturan General / Organisasi**.
  - Jika pengaturan pada Produk diisi eksplisit (`true` atau `false`), sistem akan **mengikuti nilai produk tersebut** sebagai *override*.
- **Behavior:**
  - `true`: Sistem secara ketat **memblokir penjualan/pengeluaran barang** jika stok tersedia (`storable` items) di gudang/outlet tidak mencukupi (hasil saldo < 0).
  - `false`: Penjualan/pengeluaran tetap diizinkan saat stok habis, mencatat saldo minus pada ledger stok (`StockMovement`) untuk direkonsiliasi saat barang masuk.

### BR-004: Payment Rounding & Cash Change
- **Konfigurasi:** Pembulatan tagihan kasir dibuat dapat dikonfigurasi per outlet/organization:
  - `roundingUnit`: Nilai kelipatan pembulatan (misal: `100` untuk kelipatan Rp 100).
  - `roundingMode`: `NEAREST` (Terdekat), `UP` (Ke atas), `DOWN` (Ke bawah), atau `NONE` (Tanpa pembulatan).
- **Kembalian (Change):** Kembalian dihitung akurat dari `totalAmountAfterRounding - paidAmount`.

### BR-005: Authorization & Supervisor Approval
- Fitur-fitur kritis berikut **wajib membutuhkan Otorisasi / Override Supervisor** (PIN atau permission khusus `supervisor.override`):
  1. **Void Nota / Void Line Item** setelah transaksi berjalan atau dibuka.
  2. **Retur Penjualan / Refund Pembayaran**.
  3. **Penyesuaian Stok (Stock Adjustment)** manual (In/Out/Opname variance).
  4. **Pemberian Diskon Ekstra** di atas threshold kasir.

### BR-006: Scope P&L & Laporan Keuangan MVP
- **Scope MVP:** Berfokus pada **Gross Profit (Laba Kotor)** dan **COGS (HPP - Harga Pokok Penjualan)** yang dihitung realtime berbasis Moving Average Cost / Historical Lot Cost per transaksi.
- **Post-MVP:** Integrasi Chart of Accounts (COA), Buku Besar (General Ledger), dan Jurnal Otomatis.

### BR-007: Tax & Sales Channel Markup
- **Pajak (Tax):** Mendukung perhitungan `INCLUSIVE` (pajak sudah termasuk dalam harga jual) dan `EXCLUSIVE` (pajak ditambahkan di atas subtotal).
- **Sales Channel:** Mendukung markup persentase atau nominal tambahan per saluran penjualan (misal: Tokopedia +5%, GoFood +20%).

### BR-008: Multi-Cashier Stock Reservation (On-Hand vs Available)
- **Stock On-Hand:** Jumlah kuantitas fisik produk `STORABLE` yang ada di gudang/outlet.
- **Stock Available:** Stok yang dapat dijual = `Stock On-Hand` dikurangi total reservasi sementara dari keranjang kasir lain yang sedang aktif di gudang/outlet yang sama.
- **Goal:** Mencegah *overselling* ketika $\ge 2$ kasir melayani transaksi bersamaan dari stok gudang yang sama.

### BR-009: Multi-Kasir Session Closing Guard & Accountability
- **Isolasi Penjualan:** Setiap penjualan dicatat dan dipertanggungjawabkan secara terisolasi per user kasir dan per session ID.
- **Aturan Close Session:**
  - Jika terdapat $\ge 2$ kasir aktif di satu toko/outlet, kasir manapun dapat melakukan close session secara mandiri.
  - Jika tersisa **hanya 1 kasir aktif** di toko/outlet tersebut, kasir tersebut **tidak dapat melakukan close session** tanpa otorisasi/PIN Supervisor/Manager (untuk memastikan operasional toko tetap berjalan atau penutupan toko disetujui manajemen).

### BR-010: Management Session Control & Session History
- Dashboard Manajemen menyediakan pemantauan session kasir aktif secara realtime.
- Laporan Histori Session menyimpan rekap lengkap: total penjualan, rincian produk terjual, jumlah & total transaksi void/batal, breakdown payment method, dan selisih kas (payment difference).

### BR-011: Struk Penjualan (Receipt): Language, Proforma & Copy Counter
- **Bahasa Struk:** Menggunakan Bahasa Inggris (contoh header/label: `TAX INVOICE`, `SUBTOTAL`, `TAX`, `TOTAL`, `CASH`, `CHANGE`, `PROFORMA`, `COPY`).
- **Struk Proforma:** Dapat dicetak sebelum pembayaran final diselesaikan, wajib mencantumkan tanda/watermark **"PROFORMA / COPY"**.
- **Counter Cetak Ulang (Copy Counter):** Jika struk final dicetak ulang, cetakan kedua dan seterusnya wajib mencantumkan label **"COPY 1"**, **"COPY 2"**, dst.
- **Struk Rekap Session:** Otomatis dicetak saat kasir melakukan *Close Session* dan dapat dicetak ulang kapan saja dari menu Histori Session.

### BR-012: Promo Sales Channel Scope
- Pengaturan Promotion Engine mendukung pembatasan promo berdasarkan **Sales Channel Master** (misal: promo hanya berlaku di Toko fisik, Shopee, Tokopedia, Lazada, dll.).

### BR-013: Branding, Logo & Warehouse Identity Architecture
- **Palet Warna & Tema UI (Berdasarkan `Logo Konsep.png` & `Logo RjPOS.png`):**
  - **Blue Primary (`#2563EB`)**: Warna aksen utama interaktif, tombol primary, highlight navigasi.
  - **Navy (`#0F2747`)**: Warna header, sidebar, dan brand emphasis.
  - **Light Gray (`#E5E7EB`)**: Border, divider, background container netral.
  - **Charcoal (`#1F2937`)**: Tipografi teks utama dan dark mode background.
- **Identitas Profil Warehouse / Outlet:**
  - Setiap Warehouse dan Outlet memiliki profil lengkap: `logoUrl` (upload gambar logo custom), `address` (alamat jalan), `phone`, `email`, `website`, `socialMedia` (Instagram, TikTok, dll.), `receiptHeaderNotes`, dan `receiptFooter`.
- **Hierarki Logo pada Struk & UI:**
  - **Header Utama Struk (Thermal Receipt)**: Menampilkan **Logo & Identitas Toko/Gudang/Outlet** yang aktif (Nama, Alamat, No. Telp, Website, Sosmed).
  - **Sistem Branding**: Bagian bawah struk (footer) dan navigasi sistem POS mencantumkan branding RjPOS (**"Powered by RjPOS"** / Logo RjPOS).

---

## 3. UU PDP & Security Governance (F0.21 - F0.27)

1. **Prinsip Minimalisasi & Masking Data (UU PDP):**
   - No. HP dan Email pelanggan/supplier disamarkan (*masked*) untuk role yang tidak memiliki izin `sensitive-data.view`.
2. **Audit Trail (ISO 27001):**
   - Seluruh aktivitas pembuatan, perubahan, penghapusan, login, logout, dan pengubahan hak akses dicatat dalam `AuditLog` immutable dengan metadata IP address & Actor ID.
3. **Password & Token Security:**
   - Password di-hash menggunakan **Argon2id**.
   - JWT Token menggunakan rahasia kuat dengan masa berlaku pendek untuk Access Token (15m) dan Refresh Token yang dapat di-revoke (7d).
