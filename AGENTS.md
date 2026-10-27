# RjPOS - Guidelines & Permanent Workspace Rules

Selamat datang di proyek **RjPOS**. Seluruh agent AI, pair programmer, dan pengembang yang bekerja pada repositori ini wajib mematuhi aturan baku berikut:

---

## 1. Aturan Batasan Domain (Retail vs Restaurant Mode)
Repositori ini memiliki dua mode operasional yang harus terisolasi secara ketat:
*   **Mode Retail (Default & Fondasi Utama):** Berjalan tanpa meja, tanpa waiter, tanpa KDS. Langsung scan, bayar di kasir, dan potong stok fisik produk.
*   **Mode Restoran (Ekstensi Bersyarat):** Hanya aktif jika `enableRestaurantMode === true` pada outlet/organisasi aktif. Mengelola meja, open bill (pay later), KDS dapur, BoM KiT & multi-output manufacture, dan biaya kemasan takeaway.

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

## 3. Rencana Pengembangan (Execution Plan Reference)
*   **Rencana Utama Proyek:** [`plan.md`](file:///d:/Project/RjPOS/plan.md)
*   **Rencana Rinci Mode Restoran & Dapur:** [`docs/plans/restaurant_mode_plan.md`](file:///d:/Project/RjPOS/docs/plans/restaurant_mode_plan.md)
