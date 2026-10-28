# Aturan Arsitektur & Batasan: Retail vs Restaurant Mode (Strict Boundary)

Dokumen aturan ini **wajib dibaca dan dipatuhi oleh seluruh agent dan pengembang** dalam setiap sesi koding, perbaikan bug (*bug fixing*), refactoring, maupun penambahan fitur di repositori RjPOS.

---

## 1. Prinsip Utama: Nol Regresi Retail (Zero Retail Regression)

1. **Alur Retail adalah Fondasi Utama (Default Path):**  
   Sistem RjPOS berakar dari POS Retail standar (Scan Barcode $\to$ Masuk Keranjang $\to$ Bayar Lunas $\to$ Potong Stok Produk Langsung). Alur ini **TIDAK BOLEH BERUBAH ATAU TERGANGGU** oleh penambahan fitur restoran.
2. **Penentuan Mode Berbasis `OutletType` (Bukan Company Toggle) & Akses Menu via `Role`:**  
   - Setiap cabang (`Outlet`) memiliki field `outletType` (`enum OutletType`: `RETAIL` sebagai default, `RESTAURANT`, dan siap diekspansi ke tipe lain di masa depan).
   - **Tampilan & Alur POS:** Seluruh logika transaksi restoran, validasi meja, KDS, dan UI POS restoran hanya dieksekusi jika `activeOutlet.outletType === 'RESTAURANT'`.
   - **Visibilitas Menu Navigasi (Sidebar Backoffice):** Dikendalikan murni melalui **RBAC Permissions pada `Role`** (misal: `restaurant.tables.view`, `restaurant.kds.view`, `inventory.bom.manage`), sehingga admin/manajer pusat tetap bisa mengelola master data sesuai hak akses perannya.
3. **Non-Breaking Database Invariants:**  
   - Dilarang keras menambahkan kolom baru yang bersifat `NOT NULL` tanpa default value pada model inti (`SalesOrder`, `SalesOrderLine`, `PosCart`, `PosCartLine`, `Product`, `SalesChannel`).
   - Seluruh relasi restoran pada model inti **wajib nullable (`?`)**.
   - Model baru restoran ditempatkan pada tabel modular terpisah (`restaurant_tables`, `kitchen_stations`, `bill_of_materials`, dll.).

---

## 2. Matriks Komponen: Bersama (Shared Core) vs Terpisah (Restaurant Only)

### A. Komponen Bersama (Shared Core)
Komponen ini dipakai bersama oleh Retail dan Restoran tanpa boleh diduplikasi:
*   **Sesi Kasir & Shift (`PosSession`):** Kasir membuka, mengelola modal awal, dan menutup shift dengan cara yang persis sama.
*   **Buku Kas & Metode Bayar (`PaymentMethod`, `SalesPayment`):** Gateway Cash, EDC Kartu, QRIS, Transfer, dan Split Payment memakai tabel dan logika yang sama.
*   **Buku Besar Mutasi Stok (`StockMovement`, `StockBalance`):** SSoT kartu stok tidak berubah. Pengurangan stok penjualan tetap mencatat mutasi ledger yang valid.
*   **Diskon & Promosi (`Promotion`, `PromotionUsage`):** Mesin kalkulasi promo header & line item berlaku sama.
*   **Pelanggan & Loyalti (`Customer`, `LoyaltyPointLedger`, `MemberLevel`):** Akumulasi poin loyalti dan diskon member identik.
*   **Organisasi & Outlet (`Organization`, `Outlet`, `User`, `Role`, `Warehouse`):** RBAC dan multi-outlet context terpadu.

### B. Komponen Terpisah Khusus Restoran (Restaurant Only)
Komponen ini **HANYA ADA dan HANYA AKTIF** jika mode restoran dihidupkan:
*   **Manajemen Meja & Visual Layout:** Model `RestaurantSection`, `RestaurantTable`. Status meja (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `CLEANING`, `BLOCKED`). Fitur: Pindah Meja (*Transfer*), Gabung Meja (*Merge*), Pisah Bon (*Split Bill*).
*   **Alur Waiter & Open Bill (Pay Later):** Order disimpan dengan status pembayaran `UNPAID` / `OPEN` saat tamu masih makan. Waiter mencatat pesanan & cetak *Guest Check Bill* sementara, namun **dilarang memproses settlement pembayaran**.
*   **Kitchen Stations & KDS:** Model `KitchenStation`, `KitchenTicket`, `KitchenTicketItem`. Routing tiket otomatis (Kategori, Pengecualian, Produk). Status: `NEW` $\to$ `COOKING` $\to$ `DONE` $\to$ `CHECKED`.
*   **Delta / Additional Order Routing:** Pesanan tambahan (*Round 2, dst.*) hanya mengirim item berstatus `PENDING_SEND` ke dapur/printer dengan badge `[PESANAN TAMBAHAN]`. Menu putaran lama berstatus `ALREADY_SENT` dikunci dari pengiriman ulang.
*   **BoM KiT (Made-to-Order):** Produk jadi bertipe `CONSUMABLE`. Pemotongan stok dialihkan ke bahan baku (storable) saat status `COOKING` atau saat cetak/bayar sesuai setting stasiun.
*   **BoM MANUFACTURE (WIP Batch & Multi-Output):**
    *   Mendukung output `STORABLE` maupun `CONSUMABLE` (seperti sambal meja/kondimen langsung habis pakai pasca produksi via *Direct-to-Floor Expense*).
    *   Mendukung Multi-Output dengan **Persentase Alokasi Biaya HPP** di master BoM (Total 100%), dihitung dinamis dari *Moving Average Cost* bahan baku saat dimasak.
    *   Nomor Lot & Tanggal Expired terbuat otomatis dari field `shelfLifeDays` di Master Produk.
