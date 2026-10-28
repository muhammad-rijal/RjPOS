# RjPOS - Standar Baku UI/UX, Komponen, Tema (Dark/Light), Dwibahasa (ID/EN) & Konvensi Kode

Dokumen aturan ini **wajib dipatuhi secara mutlak** oleh seluruh AI agent dan pengembang saat membuat halaman baru, memodifikasi fitur, maupun memperbaiki bug di repositori **RjPOS**.

---

## 1. Standar Modal Dialog (`ModalPortal`)
1. **Wajib Menggunakan `ModalPortal`:**
   * Seluruh dialog modal wajib dirender menggunakan komponen [`ModalPortal`](file:///d:/Project/RjPOS/apps/web/components/common/Modal.tsx) (`import { ModalPortal } from '@/components/common/Modal'`).
   * `ModalPortal` me-mount modal langsung ke `document.body` via `createPortal` dengan `zIndex` default `99999`, sehingga posisi modal dijamin 100% berada tepat di tengah layar (*viewport center*) dan tidak pernah terpotong oleh `overflow: hidden` atau `transform` dari container induk.
2. **Dilarang Membuat Overlay Inline Tanpa Portal:**
   * Dilarang keras membuat `<div className="modal-overlay">` langsung di dalam pohon JSX halaman tanpa dibungkus `<ModalPortal>`.
3. **Struktur Kartu Modal (`.modal-card`):**
   * Gunakan container `.modal-card` dengan `backgroundColor: 'var(--bg-surface)'`, `border: '1px solid var(--border-subtle)'`, header judul + tombol tutup (`✕`), body dengan `overflowY: 'auto'`, dan footer tombol aksi di bagian bawah.

---

## 2. Standar Dialog Konfirmasi (`ConfirmationModal`)
1. **Larangan Dialog Native Browser:**
   * **DILARANG KERAS** menggunakan `window.confirm()`, `window.alert()`, atau `window.prompt()`.
2. **Wajib Menggunakan `ConfirmationModal`:**
   * Seluruh aksi penting/destruktif (Hapus, Arsipkan, Void, Batalkan Dokumen, Tutup Shift, Eksekusi Produksi, Reset Data) wajib menggunakan [`ConfirmationModal`](file:///d:/Project/RjPOS/apps/web/components/common/ConfirmationModal.tsx) (`import { ConfirmationModal } from '@/components/common/ConfirmationModal'`).
   * `ConfirmationModal` berjalan di atas `ModalPortal` dengan `zIndex = 100001` (selalu tampil di depan modal form standar).
   * Pilih `variant` yang sesuai dengan konteks aksi:
     * `'danger'` — Hapus, Void, Batalkan permanen.
     * `'warning'` — Peringatan perubahan status, penutupan shift, arsip.
     * `'primary'` / `'success'` — Konfirmasi persetujuan (*Approval*), penyelesaian produksi/dokumen.
   * Selalu ikat prop `isLoading` saat proses `onConfirm` sedang berjalan untuk mencegah klik ganda.

---

## 3. Standar Notifikasi (`useToast`) & Penanganan Error (*Error Handling*)
1. **Notifikasi Toast Terpusat (`useToast`):**
   * Gunakan `const { showToast, toast } = useToast()` dari [`@/lib/toast-context`](file:///d:/Project/RjPOS/apps/web/lib/toast-context.tsx).
   * Seluruh toast tampil di pojok kanan atas layar dengan `zIndex: 1000000` (layer tertinggi di atas semua modal).
   * Gunakan tipe yang tepat: `success`, `error`, `warning`, atau `info`.
2. **Standar Penanganan Error (`try / catch`):**
   * Setiap pemanggilan API asinkron (`api.get`, `api.post`, `api.put`, `api.patch`, `api.delete`) wajib dibungkus `try / catch (err: any)` dan menampilkan pesan yang jelas melalui toast:
     ```ts
     catch (err: any) {
       showToast('error', err?.message || (locale === 'id' ? 'Gagal menyimpan data' : 'Failed to save data'));
     }
     ```
   * Dilarang menampilkan *raw stacktrace* Prisma atau kode error internal mentah ke pengguna akhir.
   * Pastikan state `loading` / `saving` selalu di-reset di dalam blok `finally`.

---

## 4. Standar Tombol (`Button`) & Menu Aksi Baris (`ActionMenu`)
1. **Klasifikasi Tombol (`.btn`):**
   * Gunakan kelas CSS standar:
     * `.btn .btn-primary` — Aksi utama (Simpan, Tambah, Bayar, Kirim).
     * `.btn .btn-secondary` — Aksi sekunder (Batal, Tutup, Segarkan, Filter).
     * `.btn .btn-danger` — Aksi destruktif (Hapus, Void, Tolak).
     * `.btn .btn-warning` — Aksi perhatian (Hold, Tahan, Kembalikan).
     * `.btn .btn-success` — Aksi penyelesaian positif (Setujui, Tandai Selesai/Bersih).
     * `.btn .btn-ghost` — Tombol ikon / aksi ringan di toolbar atau tabel.
   * Ukuran tombol: `.btn-xs`, `.btn-sm`, `.btn-md` (default), `.btn-lg`.
2. **Proteksi *Double-Submit*:**
   * Setiap tombol submit/aksi async wajib memiliki atribut `disabled={saving || loading}` dan menampilkan indikator teks/spinner saat sedang memproses.
3. **Menu Aksi Tabel (`ActionMenu`):**
   * Untuk aksi per baris tabel (Edit, Detail, Cetak, Void, Hapus), gunakan komponen [`ActionMenu`](file:///d:/Project/RjPOS/apps/web/components/common/ActionMenu.tsx) (`import { ActionMenu } from '@/components/common/ActionMenu'`).
   * `ActionMenu` otomatis menggunakan `createPortal` dengan kalkulasi *viewport collision* (tidak pernah terpotong container tabel) serta mendukung filter `permission` RBAC dan dialog `confirmMessage` terintegrasi.

---

## 5. Standar Tabel Data, Format Angka & `<Pagination />`
1. **Struktur Tabel & State Lengkap:**
   * Setiap tabel wajib menangani 3 kondisi tampilan secara anggun:
     1. **Loading State:** Indikator memuat data yang rapi di tengah tabel.
     2. **Empty State:** Ikon dan pesan informatif saat data kosong atau hasil pencarian tidak ditemukan.
     3. **Data Rows:** Baris tabel dengan hover halus (`var(--bg-card-hover)`).
2. **Wajib Menggunakan Komponen `<Pagination />`:**
   * Seluruh tabel daftar data wajib menyertakan komponen [`Pagination`](file:///d:/Project/RjPOS/apps/web/components/common/Pagination.tsx) (`import { Pagination } from '@/components/common/Pagination'`) di bagian bawah tabel dengan dukungan `currentPage`, `totalItems`, `pageSize`, `onPageChange`, dan `onPageSizeChange`.
3. **Format Nominal Uang, Kuantitas & Kode:**
   * Nominal mata uang wajib diformat dengan `Intl.NumberFormat('id-ID')` (`Rp ...`), rata kanan (`textAlign: 'right'`), dan menggunakan font monospace (`fontFamily: 'var(--font-mono)'`) agar digit sejajar vertikal.
   * Nomor dokumen, SKU, kode lot, dan barcode menggunakan `var(--font-mono)`.

---

## 6. Standar Dwibahasa / Internasionalisasi (`ID` & `EN` - `useI18n`)
1. **Dukungan Bahasa Indonesia (`id`) & Inggris (`en`):**
   * Gunakan hook `const { locale, t } = useI18n()` dari [`@/lib/i18n`](file:///d:/Project/RjPOS/apps/web/lib/i18n.tsx).
   * Seluruh teks antarmuka (judul halaman, label form, header tabel, tombol, placeholder pencarian, empty state, hingga pesan toast) wajib mendukung peralihan bahasa `locale === 'id' ? '...' : '...'` atau kamus `t(...)`.

---

## 7. Standar Tema Gelap & Terang (`Dark` & `Light` Mode)
1. **Larangan Hardcode Warna Canvas/Teks:**
   * **DILARANG KERAS** melakukan *hardcode* warna seperti `background: '#ffffff'`, `background: '#f8fafc'`, `color: '#000000'`, atau `color: '#1e293b'` pada halaman, kartu, modal, tabel, maupun input form. Hardcode warna menyebabkan teks hilang atau menyilaukan saat pengguna beralih antara **Light Mode (`[data-theme="light"]`)** dan **Dark Mode (`[data-theme="dark"]`)**.
2. **Wajib Menggunakan CSS Variables (Design Tokens di [`globals.css`](file:///d:/Project/RjPOS/apps/web/app/globals.css)):**
   * **Surface & Background:** `var(--bg-canvas)`, `var(--bg-surface)`, `var(--bg-subtle)`, `var(--bg-card)`, `var(--bg-card-hover)`, `var(--bg-card-subtle)`.
   * **Typography:** `var(--text-main)`, `var(--text-muted)`, `var(--text-subtle)`, `var(--text-inverse)`.
   * **Borders:** `var(--border-subtle)`, `var(--border-strong)`, `var(--border-focus)`.
   * **Brand & Semantic Colors:**
     * Brand: `var(--brand-ocean)`, `var(--brand-sky)`, `var(--brand-gradient)`.
     * Success: `var(--color-success)`, `var(--color-success-bg)`, `var(--color-success-text)`.
     * Warning: `var(--color-warning)`, `var(--color-warning-bg)`, `var(--color-warning-text)`.
     * Danger: `var(--color-danger)`, `var(--color-danger-bg)`, `var(--color-danger-text)`.
     * Info: `var(--color-info)`, `var(--color-info-bg)`, `var(--color-info-text)`.
3. **Pengecualian Khusus Kertas Cetak (*Print Preview* Struk / A4):**
   * Hanya komponen simulasi kertas cetak fisik (struk thermal 58mm/80mm atau dokumen A4) yang diperbolehkan menggunakan background `#ffffff` dan teks `#0f172a` secara berpasangan.

---

## 8. Standar Backend NestJS (`tsx` / `esbuild` & Prisma Schema Safety)
1. **Wajib `@Inject(...)` pada Constructor NestJS:**
   * Karena server pengembangan berjalan menggunakan `tsx` (*esbuild*) yang tidak meng-emit `design:paramtypes`, seluruh dependency pada `constructor(...)` di Controller, Service, dan Guard **wajib** menggunakan dekorator `@Inject(ClassName)` secara eksplisit.
2. **Wajib `type` / `enum` Eksplisit pada `@ApiProperty` Swagger:**
   * Setiap dekorator `@ApiProperty({ type: String, ... })` dan `@ApiPropertyOptional({ type: Number, ... })` di dalam file `*.dto.ts` **wajib** mencantumkan `type: String | Number | Boolean | [String]` atau `enum: ...`. Tanpa `type` eksplisit, `@nestjs/swagger` akan gagal melakukan bootstrap dengan error *circular dependency*.
3. **Kesesuaian Mutlak dengan `prisma/schema.prisma`:**
   * Sebelum menulis query Prisma (`select` / `include` / `where`), selalu pastikan nama kolom dan relasi sesuai dengan [`prisma/schema.prisma`](file:///d:/Project/RjPOS/prisma/schema.prisma):
     * Gunakan `User.displayName` (bukan `fullName`).
     * Gunakan `Product.bomParent` (bukan `boms`), `Product.type` (bukan `itemType`), dan `Product.isArchived: false` (bukan `isActive: true`).
     * Gunakan `SalesOrder.totalAmount` (bukan `grandTotal`).
   * Hindari penggunaan `const where: any` secara sembarangan jika tidak diperlukan, atau pastikan seluruh blok `include`/`select` telah diverifikasi terhadap tipe model Prisma.

