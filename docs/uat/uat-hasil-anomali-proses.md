# 📋 Hasil UAT — Log Anomali Proses RjPOS

| Item | Keterangan |
|---|---|
| Tanggal | 11 Desember 2026 |
| Basis kode | branch `main`, commit `520c9cb` |
| Metode | **Audit kode** (statis), belum eksekusi di aplikasi |
| Dokumen skenario | [`uat-scenarios-full.md`](uat-scenarios-full.md) — bagian 9 berisi matriks & skenario terkait |
| Jumlah anomali | 15 (🔴 High 6 · 🟠 Medium 8 · 🟢 Low 1) |

> **Definisi anomali proses:** pengaturan di master data (LOT, expiry, UoM, varian, flag, pajak, kebijakan stok) **tidak diikuti** oleh satu atau lebih proses transaksi, atau proses yang sama berperilaku berbeda tergantung jalurnya.
>
> **Status:** 🔍 Terkonfirmasi kode (baris kode sudah dibaca) · ❓ Perlu verifikasi eksekusi. Setelah skenario dijalankan, isi kolom **Hasil Eksekusi** (✅ sesuai / ❌ terbukti / ⏭️).

---

## 1. Ringkasan

| ID | Prioritas | Area | Anomali Singkat | Status Audit | Hasil Eksekusi |
|---|:-:|---|---|:-:|:-:|
| ANM-01 | 🔴 | UoM × Restoran | KDS mulai masak tidak mengonversi UoM bahan BoM | 🔍 | ✅ (staging) |
| ANM-02 | 🔴 | LOT × Restoran | KDS: alokasi lot gagal ditelan → movement tanpa lot | 🔍 | ✅ (staging) |
| ANM-03 | 🔴 | LOT/Varian/Stok × BoM | Potong bahan saat bayar & kirim dapur mengabaikan lot, FEFO, varian, stok minus | 🔍 | ✅ (staging) |
| ANM-04 | 🔴 | UoM × GRN | GRN memakai rasio 1 bila konversi tidak ada | 🔍 | ✅ (staging) |
| ANM-05 | 🟠 | UoM × Semua | Tanpa snapshot rasio di baris transaksi; konversi bertingkat tidak didukung | 🔍 / ❓ | ✅ (staging) |
| ANM-06 | 🔴 | LOT/Stok × Penjualan TOP | Lot & UoM dipilih di SO TOP, tetapi stok tidak pernah dipotong | 🔍 | ✅ (staging) |
| ANM-07 | 🟠 | Flag jual/beli | `canBeSold` / `canBePurchased` hanya difilter di UI | 🔍 | ✅ (staging) |
| ANM-08 | 🔴 | Pajak | Pajak jual/beli di master produk tidak dipakai transaksi | 🔍 | ✅ (staging) |
| ANM-09 | 🟠 | Varian × BoM | UI BoM tanpa pilihan varian bahan | 🔍 | ✅ (staging) |
| ANM-10 | 🟠 | LOT × Manufaktur & Waste | Baris bahan MO & food waste tanpa kolom lot (traceability/recall) | 🔍 | ✅ (staging) |
| ANM-11 | 🟠 | Varian × Bill/Retur beli | Bill tanpa kolom varian; UI retur beli tanpa varian | 🔍 | ✅ (staging) |
| ANM-12 | 🟠 | LOT × Transfer | Transfer multi-lot hanya menyimpan lot utama | 🔍 (audit modul) | ✅ (staging) |
| ANM-13 | 🟠 | Expiry × GRN/Opname | `shelfLifeDays` tidak dipakai di GRN; expiry tidak wajib di API; lot opname tanpa expiry | 🔍 | ✅ (staging) |
| ANM-14 | 🟠 | Expiry × Semua | Lot kedaluwarsa tetap dialokasikan (FEFO) & boleh keluar | 🔍 (audit modul) | ✅ (staging) |
| ANM-15 | 🟢 | LOT × Produk non-lot | Nomor lot diisi untuk produk non-lot → lot tetap dibuat | 🔍 (audit modul) | ✅ (staging) |

### 1.1 Status Perbaikan (11 Desember 2026, branch `fix/uat-anomali-proses`, perlu uji ulang)

Semua 15 anomali sudah diperbaiki di kode. Statusnya masih menunggu uji eksekusi.

| ID | Status | Perubahan |
|---|:-:|---|
| ANM-01 | ✅ Diperbaiki | KDS memakai `InventoryService.consumeStock`, yang mengonversi UoM bahan dan UoM menu dari master |
| ANM-02 | ✅ Diperbaiki | Error alokasi tidak lagi ditelan. Ditemukan juga bug: `tx` terkirim sebagai `variantId` ke `allocateStock`, sehingga alokasi selalu gagal |
| ANM-03 | ✅ Diperbaiki | Bayar (`sales.service.ts`), kirim dapur & item tanpa stasiun (`pos-cart.service.ts`) memakai `consumeStock`: alokasi lot FEFO/FIFO, filter varian, kebijakan stok minus, lalu `recordMovement` |
| ANM-04 | ✅ Diperbaiki | GRN menolak UoM tanpa konversi. Validasi semua baris dilakukan sebelum mutasi, sehingga GRN tidak tercatat sebagian |
| ANM-05 | ✅ Diperbaiki (perlu migrasi DB) | `resolveUomRatio` mendukung rantai konversi (BOX→PACK→PCS). Kolom baru `uomRatio` (snapshot) di PurchaseOrderLine, SalesOrderLine, SalesInvoiceLine, StockTransferLine, diisi saat PO dibuat, checkout/kirim dapur, faktur langsung, SO TOP, dan dispatch transfer. Void/retur POS, batal faktur, detail PO, update PO dari GRN, retur beli, serta receive transfer memakai snapshot (`lineUomRatio`). Baris lama tanpa snapshot memakai master. Baris GRN sudah tersimpan dalam satuan dasar sehingga tidak perlu snapshot |
| ANM-06 | ✅ Diperbaiki | Keputusan: stok dipotong **saat SO dikonfirmasi**. SO TOP langsung berstatus COMPLETED saat dibuat, jadi `createSalesOrder` memotong stok lewat `consumeStock` (lot pilihan atau FEFO/FIFO, konversi UoM, stok minus) lalu menyimpan `lotId` & `unitCost` di baris. Batal faktur dari SO TOP tidak lagi me-restock; stok kembali lewat void/retur SO. Ini juga menutup celah lama: void SO TOP dulu menambah stok yang tidak pernah dipotong |
| ANM-07 | ✅ Diperbaiki | `canBeSold` dicek di `addItemToCart` (kecuali add-on), faktur langsung, dan SO. `canBePurchased` dicek di PO |
| ANM-08 | ✅ Diperbaiki | Keputusan: Sales Channel hanya untuk **markup**. `pricing.service.ts` tidak lagi memakai `SalesChannel.taxId`. Prioritas pajak: taxId eksplisit > pajak jual gudang > outlet > master produk > default organisasi. Beberapa pajak dijumlahkan. Form SO (web) mengambil tarif dari pajak produk |
| ANM-09 | ✅ Diperbaiki | Form BoM menampilkan pilihan varian untuk bahan bervarian. Backend menolak resep yang memakai bahan bervarian tanpa varian, atau dengan varian milik produk lain |
| ANM-10 | ✅ Diperbaiki (perlu migrasi DB) | Kolom baru `lotId` di ManufacturingOrderLine (lot bahan utama; rincian multi-lot ada di StockMovement MO) dan FoodWasteLog (lot baris pesanan / mutasi KITCHEN_CONSUME). Konversi UoM MO memakai `resolveUomRatio` |
| ANM-11 | ✅ Diperbaiki (perlu migrasi DB) | Kolom baru `variantId` di PurchaseInvoiceLine. Batas faktur dihitung per produk + varian. UI bill memakai baris PO (bukan produk) dan menampilkan varian. Retur beli menghitung qty yang sudah diretur & stok fisik per varian + lot, dan UI menampilkan varian |
| ANM-12 | ✅ Diperbaiki | Dispatch transfer dan validasi retur cabang: bila alokasi lebih dari satu lot, baris transfer (dan pasangannya di dokumen IN) dipecah per lot dalam satuan dasar. Penerimaan masuk ke lot asal masing-masing. Tanpa perubahan skema |
| ANM-13 | ✅ Diperbaiki | GRN mengisi expiry otomatis dari `shelfLifeDays`; bila masa simpan kosong, API menolak GRN tanpa expiry. Lot otomatis opname/penyesuaian (4 titik) memakai `resolveAutoLotExpiry`: tanggal input > hari ini + masa simpan > ditolak untuk produk ber-expiry. Produk tanpa expiry tidak lagi diberi tanggal fiktif "+1 tahun" |
| ANM-14 | ✅ Diperbaiki | `allocateStock` melewati lot kedaluwarsa. Pesan error menyebut jumlah lot kedaluwarsa |
| ANM-15 | ✅ Diperbaiki | GRN & `recordMovement` tidak membuat lot baru untuk produk non-lot. `lotId` lama tetap dihormati demi data warisan |

**⚠️ Wajib sebelum uji ulang: migrasi database.** `prisma/schema.prisma` menambah 7 kolom nullable: `manufacturing_order_lines.lotId`, `food_waste_logs.lotId`, `purchase_invoice_lines.variantId`, serta `uomRatio` di `purchase_order_lines`, `sales_order_lines`, `sales_invoice_lines`, `stock_transfer_lines`. Semua kolom nullable, jadi data lama aman. Proyek memakai `prisma db push` (lihat `DOCKER_GUIDE.md`), contoh untuk stack dev:

```bash
docker compose -f docker-compose.dev.yml exec rjpos-dev-api npx prisma db push --schema=/app/prisma/schema.prisma
docker compose -f docker-compose.dev.yml restart rjpos-dev-api
```

