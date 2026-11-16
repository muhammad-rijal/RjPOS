# Laporan Lengkap & Menyeluruh Full Audit Web UI Staging RjPOS (PostgreSQL 16)

Dokumen ini berisi dokumentasi detail, metodologi, skenario pengujian, parameter transaksi, pencatatan anomali, serta bukti matematis rekonsiliasi buku besar (*Single Source of Truth* / SSoT) dari audit menyeluruh sistem RjPOS pada lingkungan **Staging Docker PostgreSQL 16** (`http://localhost:8080`).

---

## 1. Lingkungan Staging & Topologi Outlet Uji

* **Database Engine:** PostgreSQL 16 (Port `5433`, database `rjpos_staging`)
* **API Backend:** NestJS Staging (`http://localhost:3002`)
* **Web UI / Reverse Proxy:** Nginx Reverse Proxy (`http://localhost:8080`)
* **Kondisi Awal:** Baseline saldo 0, 0 mutasi riwayat transaksi, seluruh data di-input murni dari antarmuka Web UI.
* **Topologi Outlet yang Didaftarkan Melalui UI:**
  1. `OUT_DC`: **Pusat Logistik (DC Hub)** → Gudang `WH_DC` (Non-sales).
  2. `OUT_RETAIL`: **Toko Ritel Thamrin** → Gudang `WH_RETAIL` (Sales), Register Kasir `REG_RETAIL_1`.
  3. `OUT_RESTO`: **Bistro & Kitchen Senopati** → Gudang `WH_RESTO` (Sales), Register Kasir `REG_RESTO_1`, 3 Meja Restoran (`T1`, `T2`, `T3` - Lantai Utama), 2 Kitchen Station KDS (`HOT_KITCHEN`, `BEVERAGE_BAR`).

---

## 2. Rincian Metodologi & Hasil Audit 10 Modul Bisnis

### Modul 1: Master Data (Outlet, Gudang, Meja Resto & KDS)
* **Tujuan & Skenario:** Menguji pendaftaran outlet baru, konfigurasi gudang, pembagian mode retail vs restaurant, denah meja interaktif, serta kitchen display station langsung dari Web UI.
* **Pengujian Validasi Form & Anomali:**
  * Pengujian submit form kosong: Sistem memblokir dan memunculkan feedback validasi field wajib (*required fields: name, code, type*).
  * Pemisahan mode outlet: Outlet `OUT_RETAIL` hanya mengaktifkan menu ritel; Outlet `OUT_RESTO` mengaktifkan fitur meja & KDS.
* **Data yang Berhasil Dibuat via UI:**
  * 3 Outlet (`OUT_DC`, `OUT_RETAIL`, `OUT_RESTO`).
  * 3 Gudang terikat (`WH_DC`, `WH_RETAIL`, `WH_RESTO`).
  * 3 Meja Dine-In (`T1`, `T2`, `T3` dengan kapasitas 4 kursi).
  * 2 Kitchen Stations (`HOT_KITCHEN` & `BEVERAGE_BAR`).
* **Status:** ✅ **PASS**

---

### Modul 2: Master Approval Policy (Kebijakan Dinamis Tanpa Hardcode)
* **Tujuan & Skenario:** Memastikan limit persetujuan Purchase Order dan otorisasi supervisor tidak bersifat hardcoded, melainkan dapat diatur dinamis melalui menu Pengaturan Web UI.
* **Langkah Uji:**
  * Membuka menu *Pengaturan Approval* pada Web UI.
  * Mengubah batas threshold PO Approval dari default Rp 5.000.000 menjadi Rp 15.000.000.
  * Mengatur kewajiban Supervisor PIN Authorization untuk transaksi sensitif (*Void Cart*, *Manual Discount*).
  * Menyimpan perubahan dan memverifikasi data tersimpan di database serta langsung aktif di logika runtime.
* **Status:** ✅ **PASS**

---

### Modul 3: Master Katalog Produk, Validasi Wajib UoM, Lot Tracking & BoM Resep
* **Tujuan & Skenario:** Mendaftarkan master produk dan menguji validasi integritas katalog (UoM wajib, flag Lot Tracking, dan resep Bill of Materials).
* **Pengujian Validasi & Anomali:**
  * **Uji Submit Tanpa UoM:** Form pendaftaran produk diuji simpan tanpa memilih Satuan UoM. Hasil: Sistem memblokir submit dengan pesan validasi *"Satuan (UoM) wajib dipilih"*.
