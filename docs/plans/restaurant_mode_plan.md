# RjPOS - Restaurant Mode & Kitchen Operation Execution Plan

> **Dokumen Rencana Teknis Terpisah (Dedicated Sub-Plan)**  
> Referensi Induk: [`plan.md`](file:///d:/Project/RjPOS/plan.md) (Milestone M12)  
> Status: **Draft Disetujui (Ready for Execution)**  
> Prinsip Utama: **Strict Feature Flag Isolation & Zero Retail Regression**

---

## 1. Prinsip Utama: Isolasi Total Mode Restoran (Zero Regression)

Seluruh logika, tabel, dan antarmuka restoran **wajib terisolasi secara ketat**. Apabila mode restoran nonaktif, seluruh sistem RjPOS harus berjalan 100% murni sebagai POS Retail standar seperti saat ini tanpa ada overhead validasi, query meja yang tidak perlu, atau perubahan alur kasir.

```
                  ┌──────────────────────────────────────────────┐
                  │       Organization / Company Setting         │
                  │       enableRestaurantMode: BOOLEAN          │
                  └──────────────────────┬───────────────────────┘
                                         │
                   ┌─────────────────────┴─────────────────────┐
                   │                                           │
         [ FALSE / Disabled ]                        [ TRUE / Enabled ]
                   │                                           │
                   ▼                                           ▼
         OUTLET RETAIL MURNI                         OUTLET RESTORAN / F&B
         - Direct Barcode Scanning                   - Visual Table Layout & Guest Count
         - Kasir Langsung Bayar (POS Direct)         - Alur Dine-in vs Take-away
         - Tanpa Meja & Tanpa Waiter                 - Alur Waiter (Open Bill / Pay Later)
         - Potong Stok Saat Checkout Lunas           - Routing Kitchen Stations & KDS
         - Produk Storable Standar                   - BoM KiT (Made-to-Order) & Manufacture WIP
```

### Aturan Arsitektur:
1. **Konfigurasi Tingkat Ganda (Dual-Tier Toggle):**
   - `Organization.enableRestaurantMode` (Company Level): Menjadi master switch lisensi/fitur organisasi. Jika `false`, seluruh modul restoran tersembunyi secara global.
   - `Outlet.enableRestaurantMode` (Outlet Level Override): Memungkinkan organisasi memiliki cabang campuran (misal: Cabang A & B adalah Cafe/Resto, sedangkan Cabang C adalah Toko Retail/Oleh-oleh).
2. **Isolasi Database (Non-Breaking Prisma Schema):**
   - Seluruh model baru diletakkan pada tabel terpisah (`restaurant_tables`, `kitchen_stations`, `bill_of_materials`, dll.).
   - Modifikasi pada model eksisting (`SalesOrder`, `PosCart`, `Product`, `SalesChannel`) **hanya berupa kolom opsional (nullable)** sehingga query transaksi retail eksisting tidak mengalami error/perubahan payload.
3. **Guard Backend (`RestaurantModeGuard`):**
   - Seluruh controller di `/restaurant/*` dan `/kitchen/*` diproteksi guard. Jika diakses saat mode nonaktif, mengembalikan `403 Forbidden - Restaurant Module Inactive`.
4. **Conditional UI Loading (Next.js):**
   - Komponen UI Table Map, tombol Waiter, dan KDS hanya di-mount jika outlet aktif memiliki flag `enableRestaurantMode: true`.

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

## 4. Channel Penjualan & Biaya Takeaway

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

---

## 5. Alur Pemesanan Waiter, Pesanan Tambahan & Kasir

### A. Konfigurasi Waktu Pembayaran (Company / Outlet)
*   `restaurantPaymentTiming`:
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

---

## 6. Master Kitchen Station, Routing Menu & Kitchen Display System (KDS)

### A. Master Kitchen Station
Tiap outlet dapat memiliki beberapa stasiun kerja (misal: *Kitchen Hot/Grill*, *Bar & Beverage*, *Pastry/Dessert*, *Checker Central*).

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

### C. Siklus Status KDS & Food Waste Log
1.  `NEW` / `QUEUED`: Pesanan baru masuk antrean stasiun dapur (berkedip & berbunyi).
2.  `COOKING`: Koki mulai memasak; bahan baku dipotong di sini untuk tipe stasiun KDS.
3.  `DONE`: Makanan selesai diolah, siap diambil.
4.  `CHECKED` / `SERVED`: Checker memeriksa kelengkapan hidangan dan pesanan diantar ke meja.
5.  **Penanganan Pembatalan (Void Menu Dapur):**
    *   Jika dibatalkan saat masih `NEW`: Bahan baku belum diolah, pesanan dibatalkan tanpa mutasi limbah.
    *   Jika dibatalkan saat `COOKING` atau `DONE`: Bahan baku sudah terlanjur diproses. Sistem mewajibkan input alasan pembatalan dan mencatat mutasi ke **Buku Kerugian Limbah (*Food Waste Log*)** agar HPP dan audit bahan tetap akurat.

---

## 7. Rencana Penyesuaian Skema Database (Prisma Extensions)

Semua perubahan skema berikut bersifat **non-breaking (backward-compatible)**:

```prisma
// ==========================================
// 1. EXTENSIONS PADA MODEL EKSISTING
// ==========================================

// Menambahkan toggle mode di Organization
model Organization {
  // ... field eksisting ...
  enableRestaurantMode  Boolean @default(false)
  // relasi baru
  restaurantTables      RestaurantTable[]
  restaurantSections    RestaurantSection[]
  kitchenStations       KitchenStation[]
  boms                  BillOfMaterial[]
  manufacturingOrders   ManufacturingOrder[]
  foodWasteLogs         FoodWasteLog[]
}

// Menambahkan override toggle di Outlet
model Outlet {
  // ... field eksisting ...
  enableRestaurantMode   Boolean? // null = ikuti Organization, true/false = override
  restaurantTables       RestaurantTable[]
  restaurantSections     RestaurantSection[]
  kitchenStations        KitchenStation[]
  manufacturingOrders    ManufacturingOrder[]
}

// Menambahkan takeaway packaging fee & shelf life di Product
model Product {
  // ... field eksisting ...
  takeawayPackagingFee   Float   @default(0)
  shelfLifeDays          Int?    @default(0) // Masa simpan dalam hari untuk auto-calculate expiry lot
  bomParent              BillOfMaterial? @relation("BomFinishedProduct")
  bomOutputs             BillOfMaterialOutput[]
  bomItems               BillOfMaterialItem[]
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

// Menambahkan relasi meja & waiter di SalesOrder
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
  diningType         DiningType?          @default(DINE_IN)
  tableId            String?
  waiterUserId       String?
  guestCount         Int?                 @default(1)
  tableOrderStatus   TableOrderStatus?
  
  table              RestaurantTable?     @relation(fields: [tableId], references: [id], onDelete: Restrict)
  waiter             User?                @relation("WaiterSalesOrders", fields: [waiterUserId], references: [id], onDelete: Restrict)
  kitchenTickets     KitchenTicket[]
}

// Menambahkan tracking pengiriman dapur di SalesOrderLine
enum LineKitchenStatus {
  UNSENT
  SENT
  COOKING
  SERVED
  VOIDED
}

model SalesOrderLine {
  // ... field eksisting ...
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

## 8. Tahapan Implementasi & Rincian Task Kerja

Rencana ini dibagi menjadi 9 tahapan modular untuk menjamin eksekusi yang rapi dan terukur:

### Tahap 1: Foundation, Feature Flag & Schema Migration
- [ ] **M12-001**: Tambah konfigurasi `enableRestaurantMode` di `Organization` & `Outlet`.
- [ ] **M12-002**: Tulis schema Prisma untuk model-model restoran baru dan jalankan migration MySQL.
- [ ] **M12-003**: Implementasi `RestaurantModeGuard` di API NestJS untuk mengisolasi seluruh endpoint restoran.

### Tahap 2: Master BoM (KiT & Manufacture WIP) & Lot Tracking Produksi
- [ ] **M12-004**: Master data BoM (KiT untuk *made-to-order* & MANUFACTURE untuk *WIP batch*).
- [ ] **M12-005**: Fitur penyelesaian produksi WIP dengan input Nomor Lot & Tanggal Kedaluwarsa otomatis (integrasi modul lot RjPOS).
- [ ] **M12-006**: Dukungan produk batch komplementer meja (*direct-to-floor expense* vs *floor issue*).

### Tahap 3: Master Data Meja & Visual Floor Layout
- [ ] **M12-007**: CRUD Section/Area & Meja (kode, kapasitas, bentuk meja, koordinat X/Y).
- [ ] **M12-008**: Kanvas interaktif denah meja (Visual Drag-and-Drop Floor Plan).
- [ ] **M12-009**: Indikator status meja realtime (Available, Occupied, Reserved, Cleaning).

### Tahap 4: Channel Penjualan & Biaya Kemasan Takeaway
- [ ] **M12-010**: Input `takeawayPackagingFee` pada Master Produk.
- [ ] **M12-011**: Konfigurasi `basePriceMode` di Channel Penjualan (Base Only vs Base + Takeaway Fee).
- [ ] **M12-012**: Selector Tipe Layanan POS (Dine-in vs Takeaway vs Delivery) dengan integrasi biaya kemasan.

### Tahap 5: POS Waiter Flow, Open Bill & Tambahan Pesanan (Delta Orders)
- [ ] **M12-013**: Alur pemesanan Waiter: Pilih meja, input tamu, input menu & catatan koki (*Kitchen Notes*).
- [ ] **M12-014**: Pembatasan hak akses: Waiter dilarang menerima pembayaran/settlement.
- [ ] **M12-015**: Mekanisme **Pesanan Tambahan (Add-on Order)**: Hanya item baru yang dikirim ke dapur dengan penanda `[TAMBAHAN / ROUND #2]`.

### Tahap 6: Kitchen Stations, Routing Engine & KDS / Print Dispatch
- [ ] **M12-016**: Master Kitchen Station (tipe KDS, Print, Checker Print, printer setting, & trigger potong stok).
- [ ] **M12-017**: Mesin routing tiket pesanan (Filter Kategori, Pengecualian Kategori, & Produk Spesifik).
- [ ] **M12-018**: Layar Kitchen Display System (KDS) dengan siklus `NEW` $\to$ `COOKING` (potong stok) $\to$ `DONE` $\to$ `CHECKED`.
- [ ] **M12-019**: Logika pembatalan menu dapur & pencatatan ke **Food Waste Log**.

### Tahap 7: Operasional Meja Lanjutan
- [ ] **M12-020**: Fitur Pindah Meja (*Transfer Table*).
- [ ] **M12-021**: Fitur Gabung Meja (*Merge Tables*).
- [ ] **M12-022**: Fitur Pisah Tagihan (*Split Bill by Item* & *Split Evenly*).

### Tahap 8: Kasir Settlement & Cetak Tagihan
- [ ] **M12-023**: Cetak Struk Tagihan Sementara (*Guest Check Bill*) dengan tanda bukan bukti bayar.
- [ ] **M12-024**: Pelunasan pembayaran oleh Kasir, pencatatan `waiterUserId` & `cashierUserId`, dan rilis meja menjadi `CLEANING` atau `AVAILABLE`.

### Tahap 9: Pengujian Regresi & Validasi Zero-Regression
- [ ] **M12-025**: Automated Test suite: Pastikan 100% flow retail eksisting (Barcode POS, Shift, Inventory, Sales Order) tetap berjalan sempurna saat mode restoran mati (`false`).
- [ ] **M12-026**: UAT End-to-End untuk alur operasional Restoran lengkap (Dine-in, KDS, Split Bill, Takeaway).

---

## 9. Rollback & Contingency Plan
Apabila terjadi kendala pada deployment di masa depan:
1. Mengubah setting `enableRestaurantMode: false` di Company Setting secara instan akan mematikan seluruh interaksi restoran di POS dan mengembalikan sistem 100% ke mode retail normal.
2. Seluruh tabel baru tidak berinterferensi dengan tabel retail utama sehingga tidak ada risiko kerusakan data transaksi retail yang sudah berjalan.
