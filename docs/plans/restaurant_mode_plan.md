# RjPOS - Restaurant Mode & Kitchen Operation Execution Plan

> **Dokumen Rencana Teknis Terpisah (Dedicated Sub-Plan)**  
> Referensi Induk: [`plan.md`](file:///d:/Project/RjPOS/plan.md) (Milestone M12)  
> Status: **Draft Disetujui (Ready for Execution)**  
> Prinsip Utama: **Strict Feature Flag Isolation & Zero Retail Regression**

---

## 1. Prinsip Utama: Isolasi Berdasarkan `OutletType` & RBAC Role (Zero Regression)

Seluruh logika, tabel, dan antarmuka kasir restoran **wajib terisolasi per Outlet menggunakan Selection Field (`OutletType`)**, sedangkan akses menu manajemen di Backoffice diatur melalui **Role Permission (RBAC)**. Apabila sebuah outlet bertipe `RETAIL`, sistem berjalan 100% murni sebagai POS Retail standar tanpa ada overhead validasi, query meja yang tidak perlu, atau perubahan alur kasir.

```
                   ┌──────────────────────────────────────────────┐
                   │             Master Outlet Setting            │
                   │     outletType: ENUM (RETAIL | RESTAURANT)   │
                   │      (+ Ekstensibel untuk tipe masa depan)   │
                   └──────────────────────┬───────────────────────┘
                                          │
                    ┌─────────────────────┴─────────────────────┐
                    │                                           │
        [ OutletType.RETAIL ]                       [ OutletType.RESTAURANT ]
                    │                                           │
                    ▼                                           ▼
          POS OUTLET RETAIL MURNI                     POS OUTLET RESTORAN / F&B
          - Direct Barcode Scanning                   - Visual Table Layout & Guest Count
          - Kasir Langsung Bayar (POS Direct)         - Alur Dine-in vs Take-away
          - Tanpa Meja & Tanpa Waiter                 - Alur Waiter (Open Bill / Pay Later)
          - Potong Stok Saat Checkout Lunas           - Routing Kitchen Stations & KDS
          - Produk Storable Standar                   - BoM KiT (Made-to-Order) & Manufacture WIP
```

### Aturan Arsitektur & Performa:
1. **Selection Field `OutletType` di Level Outlet (Bukan Company Toggle):**
   - `Outlet.outletType` (`enum OutletType`: `RETAIL` [Default], `RESTAURANT`, dan siap ditambah tipe baru di masa depan tanpa merombak tabel).
   - Mendukung grup bisnis hibrida dalam 1 perusahaan (misal: Cabang A & B adalah `RESTAURANT`, sedangkan Cabang C adalah `RETAIL`).
   - `Outlet.restaurantPaymentTiming` (`PAY_LATER` vs `PAY_FIRST`) dikonfigurasi per outlet restoran.
2. **Pemisahan Tanggung Jawab UI (POS by Active Outlet vs Backoffice Menu by Role):**
   - **Tampilan Layar Kasir (POS) & KDS:** Menyesuaikan secara otomatis berdasarkan `activeOutlet.outletType` yang sedang dipilih/dibuka sesinya.
   - **Visibilitas Menu Navigasi (Sidebar Backoffice):** Dikendalikan sepenuhnya oleh **Permissions pada Role (`RBAC`)** (misal: `restaurant.tables.view`, `restaurant.kds.view`, `inventory.bom.manage`), sehingga Manajer/Admin dapat mengelola master data restoran dari pusat sesuai hak akses rolenya.
3. **Zero Extra Query Overhead (Performa Optimal):**
   - Karena data `Outlet` aktif memang selalu dimuat saat membuka sesi POS (`PosSession`) dan ganti cabang, informasi `outletType` ikut terbawa secara gratis (**0 ms extra query**, tanpa perlu join ke tabel konfigurasi perusahaan).
   - Pada outlet `RETAIL`, komponen React khusus restoran (Floor Plan Meja, KDS Polling, Waiter Bill) **tidak di-mount sama sekali**, sehingga penggunaan RAM browser dan jaringan di cabang retail tetap 100% ringan.
4. **Isolasi Database (Non-Breaking Prisma Schema):**
   - Seluruh model baru diletakkan pada tabel terpisah (`restaurant_tables`, `kitchen_stations`, `bill_of_materials`, dll.).
   - Modifikasi pada model eksisting (`SalesOrder`, `PosCart`, `Product`, `SalesChannel`) **hanya berupa kolom opsional (nullable)** sehingga query transaksi retail eksisting tidak mengalami error/perubahan payload.

---

## 2. Arsitektur BoM (Bill of Materials): KiT vs MANUFACTURE (WIP)

### A. BoM Tipe `KiT` (Made-to-Order / Assembled on Demand)
*   **Karakteristik Produk Jadi:**
    *   Tipe Produk: **`CONSUMABLE`** (atau `COMPOSITE_KIT`).
    *   Tidak memiliki saldo stok fisik di gudang menu jadi (tidak pernah ada stok 50 porsi Nasi Goreng dingin di rak).
    *   Tidak memerlukan proses produksi di awal hari.
*   **Mekanisme Pemotongan Bahan Baku:**
    *   Stok yang berkurang adalah **komponen bahan baku (storable)** yang didefinisikan di BoM.
    *   Waktu pemotongan stok bahan baku bergantung pada tipe Kitchen Station yang dituju (lihat Bagian 5).

### B. BoM Tipe `MANUFACTURE` (Work in Progress / WIP / Pre-made Batch)
*   **Karakteristik Produk Setengah Jadi:**
    *   Tipe Produk: Bisa **`STORABLE`** (disimpan di inventaris dapur) maupun **`CONSUMABLE`** (langsung habis pakai di meja seperti sambal meja/kondimen).
    *   Dibuat sebelum jam operasional atau saat stok batch menipis melalui dokumen **Manufacturing Order (MO)**.
    *   Contoh: *Bumbu Dasar Kuning (10 kg)*, *Pati Ayam Ungkep (50 porsi)*, *Sambal Botol (10 liter)*.
*   **Lot Tracking & Expiry Date Otomatis:**
    *   Jika produk hasil produksi mengaktifkan `isLotTracked` dan/atau `isExpiryTracked`:
        1. Sistem menyediakan field di Master Produk: **`shelfLifeDays` (Masa Simpan dalam Hari)**.
        2. Pada form penyelesaian produksi, **Nomor Lot** di-generate otomatis oleh sistem (misal: `LOT-PRD-{YYYYMMDD}-{KODE}-{SEQ}`).
        3. **Tanggal Kedaluwarsa** otomatis terhitung = $\text{Hari Ini} + \text{shelfLifeDays}$ (koki tetap dapat mengoreksi manual di layar jika diperlukan).
        4. Sistem otomatis menerbitkan entitas `ProductLot` baru dan mencatat mutasi stok `MANUFACTURE_IN` dengan saldo lot tersebut.
        5. Saat bahan WIP ini dipakai pada BoM KiT di pesanan POS, sistem memotong stok WIP mengikuti alokasi FIFO/FEFO yang sudah ada di RjPOS.

### C. Penanganan BoM `MANUFACTURE` yang Diakui sebagai `CONSUMABLE` (Sambal/Kondimen di Meja)
Untuk kasus batch yang diproduksi dapur namun diletakkan bebas di meja tamu (seperti sambal meja, kecap, kerupuk toples):

*   **Pola 1: Direct-to-Floor Expense (Langsung Habis Pakai Pasca Produksi) [Default/Rekomendasi]:**
    *   Produk output bertipe `CONSUMABLE`. Pada saat dokumen Manufacturing Order divalidasi selesai (`expenseOnCompletion: true`), sistem memotong bahan baku (cabai, bawang, minyak) dan langsung membukukan produk jadi sebagai **Beban Operasional Meja / Kitchen Floor Supplies**.
    *   Tidak perlu mencatat saldo gram per meja karena sifatnya komplementer/habis pakai di area makan.
*   **Pola 2: Kitchen Storable with Floor Requisition (Disimpan dulu, dipotong per toples/botol):**
    *   Sambal 10 liter disimpan di chiller dapur sebagai 10 toples @ 1 liter (`STORABLE`).
    *   Ketika meja kehabisan sambal, staf mengambil 1 toples dari dapur dengan mencatat transaksi **Pengeluaran Internal (Internal Consumption / Floor Issue)**. Saldo dapur berkurang 1 toples, dan biaya dibebankan ke pos biaya operasional meja.

### D. BoM Multi-Output (Co-Products & By-Products) & Alokasi HPP Moving Average
Dalam proses produksi yang menghasilkan lebih dari satu produk jadi (contoh: karkas 10 ekor ayam menghasilkan Dada Fillet, Paha, Sayap, dan Tulang Kaldu):

1.  **Persentase Alokasi Biaya di Master BoM (Total = 100%):**
    *   User menentukan proporsi pembagian biaya **cukup satu kali saat membuat resep BoM**:
        *   *Dada Ayam Fillet*: **45%** (Storable)
        *   *Paha Ayam Utuh*: **40%** (Storable)
        *   *Sayap Ayam*: **10%** (Storable)
        *   *Tulang Kaldu*: **5%** (Consumable/Storable)
2.  **Valuasi Dinamis Berbasis Moving Average Bahan Baku:**
    *   Saat koki mengeksekusi produksi (MO), total modal ditarik secara dinamis dari **Current Moving Average Cost** bahan baku di gudang pengolah pada saat itu:
        $$\text{Total Modal Terpakai} = \sum (\text{Qty Bahan}_i \times \text{Current Moving Average Cost}_i)$$
    *   Jika harga beli ayam naik/turun di masa depan, persentase BoM tidak perlu diubah; sistem otomatis menyesuaikan serapan biaya masing-masing produk hasil.
3.  **Input Kuantitas Riil Timbangan Dapur (*Actual Yield*):**
    *   Koki menginput hasil timbangan aktual di dapur (karena hasil potongan daging riil bisa bervariasi).
    *   HPP per satuan produk jadi dihitung presisi:
        $$\text{HPP Satuan Produk}_k = \frac{\text{Total Modal Terpakai} \times \text{Persentase BoM}_k}{\text{Actual Qty Dihasilkan}_k}$$
4.  **Pembaruan Nilai Buku Persediaan:**
    *   HPP satuan tersebut otomatis masuk ke mutasi `MANUFACTURE_IN` dan memperbarui saldo moving average produk jadi di gudang dapur.

---

## 3. Manajemen Master Meja & Layout Dinamis (Table Management)

### A. Struktur Data & Area
*   **Section / Zone:** Pengelompokan area meja (misal: *Lantai 1 Indoor (AC)*, *Lantai 2 Outdoor (Smoking)*, *VIP Room 1*).
*   **Atribut Meja (`RestaurantTable`):**
    *   `code` / `name`: Nomor atau nama meja (misal: "Meja 01", "VIP-A").
    *   `capacity`: Kapasitas jumlah kursi (pax).
    *   `shape`: Bentuk visual meja (`ROUND`, `SQUARE`, `RECTANGLE`).
    *   `coordinateX`, `coordinateY`, `width`, `height`: Koordinat posisi visual di kanvas denah meja.
    *   `status`: Status ketersediaan meja:
        *   `AVAILABLE`: Meja kosong, siap dipakai.
        *   `OCCUPIED`: Sedang terisi tamu dengan pesanan aktif.
        *   `RESERVED`: Dipesan untuk reservasi tertentu.
        *   `CLEANING` / `DIRTY`: Tamu sudah selesai bayar, meja sedang dibersihkan staf.
        *   `BLOCKED` / `OUT_OF_SERVICE`: Meja rusak atau dinonaktifkan secara manual.
    *   `manualStatusOverride`: Staf dapat mengubah status meja secara manual jika diperlukan (misal menandai meja rusak/kotor).

### B. Visual Table Editor & Floor Plan Display
*   **Mode Editor:** Administrator outlet dapat drag-and-drop meja, mengatur ukuran, bentuk, dan rotasi meja di atas grid denah.
*   **Mode Operasional POS:**
    *   Tampilan kartu/meja dengan kode warna realtime:
        *   Hijau = Kosong (`AVAILABLE`)
        *   Biru / Kuning = Terisi (`OCCUPIED`) dengan durasi tamu duduk (misal: *35 menit*)
        *   Ungu = Dipesan (`RESERVED`)
        *   Abu-abu = Sedang Dibersihkan (`CLEANING`)
    *   Klik meja langsung membuka ringkasan pesanan aktif meja tersebut.

### C. Operasional Meja Lanjutan (Table Operations)
1.  **Pindah Meja (*Transfer / Move Table*):**
    *   Tamu berpindah dari Meja 03 ke Meja 08.
    *   Pesanan aktif, tiket dapur, dan status tagihan dipindahkan secara atomik ke Meja 08. Meja 03 kembali menjadi `CLEANING` atau `AVAILABLE`.
2.  **Gabung Meja (*Merge Tables*):**
    *   Rombongan besar menggabungkan Meja 04 dan Meja 05.
    *   Sistem menyatukan pesanan kedua meja menjadi satu bill induk (*Master Table Order*).
3.  **Pisah Tagihan (*Split Bill*):**
    *   **Split by Item:** Si A membayar Steak & Juice miliknya, si B membayar Pasta miliknya. Tagihan dipecah menjadi dua faktur terpisah.
    *   **Split Evenly (Nominal):** Total tagihan Rp 400.000 dibagi rata ke 4 orang @ Rp 100.000.

---

## 4. Channel Penjualan, Biaya Takeaway, Service Charge & Modifier Add-on

### A. Pemilihan Channel di POS
Saat mode restoran aktif, header POS menampilkan selector tipe layanan yang intuitif:
*   `[ 🍽️ Dine-in ]` $\to$ Wajib memilih Meja & Input Jumlah Tamu (Pax).
*   `[ 🛍️ Take-away ]` $\to$ Meja di-bypass; wajib mengisi Nama Pemesan / Nomor Antrean (misal: *"Antrean #14 - Ibu Maya"*).
*   `[ 🛵 Delivery / Ojol ]` $\to$ Meja di-bypass; input platform & nomor order pengiriman.

### B. Skema Biaya Kemasan/Bungkus (Takeaway Fee)
1.  **Master Produk (`Product`):**
    *   Field baru: `takeawayPackagingFee Float @default(0)`
    *   Contoh: Menu sup berkuah membutuhkan mangkuk plastik tebal -> takeaway fee = `Rp 2.500`. Menu permen/snack -> takeaway fee = `0`.
2.  **Master Channel Penjualan (`SalesChannel`):**
    *   Field baru: `basePriceMode Enum(BASE_ONLY, BASE_PLUS_TAKEAWAY_FEE)`
    *   Jika `basePriceMode = BASE_PLUS_TAKEAWAY_FEE`:
        *   $\text{Harga Dasar} = \text{Base Price Produk} + \text{Takeaway Packaging Fee Produk}$
        *   Markup channel (persentase `%` atau nominal `Rp`) dikalkulasikan di atas harga dasar gabungan tersebut.
3.  **Tampilan Kasir & Struk:**
    *   Biaya takeaway ditampilkan secara transparan di keranjang belanja, baik sebagai rincian sub-harga menu atau baris biaya bungkus terpisah, sehingga pelanggan mengerti komponen biaya kemasan.

### C. Konfigurasi Service Charge & Basis Perhitungan Pajak (Per Outlet)
Pada Master `Outlet` (khusus `RESTAURANT`), tersedia konfigurasi:
1.  `enableServiceCharge Boolean @default(false)` dan `serviceChargeRate Float @default(0)` (misal: `5%` atau `10%`).
2.  **Cakupan Layanan (`serviceChargeScope`):**
    *   `DINE_IN_ONLY` *(Default)*: Service charge hanya dikenakan pada pesanan `Dine-in` (otomatis `0%` saat `Take-away` / `Delivery`).
    *   `DINE_IN_AND_TAKEAWAY`: Service charge dikenakan baik pada `Dine-in` maupun `Take-away`.
3.  **Basis Perhitungan Pajak (`taxCalculationBase`):**
    *   `AFTER_SERVICE_CHARGE` *(Default)*:
        $$\text{DPP Pajak} = \text{Subtotal} - \text{Diskon} + \text{Service Charge}$$
    *   `BEFORE_SERVICE_CHARGE`:
        $$\text{DPP Pajak} = \text{Subtotal} - \text{Diskon}$$

### D. Produk Modifier / Add-on (Bisa Dijual Terpisah & Sebagai Topping Menu)
1.  **Penanda di Master Produk (`Product.isAddon Boolean @default(false)`):**
    *   Produk dengan `isAddon = true` (contoh: *Extra Telur Mata Sapi*, *Extra Keju Slice*, *Extra Sambal*, *Topping Es Krim*) **tetap merupakan entitas `Product` utuh** (memiliki harga jual, HPP Moving Average, stok fisik atau resep BoM `KiT` tersendiri).
    *   **Fleksibilitas Ganda:** Produk ini **tetap bisa dijual terpisah** (ala carte) di kasir, sekaligus muncul di panel cepat **`[ ➕ Pilih Add-on / Topping ]`** saat waiter/kasir mengklik menu utama di keranjang.
2.  **Relasi Induk-Anak di Baris Pesanan (`SalesOrderLine.parentLineId`):**
    *   Jika dipilih sebagai *Add-on* dari suatu menu utama (misal *Mie Goreng* + *Extra Telur*), baris *Extra Telur* menyimpan `parentLineId` yang merujuk ke baris *Mie Goreng*.
    *   Di layar KDS dan struk dapur, *Add-on* ditampilkan menjorok di bawah menu induknya sehingga koki memasaknya dalam satu hidangan, namun stok bahan & HPP tetap terpotong presisi per item add-on.

---

## 5. Alur Pemesanan Waiter, Pesanan Tambahan & Kasir

### A. Konfigurasi Waktu Pembayaran per Outlet (`Outlet.restaurantPaymentTiming`)
*   `restaurantPaymentTiming` (hanya relevan jika `Outlet.outletType === 'RESTAURANT'`):
    *   `PAY_LATER` *(Casual Dining / Makan Dulu Bayar Nanti)*: Standar restoran meja. Waiter mencatat pesanan $\to$ kirim dapur $\to$ tamu makan $\to$ bayar di kasir saat mau pulang.
    *   `PAY_FIRST` *(Fast Casual / Food Court)*: Pelanggan memesan dan langsung membayar di kasir $\to$ pesanan baru diteruskan ke dapur setelah lunas.

### B. Hak Akses RBAC: Waiter vs Kasir
*   **Role `WAITER`:**
    *   Dapat membuka meja, memilih menu, mengisi catatan khusus (*Kitchen Notes* / *Modifier*), dan mengirim pesanan ke dapur (*Send to Kitchen*).
    *   Dapat mencetak **Struk Tagihan Sementara (*Guest Check Bill*)** bertuliskan watermark *"TAGIHAN SEMENTARA - BUKAN BUKTI BAYAR"*.
    *   **Dilarang keras:** Melakukan pembayaran (*payment settlement*), memberikan diskon manual tanpa PIN supervisor, atau mem-void transaksi lunas.
*   **Role `CASHIER`:**
    *   Dapat membuat pesanan langsung, memproses pelunasan pembayaran berbagai metode (Cash, Card, QRIS, Split Payment), melakukan split/merge bill, dan mencetak **Struk Pembayaran Sah (*Final Tax Invoice / Receipt*)**.
*   **Audit Trail:** Setiap `SalesOrder` mencatat `waiterUserId` (staf pelayan meja) dan `cashierUserId` (kasir yang memproses kasir).

### C. Alur Pesanan Tambahan (Delta / Additional Orders Routing)
Jika tamu yang sedang makan memesan menu tambahan (Round 2):
1.  Waiter membuka Meja aktif di aplikasi.
2.  Menu yang sudah dipesan sebelumnya berstatus `ALREADY_SENT` (terkunci dengan gembok, tidak dapat diedit/dikirim ulang).
3.  Menu baru yang diinput berstatus `PENDING_SEND`.
4.  Saat tombol **"Kirim ke Dapur / Send Order"** ditekan:
    *   **Hanya item tambahan saja** yang dikirim ke KDS atau dicetak ke printer dapur.
    *   Tiket dapur memiliki header badge mencolok: **`[TAMBAHAN / ROUND #2] - Meja 05`**.
    *   Item lama tidak akan terduplikasi di dapur.
    *   Pada tagihan akhir di kasir, semua item (Round 1 + Round 2) otomatis tergabung menjadi satu kesatuan total tagihan.

### D. Aturan Tutup Shift Kasir (`PosSession`) Terhadap Meja Aktif (*Open Bill*)
Untuk menjaga integritas kas dan memastikan tidak ada tagihan meja yang terlantar tanpa kasir penjaga:
1.  **Jika terdapat $\ge 2$ Kasir Aktif (`PosSession` berstatus `OPEN`/`ACTIVE`) di Outlet yang sama:**
    *   Kasir A **diizinkan menutup shift** meskipun masih ada meja aktif (*Open Bill / Unpaid*).
    *   Seluruh meja aktif yang belum terbayar otomatis dapat dilanjutkan pelunasannya oleh Kasir B yang masih aktif di outlet tersebut.
2.  **Jika hanya tinggal 1 Kasir Aktif (Kasir Terakhir) di Outlet tersebut:**
    *   Sistem **memblokir penutupan shift (`Close Shift`)** selama masih ada *Open Bill* / meja berstatus `OCCUPIED` yang belum diselesaikan pembayarannya (atau belum di-void).
    *   Tidak boleh ada kondisi di mana terdapat tagihan menggantung sementara tidak ada satu pun sesi kasir yang aktif di outlet.

---

## 6. Master Kitchen Station, Routing Menu, KDS & Aturan Void/Laporan

### A. Master Kitchen Station & Gudang Pemotongan (`warehouseId`)
Tiap outlet dapat memiliki beberapa stasiun kerja (misal: *Kitchen Hot/Grill*, *Bar & Beverage*, *Pastry/Dessert*, *Checker Central*).
*   **Gudang Stasiun (`KitchenStation.warehouseId`):**
    *   Stasiun dapat memilih gudang pemotongan bahan baku spesifik (misal: *Station Bar* memotong stok dari *Gudang Bar*, sedangkan *Station Hot Kitchen* memotong dari *Gudang Dapur*).
    *   Jika `warehouseId` dikosongkan (`null`), sistem otomatis memotong dari **Gudang Utama (Default Warehouse)** outlet aktif.
*   **Tipe Stasiun:**
    1.  `KITCHEN` (Layar KDS Interaktif):
        *   Stok bahan baku BoM KiT **dipotong saat koki menekan tombol "Mulai Masak / Cooking"**.
    2.  `PRINT` (Thermal Printer Dapur):
        *   Stok bahan baku dipotong sesuai konfigurasi stasiun: **Saat Order Terkirim** atau **Saat Order Dibayar**.
    3.  `CHECKER_PRINT` (Layar Expediter / Checker + Printer):
        *   Status di KDS langsung muncul `DONE`, tetapi menunggu aksi `CHECK` dari kepala pelayan sebelum diantar ke meja.
        *   Stok dipotong mengikuti setting stasiun (Saat Order / Saat Bayar).

### B. Aturan Routing Menu ke Stasiun (Matching Engine)
Mengadopsi pola fleksibel seperti Promotion Engine RjPOS:
*   Stasiun dapat memetakan:
    *   `includedCategoryIds`: Seluruh menu dalam kategori (misal: Kategori "Beverages" masuk ke Station Bar).
    *   `excludedCategoryIds`: Pengecualian kategori.
    *   `includedProductIds`: Menu spesifik terlepas dari kategorinya.
    *   `excludedProductIds`: Pengecualian menu tertentu dari suatu kategori (misal: Kategori "Minuman" masuk ke Bar, KECUALI "Air Mineral Botol" yang masuk ke Station Checker/Kasir).
*   **Automatic Split Ticket:** Satu pesanan meja berisi Steak dan Milkshake otomatis dipecah menjadi Tiket #1 ke Grill dan Tiket #2 ke Bar.

### C. Indikator Menu Habis (*Out-of-Stock / "86"*) untuk BoM `KiT`
1.  **Kalkulasi Porsi Tersedia Otomatis:** POS menghitung estimasi porsi maksimal yang dapat dibuat berdasarkan saldo bahan baku terkecil di BoM ($\min(\text{Stok Bahan}_i / \text{Qty Resep}_i)$).
2.  **Toggle Cepat *"Tandai Habis / Sold Out"* per Outlet:** Koki di layar KDS atau kasir di POS dapat menandai suatu menu *Sold Out* sementara di outlet tersebut (jika bahan habis mendadak atau rusak), sehingga tombol menu di layar Waiter otomatis terkunci dengan badge `HABIS`.

### D. Siklus Status KDS, Aturan Void Tanpa Auto-Restock & Food Waste Log
1.  `NEW` / `QUEUED`: Pesanan baru masuk antrean stasiun dapur (berkedip & berbunyi).
2.  `COOKING`: Koki mulai memasak; bahan baku dipotong di sini untuk tipe stasiun KDS.
3.  `DONE`: Makanan selesai diolah, siap diambil.
4.  `CHECKED` / `SERVED`: Checker memeriksa kelengkapan hidangan dan pesanan diantar ke meja.
5.  **Aturan Void / Pembatalan & Retur (Tidak Kembali ke Stok Otomatis):**
    *   Jika dibatalkan saat masih `NEW` (sebelum bahan dipotong): Dibatalkan tanpa mutasi stok.
    *   **Jika di-Void setelah mulai masak (`COOKING`/`DONE`) atau setelah Lunas:** Semua item yang di-void **TIDAK mengembalikan stok secara otomatis ke gudang**, melainkan wajib mengisi alasan dan dicatat ke **Buku Kerugian Limbah (`FoodWasteLog`)**.
    *   Apabila dari item yang dibatalkan tersebut masih ada barang fisik utuh yang layak masuk kembali ke gudang, staf gudang/dapur melakukannya secara sadar dan teraudit melalui menu **Stock Adjustment (Penyesuaian Stok Masuk)**.

### E. Integrasi Laporan Shift (Z-Report) & Laba Rugi (P&L)
*   **Z-Report Shift Kasir:** Menampilkan rincian omzet per tipe layanan (*Dine-in*, *Take-away*, *Delivery*), total *Service Charge*, total *Takeaway Packaging Fee*, serta rekap transaksi *Void / Food Waste* selama shift.
*   **Laporan Laba Rugi (P&L):** Nilai kerugian bahan di `FoodWasteLog` dan pengeluaran kondimen meja (*Direct-to-Floor Expense*) dihitung sebagai pengurang laba kotor (*Kitchen Waste & Floor Supplies*) agar laporan profitabilitas restoran akurat 100%.

---

## 7. Rencana Penyesuaian Skema Database (Prisma Extensions)

Semua perubahan skema berikut bersifat **non-breaking (backward-compatible)**:

```prisma
// ==========================================
// 1. EXTENSIONS PADA MODEL EKSISTING
// ==========================================

// Enum tipe outlet (Selection Field yang siap diekspansi)
enum OutletType {
  RETAIL
  RESTAURANT
}

enum RestaurantPaymentTiming {
  PAY_LATER   // Casual Dining: Makan dulu, bayar nanti (Open Bill)
  PAY_FIRST   // Fast Casual / Cafe: Bayar dulu di kasir, baru masuk dapur
}

enum ServiceChargeScope {
  DINE_IN_ONLY
  DINE_IN_AND_TAKEAWAY
}

enum TaxCalculationBase {
  AFTER_SERVICE_CHARGE   // Default: (Subtotal - Diskon + Service Charge) * Tax
  BEFORE_SERVICE_CHARGE  // (Subtotal - Diskon) * Tax
}

// Relasi baru pada Organization (Tanpa boolean global toggle)
model Organization {
  // ... field eksisting ...
  restaurantTables      RestaurantTable[]
  restaurantSections    RestaurantSection[]
  kitchenStations       KitchenStation[]
  boms                  BillOfMaterial[]
  manufacturingOrders   ManufacturingOrder[]
  foodWasteLogs         FoodWasteLog[]
}

// Menambahkan Selection Field outletType, paymentTiming & Service Charge di Outlet
model Outlet {
  // ... field eksisting ...
  outletType              OutletType               @default(RETAIL)
  restaurantPaymentTiming RestaurantPaymentTiming? @default(PAY_LATER)
  enableServiceCharge     Boolean                  @default(false)
  serviceChargeRate       Float                    @default(0)
  serviceChargeScope      ServiceChargeScope       @default(DINE_IN_ONLY)
  taxCalculationBase      TaxCalculationBase       @default(AFTER_SERVICE_CHARGE)
  restaurantTables        RestaurantTable[]
  restaurantSections      RestaurantSection[]
  kitchenStations         KitchenStation[]
  manufacturingOrders     ManufacturingOrder[]
}

// Menambahkan takeaway packaging fee, shelf life & penanda Add-on di Product
model Product {
  // ... field eksisting ...
  isAddon                Boolean @default(false) // Penanda menu Add-on/Topping (tetap bisa dijual terpisah)
  takeawayPackagingFee   Float   @default(0)
  shelfLifeDays          Int?    @default(0) // Masa simpan dalam hari untuk auto-calculate expiry lot
  bomParent              BillOfMaterial? @relation("BomFinishedProduct")
  bomOutputs             BillOfMaterialOutput[]
  bomItems               BillOfMaterialItem[]
}

// Menambahkan toggle Sold Out cepat per outlet di ProductOutletPrice
model ProductOutletPrice {
  // ... field eksisting ...
  isSoldOut              Boolean @default(false) // Toggle cepat "86 / Habis Hari Ini" dari KDS/POS
}

// Menambahkan base price calculation di SalesChannel
enum ChannelBasePriceMode {
  BASE_ONLY
  BASE_PLUS_TAKEAWAY_FEE
}

model SalesChannel {
  // ... field eksisting ...
  basePriceMode   ChannelBasePriceMode @default(BASE_ONLY)
}

// Menambahkan relasi meja, waiter & service charge di SalesOrder
enum DiningType {
  DINE_IN
  TAKE_AWAY
  DELIVERY
}

enum TableOrderStatus {
  DRAFT
  ORDERED
  SERVED
  COMPLETED
  CANCELLED
}

model SalesOrder {
  // ... field eksisting ...
  diningType          DiningType?          @default(DINE_IN)
  tableId             String?
  waiterUserId        String?
  guestCount          Int?                 @default(1)
  tableOrderStatus    TableOrderStatus?
  serviceChargeAmount Float                @default(0)
  
  table               RestaurantTable?     @relation(fields: [tableId], references: [id], onDelete: Restrict)
  waiter              User?                @relation("WaiterSalesOrders", fields: [waiterUserId], references: [id], onDelete: Restrict)
  kitchenTickets      KitchenTicket[]
}

// Menambahkan tracking pengiriman dapur & relasi parentLineId (Add-on) di SalesOrderLine
enum LineKitchenStatus {
  UNSENT
  SENT
  COOKING
  SERVED
  VOIDED
}

model SalesOrderLine {
  // ... field eksisting ...
  parentLineId    String?           // Jika baris ini adalah Add-on/Topping, merujuk ke ID baris menu utama
  kitchenStatus   LineKitchenStatus @default(UNSENT)
  kitchenNotes    String?           @db.VarChar(255)
  batchRound      Int               @default(1) // Putaran pesanan (Round 1, 2, dst.)
}

// ==========================================
// 2. MODEL BARU MODUL RESTORAN
// ==========================================

enum TableShape {
  RECTANGLE
  SQUARE
  ROUND
}

enum TableStatus {
  AVAILABLE
  OCCUPIED
  RESERVED
  CLEANING
  BLOCKED
}

model RestaurantSection {
  id             String            @id @default(cuid())
  organizationId String
  outletId       String
  name           String            @db.VarChar(100) // Lantai 1, Outdoor, VIP
  sortOrder      Int               @default(0)
  createdAt      DateTime          @default(now())
  updatedAt      DateTime          @updatedAt

  organization   Organization      @relation(fields: [organizationId], references: [id], onDelete: Restrict)
  outlet         Outlet            @relation(fields: [outletId], references: [id], onDelete: Restrict)
  tables         RestaurantTable[]

  @@map("restaurant_sections")
}

model RestaurantTable {
  id             String            @id @default(cuid())
  organizationId String
  outletId       String
  sectionId      String
  code           String            @db.VarChar(50) // Meja 01
  name           String?           @db.VarChar(100)
  capacity       Int               @default(4)
  shape          TableShape        @default(SQUARE)
  posX           Float             @default(0)
  posY           Float             @default(0)
  width          Float             @default(80)
  height         Float             @default(80)
  status         TableStatus       @default(AVAILABLE)
  currentOrderId String?
  createdAt      DateTime          @default(now())
  updatedAt      DateTime          @updatedAt

  organization   Organization      @relation(fields: [organizationId], references: [id], onDelete: Restrict)
  outlet         Outlet            @relation(fields: [outletId], references: [id], onDelete: Restrict)
  section        RestaurantSection @relation(fields: [sectionId], references: [id], onDelete: Restrict)
  orders         SalesOrder[]

  @@unique([outletId, code])
  @@map("restaurant_tables")
}

// ==========================================
// 3. BILL OF MATERIALS & MANUFACTURE
// ==========================================

enum BomType {
  KIT           // Made-to-order (Consumable)
  MANUFACTURE   // Pre-made batch (WIP Storable)
}

model BillOfMaterial {
  id                    String                 @id @default(cuid())
  organizationId        String
  code                  String                 @db.VarChar(50)
  name                  String                 @db.VarChar(150)
  bomType               BomType                @default(KIT)
  productId             String?                @unique // Opsional untuk single-product KiT
  yieldQuantity         Float                  @default(1)
  expenseOnCompletion   Boolean                @default(false) // Untuk kondimen meja (Consumable)
  isActive              Boolean                @default(true)
  createdAt             DateTime               @default(now())
  updatedAt             DateTime               @updatedAt

  organization          Organization           @relation(fields: [organizationId], references: [id], onDelete: Restrict)
  product               Product?               @relation("BomFinishedProduct", fields: [productId], references: [id], onDelete: Restrict)
  items                 BillOfMaterialItem[]
  outputs               BillOfMaterialOutput[]

  @@unique([organizationId, code])
  @@map("bill_of_materials")
}

model BillOfMaterialItem {
  id             String          @id @default(cuid())
  bomId          String
  productId      String          // Bahan Baku
  variantId      String?
  quantity       Float
  uomId          String

  bom            BillOfMaterial  @relation(fields: [bomId], references: [id], onDelete: Cascade)
  product        Product         @relation(fields: [productId], references: [id], onDelete: Restrict)

  @@map("bill_of_material_items")
}

model BillOfMaterialOutput {
  id                    String          @id @default(cuid())
  bomId                 String
  productId             String          // Produk Jadi / WIP
  variantId             String?
  targetQuantity        Float           @default(1)
  costAllocationPercent Float           @default(100) // Persentase Alokasi HPP (Total = 100%)
  isByProduct           Boolean         @default(false)

  bom                   BillOfMaterial  @relation(fields: [bomId], references: [id], onDelete: Cascade)
  product               Product         @relation(fields: [productId], references: [id], onDelete: Restrict)

  @@map("bill_of_material_outputs")
}

// ==========================================
// 4. KITCHEN STATIONS & TICKETS
// ==========================================

enum KitchenStationType {
  KITCHEN         // KDS
  PRINT           // Thermal Printer
  CHECKER_PRINT   // KDS Checker + Print
}

enum StockDeductTrigger {
  ON_START_COOKING
  ON_SEND_ORDER
  ON_PAYMENT
}

model KitchenStation {
  id                  String             @id @default(cuid())
  organizationId      String
  outletId            String
  warehouseId         String?            // Gudang pemotongan bahan spesifik stasiun (null = Default Warehouse Outlet)
  code                String             @db.VarChar(50)
  name                String             @db.VarChar(100)
  stationType         KitchenStationType @default(KITCHEN)
  deductTrigger       StockDeductTrigger @default(ON_START_COOKING)
  printerIp           String?            @db.VarChar(100)
  printerPort         Int?               @default(9100)
  includedCategoryIds Json?
  excludedCategoryIds Json?
  includedProductIds  Json?
  excludedProductIds  Json?
  isActive            Boolean            @default(true)
  createdAt           DateTime           @default(now())
  updatedAt           DateTime           @updatedAt

  organization        Organization       @relation(fields: [organizationId], references: [id], onDelete: Restrict)
  outlet              Outlet             @relation(fields: [outletId], references: [id], onDelete: Restrict)
  warehouse           Warehouse?         @relation(fields: [warehouseId], references: [id], onDelete: SetNull)
  tickets             KitchenTicket[]

  @@unique([outletId, code])
  @@map("kitchen_stations")
}

enum KitchenItemStatus {
  NEW
  COOKING
  DONE
  CHECKED
  VOIDED
}

model KitchenTicket {
  id             String              @id @default(cuid())
  salesOrderId   String
  stationId      String
  ticketNumber   String              @db.VarChar(100)
  roundNumber    Int                 @default(1)
  isAdditional   Boolean             @default(false)
  createdAt      DateTime            @default(now())
  updatedAt      DateTime            @updatedAt

  salesOrder     SalesOrder          @relation(fields: [salesOrderId], references: [id], onDelete: Cascade)
  station        KitchenStation      @relation(fields: [stationId], references: [id], onDelete: Restrict)
  items          KitchenTicketItem[]

  @@map("kitchen_tickets")
}

model KitchenTicketItem {
  id             String            @id @default(cuid())
  ticketId       String
  salesOrderLineId String
  productId      String
  variantId      String?
  quantity       Float
  notes          String?           @db.VarChar(255)
  status         KitchenItemStatus @default(NEW)
  cookingStartedAt DateTime?
  doneAt         DateTime?
  checkedAt      DateTime?

  ticket         KitchenTicket     @relation(fields: [ticketId], references: [id], onDelete: Cascade)

  @@map("kitchen_ticket_items")
}

model FoodWasteLog {
  id             String       @id @default(cuid())
  organizationId String
  outletId       String
  productId      String
  quantity       Float
  reason         String       @db.VarChar(255)
  loggedByUserId String
  createdAt      DateTime     @default(now())

  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Restrict)
  outlet         Outlet       @relation(fields: [outletId], references: [id], onDelete: Restrict)

  @@map("food_waste_logs")
}
```

---

## 8. Urutan Eksekusi Per Bagian (Step-by-Step Execution Plan)

Agar pengerjaan terukur, aman dari regresi retail, dan bisa langsung diuji coba setiap selesai satu bagian, pekerjaan dibagi menjadi **7 Bagian Berurutan**:

---

### 🚀 BAGIAN 1 (DIKERJAKAN PERTAMA): Fondasi Database, Konfigurasi `OutletType` & RBAC Role
> **Mengapa ini wajib pertama?** Seluruh fitur restoran bergantung pada struktur tabel database (`schema.prisma`), pilihan tipe outlet (`RETAIL` vs `RESTAURANT`) di Master Outlet, serta hak akses menu (`Permissions`) di Role.

*   **Database & Prisma Migration (`M12-001`, `M12-002`):**
    *   [x] Tambahkan enum `OutletType` (`RETAIL`, `RESTAURANT`), `RestaurantPaymentTiming` (`PAY_LATER`, `PAY_FIRST`), `ServiceChargeScope` (`DINE_IN_ONLY`, `DINE_IN_AND_TAKEAWAY`), dan `TaxCalculationBase` (`AFTER_SERVICE_CHARGE`, `BEFORE_SERVICE_CHARGE`).
    *   [x] Tambahkan field konfigurasi restoran pada model `Outlet`, `Product` (`isAddon`, `takeawayPackagingFee`, `shelfLifeDays`), `ProductOutletPrice` (`isSoldOut`), `SalesChannel` (`basePriceMode`), `SalesOrder`, dan `SalesOrderLine` (`parentLineId`, `kitchenStatus`, `kitchenNotes`, `batchRound`).
    *   [x] Buat tabel baru: `RestaurantSection`, `RestaurantTable`, `BillOfMaterial`, `BillOfMaterialItem`, `BillOfMaterialOutput`, `ManufacturingOrder`, `KitchenStation`, `KitchenTicket`, `KitchenTicketItem`, dan `FoodWasteLog`.
    *   [x] Jalankan `prisma db push` / migration dan generate ulang Prisma Client.
*   **Backend API & Seeder RBAC (`M12-003`):**
    *   [x] Tambahkan permission baru ke seeder RBAC (`restaurant.tables.view`, `restaurant.tables.manage`, `restaurant.stations.manage`, `restaurant.kds.view`, `inventory.bom.view`, `inventory.bom.manage`, `pos.waiter.order`).
    *   [x] Update DTO & Service `Company/Outlets` agar menyimpan dan mengembalikan `outletType`, `restaurantPaymentTiming`, `enableServiceCharge`, `serviceChargeRate`, `serviceChargeScope`, dan `taxCalculationBase`.
*   **Frontend UI Master Outlet & Navigasi Sidebar:**
    *   [x] Pada halaman **Master Outlets (`/company/outlets`)**: Tambahkan *Selection Field* **Tipe Outlet (`Retail` / `Restoran`)**. Jika dipilih `Restoran`, tampilkan pengaturan *Waktu Pembayaran (`Pay Later` / `Pay First`)*, *Service Charge (%)*, *Cakupan Service Charge (`Hanya Dine-in` / `Dine-in + Takeaway`)*, dan *Basis Pajak*.
    *   [x] Pada **Sidebar Navigasi** & **Matrix Role (`/company/roles`)**: Daftarkan grup menu Restoran & BoM yang tampil mengikuti permission Role user.

---

### 📦 BAGIAN 2: Master Produk Restoran, BoM (`KiT` & `MANUFACTURE` Multi-Output) & Produksi WIP
> **Tujuan:** Menyiapkan produk makanan/minuman, penanda *Add-on*, biaya kemasan *Takeaway*, resep BoM, dan pembuatan bahan setengah jadi (WIP) sebelum dijual di POS.

*   **Backend API (`M12-004`, `M12-005`, `M12-006`, `M12-010`, `M12-011`):**
    *   [x] Update CRUD `Product` untuk mendukung `isAddon` (menu tambahan/topping yang juga bisa dijual terpisah), `takeawayPackagingFee`, dan `shelfLifeDays` (masa simpan hari untuk auto-expiry lot).
    *   [x] Update CRUD `SalesChannel` untuk mendukung `basePriceMode` (`BASE_ONLY` vs `BASE_PLUS_TAKEAWAY_FEE`).
    *   [x] Buat modul `src/bom/` untuk CRUD **Bill of Materials (`KiT` & `MANUFACTURE`)** dengan dukungan Multi-Output (% alokasi HPP Moving Average = 100%) dan opsi kondimen meja (`expenseOnCompletion`).
    *   [x] Buat fitur eksekusi **Manufacturing Order (MO / Produksi Dapur)**: potong bahan baku, hitung HPP aktual dari *Current Moving Average*, terbitkan Nomor Lot & Tanggal Expired otomatis ($\text{Hari Ini} + \text{shelfLifeDays}$), dan catat mutasi `StockMovement`.
    *   [x] Sediakan kalkulasi otomatis estimasi porsi tersedia BoM `KiT` dan endpoint toggle cepat `isSoldOut` ("86 / Habis") per outlet.
*   **Frontend UI:**
    *   [x] Update form **Master Produk (`/catalog/products`)** & **Sales Channel (`/company/settings`)**.
    *   [x] Buat halaman **Master Resep / BoM (`/inventory/bom`)** dan halaman **Produksi Dapur / WIP (`/inventory/manufacturing`)**.

---

### 🪑 BAGIAN 3: Master Area, Denah Meja Visual (Floor Plan) & Master Kitchen Station
> **Tujuan:** Menyiapkan infrastruktur fisik cabang restoran: tata letak meja dan stasiun dapur/bar beserta gudang pemotongannya.

*   **Backend API (`M12-007`, `M12-008`, `M12-009`, `M12-016`, `M12-017`):**
    *   [x] Buat modul `src/restaurant/` untuk CRUD `RestaurantSection` (Lantai 1, VIP, Outdoor) dan `RestaurantTable` (kode, kapasitas pax, bentuk meja, posisi koordinat X/Y, ukuran, status meja).
    *   [x] Buat CRUD `KitchenStation` per outlet: pilihan `warehouseId` (gudang pemotongan bahan spesifik stasiun atau fallback ke default warehouse outlet), tipe (`KITCHEN`, `PRINT`, `CHECKER_PRINT`), waktu potong stok (`ON_START_COOKING`, `ON_SEND_ORDER`, `ON_PAYMENT`), dan aturan *Routing Menu* (Include/Exclude Kategori & Produk).
*   **Frontend UI:**
    *   [x] Buat halaman **Manajemen Meja & Editor Denah Visual (`/restaurant/tables`)** dengan fitur drag-and-drop posisi meja.
    *   [x] Buat halaman **Master Stasiun Dapur & Routing (`/restaurant/stations`)**.

---

### 🍽️ BAGIAN 4: Adaptasi Layar POS Restoran, Alur Waiter (*Open Bill*), Add-on & Tambahan Pesanan
> **Tujuan:** Mengaktifkan antarmuka kasir/waiter khusus ketika `activeOutlet.outletType === 'RESTAURANT'` tanpa menyentuh alur POS pada outlet `RETAIL`.

*   **Backend API (`M12-012`, `M12-013`, `M12-014`, `M12-015`):**
    *   [x] Endpoint pembukaan pesanan meja (`Open Bill`), penyimpanan `diningType` (`DINE_IN`, `TAKE_AWAY`, `DELIVERY`), `tableId`, `guestCount`, dan `waiterUserId`.
    *   [x] Kalkulasi otomatis **Takeaway Packaging Fee**, **Service Charge** (sesuai scope `DINE_IN_ONLY` atau `DINE_IN_AND_TAKEAWAY`), dan **Pajak** (sesuai `AFTER_SERVICE_CHARGE` atau `BEFORE_SERVICE_CHARGE`).
    *   [x] Mekanisme **Pesanan Tambahan (*Delta / Round #2*)**: Kunci baris lama (`SENT`), dan hanya kirim baris baru (`UNSENT`) ke tiket dapur dengan penanda `[TAMBAHAN / ROUND #2]`.
    *   [x] Penegakan RBAC: Role `WAITER` bisa input order & cetak *Guest Check Bill*, namun diblokir dari endpoint pelunasan pembayaran (*settlement*).
*   **Frontend UI (`/pos`):**
    *   [x] Jika `activeOutlet.outletType === 'RETAIL'`: Tampilkan POS Retail murni seperti sekarang (0 perubahan).
    *   [x] Jika `activeOutlet.outletType === 'RESTAURANT'`: Tampilkan selector `[ 🍽️ Dine-in | 🛍️ Take-away | 🛵 Delivery ]`, modal pemilih **Denah Meja Interaktif** (lengkap indikator warna status & durasi duduk), pemilih **Add-on / Topping (`parentLineId`)**, input **Catatan Dapur**, tombol **Kirim ke Dapur**, dan tombol cetak **Tagihan Sementara (*Guest Check Bill*)**.

---

### 👨‍🍳 BAGIAN 5: Layar Kitchen Display System (KDS), Pemotongan BoM & Aturan Void (`FoodWasteLog`)
> **Tujuan:** Menghubungkan pesanan dari POS ke layar koki/printer dapur dan memotong bahan baku secara akurat.

*   **Backend API (`M12-018`, `M12-019`):**
    *   [x] Mesin *Automatic Split Ticket* yang memecah pesanan meja ke masing-masing `KitchenStation` (misal: Makanan ke Hot Kitchen, Minuman ke Bar).
    *   [x] Transisi status item KDS: `NEW` $\to$ `COOKING` (picu pemotongan bahan baku BoM `KiT` dari `station.warehouseId` atau gudang utama outlet mengikuti FIFO/FEFO) $\to$ `DONE` $\to$ `CHECKED`.
    *   [x] **Aturan Void & Retur Tanpa Auto-Restock:** Jika pesanan/item dibatalkan setelah mulai dimasak (`COOKING`/`DONE`) atau setelah lunas, blokir pengembalian stok otomatis, wajibkan input alasan, dan catat ke `FoodWasteLog` (pengembalian barang fisik yang masih layak diarahkan manual ke *Stock Adjustment*).
*   **Frontend UI:**
    *   [x] Buat halaman **Kitchen Display System (`/restaurant/kds`)** berdesain kartu tiket jelas dengan timer durasi masak, filter per stasiun dapur, badge mencolok untuk **`[TAMBAHAN / ROUND #2]`**, rincian *Add-on/Catatan*, serta tombol cepat **Toggle Menu Habis ("86")**.

---

### 🔄 BAGIAN 6: Operasional Meja Lanjutan, Settlement Kasir & Guard Tutup Shift
> **Tujuan:** Menangani skenario operasional meja di lapangan (pindah/gabung/pisah bon) dan aturan penutupan shift kasir.

*   **Backend & Frontend (`M12-020`, `M12-021`, `M12-022`, `M12-023`, `M12-024`):**
    *   [x] **Pindah Meja (*Transfer Table*):** Pindahkan order aktif & tiket dapur dari Meja A ke Meja B secara atomik.
    *   [x] **Gabung Meja (*Merge Tables*):** Satukan tagihan beberapa meja menjadi satu faktur induk.
    *   [x] **Pisah Tagihan (*Split Bill*):** Pisah pembayaran per item menu (*Split by Item*) atau bagi rata nominal (*Split Evenly*).
    *   [x] **Buku Reservasi Meja (*Table Reservations - M12-022B*):** Pengelolaan jadwal booking meja tamu, pencatatan DP/Uang Muka, status `CONFIRMED`/`CANCELLED`/`NO_SHOW`, serta alur Check-in instan mendudukkan tamu (`SEATED` -> Meja `OCCUPIED`).
    *   [x] **Settlement Kasir:** Pelunasan tagihan meja oleh Kasir, cetak struk sah, dan ubah status meja menjadi `CLEANING` / `AVAILABLE`.
    *   [x] **Guard Tutup Shift Kasir (`PosSession` Close Guard):**
        *   Jika di outlet masih ada $\ge 2$ kasir aktif, izinkan kasir menutup shift meski ada *Open Bill*.
        *   Jika kasir tersebut adalah **satu-satunya kasir aktif terakhir (1 kasir aktif)** di outlet, blokir tutup shift sampai seluruh *Open Bill* diselesaikan.

---

### 📊 BAGIAN 7: Integrasi Laporan Shift (Z-Report), Laba Rugi (P&L) & Uji Regresi
> **Tujuan:** Memastikan seluruh angka keuangan, service charge, biaya kemasan, dan limbah dapur masuk ke laporan dengan akurat serta memastikan Retail 100% aman.

*   **Backend & Frontend (`M12-025`, `M12-026`):**
    *   [x] Update **Z-Report Shift Kasir (`/pos/sessions`)**: Tampilkan breakdown omzet *Dine-in vs Take-away vs Delivery*, total *Service Charge*, total *Takeaway Packaging Fee*, dan daftar *Void / Food Waste*.
    *   [x] Update **Dashboard & Laporan Laba Rugi (`/reports/profit-loss`)**: Masukkan nilai kerugian `FoodWasteLog` dan beban kondimen meja (*Direct-to-Floor Expense*) sebagai pengurang laba kotor.
    *   [x] Buat halaman **Buku Kerugian Limbah Dapur (`/restaurant/waste-logs`)** untuk audit manajemen.
    *   [x] Jalankan pengujian penuh pada Outlet `RETAIL` (pastikan nol regresi) dan Outlet `RESTAURANT` (end-to-end UAT).

---

## 9. Rollback & Contingency Plan
Apabila terjadi kendala pada deployment di masa depan:
1. Mengubah `outletType` cabang kembali menjadi `RETAIL` di Master Outlet secara instan akan mengembalikan tampilan dan alur POS cabang tersebut 100% ke mode retail normal.
2. Seluruh tabel baru tidak berinterferensi dengan tabel retail utama sehingga tidak ada risiko kerusakan data transaksi retail yang sudah berjalan.