**Perubahan perilaku yang perlu diperhatikan saat uji ulang (restoran):**
1. Bahan bertipe **CONSUMABLE** tidak lagi dipotong stoknya. Hanya STORABLE, konsisten dengan `recordMovement`.
2. Bahan yang punya varian tetapi BoM-nya tanpa varian akan **ditolak** saat bayar atau kirim dapur. Berhubungan dengan ANM-09.
3. Bahan lot-tracked yang belum punya lot sama sekali akan ditolak. Bila stok minus diizinkan, sisa minus diikat ke lot terakhir.
4. Outlet dengan kebijakan stok minus **BLOCK** sekarang menolak bayar atau kirim dapur bila bahan kurang. Sebelumnya saldo dibuat minus.
5. Biaya bahan memakai `avgCost` saldo lot yang teralokasi. Sebelumnya jalur kirim dapur memakai `basePurchasePrice`.
6. **SO TOP** sekarang ditolak bila stok kurang (kebijakan BLOCK), lot yang dipilih kedaluwarsa, atau lot bukan milik produk.
7. **Pajak POS** untuk channel yang dulu punya `taxId` sekarang mengikuti pajak produk atau default organisasi. Produk tanpa pajak (`[]`) tetap memakai pajak default. Untuk produk bebas pajak, buat pajak 0% dan pasang di produk.
8. **Resep BoM** yang memakai bahan bervarian tanpa varian akan ditolak saat disimpan. Buka dan simpan ulang resep tersebut dengan memilih varian.
9. **Transfer** dengan lot otomatis lintas beberapa lot akan menampilkan beberapa baris (satu per lot) dalam satuan dasar setelah dispatch.
10. **Stock opname** produk ber-expiry yang belum pernah punya lot dan tidak punya masa simpan akan ditolak. Isi tanggal kedaluwarsa atau atur masa simpan di master produk.
11. **Ubah rasio konversi di master** tidak lagi mengubah qty transaksi yang sudah tercatat setelah perbaikan ini. Transaksi lama (sebelum migrasi) tetap memakai rasio master.

**Kepatuhan aturan (AGENTS.md & `.agents/rules/*`), dicek 11 Desember 2026:**

| Aturan | Hasil |
|---|---|
| Jalur restoran hanya aktif di outlet RESTAURANT | ✅ Potong resep saat bayar ada di blok `isRestaurantOutlet`. Food waste hanya di cabang restoran (void/retur). KDS hanya untuk tiket dapur. **Ditambahkan:** `sendCartToKitchen` kini menolak outlet non-restoran (sebelumnya tanpa guard; checkout retail tidak memanggilnya) |
| Shared core tidak berbau restoran | ✅ `consumeStock` (InventoryService) wajib menerima `movementType` eksplisit: `KITCHEN_CONSUME` dari jalur restoran, `OUT` dari SO TOP |
| Nol regresi retail | ⚠️ Perubahan di jalur bersama yang **wajib diuji regresi retail**: lot kedaluwarsa tidak dialokasikan; `canBeSold` di keranjang; pajak dari produk (bukan channel); snapshot `uomRatio` saat checkout & void/retur memakai snapshot; checkout memakai rasio master tanpa fallback diam-diam ke 1 |
| Kolom baru pada model inti wajib nullable | ✅ Semua kolom baru nullable (`uomRatio`, `lotId`, `variantId`) |
| Ledger stok immutable | ✅ Tidak ada update/hapus StockMovement; semua mutasi baru lewat `recordMovement` |
| Lot FEFO/FIFO wajib untuk produk lot | ✅ Semua jalur potong stok memakai `allocateStock` atau lot pilihan yang divalidasi |
| UI: i18n, token tema, tanpa `window.confirm` | ✅ Label baru memakai `locale`; warna memakai token (`--text-muted`, menggantikan `--text-secondary` yang tidak terdefinisi); tidak ada warna hardcode |
| Backend: `@ApiPropertyOptional` bertipe, nama field sesuai schema | ✅ DTO `variantId` bertipe `String`; `tsc` API bersih |

**Berkas yang diubah:**
- `apps/api/src/inventory/inventory.service.ts`: `allocateStock` (param `tx`, lewati lot expired), `resolveUomRatio`, `consumeStock`, dan `recordMovement`.
- `apps/api/src/restaurant/restaurant.service.ts`: `deductKitBomForOrderLineTx`.
- `apps/api/src/pos/sales.service.ts`: potong BoM saat bayar, serta `canBeSold` di faktur langsung dan SO.
- `apps/api/src/pos/pos-cart.service.ts`: potong saat kirim dapur dan item tanpa stasiun, serta `canBeSold` di keranjang.
- `apps/api/src/inventory/procurement.service.ts`: GRN, `canBePurchased` di PO, dan rasio di retur beli.
- `apps/api/src/pos/sales.service.ts`: potong stok di `createSalesOrder`, tanpa restock di `voidSalesInvoice` untuk faktur SO TOP.
- `apps/api/src/catalog/pricing.service.ts`: resolusi pajak tanpa channel.
- `apps/web/app/sales/orders/page.tsx`: tarif pajak baris dari pajak produk.
- `prisma/schema.prisma` dan `apps/api/src/generated/prisma-rbac/*`: kolom `lotId` (MO line, food waste) dan `variantId` (bill line).
- `apps/api/src/bom/bom.service.ts`: validasi varian bahan, konversi UoM MO, `lotId` baris MO.
- `apps/api/src/inventory/logistics.service.ts`: `bindTransferLineLots` (pecah baris transfer per lot).
- `apps/api/src/inventory/procurement.service.ts` & `inventory.dto.ts`: varian di bill & retur beli.
- `apps/web/app/inventory/bom/page.tsx`, `procurement/bills/page.tsx`, `procurement/returns/page.tsx`: pilihan/tampilan varian.
- ANM-05/13 (lanjutan): `inventory.service.ts` (`lineUomRatio`, opsi `uomRatio` di `recordMovement`, `resolveAutoLotExpiry`), `procurement.service.ts` (snapshot PO), `sales.service.ts` & `pos-cart.service.ts` (snapshot baris penjualan, void/retur/batal faktur), `logistics.service.ts` (snapshot dispatch & receive transfer), `restaurant.service.ts` (split bill menyalin snapshot).

---

## 2. Rincian Anomali

### ANM-01 — KDS mulai masak tidak mengonversi UoM bahan BoM 🔴
- **Proses:** Restoran → stasiun KITCHEN (trigger `ON_START_COOKING`) → item KDS diubah ke COOKING.
- **Seharusnya:** Qty bahan BoM dikonversi ke UoM dasar bahan memakai konversi master, sama seperti saat bayar.
- **Aktual (kode):**
  - `rawQtyNeeded = (bomItem.quantity / yield) × orderQty`, tanpa rasio UoM (`restaurant.service.ts:2327`).
  - Jalur ON_PAYMENT sudah memakai rasio (`sales.service.ts:652`: `bomItem.quantity * bomItemRatio`).
- **Dampak:** Menu yang sama memotong jumlah bahan berbeda tergantung trigger stasiun. Contoh: 0,2 KG terpotong 0,2 GRAM. HPP dan stok bahan salah.
- **Skenario:** MDX-UOM-04, MDX-UOM-05.

### ANM-02 — KDS: alokasi lot gagal ditelan, movement tanpa lot 🔴
- **Proses:** Sama dengan ANM-01, untuk bahan lot-tracked.
- **Seharusnya:** Bila FEFO gagal (stok lot tidak cukup), proses berhenti atau minta keputusan, sesuai invarian LOT (AGENTS.md §2.3).
- **Aktual (kode):**
  - Error `allocateStock` ditangkap `catch { allocations = [] }`, lalu diganti `[{ lotId: null, qtyAllocated: rawQtyNeeded }]` (`restaurant.service.ts:2335-2355`).
  - Biaya default memakai `basePurchasePrice`.
- **Dampak:** Produk lot-tracked punya movement & saldo tanpa lot; kartu stok per lot tidak rekonsiliasi.
- **Skenario:** MDX-LOT-04, MDX-LOT-05.

### ANM-03 — Potong bahan BoM saat bayar & kirim dapur mengabaikan lot, FEFO, varian, stok minus 🔴
- **Proses:** POS checkout restoran (ON_PAYMENT) dan kirim ke dapur (ON_SEND_ORDER / item unrouted).
- **Seharusnya:** Memakai `allocateStock` (FEFO/FIFO, lewati lot kedaluwarsa), filter varian bahan, patuh kebijakan stok minus, dan lewat `recordMovement`.
- **Aktual (kode):**
  - `stockBalance.findFirst` hanya filter org, gudang, produk dengan `orderBy qtyOnHand desc`. **Tanpa filter `variantId` dan lot** (`sales.service.ts:654-661`; pola sama di `pos-cart.service.ts:~3414, ~3466`).
  - Saldo yang terpilih bisa milik varian/lot lain, sedangkan StockMovement dicatat dengan `bomItem.variantId` → **ledger dan saldo tidak cocok** (`sales.service.ts:690-700`).
  - Bila saldo tidak ada, saldo negatif dibuat tanpa cek kebijakan stok minus (`sales.service.ts:674-686`).
  - Tulis langsung ke `stockBalance` / `stockMovement`, tidak lewat `recordMovement`.
- **Dampak:** Lot kedaluwarsa atau lot salah terpakai; saldo varian salah; stok minus di outlet ber-kebijakan BLOCK.
- **Skenario:** MDX-LOT-02, MDX-LOT-03, MDX-VAR-02, MDX-NEG-01.