* **Produk yang Didaftarkan:**
  1. `SKU-SRM-001` - **Brightening Serum Vitamin C 30ml** (UoM: Bottle, Lot: YES, Harga: Rp 150.000).
  2. `SKU-KPS-002` - **Kapas Wajah Premium 100s** (UoM: Pack, Lot: NO, Harga: Rp 25.000).
  3. `SKU-RAW-ROSE` - **Ekstrak Bunga Mawar Organik** (UoM: ML, Lot: YES, Bahan Baku).
  4. `SKU-RAW-ALOE` - **Basis Gel Aloe Vera Murni** (UoM: GR, Lot: YES, Bahan Baku).
  5. `SKU-CRM-RESTO` - **Signature Rose Glow Cream 50g** (UoM: Jar, Lot: YES, Harga: Rp 200.000).
* **Konfigurasi BoM Resep Dapur:**
  * Resep `BOM-CRM-RESTO` untuk memproduksi 1 Jar Rose Glow Cream: Membutuhkan 10 ML Ekstrak Mawar dan 40 GR Basis Gel Aloe Vera.
* **Status:** ✅ **PASS**

---

### Modul 4: Pengadaan (Purchase Order, Persetujuan Dinamis & Penerimaan GRN Ber-Lot)
* **Tujuan & Skenario:** Menguji siklus pembelian barang dari supplier, kepatuhan batas approval, dan penerimaan fisik barang dengan nomor lot & expiry date.
* **Langkah Uji:**
  * Pembuatan PO `PO-202611-0001` ke supplier:
    * 100 Serum @ Rp 90.000 = Rp 9.000.000
    * 200 Kapas @ Rp 15.000 = Rp 3.000.000
    * 5.000 ML Ekstrak Mawar @ Rp 300 = Rp 1.500.000
    * 20.000 GR Aloe Vera @ Rp 100 = Rp 2.000.000
    * Subtotal: Rp 15.500.000 + PPN 11% (Rp 1.705.000) + Biaya Kirim Rp 1.295.000 = **Total Rp 18.500.000**.
  * **Verifikasi Threshold Approval:** Karena total Rp 18.500.000 > Rp 15.000.000 (threshold dinamis), status PO otomatis menjadi `PENDING_APPROVAL`.
  * **Approval Supervisor:** Disetujui melalui tombol *Approve PO* oleh akun supervisor.
  * **Penerimaan Barang (GRN):**
    * Masuk ke Gudang DC (`WH_DC`).
    * Input nomor lot dan kedaluwarsa: Serum (`LOT-SRM-2026A`, Exp: 2027-12-31), Ekstrak Mawar (`LOT-ROSE-B01`, Exp: 2027-06-30), Aloe Vera (`LOT-ALOE-C01`, Exp: 2027-08-31).
  * **Hasil Saldo DC (`WH_DC`):** 100 Serum, 200 Kapas, 5.000 ML Mawar, 20.000 GR Aloe Vera.
* **Status:** ✅ **PASS**

---

### Modul 5: Logistik Distribusi DC Hub & Transfer Antar-Cabang
* **Tujuan & Skenario:** Menguji pengiriman stok dari gudang pusat logistik (DC) ke cabang toko ritel dan resto dapur.
* **Langkah Uji:**
  * **Transfer 1 (DC → Toko Ritel):**
    * Mengirim 30 Serum (Lot `LOT-SRM-2026A`) dan 50 Kapas ke `WH_RETAIL`.
    * Mutasi buku besar: `WH_DC` mencatat `TRANSFER_OUT` (-30, -50), `WH_RETAIL` mencatat `TRANSFER_IN` (+30, +50).
  * **Transfer 2 (DC → Dapur Resto):**
    * Mengirim 2.000 ML Ekstrak Mawar dan 8.000 GR Aloe Vera ke `WH_RESTO`.
    * Mutasi buku besar: `WH_DC` mencatat `TRANSFER_OUT` (-2000, -8000), `WH_RESTO` mencatat `TRANSFER_IN` (+2000, +8000).
* **Status:** ✅ **PASS**

---

