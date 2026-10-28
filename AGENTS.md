# RjPOS - Guidelines & Permanent Workspace Rules

Selamat datang di proyek **RjPOS**. Seluruh agent AI, pair programmer, dan pengembang yang bekerja pada repositori ini wajib mematuhi aturan baku berikut:

---

## 1. Aturan Batasan Domain (Retail vs Restaurant Mode)
Repositori ini memiliki mode operasional berbasis tipe outlet (`Outlet.outletType`) yang harus terisolasi secara ketat:
*   **Mode Retail (`OutletType.RETAIL` - Default & Fondasi Utama):** Berjalan tanpa meja, tanpa waiter, tanpa KDS. Langsung scan, bayar di kasir, dan potong stok fisik produk.
*   **Mode Restoran (`OutletType.RESTAURANT` - Ekstensi Bersyarat):** Hanya aktif pada tampilan POS dan alur transaksi jika outlet aktif bertipe `RESTAURANT`. Mengelola meja, open bill (pay later / pay first), KDS dapur, BoM KiT & multi-output manufacture, dan biaya kemasan takeaway.
*   **Pemisahan Tanggung Jawab UI (POS by Outlet Type vs Menu by RBAC Role):**
    *   **Tampilan POS & KDS** beradaptasi secara dinamis mengikuti `outletType` dari **Outlet Aktif** yang sedang dipilih/dibuka sesinya.
    *   **Menu Navigasi Backoffice/Sidebar** dikendalikan sepenuhnya melalui **Permissions pada Role (RBAC)**, bukan disembunyikan kaku oleh setting perusahaan.

> ⚠️ **ATURAN WAJIB DIBACA:**  
> Rincian lengkap pemisahan komponen bersama vs komponen terpisah telah diabadikan di:  
> 📄 [`.agents/rules/restaurant_retail_boundary.md`](file:///d:/Project/RjPOS/.agents/rules/restaurant_retail_boundary.md)  
> Dilarang keras memodifikasi alur retail atau menambahkan validasi wajib (*required field*) yang dapat merusak alur transaksi retail yang sudah berjalan.

---

## 2. Standar Integritas Stok & Keuangan (SSoT)
1. **Ledger Mutasi Stok Tidak Boleh Dihapus (*Immutable Ledger*):**  
   Setiap perubahan stok wajib melalui pencatatan baris di `StockMovement`. Dilarang mengedit atau menghapus record mutasi yang sudah terjadi.
2. **Multi-Outlet & Multi-Warehouse Isolation:**  
   Setiap transaksi kasir dan mutasi inventaris terkunci strictly pada `outletId` dan `warehouseId` sesi kasir aktif. Dilarang membocorkan data atau stok antar-outlet tanpa dokumen transfer resmi.
3. **Lot & Expiry Tracking Invariants:**  
   Jika produk mengaktifkan lot, setiap transaksi wajib mengikat lot yang valid. Gunakan FEFO/FIFO alokasi otomatis.

---

## 3. Standar Baku UI/UX, Komponen, Tema (Dark/Light), Dwibahasa (ID/EN) & Kode
Seluruh pembuatan dan pembaruan antarmuka maupun endpoint API wajib mematuhi standar baku proyek:
*   **Modal & Konfirmasi:** Wajib menggunakan [`ModalPortal`](file:///d:/Project/RjPOS/apps/web/components/common/Modal.tsx) (`createPortal` ke `document.body`) dan [`ConfirmationModal`](file:///d:/Project/RjPOS/apps/web/components/common/ConfirmationModal.tsx). Dilarang keras memakai `window.confirm` / `window.alert`.
*   **Notifikasi & Error Handling:** Wajib menggunakan `useToast()` (`showToast` / `toast.*`) di kanan atas (`zIndex: 1000000`) dengan pesan error yang ramah pengguna.
*   **Tombol, Tabel & Pagination:** Gunakan kelas `.btn-*`, komponen [`ActionMenu`](file:///d:/Project/RjPOS/apps/web/components/common/ActionMenu.tsx) untuk aksi baris tabel, serta komponen [`Pagination`](file:///d:/Project/RjPOS/apps/web/components/common/Pagination.tsx) di setiap tabel.
*   **Dwibahasa (`ID`/`EN`) & Tema (`Dark`/`Light`):** Wajib mendukung `useI18n()` (`locale === 'id' | 'en'`) dan wajib menggunakan CSS Variables (`var(--bg-surface)`, `var(--text-main)`, `var(--border-subtle)`, dll.) tanpa *hardcode* warna yang merusak tampilan Dark/Light mode.
*   **Backend NestJS & Prisma Safety:** Wajib menggunakan `@Inject(...)` eksplisit di constructor, wajib mencantumkan `type` eksplisit pada `@ApiProperty` / `@ApiPropertyOptional` di DTO, dan wajib memverifikasi nama field/relasi terhadap [`prisma/schema.prisma`](file:///d:/Project/RjPOS/prisma/schema.prisma).

> ⚠️ **ATURAN STANDAR UI/UX & KODE WAJIB DIBACA:**  
> 📄 [`.agents/rules/ui_ux_and_code_standards.md`](file:///d:/Project/RjPOS/.agents/rules/ui_ux_and_code_standards.md)

---

## 4. Rencana Pengembangan (Execution Plan Reference)
*   **Rencana Utama Proyek:** [`plan.md`](file:///d:/Project/RjPOS/plan.md)
*   **Rencana Rinci Mode Restoran & Dapur:** [`docs/plans/restaurant_mode_plan.md`](file:///d:/Project/RjPOS/docs/plans/restaurant_mode_plan.md)