*   **Biaya Kemasan Takeaway (`takeawayPackagingFee`) & Service Charge Outlet:**
    *   `takeawayPackagingFee` diperhitungkan jika channel bertipe `TAKE_AWAY` dan `basePriceMode == BASE_PLUS_TAKEAWAY_FEE`.
    *   `serviceChargeRate` dihitung sesuai cakupan outlet (`DINE_IN_ONLY` atau `DINE_IN_AND_TAKEAWAY`), dengan basis pajak default `(Subtotal - Diskon + Service Charge)` atau `(Subtotal - Diskon)`.
*   **Produk Modifier / Add-on (`Product.isAddon`):** Produk yang ditandai `isAddon: true` tetap merupakan entitas produk utuh yang bisa dijual terpisah (ala carte) maupun dipilih sebagai topping berbayar yang menginduk ke baris menu utama (`parentLineId`).
*   **Aturan Tutup Shift Kasir (`PosSession`) terhadap Open Bill:** Kasir boleh menutup shift saat masih ada meja aktif (*Open Bill*) **hanya jika terdapat $\ge 2$ sesi kasir aktif** di outlet tersebut. Jika hanya tinggal 1 kasir aktif terakhir, tutup shift diblokir sampai seluruh meja diselesaikan.
*   **Aturan Void Tanpa Auto-Restock & Pencatatan Limbah (`FoodWasteLog`):** Di outlet restoran, pembatalan/void pesanan yang sudah diproses tidak mengembalikan stok secara otomatis ke gudang, melainkan dicatat ke `FoodWasteLog`. Jika masih ada barang fisik yang layak pakai, penyesuaian stok masuk dilakukan manual via *Stock Adjustment*.

---

## 3. Pedoman Implementasi Teknis (Code Conventions)

### A. Backend (NestJS)
1. **Module Boundary & RBAC Guard:**
   *   Fitur restoran diletakkan di module terpisah: `src/restaurant/` dan `src/kitchen/`.
   *   Semua controller manajemen restoran diamankan menggunakan RBAC permission standar (`@RequirePermissions('restaurant.tables.view')`, dll.), sedangkan aksi operasional POS/KDS memeriksa `outlet.outletType === OutletType.RESTAURANT`.
2. **Pola Eksekusi Bersyarat di Service Penjualan (`PosService` / `SalesService`):**
   ```typescript
   // CONTOH: Pengurangan Stok saat Transaksi berdasarkan OutletType
   const isRestaurantOutlet = outlet.outletType === OutletType.RESTAURANT;

   if (isRestaurantOutlet && line.product.bom) {
     // RESTAURANT PATH: Potong bahan baku BoM KiT
     await this.kitchenInventoryService.deductBomComponents(line, tx);
   } else {
     // RETAIL DEFAULT PATH: Potong stok produk langsung
     await this.inventoryService.deductDirectStock(line, tx);
   }
   ```
3. **Penyimpanan Order di Database:**
   *   Saat transaksi pada outlet `RETAIL`: `tableId: null`, `waiterUserId: null`, `diningType: null`.
   *   Jangan pernah membuat validasi `if (!dto.tableId) throw new BadRequestException()` pada endpoint umum POS! Validasi meja hanya ada jika `outlet.outletType === OutletType.RESTAURANT && diningType === DiningType.DINE_IN`.

### B. Frontend (Next.js)
1. **Konteks Outlet Aktif di POS (`outletType`):**
   Di layar kasir POS, baca `activeOutlet.outletType` dari sesi/outlet yang sedang dipilih:
   ```typescript
   const isRestaurantOutlet = activeOutlet?.outletType === 'RESTAURANT';
   ```
2. **Conditional Rendering di Layar POS vs Navigasi Sidebar:**
   *   **Di Layar POS:** Jika `activeOutlet.outletType === 'RETAIL'`, tombol *"Pilih Meja"*, layout denah meja, selector Dine-in/Takeaway, filter Waiter, dan badge KDS tidak boleh di-mount ke DOM (0 overhead memori & tanpa request API restoran). Antarmuka kasir retail harus tetap bersih, fokus pada scanner barcode dan daftar belanja cepat.
   *   **Di Navigasi Sidebar Backoffice:** Tampilan menu dikontrol oleh permission `Role` pengguna yang login (`hasPermission`), sehingga pengaturan akses menu konsisten dengan sistem RBAC RjPOS.

---

## 4. Jaring Pengaman Uji Regresi (Regression Testing)

Sebelum menandai pekerjaan apa pun selesai:
1. Jalankan test suite retail: pastikan seluruh skenario checkout kasir retail, opname stok, mutasi gudang, dan laporan laba rugi lulus 100% pada outlet dengan `outletType: RETAIL`.
2. Pastikan tidak ada runtime crash pada transaksi retail akibat dependensi atau relasi modul restoran yang tidak ditemukan (*null reference*).
