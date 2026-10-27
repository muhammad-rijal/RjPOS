# Aturan Arsitektur & Batasan: Retail vs Restaurant Mode (Strict Boundary)

Dokumen aturan ini **wajib dibaca dan dipatuhi oleh seluruh agent dan pengembang** dalam setiap sesi koding, perbaikan bug (*bug fixing*), refactoring, maupun penambahan fitur di repositori RjPOS.

---

## 1. Prinsip Utama: Nol Regresi Retail (Zero Retail Regression)

1. **Alur Retail adalah Fondasi Utama (Default Path):**  
   Sistem RjPOS berakar dari POS Retail standar (Scan Barcode $\to$ Masuk Keranjang $\to$ Bayar Lunas $\to$ Potong Stok Produk Langsung). Alur ini **TIDAK BOLEH BERUBAH ATAU TERGANGGU** oleh penambahan fitur restoran.
2. **Strict Feature Gating:**  
   Seluruh logika, validasi, query tabel, dan UI restoran hanya boleh dieksekusi jika dan hanya jika `enableRestaurantMode === true` pada outlet yang sedang aktif (berdasarkan setting `Organization` dan override `Outlet`).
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
*   **Biaya Kemasan Takeaway (`takeawayPackagingFee`):** Diperhitungkan hanya jika channel bertipe `TAKE_AWAY` dan `basePriceMode == BASE_PLUS_TAKEAWAY_FEE`.
*   **Pencatatan Limbah Makanan (`FoodWasteLog`):** Pembatalan menu yang sudah terlanjur dimasak wajib mencatat alasan ke buku kerugian limbah tanpa membalikkan stok bahan.

---

## 3. Pedoman Implementasi Teknis (Code Conventions)

### A. Backend (NestJS)
1. **Module Boundary:**
   *   Fitur restoran diletakkan di module terpisah: `src/restaurant/` dan `src/kitchen/`.
   *   Semua controller restoran wajib dipasang guard:
       ```typescript
       @UseGuards(JwtAuthGuard, RestaurantModeGuard)
       @Controller('restaurant')
       ```
2. **Pola Eksekusi Bersyarat di Service Penjualan (`PosService` / `SalesService`):**
   ```typescript
   // CONTOH: Pengurangan Stok saat Transaksi
   if (isRestaurantModeActive && line.product.bom) {
     // RESTAURANT PATH: Potong bahan baku BoM KiT
     await this.kitchenInventoryService.deductBomComponents(line, tx);
   } else {
     // RETAIL DEFAULT PATH: Potong stok produk langsung
     await this.inventoryService.deductDirectStock(line, tx);
   }
   ```
3. **Penyimpanan Order di Database:**
   *   Saat transaksi retail: `tableId: null`, `waiterUserId: null`, `diningType: null` (atau default `DINE_IN` tanpa validasi meja).
   *   Jangan pernah membuat validasi `if (!dto.tableId) throw new BadRequestException()` pada endpoint umum POS! Validasi meja hanya ada jika `isRestaurantMode && diningType === DiningType.DINE_IN`.

### B. Frontend (Next.js)
1. **Hook Kontekstual `useRestaurantMode()`:**
   Gunakan hook ini di setiap komponen yang berpotensi menampilkan elemen restoran:
   ```typescript
   const { isRestaurantMode } = useRestaurantMode();
   ```
2. **Conditional Rendering:**
   *   Jika `!isRestaurantMode`: Tombol *"Pilih Meja"*, layout denah meja, filter Waiter, dan badge KDS tidak boleh di-render ke DOM.
   *   Antarmuka kasir retail harus tetap bersih, fokus pada scanner barcode dan daftar belanja cepat.

---

## 4. Jaring Pengaman Uji Regresi (Regression Testing)

Sebelum menandai pekerjaan apa pun selesai:
1. Jalankan test suite retail: pastikan seluruh skenario checkout kasir retail, opname stok, mutasi gudang, dan laporan laba rugi lulus 100% dengan `enableRestaurantMode: false`.
2. Pastikan tidak ada runtime crash pada transaksi retail akibat dependensi atau relasi modul restoran yang tidak ditemukan (*null reference*).
