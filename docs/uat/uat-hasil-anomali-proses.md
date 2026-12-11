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
| ANM-01 | 🔴 | UoM × Restoran | KDS mulai masak tidak mengonversi UoM bahan BoM | 🔍 | ☐ |
| ANM-02 | 🔴 | LOT × Restoran | KDS: alokasi lot gagal ditelan → movement tanpa lot | 🔍 | ☐ |
| ANM-03 | 🔴 | LOT/Varian/Stok × BoM | Potong bahan saat bayar & kirim dapur mengabaikan lot, FEFO, varian, stok minus | 🔍 | ☐ |
| ANM-04 | 🔴 | UoM × GRN | GRN memakai rasio 1 bila konversi tidak ada | 🔍 | ☐ |
| ANM-05 | 🟠 | UoM × Semua | Tanpa snapshot rasio di baris transaksi; konversi bertingkat tidak didukung | 🔍 / ❓ | ☐ |
| ANM-06 | 🔴 | LOT/Stok × Penjualan TOP | Lot & UoM dipilih di SO TOP, tetapi stok tidak pernah dipotong | 🔍 | ☐ |
| ANM-07 | 🟠 | Flag jual/beli | `canBeSold` / `canBePurchased` hanya difilter di UI | 🔍 | ☐ |
| ANM-08 | 🔴 | Pajak | Pajak jual/beli di master produk tidak dipakai transaksi | 🔍 | ☐ |
| ANM-09 | 🟠 | Varian × BoM | UI BoM tanpa pilihan varian bahan | 🔍 | ☐ |
| ANM-10 | 🟠 | LOT × Manufaktur & Waste | Baris bahan MO & food waste tanpa kolom lot (traceability/recall) | 🔍 | ☐ |
| ANM-11 | 🟠 | Varian × Bill/Retur beli | Bill tanpa kolom varian; UI retur beli tanpa varian | 🔍 | ☐ |
| ANM-12 | 🟠 | LOT × Transfer | Transfer multi-lot hanya menyimpan lot utama | 🔍 (audit modul) | ☐ |
| ANM-13 | 🟠 | Expiry × GRN/Opname | `shelfLifeDays` tidak dipakai di GRN; expiry tidak wajib di API; lot opname tanpa expiry | 🔍 | ☐ |
| ANM-14 | 🟠 | Expiry × Semua | Lot kedaluwarsa tetap dialokasikan (FEFO) & boleh keluar | 🔍 (audit modul) | ☐ |
| ANM-15 | 🟢 | LOT × Produk non-lot | Nomor lot diisi untuk produk non-lot → lot tetap dibuat | 🔍 (audit modul) | ☐ |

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
| Tanggal | Penguji | Skenario | Hasil | Bukti / Catatan |
|---|---|---|---|---|
| | | | | |