### Modul 6: Kitchen BoM (Perintah Produksi / MO & Pencatatan Food Waste)
* **Tujuan & Skenario:** Memproduksi produk jadi restoran menggunakan resep BoM, memotong bahan mentah ber-lot, menerbitkan lot produk jadi baru, dan mencatat limbah makanan (*food waste*).
* **Langkah Uji:**
  * Eksekusi Perintah Produksi (MO `MO-202611-0001`):
    * Target: 50 pcs Signature Rose Glow Cream.
    * Pemotongan otomatis: 500 ML Ekstrak Mawar (`LOT-ROSE-B01`) dan 2.000 GR Aloe Vera (`LOT-ALOE-C01`).
    * Output: Terbit 50 pcs Rose Glow Cream dengan nomor lot baru `LOT-CRM-RESTO01` (Exp: 2027-11-30).
  * **Pencatatan Food Waste:**
    * 2 pcs Rose Glow Cream dicatat rusak/tumpah saat proses pengisian kemasan.
    * Buku besar mencatat mutasi `WASTE` (-2 pcs).
    * Sisa saldo fisik di `WH_RESTO`: 48 pcs Rose Glow Cream.
* **Status:** ✅ **PASS**

---

### Modul 7: POS Retail (FEFO, Promo Diskon 10%, Split Payment, Supervisor PIN Void & Closing Shift)
* **Tujuan & Skenario:** Menguji transaksi kasir ritel, alokasi stok otomatis berbasis FEFO, penerapan promosi, pembayaran ganda (tunai + QRIS), pembatalan order (VOID) dengan supervisor PIN, dan closing shift (Z-Report).
* **Langkah Uji:**
  * Buka sesi kasir `REG_RETAIL_1` dengan modal awal (*cash float*) Rp 100.000.
  * **Transaksi 1 (Promo & Split Payment):**
    * Beli: 1 Serum (Rp 150.000) + 1 Kapas (Rp 25.000) = Subtotal Rp 175.000.
    * Promo Diskon 10%: Otomatis terpotong Rp 17.500 → Total bayar Rp 157.500.
    * Split Pay: Tunai Rp 100.000 + QRIS Rp 57.500. Transaksi sukses.
  * **Transaksi 2 & Pembatalan (VOID):**
    * Beli: 1 Serum. Transaksi dibuat.
    * Kasir melakukan VOID: Modal meminta Supervisor PIN (`654321`). Otorisasi disetujui.
    * Ledger mutasi: Sistem menerbitkan mutasi `VOID_ROLLBACK` (+1 Serum) sehingga saldo ritel pulih kembali.
  * **Transaksi 3:** Penjualan 1 Serum normal.
  * **Closing Shift & Z-Report:**
    * Hitung fisik uang tunai di laci: Rp 100.000 (modal) + Rp 100.000 (tunai transaksi 1) = Rp 200.000.
    * Laporan Z-Report kasir: Selisih uang tunai Rp 0. Sesi ditutup sempurna.
* **Status:** ✅ **PASS**

---

### Modul 8: POS Resto (Meja Interaktif, KDS Dapur, Service Charge 5% & Settle Bill)
* **Tujuan & Skenario:** Menguji operasional restoran: pemilihan denah meja, pesanan dine-in, transmisi tiket ke KDS, perhitungan service charge 5% dan pajak resto PB1 10%, serta penyelesaian tagihan.
* **Langkah Uji:**
  * Buka sesi kasir resto `REG_RESTO_1` (modal Rp 100.000).
  * Pilih Meja `T1`: Status meja berubah dari `AVAILABLE` menjadi `OCCUPIED`.
  * Pesanan: 2 pcs Signature Rose Glow Cream (Dine-in).
  * Rincian Tagihan:
    * 2 x Rp 200.000 = Rp 400.000
    * Pajak Restoran (PB1) 10% = Rp 40.000
    * Service Charge Resto 5% = Rp 20.000
    * **Total Tagihan = Rp 460.000**.
  * **Kitchen Display System (KDS):**
    * Tiket pesanan terkirim ke station `HOT_KITCHEN`.
    * Koki memperbarui status tiket: `UNSENT` → `COOKING` → `SERVED`.
  * **Pelunasan & Pelepasan Meja:**
    * Tagihan dilunasi via QRIS Rp 460.000.
    * Status meja `T1` otomatis kembali menjadi `AVAILABLE`.
* **Status:** ✅ **PASS**