### ANM-04 — GRN memakai rasio 1 bila konversi UoM tidak ada 🔴
- **Proses:** Penerimaan barang (GRN) dengan UoM selain UoM dasar.
- **Seharusnya:** Ditolak "Satuan tidak valid", seperti di POS (`pos-cart.service.ts:330-337`) dan mutasi manual (`inventory.service.ts:275-290`).
- **Aktual (kode):** `const ratio = Number(conv?.conversionRatio) || 1` (`procurement.service.ts:605`, juga `:659` dan `:665` untuk qty PO).
- **Dampak:** Terima 2 BOX tercatat 2 PCS, harga per unit 12× lebih mahal, avgCost rusak. Perilaku tidak seragam antar-proses.
- **Skenario:** MDX-UOM-02, MDX-UOM-03.

### ANM-05 — Tanpa snapshot rasio konversi; konversi bertingkat tidak didukung 🟠
- **Proses:** Semua baris transaksi ber-UoM (PO, GRN, transfer, requisition, SO, faktur, retur).
- **Seharusnya:**
  - Rasio saat transaksi disimpan di baris, sehingga perubahan master tidak mengubah histori.
  - Konversi dicari ke UoM dasar (`toUomId = baseUomId`), atau mendukung rantai konversi.
- **Aktual (kode):**
  - Model baris hanya menyimpan `uomId`, tanpa kolom rasio (`prisma/schema.prisma`: PurchaseOrderLine, PurchaseReceiptLine, StockTransferLine, SalesOrderLine, dll.).
  - Detail PO menormalkan qty diterima memakai konversi terkini.
  - Semua lookup memakai `findFirst({ fromUomId })` tanpa syarat `toUomId` (contoh `procurement.service.ts:602`, `bom.service.ts:59`).
- **Dampak:** Ubah rasio master → qty historis PO/retur berubah. Produk dengan BOX→PACK dan PACK→PCS bisa memakai rasio yang salah (❓ perlu verifikasi eksekusi).
- **Skenario:** MDX-UOM-06, MDX-UOM-07.

### ANM-06 — Lot & UoM di SO TOP tidak pernah memotong stok 🔴
- **Proses:** `/sales/orders` → buat SO TOP (pilih produk, varian, lot, UoM) → faktur dari SO.
- **Seharusnya:** Stok dan lot terpilih dipotong saat SO dikirim atau difakturkan.
- **Aktual (kode):**
  - UI mengirim lot & UoM (`sales/orders/page.tsx`).
  - `createSalesOrder` dan `createInvoiceFromOrders` tidak membuat StockMovement (`sales.service.ts:3019-3435`).
- **Dampak:** Penjualan TOP tidak mengurangi stok; input lot di UI tidak berefek.
- **Skenario:** MDX-LOT-06, POS-INV-01.

### ANM-07 — `canBeSold` / `canBePurchased` hanya difilter di UI 🟠
- **Seharusnya:** Backend menolak produk non-jual di POS/faktur/SO dan non-beli di PO/GRN.
- **Aktual (kode):**
  - Tidak ada pengecekan flag di service transaksi mana pun. Grep `canBeSold|canBePurchased` di luar `catalog.service.ts` = 0 hasil.
  - UI hanya memfilter daftar produk (`pos/page.tsx:538, 1326`; `procurement/orders/page.tsx:176`; `sales/orders/page.tsx:334`).
  - `addItemToCart` dengan barcode/SKU tidak mengecek flag.
- **Dampak:** Bahan baku / produk internal bisa terjual lewat scan atau API; barang non-beli bisa dibuat PO-nya.
- **Skenario:** MDX-FLG-01, MDX-FLG-02.

### ANM-08 — Pajak di master produk tidak dipakai transaksi 🔴
- **Seharusnya:** `salesTaxIds` / `purchaseTaxIds` produk dipakai (atau ada aturan prioritas yang jelas dengan pajak channel).
- **Aktual (kode):**
  - Grep `salesTaxIds|purchaseTaxIds` di service selain catalog = 0 hasil.
  - POS & faktur memakai pajak channel / default organisasi (`pricing.service.ts`).
  - Pajak beli produk hanya jadi default di form PO (UI).
- **Dampak:** Produk bebas pajak atau ber-pajak khusus dikenai tarif yang salah → laporan pajak keliru.
- **Skenario:** MDX-TAX-01..03.

### ANM-09 — UI BoM tanpa pilihan varian bahan 🟠
- **Aktual:**
  - `BillOfMaterialItem.variantId` ada di schema dan dipakai saat potong bahan.
  - Halaman `/inventory/bom` tidak punya input varian (grep `variantId` = 0).
- **Dampak:** Bahan bervarian selalu dipotong dari level induk / varian acak (lihat ANM-03).
- **Skenario:** MDX-VAR-01.

### ANM-10 — Baris bahan MO & food waste tanpa lot (traceability) 🟠
- **Aktual:**
  - `ManufacturingOrderLine` tidak punya `lotId`; lot bahan hanya ada di StockMovement.
  - `FoodWasteLog` tidak punya `lotId`.
  - Halaman `/inventory/manufacturing` tidak menampilkan UoM/varian.
- **Dampak:** Penelusuran recall "output lot X memakai bahan lot apa" harus lewat ledger; waste tidak bisa dikaitkan ke lot.
- **Skenario:** MDX-LOT-09, MDX-LOT-10, MDX-VAR-04.

### ANM-11 — Bill pemasok & retur beli tanpa varian 🟠
- **Aktual:**
  - `PurchaseInvoiceLine` tidak punya `variantId`.
  - Halaman `/procurement/bills` dan `/procurement/returns` tidak punya input varian.
- **Dampak:** Batas qty bill per varian tidak bisa ditegakkan; harga per varian tidak tercatat.
- **Skenario:** MDX-VAR-03.

### ANM-12 — Transfer multi-lot hanya menyimpan lot utama 🟠
- **Aktual:** Alokasi dispatch dari beberapa lot hanya menyalin lot utama ke baris (`logistics.service.ts:1094-1115`). Saat receive, seluruh qty masuk ke satu lot.
- **Skenario:** MDX-LOT-08.

### ANM-13 — Expiry: `shelfLifeDays` tidak dipakai di GRN; lot opname tanpa expiry 🟠
- **Aktual:**
  - `shelfLifeDays` hanya dipakai di MO (`bom.service.ts:617, 899-907`).
  - Expiry produk `isExpiryTracked` wajib di UI GRN, tetapi tidak di API.
  - Lot otomatis opname `LOT-<sku>-01` dibuat tanpa expiry (`inventory.service.ts:2771`).
- **Skenario:** MDX-EXP-01, MDX-EXP-02, MDX-EXP-04.

### ANM-14 — Lot kedaluwarsa tetap dialokasikan & boleh keluar 🟠
- **Aktual:**
  - FEFO hanya mengurutkan berdasarkan `expiryDate`, tidak melewati lot expired (`inventory.service.ts:684-713`).
  - Mutasi keluar dari lot expired diizinkan (`inventory.service.ts:251-252`).
  - Berlaku untuk POS, transfer, MO, KDS, dan faktur langsung.
- **Skenario:** MDX-EXP-03, POS-CRT-13, INV-STK-10.

### ANM-15 — Lot dibuat untuk produk non-lot 🟢
- **Aktual:**
  - GRN & mutasi membuat lot bila `lotNumber` diisi walau produk tidak lot-tracked (`procurement.service.ts:567`, `inventory.service.ts:153`).
  - Faktur langsung lalu memperlakukan produk sebagai lot-managed bila ada saldo ber-lot (`sales.service.ts:2687`).
- **Skenario:** MDX-LOT-07.

---

## 3. Proses yang Sudah Konsisten (tidak ada anomali ditemukan)
- Void & retur POS mengembalikan stok ke **lot asal** dan memakai konversi master (`sales.service.ts:1493, 1733`).
- Retur pembelian memakai lot dari GRN (`procurement.service.ts:~1065`) dan konversi master (`:1119`).
- Faktur langsung back-office: lot, FEFO, konversi, dan kebijakan stok minus ditegakkan (`sales.service.ts:2649-2850`).
- Transfer receive mengonversi UoM lewat `recordMovement`.
- MO mengonversi UoM bahan & output, dan membuat lot output dengan expiry dari `shelfLifeDays` (`bom.service.ts:145-260`).
- Definisi BoM memvalidasi bahwa UoM bahan/output punya konversi di master (`bom.service.ts:321-336, 449-464`).

---

## 4. Rekomendasi Perbaikan
1. **Satukan jalur potong stok** BoM/KDS/kirim dapur ke `inventoryService.allocateStock` + `recordMovement` dengan filter varian, kebijakan stok minus, dan biaya avgCost (menutup ANM-01, 02, 03).
2. **Buat helper tunggal `resolveUomRatio(productId, uomId)`** yang:
   - mencari konversi ke UoM dasar (atau menelusuri rantai);
   - menolak bila tidak ada konversi;
   - menyimpan rasio sebagai snapshot di baris transaksi.

   Ini menutup ANM-04 dan ANM-05.
3. Tegakkan `canBeSold` / `canBePurchased` dan pajak produk di backend (ANM-07, 08).
4. Lengkapi UI: varian di BoM, MO, bill, retur beli; UoM di opname; lot di food waste & baris MO (ANM-09, 10, 11).
5. Lewati lot kedaluwarsa di `allocateStock`; isi expiry otomatis dari `shelfLifeDays` di GRN; wajibkan expiry di API (ANM-13, 14).
6. Putuskan perilaku SO TOP: potong stok saat SO dikonfirmasi atau saat faktur (ANM-06).

---

## 5. Catatan Eksekusi UAT
> Lingkungan: stack **staging** Docker (kode = branch `fix/uat-anomali-proses`), dijalankan via API + verifikasi `stock_movements` di DB. Seluruh perubahan master data sementara sudah dikembalikan.