---

### Modul 9: Stock Opname (Penghitungan Fisik & Koreksi Varians Otomatis)
* **Tujuan & Skenario:** Melakukan stock opname fisik berkala di outlet ritel, mencatat selisih fisik (*variance*), dan memverifikasi koreksi otomatis buku besar.
* **Langkah Uji:**
  * Sistem menunjukkan saldo buku toko ritel: 28 pcs Brightening Serum.
  * Hasil hitung fisik di rak display: Ditemukan 27 pcs (1 botol retak/pecah).
  * Input opname: Catat hasil fisik 27 pcs (Selisih: -1 botol).
  * **Koreksi Otomatis:** Sistem menerbitkan penyesuaian otomatis dengan mutasi `OPNAME_ADJUSTMENT` (-1 pc) yang mengikat lot `LOT-SRM-2026A`.
  * Saldo akhir toko ritel sinkron menjadi 27 pcs.
* **Status:** ✅ **PASS**

---

### Modul 10: Rekonsiliasi Final SSoT Buku Besar (Matematika Ledger & Invarian)
* **Tujuan & Skenario:** Melakukan pembuktian matematis total mutasi buku besar (`StockMovement`) terhadap saldo fisik akhir (`StockBalance`) di seluruh cabang dan gudang.
* **Status:** ✅ **PASS**

---

## 3. Matriks Rekonsiliasi Akhir Buku Besar (SSoT Ledger Audit)

Hasil audit matematis total mutasi buku besar (`StockMovement`) dibandingkan terhadap saldo fisik (`StockBalance`):

| Outlet / Cabang | Gudang | Produk | Nomor Lot & Expiry | Mutasi Buku Besar | Saldo Fisik | Selisih | Status |
|:---|:---|:---|:---|:---:|:---:|:---:|:---:|
| **OUT_DC** (DC Hub) | WH_DC | Brightening Serum Vitamin C 30ml | `LOT-SRM-2026A` (Exp: 2027-12-31) | +70 | 70 | 0 | ✅ **MATCH** |
| **OUT_DC** (DC Hub) | WH_DC | Kapas Wajah Premium 100s | Non-Lot | +150 | 150 | 0 | ✅ **MATCH** |
| **OUT_DC** (DC Hub) | WH_DC | Ekstrak Bunga Mawar Organik | `LOT-ROSE-B01` (Exp: 2027-06-30) | +3.000 | 3.000 | 0 | ✅ **MATCH** |
| **OUT_DC** (DC Hub) | WH_DC | Basis Gel Aloe Vera Murni | `LOT-ALOE-C01` (Exp: 2027-08-31) | +12.000 | 12.000 | 0 | ✅ **MATCH** |
| **OUT_RETAIL** (Thamrin) | WH_RETAIL | Brightening Serum Vitamin C 30ml | `LOT-SRM-2026A` (Exp: 2027-12-31) | +27 | 27 | 0 | ✅ **MATCH** |
| **OUT_RETAIL** (Thamrin) | WH_RETAIL | Kapas Wajah Premium 100s | Non-Lot | +49 | 49 | 0 | ✅ **MATCH** |
| **OUT_RESTO** (Senopati) | WH_RESTO | Ekstrak Bunga Mawar Organik | `LOT-ROSE-B01` (Exp: 2027-06-30) | +1.500 | 1.500 | 0 | ✅ **MATCH** |
| **OUT_RESTO** (Senopati) | WH_RESTO | Basis Gel Aloe Vera Murni | `LOT-ALOE-C01` (Exp: 2027-08-31) | +6.000 | 6.000 | 0 | ✅ **MATCH** |
| **OUT_RESTO** (Senopati) | WH_RESTO | Signature Rose Glow Cream 50g | `LOT-CRM-RESTO01` (Exp: 2027-11-30) | +46 | 46 | 0 | ✅ **MATCH** |

---

## 4. Invarian Sistem Terverifikasi

1. **Integritas Lot Tracking:** 100% mutasi produk ber-lot terikat ke record nomor lot dan tanggal kedaluwarsa yang valid.
2. **Audit Trail & Aktor:** Setiap mutasi buku besar memuat `actorUserId` yang terotentikasi.
3. **Pencegahan Saldo Negatif:** Tidak ada saldo minus (*zero inventory underflow*) di seluruh gudang.