| Tanggal | Penguji | Skenario | Hasil | Bukti / Catatan |
|---|---|---|---|---|
| 12-12-2026 | Claude (API) | UAT-A1 · ANM-04 — GRN 2 BOX Serum (BOX→PCS ×10) | ✅ | GRN-202612-0002, lot UAT-SER-A exp 2027-12-31 → +20 PCS @10.000 |
| 12-12-2026 | Claude (API) | UAT-A2 · ANM-04 — GRN dengan UoM tanpa konversi | ✅ | Ditolak 400 seluruhnya; baris Kapas yang valid ikut tidak tercatat (atomik) |
| 12-12-2026 | Claude (API) | UAT-A3 · ANM-13 — Produk wajib expiry, tanpa tanggal & shelfLife 0 | ✅ | Ditolak 400 |
| 12-12-2026 | Claude (API) | UAT-A4 · ANM-15 — Produk non-lot dikirimi lotNumber | ✅ | GRN-202612-0003, Kapas +3, tidak ada lot baru |
| 12-12-2026 | Claude (API) | UAT-A5 · ANM-14 — Alokasi saat 1 lot kedaluwarsa | ✅ | Ditolak 400 "tersedia 27 (1 lot kedaluwarsa tidak dialokasikan)"; expiry dikembalikan |
| 12-12-2026 | Claude (API) | UAT-A6 · ANM-08 — Pajak produk vs channel | ✅ | Tanpa pajak produk → PPN 11% (default org); salesTaxIds=[PB1 10%] → 10% walau channel GOMART; markup 15% tetap |
| 12-12-2026 | Claude (API) | UAT-A7 · ANM-07 — `canBeSold=false` | ✅ | SO & invoice langsung ditolak; flag dikembalikan |
| 12-12-2026 | Claude (API) | UAT-A8 · ANM-06/05 — SO TOP 1 BOX Serum (lot) + 2 Kapas | ✅ | SO-20261212-0004: OUT SALES_ORDER −10 (lot UAT-SER-A) / −2, uomRatio=10 tersimpan; void → IN POS_VOID +10 / +2 |
| 12-12-2026 | Claude (API) | UAT-A9 · ANM-12 — Transfer 4 BOX Serum retail→DC (2 lot) | ✅ | TRF-OUT-202612-0003 dipecah per lot: −27 LOT-SRM-2026A, −13 UAT-SER-A; TRF-IN-202612-0004 +27/+13 lot & expiry sama |
| 12-12-2026 | Claude (API) | Regresi POS Retail — sesi, cart, checkout, tutup sesi, void | ✅ | ORD-20261212-0001: OUT POS_SALE −2, uomRatio 1, tableId/diningType/waiter null; void → +2 |
| 12-12-2026 | Claude (API) | Akun uji per role (head, pim.admin, kasir, kasir2, supervisor) | ✅ | Dibuat via `/access/users`; semua bisa login. Supervisor memakai PIN staging |
| 12-12-2026 | Claude (API) | UAT-B1 · ANM-04/05 — PO sirup varian dalam LITER sebelum konversi didaftarkan | ✅ | Ditolak 400 "belum memiliki konversi"; setelah konversi LITER→ML ×1000 ditambahkan, PO-202612-0002 diterima, uomRatio=1000 |
| 12-12-2026 | Claude (API) | UAT-B2 · ANM-11 — GRN + Bill per varian | ✅ | GRN-202612-0004 Vanilla/Caramel masing-masing +1000 ML; PINV-202612-0001 baris per varian *(setelah perbaikan ANM-17)* |
| 12-12-2026 | Claude (API) | UAT-B3 · ANM-11 — Retur beli varian Caramel 100 ML | ✅ | PRET-202612-0002 memotong Caramel −100 *(setelah perbaikan ANM-16; PRET-202612-0001 sebelum perbaikan salah memotong Vanilla)* |
| 12-12-2026 | Claude (API) | UAT-B4 · ANM-09 — BoM KIT dengan bahan varian | ✅ | BOM-UAT-KOPI: kopi 18 GRAM, susu 0,15 LITER, sirup Vanilla 20 ML |
| 12-12-2026 | Claude (API) | UAT-R1 · ANM-03 — Kirim dapur (station ON_START_COOKING) | ✅ | Tiket KT-20261212-0001 di BEVERAGE_BAR; belum ada potong stok |
| 12-12-2026 | Claude (API) | UAT-R2 · ANM-01/02/03 — KDS mulai masak 2 porsi | ✅ | KITCHEN_CONSUME: kopi −36 lot UAT-KOPI-A (FEFO), susu −300 ML (0,15 L×2 dikonversi), sirup Vanilla −40 |
| 12-12-2026 | Claude (API) | UAT-R3 · ANM-03 — Bayar order yang sudah dimasak | ✅ | ORD-20261212-0003; tidak ada potong ganda; menu KIT tidak memotong stok menu |
| 12-12-2026 | Claude (API) | UAT-R4 · ANM-03 — Bayar langsung tanpa kirim dapur (ON_PAYMENT) | ✅ | ORD-20261212-0004: kopi −18, susu −150, Vanilla −20 saat bayar; KDS mulai masak setelahnya tidak memotong lagi |
| 12-12-2026 | Claude (API) | UAT-R5 · ANM-10 — Void KDS saat COOKING → food waste | ✅ | Tanpa restock, tanpa potong ulang; nilai waste 7.600/porsi *(setelah perbaikan ANM-18; sebelumnya 4.603)* |
| 12-12-2026 | Claude (API) | UAT-C1 · ANM-10 — MO Rose Cream | ✅ | Baris MO menyimpan lot LOT-ALOE-C01 / LOT-ROSE-B01; produk jadi +1 lot LOT-MFG-… *(setelah perbaikan ANM-19)* |
| 12-12-2026 | Claude (API) | UAT-D1 · ANM-06 — SO TOP → invoice → void invoice → tagih ulang → void SO | ✅ | SO-20261212-0008 −3; void INV-0004/0005 tanpa restock; SO bisa ditagih ulang; void SO +3 |
| 12-12-2026 | Claude (API) | Regresi POS Retail oleh akun `kasir@rjpos.local` | ✅ | ORD-20261212-0005; tutup sesi kasir terakhir ditolak tanpa PIN supervisor (BR-009), berhasil dengan PIN |

### 5.1 Temuan Baru saat Eksekusi (12 Desember 2026)

| ID | Prioritas | Temuan | Status |
|---|:-:|---|---|
| ANM-16 | 🔴 | Retur beli: `PurchaseReturnLineDto` tidak punya `receiptLineId`/`variantId`, sehingga baris retur dicocokkan ke "produk sama pertama". Retur Caramel memotong stok Vanilla | ✅ Diperbaiki: DTO + pencocokan wajib id baris GRN atau produk+varian(+lot) (`inventory.dto.ts`, `procurement.service.ts`) |
| ANM-17 | 🔴 | Regresi dari perbaikan ANM-11: endpoint billable & returnable memilih `variant.name` (field tidak ada) → 500. Tidak tertangkap `tsc` karena client Prisma bertipe longgar | ✅ Diperbaiki: `variantName` |
| ANM-18 | 🟠 | Nilai FoodWasteLog menu KIT mengalikan qty bahan dalam UoM resep dengan harga per UoM dasar (0,15 LITER × harga/ML) | ✅ Diperbaiki: helper `InventoryService.kitBomUnitCost` dipakai di void KDS, void order & retur restoran |
| ANM-19 | 🔴 | MO dari BoM MANUFACTURE lama (tanpa baris output) menghabiskan bahan tanpa menghasilkan stok produk jadi | ✅ Diperbaiki: output default = produk BoM × yieldQuantity (sama dengan aturan `createBom`); tanpa produk → ditolak |
| ANM-20 | 🟢 | Void invoice dari SO TOP menampilkan "Stok telah dikembalikan" padahal stok (benar) tidak dikembalikan | ✅ Diperbaiki: pesan menyesuaikan |
| ANM-21 | 🟢 | Baris transfer hasil pecah lot tidak menyimpan `uomRatio` (hasil tetap benar karena UoM dasar) | ✅ Diperbaiki: `uomRatio: 1` |
| ANM-22 | 🟠 | Lot hasil MO untuk produk wajib expiry dengan `shelfLifeDays` 0 dibuat **tanpa tanggal expiry** (null = dianggap tidak pernah kedaluwarsa) | ✅ Diperbaiki (keputusan: shelfLifeDays wajib untuk produk wajib expiry): validasi create/update produk (API + form web), MO memakai `resolveAutoLotExpiry` dan ditolak **sebelum** bahan dipotong. Diuji staging: produk tanpa umur simpan → 400; MO Rose Cream → 400, 0 movement. Produk staging yang perlu diisi umur simpannya: SKU-SERUM-01, RAW-ROSE-ML, RAW-ALOE-GR, MENU-ROSE-50G |
| ANM-23 | 🟢 | Data seed staging: saldo lot LOT-ALOE-C01 / LOT-ROSE-B01 ber-`avgCost` 0 padahal movement masuk 200/500 → HPP MO = 0 | ✅ Dijalankan 12-12-2026: `POST /inventory/recalculate-all` (17 saldo direkonsiliasi dari ledger; qty tidak berubah, avgCost 200 / 500). Backup: `backups/staging-stock_balances-before-recalc-20261212.sql` |
| ANM-24 | 🔴 | **Filter outlet tercentang (multi-outlet) di Header tidak berfungsi konsisten.** Konsep yang benar: (1) **Outlet tercentang** (`selectedOutletIds`, boleh lebih dari satu) = filter **tampilan data**, data yang muncul adalah gabungan outlet yang dicentang; (2) **Outlet terpilih/aktif** (`activeOutlet`, hanya satu) = **tujuan transaksi baru**, karena transaksi selalu per outlet.<br><br>**Hasil investigasi (15-12-2026):**<br>• **Kontrak API sebenarnya sudah ada.** `lib/api.ts` mengirim header `X-Selected-Outlet-Ids` (outlet tercentang) + `X-Outlet-Id` (outlet aktif). `jwt-auth.guard.ts` memvalidasi terhadap akses user → `effectiveOutletIds`. `OutletAccessService` punya `resolveEffectiveOutletIds()` / `getReadOutletWhere()` untuk baca dan `resolveWriteOutlet()` untuk tulis. Masalahnya ada di pemakaian per endpoint & per halaman.<br>• **Uji API staging** (admin; per outlet RESTO / RETAIL / DC vs semua dicentang): `/pos/orders` 9·9·9 (semua 9), `/pos/invoices` 6·6·6, `/pos/payments` 8·8·8, `/pos/sessions` 6·6·6, artinya **tidak terfilter outlet sama sekali**. Endpoint yang benar: `/procurement/purchase-orders` 1·0·1 = 2, `/procurement/purchase-receipts` 2·2·1 = 5, `/inventory/opnames`, `/finance/ar/debts`, `/inventory/movements`.<br>• **Akar masalah backend:** 6 endpoint list di `pos.controller.ts` (sessions, sessions/active, orders, invoices, returns, payments) memakai `isSuperAdmin && !outletId ? undefined : …`; `undefined` = semua outlet, sehingga header outlet tercentang diabaikan. **Celah keamanan:** `isSuperAdmin` di guard juga mencakup role `STORE_MANAGER` / `MANAGER`, jadi manajer toko bisa melihat order/faktur/pembayaran/sesi **outlet lain yang tidak menjadi aksesnya** (melanggar aturan isolasi multi-outlet AGENTS.md §2.2). `restaurant.controller.ts` hanya memakai `query.outletId \|\| activeOutletId` (tanpa multi-outlet).<br>• **Akar masalah frontend:** (a) `sales/returns` menambahkan `?outletId=<outlet aktif>` pada list retur, sehingga outlet tercentang tertimpa; (b) `finance/debts` memfilter ulang di browser hanya outlet aktif; (c) `sales/returns`, restaurant/reservations & waste-logs tidak memuat ulang data saat centang outlet berubah (tidak mendengarkan event `rjpos:outlet-changed`); (d) perapihan filter ganda 12-12-2026 membuat reservations & waste-logs mengikuti outlet aktif saja.<br>• **Tetap benar memakai outlet aktif** (konteks transaksi/operasional satu outlet): form konsolidasi faktur (`sales/invoices` order belum difakturkan), form terima pembayaran (`sales/payments` piutang pelanggan), form retur (`sales/returns` order COMPLETED), KDS, editor denah meja, konfigurasi stasiun dapur, harga outlet di varian, buka sesi kasir. | ✅ Diperbaiki 15-12-2026. **Backend:** (1) `pos.controller.ts`: 6 endpoint list (sessions, sessions/active, orders, invoices, returns, payments) memakai `outletAccess.resolveEffectiveOutletIds(req.user, outletId)`; (2) `outlet-access.guard.ts`: bypass `isSuperAdmin` dihapus dari `assertOutletAccess` / `resolveWriteOutlet` / `getReadOutletWhere` / `resolveEffectiveOutletIds` (SUPER_ADMIN/OWNER/ADMIN tetap semua outlet lewat `allowedOutletIds`; STORE_MANAGER/MANAGER kini dibatasi outlet aksesnya); (3) `restaurant.controller.ts` + `restaurant.service.ts`: list food waste & reservasi menerima `outletIds` dari outlet tercentang. **Frontend:** `sales/returns` (hapus `outletId` aktif dari list, muat ulang saat centang berubah), `restaurant/reservations` (list mengikuti outlet tercentang + nama outlet per baris bila >1 outlet dicentang; daftar meja untuk form tetap outlet aktif), `restaurant/waste-logs` (list mengikuti outlet tercentang). Koreksi analisis: `finance/debts` sudah benar (list mengikuti centang; filter outlet aktif hanya di modal pembayaran = transaksi). **Uji staging:** matriks admin RESTO·RETAIL·DC → gabungan: orders 3·6·0 = 9, invoices 2·4·0 = 6, payments 3·5·0 = 8, sessions 3·3·0 = 6, food waste 3·0·0 = 3. Isolasi: `head@` (RETAIL+RESTO) meminta 3 outlet → hanya RETAIL+RESTO; `kasir@` (RETAIL) → hanya RETAIL; `?outletId=<DC>` → 403 untuk keduanya. `tsc` API & web bersih |
| ANM-25 | 🔴 | **Validasi DTO (class-validator) tidak berjalan di API.** Ditemukan 15-12-2026 saat menguji konversi standar UoM: payload dengan faktor 0 / −5 tersimpan walau DTO memakai `@Min`, dan `POST /catalog/uoms` tanpa `code` menghasilkan **500 Prisma**, bukan 400. Dugaan kuat penyebabnya: API dijalankan dengan `tsx` (staging `npm run dev` = `tsx watch`, production `Dockerfile.api` baris 70 `npx tsx src/main.ts`). `tsx`/esbuild tidak memancarkan metadata dekorator (`emitDecoratorMetadata`), sehingga `ValidationPipe` global tidak mengetahui tipe DTO dan **melewatkan validasi untuk semua endpoint** (termasuk `whitelist`/`forbidNonWhitelisted`). Dampak: input tidak valid hanya tertahan oleh pengecekan manual di service atau constraint DB; field tak dikenal tidak ditolak. Contoh lain yang perlu dicek: `addUomConversion` (rasio ≤ 0 tidak ditolak di service). | ✅ Diperbaiki 15-12-2026. **Akar masalah terbukti:** di bawah `tsx`, `Reflect.getMetadata('design:paramtypes', …)` = `undefined`; hasil `tsc` memancarkan `__metadata`. **Runtime:** (1) `apps/api/scripts/dev.mjs` (baru, `npm run dev`): kompilasi `tsc` (incremental) → jalankan `dist/main.js` dengan `tsx watch`; `src/` dipantau dengan polling (bind mount Docker di Windows tidak meneruskan event file, dan `tsc --watch` native TS 7 tidak mendukung polling; `API_DEV_POLLING=0` untuk `tsc --watch` biasa). `npm run dev:source` = cara lama (tanpa validasi). (2) `Dockerfile.api`: tahap builder menjalankan `npm --workspace apps/api run build`; CMD = `npx tsx dist/main.js`; `start` = `tsx dist/main.js`. `tsx` tetap dipakai untuk menjalankan dist karena import tanpa ekstensi + `import.meta` di Prisma client. (3) `main.ts`: peringatan saat start bila metadata dekorator tidak tersedia. **Transisi aman:** `TransitionalValidationPipe` (`common/validation/`): pelanggaran aturan → 400; payload yang hanya berisi **field tak dikenal** dibuang dan dicatat (`[ANM-25] Field tidak dikenal dibuang …`), tidak diblokir, supaya bisa dirapikan bertahap dari log. **Perbaikan DTO dari uji regresi:** query `page`/`limit` tidak dikonversi dari string, sehingga 42 request GET di 15 halaman ditolak 400 → ditambah `@Type(() => Number)` (Product/Customer/Supplier/Audit/AR query); boolean query (`includeArchived`, `overdueOnly`, `allowTop`, `isVoucher`) memakai helper baru `@QueryBoolean()` (sekalian memperbaiki string `"false"` yang dulu dianggap truthy di `listProducts`); 20 `@IsEnum([...])` → `@IsIn([...])` (pesan error dulu kosong). **Bug lama yang terungkap:** Kas Masuk/Keluar dari layar POS mengirim `type: 'IN'/'OUT'`, padahal rekonsiliasi kas hanya menghitung `CASH_IN`/`CASH_OUT`, sehingga mutasi kas dari POS **tidak masuk ekspektasi kas tutup shift** → `pos/page.tsx` kini mengirim `CASH_IN`/`CASH_OUT` (halaman sesi sudah benar). Pemindaian 214 kelas DTO (1.271 properti): tidak ada properti tanpa dekorator validasi. **Uji staging:** `POST /catalog/uoms` tanpa `code` → 400 (dulu 500); faktor standar 0/−5/"abc" → 400; rasio konversi produk 0/−5 → 400; crawl 51 halaman → 0 error 4xx validasi (sisa 2× 404 `/company/roles` & `/finance/accounts` dari halaman pengaturan = endpoint tidak ada, di luar ANM-25); alur POS retail dengan payload persis frontend (buka sesi, tambah item, ubah qty, diskon manual, hold/restore, checkout, kas masuk, tutup sesi) semua 2xx; alur restoran (item, takeaway, kirim dapur, status KDS, checkout) 2xx; simpan form edit produk/pelanggan/pemasok/satuan/pengguna/promosi → 200; skrip UAT GRN (A1–A4) PASS. Field yang tercatat dibuang: `code` pada update pelanggan/pemasok (aman, kode hanya dipakai saat create). `tsc` API bersih |
| ANM-26 | 🟠 | **Field "Akun Buku Besar (CoA)" di Metode Pembayaran adalah placeholder tanpa backend.** Ditemukan 15-12-2026 saat crawl regresi ANM-25: halaman Pengaturan memanggil `GET /finance/accounts` → 404 (error ditelan `.catch`), sehingga dropdown CoA selalu kosong; field `accountId` tidak ada di schema Prisma maupun DTO API, jadi nilainya tidak pernah tersimpan, padahal teks bantuan menjanjikan "penerimaan akan dicatat ke akun CoA ini". Kolom "Akun Buku Besar (CoA)" di tabel selalu "Default Sistem". **Status CoA: belum pernah dibuat (bukan dihapus)**: sesuai `docs/decisions.md` BR-006 (CoA/GL/Jurnal = Post-MVP) dan `plan.md` M8.3-001 (arsitektur operasional tanpa tabel jurnal); sudah tercatat sebagai GAP-FIN-01 di `uat-scenarios-full.md`. | ✅ Diperbaiki 15-12-2026: `company/settings/page.tsx` menghapus pemanggilan `/finance/accounts`, state `coaAccounts`, field `accountId` di form & payload simpan, tipe `account`, serta kolom CoA di tabel Metode Pembayaran. Dimunculkan kembali saat modul akuntansi Post-MVP dibangun. **Uji staging:** halaman tanpa teks CoA, kolom tabel = Kode / Nama / Kategori Tender / Status / Aksi; edit metode CASH → `PUT` 200 tanpa field dibuang; `tsc` web bersih |
| ANM-27 | 🟠 | **Daftar peran di Pengaturan (Otorisasi & Tier Approval) tidak memuat peran custom.** Halaman memanggil `GET /company/roles` → 404 (endpoint sebenarnya `/access/roles`); error ditelan `.catch` sehingga daftar jatuh ke `DEFAULT_ROLES` bawaan. Akibatnya peran yang dibuat di menu Peran (mis. Pramusaji/Waiter, Supervisor Dapur/Head Chef, Accounting & Perpajakan) tidak bisa dipilih sebagai pemberi PIN persetujuan (void faktur pemasok, checkout TOP, dll.). | ✅ Diperbaiki 15-12-2026: `company/settings/page.tsx` memanggil `/access/roles` (array `{code, name}`, digabung dengan `DEFAULT_ROLES` seperti sebelumnya; pengguna tanpa izin `role.manage` tetap memakai daftar default). **Uji staging:** `GET /access/roles` 200 (13 peran); tab Otorisasi menampilkan Waiter, Head Chef, Accounting; tidak ada 404 lagi di halaman Pengaturan |
| ANM-28 | 🟢 | **Kode pelanggan/pemasok bisa diedit di form, tetapi perubahannya tidak pernah tersimpan.** Ditemukan 15-12-2026 dari log `[ANM-25] Field tidak dikenal dibuang pada body:UpdateCustomerDto / UpdateSupplierDto: property code`. Input kode di form edit tetap aktif dan payload update mengirim `code`, padahal `UpdateCustomerDto`/`UpdateSupplierDto` tidak menerima `code` (kode hanya ditentukan saat create). Akibatnya pengguna bisa mengganti kode, mendapat notifikasi "berhasil diperbarui", tetapi kode tidak berubah. | ✅ Diperbaiki 15-12-2026: `contacts/customers/page.tsx` & `contacts/suppliers/page.tsx`: input kode `disabled` saat edit dengan keterangan "Kode tidak dapat diubah setelah dibuat" (ID/EN), dan `code` hanya dikirim saat create. **Uji staging:** form edit → input kode terkunci + keterangan tampil; form tambah → input kode aktif; simpan edit pelanggan & pemasok → `PUT` 200 tanpa log field dibuang; `tsc` web bersih |
| ANM-29 | 🔴 | **Persetujuan supervisor bisa didapat tanpa PIN (GAP-SEC-01 terkonfirmasi).** `CompanyService.verifyRolePin`: bila request membawa `supervisorUserId` tanpa `supervisorPin`, cukup dicek user aktif ber-role terizinkan → `authorized: true`. Semua aksi yang memakai jalur ini terdampak: void & retur penjualan, buka/tutup sesi kasir, void faktur/pembayaran TOP, dll. Kasir cukup mengisi ID supervisor (terlihat di respons API daftar supervisor) untuk melewati otorisasi. **Uji AZ-02:** `kasir@` void ORD-20261215-0003 hanya dengan `supervisorUserId` supervisor → **201 berhasil di-void**. Kontrol: tanpa apa pun → 403 (AZ-01); `supervisorUserId` + PIN salah → 403 (AZ-03). | ✅ Diperbaiki 15-12-2026: `CompanyService.verifyRolePin` kini **selalu mewajibkan PIN** (min. 4 karakter); `supervisorUserId` hanya mempersempit kandidat (PIN harus cocok dengan user tersebut), tidak lagi cukup sendirian. Berlaku untuk semua pemanggil (void/retur penjualan, buka/tutup sesi, void faktur/pembayaran TOP & pemasok, retur beli, requisition, opname, nota kredit, limit kredit). **Uji staging:** AZ-02 void hanya dengan `supervisorUserId` → **403**; AZ-01 tanpa apa pun → 403; AZ-03 PIN salah → 403; supervisor + PIN benar → 201 |
| ANM-30 | 🔴 | **PIN supervisor tidak dibatasi per outlet.** Pencocokan PIN memeriksa semua user aktif di organisasi tanpa mengecek `user_outlet_access`, sehingga supervisor outlet A dapat menyetujui transaksi di outlet B (melanggar isolasi multi-outlet AGENTS.md §2.2). **Uji AZ-04:** user uji SUPERVISOR dengan akses **hanya RESTO** memberi PIN untuk void order **RETAIL** ORD-20261215-0004 → **201 berhasil**. Kontrol: PIN supervisor yang punya akses RETAIL → 201 (AZ-06); PIN user ACCOUNTING (role tidak terizinkan) → 403 (AZ-05). | ✅ Diperbaiki 15-12-2026: `verifyRolePin(org, pin, roles, supervisorUserId, scope)` menerima cakupan `{outletId(s), warehouseId(s)}` (gudang dipetakan ke outlet-nya) dan hanya menerima approver yang punya akses ke **semua** outlet transaksi (SUPER_ADMIN/OWNER/ADMIN otomatis semua outlet, role lain lewat `user_outlet_access`). Setiap pemanggil kini mengirim cakupan: outlet order/sesi/faktur/pembayaran/nota kredit, gudang asal/tujuan requisition & retur antar-cabang, gudang opname/mutasi/retur beli. `POST /auth/verify-supervisor-pin` ikut memeriksa akses outlet bila `outletId` dikirim. **Uji staging:** AZ-04 supervisor akses RESTO saja → void order RETAIL **403**; AZ-06 supervisor akses RETAIL → 201; AZ-05 PIN ACCOUNTING → 403 |
| ANM-31 | 🔴 | **Kebijakan approval & otorisasi POS: tanpa validasi, hanya di memori, dan simpan per outlet menimpa kebijakan POS organisasi (GAP-SEC-08 terkonfirmasi).** (1) `PUT /company/approval-settings` & `/company/pos-authorization` memakai `@Body() body: any`, jadi validasi DTO (ANM-25) tidak berlaku. **Uji AZ-07:** `poApproval: "abc"` → **200**, tersimpan sebagai `{"0":"a","1":"b","2":"c",...}` (dipulihkan setelah uji). (2) Disimpan di `static Map` (`approvalSettingsStore`, `posAuthPolicyStore`) dan dipulihkan dari `audit_logs`; tidak ada tabel di schema, sehingga hilang bila audit log dibersihkan dan tidak sinkron antar-instance API. (3) `updateApprovalSettings`: bila payload outlet mana pun membawa `posAuth`, nilainya ditulis ke `posAuthPolicyStore` **level organisasi**, jadi otorisasi POS tidak benar-benar per outlet dan menyimpan pengaturan satu outlet mengubah semua outlet. | ✅ Diperbaiki 15-12-2026. **Tabel baru `approval_policies`** (`ApprovalPolicy`: `organizationId`, `scopeKey` = `ALL` atau outletId, `outletId?`, `useCustom`, `policy` JSON, `updatedById`; unik per org+scope). Kebijakan dibaca dari DB (cache 10 dtk, diinvalidasi saat simpan), sehingga sinkron antar-instance; `static Map` dihapus. Saat tabel masih kosong, kebijakan lama dari `audit_logs` dimigrasikan otomatis sekali. **Validasi:** `UpdateApprovalSettingsDto` + DTO bersarang (`ApprovalRuleDto`, `PosAuthPolicyDto`, dll.; `mode` ∈ ROLE/PIN_ROLE/PIN/NONE, `thresholdAmount` ≥ 0, `allowedRoleCodes` array string). **Per outlet:** `posAuth` disimpan di baris outlet masing-masing; `GET /company/pos-authorization?outletId=` membaca kebijakan outlet; outlet tanpa kebijakan khusus mewarisi `ALL`. **Uji staging:** AZ-07 `poApproval: "abc"` → **400**; AZ-07b mode tidak dikenal → 400; AZ-11a–e simpan posAuth khusus RESTO → hanya RESTO berubah, kebijakan global & RETAIL tetap; RESTO dikembalikan ke `useCustom=false`. UI tab Otorisasi → "Simpan Pengaturan Otorisasi" `PUT` 200 + toast sukses |
| ANM-32 | 🟠 | **Kode peran di kebijakan approval tidak cocok dengan peran yang ada.** Kebijakan memakai `OWNER`, `SUPER_ADMIN`, `MANAGER`, `STORE_MANAGER`, `PURCHASING`, `WAREHOUSE_STAFF`, sedangkan peran di staging adalah `ADMIN`, `ADMIN_HEAD`, `ADMIN_OUTLET`, `SUPERVISOR`, `PROCUREMENT`, `WAREHOUSE`, `FINANCE`, `ACCOUNTING`, `CASHIER`, `KITCHEN_*`, `WAITER`. Akibatnya: approval PO (> Rp 5 jt) praktis hanya bisa oleh `ADMIN` (PROCUREMENT tidak dikenali); retur beli & pengiriman requisition tidak bisa oleh WAREHOUSE; ADMIN_HEAD/ADMIN_OUTLET tidak bisa menyetujui void. Selain itu `AuthService.verifySupervisorPin` (`POST /auth/verify-supervisor-pin`) memakai daftar peran tetap sendiri yang berbeda dari `verifyRolePin` dan tidak membaca kebijakan. (Sudah disinggung di `uat-scenarios-full.md` §baris 739.) | ✅ Diperbaiki 15-12-2026: kode peran kebijakan **divalidasi terhadap peran organisasi**: saat simpan, kode tidak dikenal → 400 ("Kode peran tidak dikenal: X…", uji AZ-10); saat baca, alias lama dipetakan (`PURCHASING`→`PROCUREMENT`, `WAREHOUSE_STAFF`→`WAREHOUSE`, `STORE_MANAGER`→`ADMIN_OUTLET`) dan kode yang tidak ada (`MANAGER`, `OWNER`/`SUPER_ADMIN` bila tidak terdaftar) dibuang. Default kebijakan memakai peran nyata (mis. approval PO = ADMIN, ADMIN_HEAD, PROCUREMENT; void = ADMIN, ADMIN_HEAD, ADMIN_OUTLET, SUPERVISOR). Respons `GET /company/approval-settings` membawa `availableRoles`, dan halaman Pengaturan hanya menampilkan peran yang benar-benar ada (tidak lagi menambah `DEFAULT_ROLES` fiktif). `AuthService.verifySupervisorPin` diselaraskan ke daftar peran yang sama. **Uji staging:** AZ-12b user PROCUREMENT menyetujui PO → 201; AZ-12c PROCUREMENT tanpa akses outlet PO → 403; AZ-12a kasir → 403 (tidak punya izin). Catatan: `MANAGER` di kebijakan lama hilang; centang ADMIN_HEAD di Pengaturan bila perlu |
| ANM-33 | 🟠 | **Pemisahan tugas (segregation of duties) pada PO tidak ditegakkan.** Pembuat PO dapat mengonfirmasi dan menyetujui PO-nya sendiri walau di atas threshold. **Uji AZ-09:** admin membuat PO-202612-0003 (Rp 6 jt > threshold Rp 5 jt), lalu approve sendiri → **201** (PO dibatalkan setelah uji). Catatan: celah lama GAP-INV-07 "GRN untuk PO belum disetujui" **sudah tertutup**: GRN untuk PO DRAFT ditolak 400 (AZ-08). | ✅ Diputuskan & diperbaiki 15-12-2026. **Keputusan pemilik produk:** approver boleh menyetujui dokumennya sendiri **asalkan memegang peran approver** yang dipilih di kebijakan (self-approval bukan pelanggaran; yang wajib adalah kecocokan peran + akses outlet). Implementasi: approval PO (mode ROLE) memakai `actorHasApproverRole` dengan cakupan outlet/gudang PO, pesan 403 "…role terpilih (X) yang memiliki akses ke outlet PO"; approve PO yang bukan status yang bisa disetujui kini **400** (dulu 500 `throw new Error`). **Uji staging:** AZ-09 admin (peran approver) approve PO sendiri → 201 (sesuai keputusan); AZ-13 approve PO CANCELLED → 400. Opname kini juga mengikuti kebijakan `stockAdjustment` outlet gudangnya |
| ANM-34 | 🟠 | **Sales order TOP (tempo) dari backoffice tidak menegakkan limit kredit & PIN.** Ditemukan 15-12-2026 saat memperbaiki ANM-29..33: `SalesService.createSalesOrder` (`POST /pos/orders/create`, halaman `sales/orders`) tidak memeriksa `allowTop` pelanggan, sisa limit kredit, maupun kebijakan `topTransaction` (PIN). `CustomerCreditService.assertCreditPurchaseAllowed` tidak pernah dipanggil; `ContactsService.checkCreditEligibility` punya loop PIN sendiri dengan daftar peran tetap (tidak membaca kebijakan, tanpa cakupan outlet). Akibatnya order tempo bisa dibuat melebihi limit atau untuk pelanggan yang tidak diizinkan TOP. Perbaikan butuh modal PIN di UI sales order. | ✅ Diperbaiki 15-12-2026. **Backend:** (1) `createSalesOrder` kini wajib pelanggan, lalu memanggil `CustomerCreditService.assertCreditPurchaseAllowed` sebelum transaksi: pelanggan tidak aktif / tanpa izin TOP → **400** (tidak bisa di-override PIN); butuh otorisasi → **403** dengan `error: "TOP_APPROVAL_REQUIRED"` (dipakai UI untuk membuka modal PIN). (2) Aturan otorisasi: **melebihi limit selalu butuh PIN approver**; dalam limit butuh PIN bila kebijakan `topTransaction` aktif, kecuali pembuat order sendiri memegang peran approver TOP dan punya akses outlet (selaras keputusan ANM-33; mode kebijakan `PIN` tetap selalu minta PIN). PIN diverifikasi lewat `verifyRolePin` dengan peran kebijakan & cakupan outlet (ANM-29/30). Persetujuan dicatat di audit `TOP_TRANSACTION_APPROVED` / `CREDIT_LIMIT_OVERRIDE` (approver, limit, piutang, kelebihan). (3) **Pemakaian limit kini termasuk SO TOP yang belum difakturkan** (dulu hanya `customer_debts`, yang baru terbentuk saat faktur, sehingga beberapa SO bisa bersama-sama melampaui limit); SO yang di-void tidak dihitung. (4) `ContactsService.checkCreditEligibility` (`POST /contacts/customers/:id/check-credit`, tidak dipakai web) dijadikan pratinjau saja: loop PIN berperan tetap dihapus (tidak bisa memanggil `CustomerCreditService` karena dependensi melingkar Company↔Contacts). (5) `POST /pos/orders/create` memakai `resolveWriteOutlet` (tanpa bypass `isSuperAdmin`, sama seperti ANM-24). **Frontend `sales/orders`:** bila 403 `TOP_APPROVAL_REQUIRED`, muncul modal "Otorisasi Transaksi TOP" / "Limit Kredit Terlampaui" berisi ringkasan limit (dari `/finance/credit-check`), input PIN, dan daftar peran yang berhak; PIN salah → pesan di modal tanpa menutup form. **Uji staging (API):** admin (approver) dalam limit tanpa PIN → 201; kasir tanpa PIN → 403; PIN salah → 403; PIN user SUPERVISOR (bukan peran TOP) → 403; kasir + PIN ADMIN → 201 + audit; admin melebihi limit tanpa PIN → 403; SO belum difakturkan ikut terhitung & kembali 0 setelah void; tanpa pelanggan → 400; pelanggan non-TOP (± PIN) → 400; `/contacts/.../check-credit` tidak memproses PIN; kasir ke outlet tanpa akses → 403. **Uji UI (kasir):** modal tampil dengan ringkasan limit & peran, PIN salah → pesan di modal, PIN benar → SO dibuat + toast sukses. Semua SO uji (SO-20261215-0021..0024) sudah di-void. `tsc` API & web bersih |
| ANM-35 | 🔴 | **Form "Buat Pesanan Penjualan" (Sales Order TOP & Penjualan Langsung) crash saat dibuka.** Ditemukan 15-12-2026 saat uji UI ANM-34: `QuantityWithUomInput` membaca `currentProduct.baseUom` padahal baris pertama belum memilih produk (`currentProduct = null`) → *Runtime TypeError: Cannot read properties of null (reading 'baseUom')*, sehingga halaman `sales/orders` menampilkan layar error dan SO TOP / penjualan direct tidak bisa dibuat dari backoffice. | ✅ Diperbaiki 15-12-2026: `components/common/QuantityWithUomInput.tsx` memakai optional chaining (`currentProduct?.baseUom`). **Uji staging:** form terbuka normal, pilih pelanggan & produk (harga terisi otomatis), terbitkan SO TOP berhasil (lihat ANM-34) |
| ANM-36 | 🔴 | **Isolasi multi-outlet/organisasi bocor pada dokumen penjualan backoffice & endpoint POS.** Ditemukan 15-12-2026 saat memperbaiki ANM-34. (1) **Bypass `isSuperAdmin` di 11 endpoint `pos.controller.ts`** (buka sesi ×2, list sesi/sesi aktif/order/faktur/retur/pembayaran, laporan rating, buat faktur backoffice, faktur dari SO): `isSuperAdmin` di guard juga mencakup role `STORE_MANAGER`/`MANAGER`, sehingga manajer toko bisa membuka sesi kasir dan membuat faktur di **outlet yang bukan aksesnya** (sisa pola yang sudah dibersihkan di ANM-24). (2) **Cadangan lintas outlet/organisasi** di `createSalesOrder`, `createBackOfficeInvoice`, dan pembayaran faktur (`paySalesInvoice`): bila gudang tidak cocok dicari `warehouse.findFirst({ id })` **tanpa organisasi**, lalu gudang outlet/organisasi mana pun, lalu `warehouse.findFirst()` **tanpa filter sama sekali**; register `register.findFirst()` tanpa filter; sesi `posSession.findFirst({ organizationId })` lalu `posSession.findFirst()`, sehingga SO/faktur/pembayaran bisa tercatat di **sesi kasir outlet lain atau organisasi lain** (termasuk shift yang sudah ditutup, merusak rekonsiliasi kas). Produk baris order dicari hanya berdasarkan ID (tanpa organisasi). (3) `ArApService.allocatePayment` jatuh ke **outlet pertama organisasi** bila outlet tidak diketahui, memakai shift kasir terakhir yang sudah ditutup, dan gudang organisasi mana pun. (4) `openSession` tidak memeriksa bahwa gudang milik outlet sesi (sesi RETAIL bisa memotong stok gudang RESTO). | ✅ Diperbaiki 15-12-2026. (1) `pos.controller.ts`: pengecekan akses outlet hanya `allowedOutletIds` (SUPER_ADMIN/OWNER/ADMIN tetap semua outlet dari guard); `orders/create` memakai `resolveWriteOutlet`. (2) Helper baru `pos/backoffice-context.util.ts` (`resolveBackofficeSalesContext`): outlet wajib milik organisasi; gudang wajib milik organisasi **dan** outlet transaksi (tidak cocok → 400, kecuali pembayaran faktur data lama yang memakai gudang outlet); dokumen backoffice **selalu** dicatat pada **sesi penampung backoffice per gudang** `SES-BO-<kode gudang>` (status CLOSED) di register `REG-BACKOFFICE` (status INACTIVE, tidak tampil di pilihan register POS), **tidak pernah** pada shift kasir (keputusan pemilik produk 15-12-2026: penerimaan uang di kantor tidak boleh mengubah ekspektasi kas laci kasir saat tutup shift). Dipakai di `createSalesOrder`, `createBackOfficeInvoice`, `paySalesInvoice`, dan `ArApService.allocatePayment` (outlet tak diketahui → 400). Produk baris order wajib milik organisasi. (3) `openSession`: gudang harus milik outlet sesi; register INACTIVE ditolak. Frontend tidak berubah (dropdown gudang sudah difilter per outlet). **Uji staging:** SO RETAIL dengan gudang RESTO → 400; gudang/produk tidak dikenal → 400; SO RETAIL tanpa sesi OPEN → `SES-BO-WH-990WH_RETAIL` (CLOSED, `REG-BACKOFFICE` INACTIVE) dan SO berikutnya memakai sesi yang sama; SO TOP & penjualan langsung tunai RESTO saat ada 3 shift kasir OPEN → order & pembayaran tetap di `SES-BO-WH-867WH_RESTO` (bukan shift kasir); bayar faktur & alokasi AR → sesi penampung outlet RETAIL; buka sesi di `REG-BACKOFFICE` → 400; sesi RETAIL dengan gudang RESTO → 400; role uji `STORE_MANAGER` (akses RESTO): GET orders/invoices RETAIL, buat faktur RETAIL, buka sesi RETAIL → 403, GET orders RESTO → 200 (role & user uji dihapus); regresi buka/tutup sesi kasir RETAIL normal → 201. Data uji (SO-20261215-0025..0029, INV-20261215-0018/0019, 3 pembayaran) sudah di-void (lihat dampak void di RESTO pada ANM-37/38). Catatan: data lama tidak ada sesi yang gudangnya beda outlet. `tsc` API bersih |
| ANM-37 | 🟠 | **Void SO TOP / penjualan langsung backoffice di outlet RESTAURANT tidak mengembalikan stok, tetapi dicatat sebagai food waste.** Ditemukan 15-12-2026 saat membersihkan data uji ANM-36. `SalesService.voidSale` menerapkan aturan M12-019 (restoran: void tidak restock, catat `food_waste_logs`) ke **semua** order outlet RESTAURANT, termasuk order backoffice (`orderType` `TOP_CREDIT` / `DIRECT_SALE`) yang berupa barang jadi dan tidak pernah masuk dapur. Akibat: stok hilang dari saldo dan biaya food waste membengkak. Untuk `DIRECT_SALE`, stok dimiliki faktur (dipulihkan lewat void faktur), tetapi void SO-nya tetap menambah food waste padahal SO itu tidak memotong stok. **Bukti staging:** void SO-20261215-0027 & 0028 (SO TOP, Signature Rose Glow Cream, gudang RESTO) → tidak ada mutasi IN, 2 log food waste (Rp 13.000 / unit); void SO-20261215-0029 (direct sale) → log food waste Rp 35.000 tanpa mutasi stok. | ✅ Diperbaiki 15-12-2026: `voidSale` & `processReturn` menerapkan aturan restoran (tanpa restock, catat food waste) **hanya untuk order POS restoran**; order backoffice (`TOP_CREDIT` / `DIRECT_SALE`) di outlet RESTAURANT kini di-restock seperti retail. SO `DIRECT_SALE` tidak membalik apa pun dari order (stok milik faktur), sehingga tidak ada lagi food waste palsu. **Uji staging:** void SO TOP RESTO (produk ber-lot) → IN ke lot asal, 0 food waste, saldo pulih; void SO direct sale → 0 food waste; retur sebagian SO TOP RESTO → IN ke lot asal, 0 food waste. **Koreksi data staging** (cadangan baris sebelum koreksi: `backups/staging-anm37-38-before-koreksi-20261215.sql`): `ADJUSTMENT_IN` 2 unit ke lot asal (referensi `KOREKSI-ANM-37` / SO-20261215-0027 & 0028, dengan PIN); 3 log food waste palsu dari pembersihan uji (SO-20261215-0027/0028/0029, total Rp 61.000) dihapus. Log void KDS uji 12-12 (perilaku benar) tetap. |
| ANM-38 | 🔴 | **Void faktur penjualan langsung tidak mengembalikan stok ke lot yang dipotong.** Ditemukan 15-12-2026 saat membersihkan data uji ANM-36. `createBackOfficeInvoice` memotong stok dengan alokasi lot FEFO, tetapi lot hasil alokasi tidak disimpan di baris faktur. `voidSalesInvoice` lalu membuat mutasi IN dengan `lotId` kosong dan hanya memperbarui saldo bila saldo tanpa lot sudah ada; bila tidak ada, saldo **tidak berubah sama sekali**. Akibat: ledger mencatat stok masuk, tetapi saldo lot tetap berkurang (melanggar invarian lot AGENTS.md §2.3; saldo tidak cocok dengan ledger). **Bukti staging:** INV-20261215-0019 (RESTO) OUT −1 dari lot `cmwitkl6t…`, void → IN +1 tanpa lot, saldo lot tetap 41. Kemungkinan pola yang sama ada di jalur void/retur lain yang memakai `line.lotId`. | ✅ Diperbaiki 15-12-2026. Helper baru `InventoryService.reverseDocumentOutflows`: membalik **mutasi keluar yang benar-benar tercatat** untuk satu dokumen per produk/varian/lot (termasuk alokasi FEFO yang terpecah ke beberapa lot & komponen KIT), membuat saldo bila belum ada & memperbarui HPP rata-rata lewat `recordMovement`, dan idempoten (pembalikan sebelumnya dikurangkan). Dipakai di: (1) `voidSalesInvoice`: balik mutasi `SALES_INVOICE` faktur; faktur dari SO TOP / order POS tidak dibalik (stok milik order; dulu void faktur POS me-restock baris sehingga berisiko restock ganda); (2) `voidSale`: balik mutasi `POS_SALE`/`SALES_ORDER` order (cadangan referensi ID order untuk data seed lama), menggantikan restock per baris yang hanya memakai `line.lotId`; faktur yang ikut di-void bersama order kini dikembalikan stoknya (dulu hanya ditandai VOIDED tanpa restock). (3) `processReturn`: baris tanpa lot memakai lot dari mutasi keluar asli order/faktur & restock lewat `recordMovement` (dulu saldo hanya diperbarui bila baris saldo sudah ada). **Uji staging:** void faktur langsung → IN ke lot yang dipotong, saldo pulih; void SO langsung setelahnya → tanpa restock ganda; void SO langsung dengan faktur aktif → faktur VOIDED + stok dikembalikan sekali; retur sebagian → IN ke lot asal; regresi void SO RETAIL & checkout POS kasir lalu void → saldo pulih. **Koreksi data staging:** recalculate baris tanpa lot; `ADJUSTMENT_IN` 1 unit ke lot asal (`KOREKSI-ANM-38`, dengan PIN); baris tanpa lot dinolkan dengan **satu baris ledger pembalik tambahan** `ADJUSTMENT_OUT` −1 (`KOREKSI-ANM-38`, ditambahkan via SQL karena API mewajibkan lot untuk produk ber-lot; tidak ada baris ledger yang diedit/dihapus) lalu recalculate. Hasil: Signature Rose Glow Cream gudang RESTO kembali 45 (lot asal 44 + lot kedua 1); **seluruh saldo stok staging cocok dengan ledger (0 selisih)**. `tsc` API bersih |
| ANM-39 | 🟠 | **Void pesanan bisa membuat faktur VOIDED padahal pembayarannya masih COMPLETED.** Ditemukan 15-12-2026 saat memperbaiki ANM-38. `voidSale` menandai faktur order sebagai VOIDED dan piutangnya VOIDED, tetapi hanya mem-void pembayaran yang terikat ke order (`salesOrderId`). Pembayaran piutang yang dicatat pada faktur (Bayar Faktur `PAY-AR-*`, alokasi piutang dari menu Keuangan) dan alokasi nota kredit tetap aktif → uang tercatat di faktur yang sudah dibatalkan, laporan pembayaran/kas tidak cocok dengan faktur. Berlaku untuk SO TOP yang sudah difakturkan & dibayar sebagian/lunas. (Void faktur langsung sudah punya pengaman serupa: harus Batal Bayar dulu.) | ✅ Diperbaiki 15-12-2026: `voidSale` menolak (400) bila faktur order yang belum VOIDED masih punya pembayaran aktif yang bukan milik order atau alokasi nota kredit, dengan pesan menyebut nomor faktur & pembayaran dan arahan "Batal Bayar (Void Payment) / lepas alokasi nota kredit terlebih dahulu" (selaras dengan aturan void faktur). Pembayaran yang terikat ke order (POS kasir, pembayaran awal penjualan langsung) tetap ikut di-void otomatis seperti sebelumnya. **Uji staging:** SO TOP berfaktur dibayar lewat Bayar Faktur → void SO 400 (faktur PARTIALLY_PAID & pembayaran COMPLETED tetap utuh); setelah Batal Bayar → void 201, faktur VOIDED; dibayar lewat alokasi piutang Keuangan → 400, setelah Batal Bayar → 201; penjualan langsung tunai → void 201, pembayaran awal & faktur ikut VOIDED; regresi checkout POS kasir lalu void → 201, stok pulih. Stok RETAIL kembali seperti awal; seluruh saldo stok tetap cocok dengan ledger; tidak ada faktur VOIDED dengan pembayaran COMPLETED di staging. `tsc` API bersih |
