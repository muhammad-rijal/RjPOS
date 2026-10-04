'use client';

import React, { useState, useMemo } from 'react';
import { useI18n } from '@/lib/i18n';

interface FlowStep {
  icon: string;
  titleId: string;
  titleEn: string;
  descId: string;
  descEn: string;
  type: 'start' | 'action' | 'approval' | 'inventory' | 'finance' | 'success';
}

interface GuideTopic {
  id: string;
  titleId: string;
  titleEn: string;
  badge?: {
    textId: string;
    textEn: string;
    type: 'primary' | 'success' | 'warning' | 'info' | 'purple';
  };
  flowDiagram?: FlowStep[];
  stepsId: string[];
  stepsEn: string[];
  tipsId?: string;
  tipsEn?: string;
  warningsId?: string;
  warningsEn?: string;
}

interface GuideSection {
  id: string;
  icon: string;
  titleId: string;
  titleEn: string;
  summaryId: string;
  summaryEn: string;
  color: string;
  globalFlow?: FlowStep[];
  topics: GuideTopic[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'pos',
    icon: '🏪',
    color: '#0072CE',
    titleId: 'Terminal Kasir POS & Operasional Sesi',
    titleEn: 'POS Terminal & Cashier Sessions',
    summaryId: 'Panduan lengkap penggunaan mesin kasir, buka/tutup shift kasir, produk combo paket, otorisasi PIN supervisor, dan layar display pelanggan.',
    summaryEn: 'Complete operational guide for cashier terminal, opening/closing shifts, combo package items, supervisor PIN overrides, and customer dual display.',
    globalFlow: [
      {
        icon: '💵',
        titleId: '1. Buka Shift',
        titleEn: '1. Open Shift',
        descId: 'Hitung kas awal di laci',
        descEn: 'Count initial drawer cash',
        type: 'start',
      },
      {
        icon: '🛒',
        titleId: '2. Scan & Combo',
        titleEn: '2. Scan & Combo',
        descId: 'Pilih item / paket combo',
        descEn: 'Add items or combo bundle',
        type: 'action',
      },
      {
        icon: '🔑',
        titleId: '3. PIN Approval',
        titleEn: '3. PIN Approval',
        descId: 'Diperlukan saat void/diskon',
        descEn: 'Required on void/discounts',
        type: 'approval',
      },
      {
        icon: '💳',
        titleId: '4. Pembayaran',
        titleEn: '4. Payment',
        descId: 'Multi-metode & QRIS/Cash',
        descEn: 'Split/Cash/QRIS/Card',
        type: 'finance',
      },
      {
        icon: '📊',
        titleId: '5. Tutup Shift',
        titleEn: '5. Close Shift',
        descId: 'Rekonsiliasi kas & print rekap',
        descEn: 'Cash count & shift report',
        type: 'success',
      },
    ],
    topics: [
      {
        id: 'pos-1',
        titleId: 'Buka Shift Kasir & Input Saldo Awal (Opening Cash)',
        titleEn: 'Open Cashier Shift & Initial Cash Balance',
        badge: { textId: 'Wajib Awal Shift', textEn: 'Shift Mandatory', type: 'primary' },
        stepsId: [
          'Masuk ke menu "Terminal Kasir (POS)" atau "Sesi & Rekap Kasir".',
          'Sistem secara otomatis memeriksa sesi aktif kasir. Jika belum ada sesi yang terbuka, modal "Buka Sesi Kasir" akan muncul.',
          'Hitung uang fisik di laci kas dan masukkan jumlahnya ke kolom "Saldo Awal Kasir".',
          'Klik "Buka Sesi Kasir". Sistem akan mencatat timestamp mulai dan mengizinkan transaksi penjualan.',
        ],
        stepsEn: [
          'Navigate to "Cashier Terminal (POS)" or "Cashier Sessions & Recap".',
          'The system automatically verifies active cashier sessions. If no active session exists, the "Open Cashier Session" modal is displayed.',
          'Count physical cash in drawer and enter the amount into "Opening Cash Balance" field.',
          'Click "Open Cashier Session". The system records the start timestamp and enables sale transactions.',
        ],
        tipsId: 'Pastikan nominal saldo awal tepat sama dengan fisik uang di laci kas untuk menghindari selisih rekonsiliasi saat tutup shift.',
        tipsEn: 'Ensure the entered opening amount matches exact physical cash in drawer to avoid reconciliation variance at closing.',
      },
      {
        id: 'pos-2',
        titleId: 'Transaksi Penjualan & Produk Combo / Paket',
        titleEn: 'Sales Transactions & Combo / Bundle Products',
        badge: { textId: 'Fitur Unggulan', textEn: 'Featured', type: 'info' },
        flowDiagram: [
          {
            icon: '📦',
            titleId: 'Pilih Combo',
            titleEn: 'Select Combo',
            descId: 'Tambahkan paket combo ke keranjang',
            descEn: 'Add combo package to cart',
            type: 'start',
          },
          {
            icon: '📋',
            titleId: 'Rincian Sub-item',
            titleEn: 'Sub-item Details',
            descId: 'Muncul otomatis di keranjang & layar pelanggan',
            descEn: 'Auto-rendered in cart & customer display',
            type: 'action',
          },
          {
            icon: '🖨️',
            titleId: 'Cetak Struk',
            titleEn: 'Receipt Print',
            descId: 'Semua komponen combo tercetak jelas',
            descEn: 'All combo components printed clearly',
            type: 'success',
          },
        ],
        stepsId: [
          'Cari produk melalui nama, SKU, atau scan barcode scanner USB/Bluetooth (tekan F2 untuk fokus cari).',
          'Produk Tipe COMBO: Sistem secara otomatis menampilkan sub-item yang terkandung dalam paket pada keranjang kasir, layar display pelanggan, dan struk cetak.',
          'Sesuaikan kuantitas (Qty) atau diskon baris bila diizinkan oleh hak akses kasir.',
          'Pilih Member/Pelanggan jika ingin mengakumulasi poin loyalty dan menerapkan diskon keanggotaan.',
          'Tekan tombol "Bayar" atau hotkey F4 untuk membuka dialog checkout.',
        ],
        stepsEn: [
          'Search products by name, SKU, or USB/Bluetooth barcode scanner (press F2 to focus search).',
          'COMBO Type Products: The system automatically renders included sub-items in cashier cart, customer-facing display, and printed receipt.',
          'Adjust item quantities or line discounts if authorized by role privileges.',
          'Assign Member/Customer to collect loyalty points and apply tier membership discounts.',
          'Click "Pay / Checkout" button or press F4 hotkey to launch payment modal.',
        ],
        tipsId: 'Gunakan shortcut keyboard F2 (Cari) dan F4 (Checkout) untuk kecepatan kasir saat antrean ramai.',
        tipsEn: 'Leverage keyboard shortcuts F2 (Search) and F4 (Checkout) for rapid transaction throughput during peak hours.',
      },
      {
        id: 'pos-3',
        titleId: 'Otorisasi Supervisor & Proteksi PIN',
        titleEn: 'Supervisor Overrides & PIN Protection',
        badge: { textId: 'Keamanan Tinggi', textEn: 'High Security', type: 'warning' },
        stepsId: [
          'Aksi sensitif meliputi: Pembatalan seluruh transaksi (Void Cart), Diskon manual melebihi batas, Pembukaan laci darurat (No-Sale Drawer), dan Selisih Rekonsiliasi Tutup Shift.',
          'Saat aksi sensitif dipicu, modal pop-up "Otorisasi Supervisor" akan mengunci layar.',
          'Supervisor / Manajer memasukkan 4-6 digit PIN mereka.',
          'Sistem memverifikasi PIN secara real-time dan secara permanen mencatat identitas supervisor, timestamp, dan alasan aksi ke dalam Audit Log Trail.',
        ],
        stepsEn: [
          'Sensitive actions include: Void Cart, manual discounts exceeding thresholds, emergency drawer kicks, and cash closing variances.',
          'When triggered, the "Supervisor Authorization" PIN modal securely overlays the screen.',
          'Supervisor / Manager enters their 4-6 digit security PIN.',
          'The system verifies PIN in real-time and logs the supervisor identity, timestamp, and reason permanently into Audit Log Trail.',
        ],
        tipsId: 'PIN Supervisor dapat dikonfigurasi dan diubah kapan saja di menu "Profil Saya & Keamanan".',
        tipsEn: 'Supervisor PIN can be updated anytime in "My Profile & Security" settings.',
      },
      {
        id: 'pos-4',
        titleId: 'Tutup Shift Kasir & Rekapitulasi (Closing Shift)',
        titleEn: 'Cashier Closing Shift & Cash Reconciliation',
        badge: { textId: 'Akhir Sesi', textEn: 'End of Shift', type: 'success' },
        stepsId: [
          'Di akhir jam kerja kasir, klik "Tutup Shift Kasir" di sudut kanan atas layar POS.',
          'Lakukan penghitungan fisik uang tunai di laci kas (Cash Count) tanpa melihat saldo sistem terlebih dahulu (blind count).',
          'Masukkan nominal uang tunai aktual. Sistem akan menghitung selisih (Variance).',
          'Jika ada selisih melebihi batas toleransi, sistem meminta catatan alasan dan PIN otorisasi supervisor.',
          'Klik "Selesaikan Tutup Shift" dan cetak lembar rekap shift kasir untuk arsip keuangan.',
        ],
        stepsEn: [
          'At the end of cashier shift, click "Close Shift" in the top right of POS screen.',
          'Perform physical cash drawer count (blind count) before checking system balances.',
          'Enter the actual cash count. The system computes the discrepancy variance.',
          'If variance exceeds tolerance, reason notes and supervisor PIN authorization are required.',
          'Click "Complete Shift Closing" and print the shift recap summary slip for financial archiving.',
        ],
      },
    ],
  },
  {
    id: 'procurement',
    icon: '📑',
    color: '#F59E0B',
    titleId: 'Pengadaan & Pembelian (Procurement)',
    titleEn: 'Procurement & Purchasing Workflow',
    summaryId: 'Alur pembuatan Purchase Order (PO), approval bertingkat berstatus Draft, nomor PO otomatis, penerimaan barang (GRN), dan tagihan vendor.',
    summaryEn: 'End-to-end workflow for sequential PO auto-numbering, Draft status gating, owner approvals, GRN stock receipts, and vendor bills.',
    globalFlow: [
      {
        icon: '📝',
        titleId: '1. Buat PO (Draft)',
        titleEn: '1. Create PO (Draft)',
        descId: 'No. PO otomatis terbuat',
        descEn: 'Sequential PO# generated',
        type: 'start',
      },
      {
        icon: '🔒',
        titleId: '2. Review & Approve',
        titleEn: '2. Review & Approve',
        descId: 'Hanya tombol Setuju/Tolak',
        descEn: 'Only Approve/Reject allowed',
        type: 'approval',
      },
      {
        icon: '✅',
        titleId: '3. Status Confirmed',
        titleEn: '3. Status Confirmed',
        descId: 'PO siap diproses lanjut',
        descEn: 'PO ready for processing',
        type: 'action',
      },
      {
        icon: '📦',
        titleId: '4. Penerimaan GRN',
        titleEn: '4. Goods Receipt (GRN)',
        descId: 'Stok gudang bertambah seketika',
        descEn: 'Warehouse stock added instantly',
        type: 'inventory',
      },
      {
        icon: '🧾',
        titleId: '5. Faktur Tagihan (AP)',
        titleEn: '5. Vendor Bill (AP)',
        descId: 'Pencatatan hutang dagang',
        descEn: 'Accounts Payable recognized',
        type: 'finance',
      },
    ],
    topics: [
      {
        id: 'po-1',
        titleId: 'Pembuatan Purchase Order & Penomoran Otomatis',
        titleEn: 'Purchase Order Creation & Sequential Auto-Numbering',
        badge: { textId: 'Auto Numbering', textEn: 'Auto Numbering', type: 'primary' },
        stepsId: [
          'Buka menu "Pengadaan & Pembelian" → "Purchase Order (PO)".',
          'Klik tombol "Tambah PO". Sistem langsung menghasilkan Nomor PO otomatis (contoh: PO-202610-0001).',
          'Pilih Supplier dan Outlet/Gudang tujuan pengiriman barang.',
          'Tambahkan daftar barang, kuantitas order, dan harga beli per satuan.',
          'Klik "Simpan PO". Status awal dokumen PO yang baru dibuat adalah DRAFT.',
        ],
        stepsEn: [
          'Navigate to "Procurement & Purchasing" → "Purchase Orders (PO)".',
          'Click "Add Purchase Order". The system automatically generates a sequential PO number (e.g., PO-202610-0001).',
          'Select Supplier and destination Outlet/Warehouse for delivery.',
          'Add items, order quantities, and unit purchase prices.',
          'Click "Save PO". The initial document status is strictly set to DRAFT.',
        ],
        warningsId: 'PO berstatus DRAFT tidak dapat diproses penerimaan barang (GRN) ataupun ditagihkan sebelum disetujui.',
        warningsEn: 'DRAFT purchase orders cannot receive goods (GRN) or generate vendor bills until officially approved.',
      },
      {
        id: 'po-2',
        titleId: 'Aturan Approval PO (Draft Gating & Action Control)',
        titleEn: 'PO Approval Rules & Draft Gating Controls',
        badge: { textId: 'Approval Gate', textEn: 'Approval Gate', type: 'warning' },
        flowDiagram: [
          {
            icon: '📄',
            titleId: 'Status DRAFT',
            titleEn: 'Status DRAFT',
            descId: 'Hanya tombol Approve & Reject',
            descEn: 'Only Approve & Reject buttons active',
            type: 'start',
          },
          {
            icon: '🛡️',
            titleId: 'Otorisasi Manager',
            titleEn: 'Manager Authorization',
            descId: 'Evaluasi kuantitas & budget',
            descEn: 'Evaluate quantities & budget',
            type: 'approval',
          },
          {
            icon: '🎯',
            titleId: 'Status CONFIRMED',
            titleEn: 'Status CONFIRMED',
            descId: 'Muncul di opsi GRN & AP Bill',
            descEn: 'Available for GRN & Bills',
            type: 'success',
          },
        ],
        stepsId: [
          'Pada tabel daftar PO, dokumen berstatus DRAFT hanya menampilkan tombol aksi: "Setujui PO" (Approve) dan "Tolak PO" (Reject).',
          'Manajer / Pemilik mengecek rincian barang, harga, dan supplier.',
          'Saat disetujui (Approve), status PO berubah menjadi CONFIRMED.',
          'Hanya PO dengan status CONFIRMED yang dapat dipilih pada modul Penerimaan Barang (GRN) dan Faktur Tagihan (AP).',
        ],
        stepsEn: [
          'On the PO list, DRAFT orders only display the specific action buttons: "Approve PO" and "Reject PO".',
          'Manager / Owner reviews item specifications, unit costs, and vendor terms.',
          'Upon approval, the PO status immediately transitions to CONFIRMED.',
          'Only CONFIRMED POs appear in the selection dropdowns for Goods Receipt (GRN) and AP Bills.',
        ],
      },
      {
        id: 'po-3',
        titleId: 'Penerimaan Barang (Goods Receipt / GRN)',
        titleEn: 'Goods Receipt Note (GRN) & Stock Increment',
        badge: { textId: 'Real-time Stock', textEn: 'Real-time Stock', type: 'info' },
        stepsId: [
          'Buka menu "Penerimaan Barang (GRN)" → klik "Tambah Penerimaan".',
          'Pilih PO yang sudah berstatus CONFIRMED (PO DRAFT otomatis disaring dan tidak muncul).',
          'Masukkan nomor Surat Jalan (Delivery Note) dari supplier dan tanggal terima.',
          'Verifikasi kuantitas fisik yang diterima (mendukung penerimaan parsial / bertahap).',
          'Simpan penerimaan. Stok fisik di gudang tujuan langsung bertambah otomatis dan tercatat pada Kartu Stok.',
        ],
        stepsEn: [
          'Navigate to "Goods Receipts (GRN)" → click "Create Goods Receipt".',
          'Select a CONFIRMED PO (DRAFT POs are filtered out from the list).',
          'Input the vendor Delivery Note number and receipt date.',
          'Verify physical received quantities (supports partial receipts).',
          'Save receipt. Destination warehouse inventory is updated immediately with entries in the Stock Ledger.',
        ],
      },
    ],
  },
  {
    id: 'inventory',
    icon: '📦',
    color: '#10B981',
    titleId: 'Inventaris, Multi-Gudang & Valuasi HPP',
    titleEn: 'Inventory, Multi-Warehouse & COGS Valuation',
    summaryId: 'Valuasi moving average otomatis, pelacakan batch & kadaluarsa, stock opname fisik, dan transfer antar gudang berstatus in-transit.',
    summaryEn: 'Automated moving average cost valuation, lot & expiry tracking, physical stock counting, and in-transit warehouse transfers.',
    globalFlow: [
      {
        icon: '📦',
        titleId: '1. Stok Masuk',
        titleEn: '1. Stock Inbound',
        descId: 'Dari GRN / Transfer masuk',
        descEn: 'From GRN or Transfer receipt',
        type: 'start',
      },
      {
        icon: '📐',
        titleId: '2. Moving Average',
        titleEn: '2. Moving Average',
        descId: 'HPP dihitung otomatis',
        descEn: 'COGS recomputed automatically',
        type: 'finance',
      },
      {
        icon: '🚚',
        titleId: '3. Transfer Gudang',
        titleEn: '3. Stock Transfer',
        descId: 'Draft ➔ In-Transit ➔ Received',
        descEn: 'Draft ➔ In-Transit ➔ Received',
        type: 'action',
      },
      {
        icon: '📋',
        titleId: '4. Stock Opname',
        titleEn: '4. Stock Opname',
        descId: 'Hitung fisik & adjustment',
        descEn: 'Physical count & discrepancy',
        type: 'inventory',
      },
      {
        icon: '📈',
        titleId: '5. Kartu Stok',
        titleEn: '5. Stock Card',
        descId: 'Buku besar kronologis stok',
        descEn: 'Audit ledger of all movements',
        type: 'success',
      },
    ],
    topics: [
      {
        id: 'inv-1',
        titleId: 'Valuasi HPP Moving Average (Moving Average Costing)',
        titleEn: 'Moving Average COGS Valuation Engine',
        badge: { textId: 'Otomatis', textEn: 'Automated', type: 'success' },
        stepsId: [
          'Buka menu "Overview Stok & Saldo Batch".',
          'Setiap kali penerimaan barang baru dilakukan dengan harga beli berbeda, sistem menghitung rata-rata tertimbang secara otomatis:',
          'Rumus: ((Stok Lama × HPP Lama) + (Stok Baru × Harga Beli Baru)) / Total Stok Baru.',
          'Nilai HPP ini menjadi acuan akurat perhitungan Laba Kotor di Laporan Laba Rugi.',
        ],
        stepsEn: [
          'Navigate to "Stock Overview & Batch Balances".',
          'Whenever new inventory arrives at a different purchase price, the system automatically recalculates the weighted average cost:',
          'Formula: ((Old Qty × Old Cost) + (New Qty × New Cost)) / Total New Qty.',
          'This COGS valuation drives exact Gross Profit calculations in financial reporting.',
        ],
      },
      {
        id: 'inv-2',
        titleId: 'Transfer Antar Gudang & Status In-Transit',
        titleEn: 'Inter-Warehouse Transfers & In-Transit Status',
        badge: { textId: 'Multi-Gudang', textEn: 'Multi-Warehouse', type: 'info' },
        flowDiagram: [
          {
            icon: '📝',
            titleId: 'Buat Transfer',
            titleEn: 'Create Transfer',
            descId: 'Status DRAFT',
            descEn: 'Status DRAFT',
            type: 'start',
          },
          {
            icon: '🚛',
            titleId: 'Kirim Barang',
            titleEn: 'Dispatch Items',
            descId: 'Status IN_TRANSIT (Stok asal berkurang)',
            descEn: 'Status IN_TRANSIT (Source stock deducted)',
            type: 'action',
          },
          {
            icon: '🏢',
            titleId: 'Terima di Tujuan',
            titleEn: 'Receive at Dest',
            descId: 'Status RECEIVED (Stok tujuan bertambah)',
            descEn: 'Status RECEIVED (Dest stock added)',
            type: 'success',
          },
        ],
        stepsId: [
          'Buka menu "Transfer Antar Gudang" → klik "Buat Transfer".',
          'Pilih Gudang Asal (Source) dan Gudang Tujuan (Destination).',
          'Pilih barang dan jumlah yang ditransfer.',
          'Kirim barang: Status beralih ke IN_TRANSIT. Stok gudang asal langsung dipotong sementara stok tujuan belum bertambah hingga fisik diterima.',
          'Saat kurir tiba di gudang tujuan, petugas membuka dokumen dan klik "Konfirmasi Penerimaan". Status menjadi RECEIVED dan stok tujuan bertambah.',
        ],
        stepsEn: [
          'Navigate to "Stock Transfers" → click "Create Transfer".',
          'Select Source Warehouse and Destination Warehouse.',
          'Specify items and quantities to transfer.',
          'Dispatch goods: Status changes to IN_TRANSIT. Source warehouse inventory is immediately deducted while destination waits for physical confirmation.',
          'Upon delivery arrival, destination staff opens the document and clicks "Confirm Receipt". Status turns to RECEIVED and stock increases.',
        ],
      },
    ],
  },
  {
    id: 'promotions',
    icon: '🎁',
    color: '#8B5CF6',
    titleId: 'Promosi, Diskon, Voucher & Loyalty',
    titleEn: 'Promotions, Tiered Discounts & Loyalty Engine',
    summaryId: 'Simulator promosi interaktif 100% identik dengan POS, promo Beli X Dapat Y (BXGY), diskon bertingkat, dan poin loyalty member.',
    summaryEn: 'Interactive promo simulator exactly mirroring POS logic, Buy X Get Y (BXGY), tiered bulk discounts, and member reward points.',
    globalFlow: [
      {
        icon: '🏷️',
        titleId: '1. Buat Aturan Promo',
        titleEn: '1. Create Promo Rule',
        descId: 'Tentukan BXGY/Diskon/Tier',
        descEn: 'Define BXGY/Tier/Voucher',
        type: 'start',
      },
      {
        icon: '🧪',
        titleId: '2. Tes di Simulator',
        titleEn: '2. Test in Simulator',
        descId: 'Evaluasi keranjang belanja',
        descEn: 'Evaluate cart rules & discounts',
        type: 'action',
      },
      {
        icon: '🏪',
        titleId: '3. Evaluasi POS Kasir',
        titleEn: '3. POS Auto Evaluation',
        descId: 'Otomatis aktif saat scan',
        descEn: 'Auto applied upon item scan',
        type: 'inventory',
      },
      {
        icon: '⭐',
        titleId: '4. Reward Poin',
        titleEn: '4. Reward Points',
        descId: 'Akumulasi poin loyalty member',
        descEn: 'Member loyalty balance updated',
        type: 'success',
      },
    ],
    topics: [
      {
        id: 'promo-1',
        titleId: 'Simulator Promosi Interaktif (POS Identical Engine)',
        titleEn: 'Interactive Promotion Simulator (POS Twin Engine)',
        badge: { textId: 'Simulator', textEn: 'Simulator', type: 'purple' },
        stepsId: [
          'Buka menu "Promosi & Loyalty" → "Simulator Promosi".',
          'Pilih outlet target dan masukkan daftar produk beserta jumlah yang ingin diuji.',
          'Klik "Jalankan Evaluasi Promosi".',
          'Sistem menjalankan mesin kalkulasi promosi yang 100% persis sama dengan mesin kasir POS, menampilkan rincian diskon, promo gratis barang, dan nominal hemat.',
        ],
        stepsEn: [
          'Navigate to "Promotions & Loyalty" → "Promotion Simulator".',
          'Select target outlet and add test items with quantities.',
          'Click "Run Promotion Evaluation".',
          'The system executes calculation logic 100% identical to the live POS terminal, outputting item discounts, free promo items, and total savings.',
        ],
        tipsId: 'Gunakan simulator sebelum merilis promosi ke seluruh cabang untuk memastikan tidak terjadi tumpang tindih diskon yang tidak diinginkan.',
        tipsEn: 'Test campaigns in the simulator prior to branch rollout to prevent conflicting promo rules.',
      },
    ],
  },
  {
    id: 'security',
    icon: '🛡️',
    color: '#EF4444',
    titleId: 'Keamanan, Hak Akses & Audit Trail Log',
    titleEn: 'Security, Permissions & Audit Trail Logs',
    summaryId: 'Manajemen hak akses RBAC, jejak audit log ISO 27001 & UU PDP, pembersihan otomatis (auto-purge scheduler), dan proteksi data.',
    summaryEn: 'Granular RBAC role permissions, ISO 27001 audit trail logging, background auto-purge scheduler, and data compliance.',
    globalFlow: [
      {
        icon: '👥',
        titleId: '1. Role & Permission',
        titleEn: '1. Role & Permission',
        descId: 'Atur hak akses granular',
        descEn: 'Assign granular privileges',
        type: 'start',
      },
      {
        icon: '🔑',
        titleId: '2. Supervisor PIN',
        titleEn: '2. Supervisor PIN',
        descId: 'Otorisasi aksi berisiko tinggi',
        descEn: 'Authorize high-risk actions',
        type: 'approval',
      },
      {
        icon: '📜',
        titleId: '3. Append-Only Log',
        titleEn: '3. Append-Only Log',
        descId: 'Tercatat permanen & immutable',
        descEn: 'Immutable recorded log',
        type: 'action',
      },
      {
        icon: '🧹',
        titleId: '4. Auto-Purge Scheduler',
        titleEn: '4. Auto-Purge Scheduler',
        descId: 'Pembersihan log lama otomatis',
        descEn: 'Background cleanup of stale logs',
        type: 'success',
      },
    ],
    topics: [
      {
        id: 'sec-1',
        titleId: 'Jejak Audit Trail & Pembersihan Otomatis (Auto-Purge)',
        titleEn: 'Audit Trail Trail & Automated Auto-Purge Scheduler',
        badge: { textId: 'Kepatuhan Data', textEn: 'Data Compliance', type: 'primary' },
        stepsId: [
          'Buka menu "Audit Log Trail" di Perusahaan & Pengaturan.',
          'Semua aktivitas pengguna (Login, Transaksi POS, Void, Override PIN, Perubahan Harga, Perubahan Role) tercatat dengan IP Address, User Agent, dan metadata diff.',
          'Auto-Purge Scheduler: Backend sistem menjalankan scheduler otomatis setiap 24 jam untuk membersihkan data audit yang telah melampaui masa retensi (default 90 hari) guna menjaga performa database tetap optimal.',
          'Anda juga dapat melakukan pembersihan manual sesuai kebutuhan melalui tombol "Retensi & Pembersihan".',
        ],
        stepsEn: [
          'Navigate to "Audit Log Trail" in Company Settings.',
          'All user actions (Logins, POS sales, Voids, PIN overrides, price edits, role updates) are recorded with IP, User Agent, and diff metadata.',
          'Auto-Purge Scheduler: Backend automatically executes a background cleanup routine every 24 hours to purge logs older than retention policy (default 90 days), preserving high database performance.',
          'You can also trigger manual retention purges anytime via the "Retention & Cleanup" modal.',
        ],
      },
    ],
  },
];

export default function GuidePage() {
  const { locale } = useI18n();
  const [selectedSectionId, setSelectedSectionId] = useState<string>('pos');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>('pos-1');

  const activeSection = GUIDE_SECTIONS.find((s) => s.id === selectedSectionId) || GUIDE_SECTIONS[0]!;

  // Filter topics across sections if search is active
  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return GUIDE_SECTIONS;
    const q = searchQuery.toLowerCase();
    return GUIDE_SECTIONS.map((section) => {
      const titleMatch =
        section.titleId.toLowerCase().includes(q) ||
        section.titleEn.toLowerCase().includes(q) ||
        section.summaryId.toLowerCase().includes(q) ||
        section.summaryEn.toLowerCase().includes(q);

      const matchingTopics = section.topics.filter(
        (t) =>
          t.titleId.toLowerCase().includes(q) ||
          t.titleEn.toLowerCase().includes(q) ||
          t.stepsId.some((s) => s.toLowerCase().includes(q)) ||
          t.stepsEn.some((s) => s.toLowerCase().includes(q)) ||
          (t.tipsId && t.tipsId.toLowerCase().includes(q)) ||
          (t.tipsEn && t.tipsEn.toLowerCase().includes(q)),
      );

      if (titleMatch && matchingTopics.length === 0) {
        return section;
      }
      return { ...section, topics: matchingTopics };
    }).filter((s) => s.topics.length > 0);
  }, [searchQuery]);

  return (
    <div className="container" style={{ paddingBottom: '60px', maxWidth: '1280px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '26px' }}>📖</span> {locale === 'id' ? 'Buku Panduan Sistem RjPOS' : 'RjPOS System Manual & Guides'}
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
              {locale === 'id'
                ? 'Dokumentasi interaktif alur operasional POS, pengadaan, inventori, keuangan, dan keamanan sistem berserta alur visual diagram.'
                : 'Interactive operational manual for POS, procurement, inventory, finance, and system security with visual workflow diagrams.'}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', fontWeight: 800, padding: '4px 10px', borderRadius: '20px', background: 'rgba(37, 141, 203, 0.12)', color: 'var(--brand-ocean)' }}>
              {locale === 'id' ? '🇮🇩 Bahasa Indonesia' : '🇬🇧 English (EN)'}
            </span>
            <span style={{ fontSize: '11px', fontWeight: 700, padding: '4px 10px', borderRadius: '20px', background: 'var(--bg-canvas)', color: 'var(--text-muted)', border: '1px solid var(--border-subtle)' }}>
              v1.0.0
            </span>
          </div>
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="card" style={{ padding: '14px 18px', marginBottom: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '18px' }}>🔍</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={locale === 'id' ? 'Cari panduan alur, fungsi tombol, atau fitur (contoh: PO Draft, Combo, PIN Supervisor, GRN, Closing, Auto-Purge)...' : 'Search manuals, buttons, or workflows (e.g., PO Draft, Combo, Supervisor PIN, GRN, Closing, Auto-Purge)...'}
            className="form-control"
            style={{ border: 'none', background: 'transparent', fontSize: '14px', padding: 0 }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="btn btn-ghost btn-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              ✕ {locale === 'id' ? 'Hapus' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      {/* Main Guide Layout: Sidebar navigation + Content view */}
      <div style={{ display: 'grid', gridTemplateColumns: '290px 1fr', gap: '24px', alignItems: 'flex-start' }}>
        {/* Navigation Sidebar */}
        <div className="card" style={{ padding: '14px', background: 'var(--bg-surface)', display: 'flex', flexDirection: 'column', gap: '6px', border: '1px solid var(--border-subtle)' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', padding: '6px 10px', letterSpacing: '0.5px' }}>
            {locale === 'id' ? 'Modul Dokumentasi' : 'Documentation Modules'}
          </div>

          {(searchQuery ? filteredSections : GUIDE_SECTIONS).map((sec) => {
            const isActive = sec.id === selectedSectionId;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  setSelectedSectionId(sec.id);
                  const firstTopic = sec.topics[0];
                  if (firstTopic) setExpandedTopicId(firstTopic.id);
                }}
                className={`btn ${isActive ? 'btn-primary' : 'btn-ghost'}`}
                style={{
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontWeight: isActive ? 700 : 500,
                  fontSize: '13px',
                }}
              >
                <span style={{ fontSize: '16px' }}>{sec.icon}</span>
                <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {locale === 'id' ? sec.titleId : sec.titleEn}
                </span>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: '10px',
                    background: isActive ? 'rgba(255,255,255,0.25)' : 'var(--bg-canvas)',
                    color: isActive ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {sec.topics.length}
                </span>
              </button>
            );
          })}

          <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '12px', paddingTop: '12px', paddingLeft: '8px', paddingRight: '8px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px' }}>
              {locale === 'id' ? 'Bantuan Teknis' : 'Technical Support'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
              {locale === 'id' ? 'Butuh bantuan integrasi atau kendala sistem? Hubungi administrator cabang Anda.' : 'Need help with system integration? Contact your branch administrator.'}
            </div>
          </div>
        </div>

        {/* Content Topics View */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Active Module Summary Banner & Global Flow Diagram */}
          <div
            className="card"
            style={{
              padding: '20px',
              background: 'linear-gradient(135deg, rgba(0, 114, 206, 0.08), rgba(0, 195, 227, 0.04))',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '24px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                }}
              >
                {activeSection.icon}
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                  {locale === 'id' ? activeSection.titleId : activeSection.titleEn}
                </h2>
                <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? activeSection.summaryId : activeSection.summaryEn}
                </p>
              </div>
            </div>

            {/* Visual Process Flow Diagram */}
            {activeSection.globalFlow && (
              <div style={{ marginTop: '16px', background: 'var(--bg-surface)', padding: '16px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '12px', letterSpacing: '0.5px' }}>
                  {locale === 'id' ? '🗺️ Visual Alur Proses Operasional:' : '🗺️ Operational Visual Process Flow:'}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${activeSection.globalFlow.length}, 1fr)`,
                    gap: '8px',
                    position: 'relative',
                  }}
                >
                  {activeSection.globalFlow.map((step, fIdx) => {
                    const isLast = fIdx === activeSection.globalFlow!.length - 1;
                    return (
                      <div
                        key={fIdx}
                        style={{
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          padding: '12px 10px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          textAlign: 'center',
                          position: 'relative',
                        }}
                      >
                        <span style={{ fontSize: '20px', marginBottom: '4px' }}>{step.icon}</span>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '2px' }}>
                          {locale === 'id' ? step.titleId : step.titleEn}
                        </span>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)', lineHeight: '1.3' }}>
                          {locale === 'id' ? step.descId : step.descEn}
                        </span>

                        {!isLast && (
                          <div
                            style={{
                              position: 'absolute',
                              right: '-10px',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              zIndex: 2,
                              fontSize: '10px',
                              color: 'var(--text-muted)',
                              background: 'var(--bg-surface)',
                              borderRadius: '50%',
                              width: '18px',
                              height: '18px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            ➜
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

            {/* Topics Accordion List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {activeSection.topics.map((topic, index) => {
                const isExpanded = expandedTopicId === topic.id;

                return (
                  <div
                    key={topic.id}
                    className="card"
                    style={{
                      padding: '18px 20px',
                      background: 'var(--bg-surface)',
                      border: isExpanded ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                      transition: 'all 0.2s ease',
                      boxShadow: isExpanded ? '0 4px 12px rgba(0, 114, 206, 0.08)' : 'none',
                    }}
                  >
                    <div
                      onClick={() => setExpandedTopicId(isExpanded ? null : topic.id)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span
                          style={{
                            width: '26px',
                            height: '26px',
                            borderRadius: '50%',
                            background: isExpanded ? 'var(--brand-ocean)' : 'var(--bg-canvas)',
                            color: isExpanded ? '#fff' : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {index + 1}
                        </span>
                        <div>
                          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{locale === 'id' ? topic.titleId : topic.titleEn}</span>
                            {topic.badge && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  background:
                                    topic.badge.type === 'primary' ? 'rgba(0, 114, 206, 0.12)' :
                                    topic.badge.type === 'warning' ? 'rgba(245, 158, 11, 0.12)' :
                                    topic.badge.type === 'success' ? 'rgba(16, 185, 129, 0.12)' :
                                    topic.badge.type === 'purple' ? 'rgba(139, 92, 246, 0.12)' : 'rgba(0, 195, 227, 0.12)',
                                  color:
                                    topic.badge.type === 'primary' ? 'var(--brand-ocean)' :
                                    topic.badge.type === 'warning' ? '#D97706' :
                                    topic.badge.type === 'success' ? '#059669' :
                                    topic.badge.type === 'purple' ? '#7C3AED' : '#0891B2',
                                }}
                              >
                                {locale === 'id' ? topic.badge.textId : topic.badge.textEn}
                              </span>
                            )}
                          </h3>
                        </div>
                      </div>

                      <span style={{ fontSize: '14px', color: 'var(--text-muted)', transition: 'transform 0.2s', transform: isExpanded ? 'rotate(180deg)' : 'none' }}>
                        ▼
                      </span>
                    </div>

                    {isExpanded && (
                      <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
                        {/* Topic-specific Micro Flow Diagram */}
                        {topic.flowDiagram && (
                          <div style={{ marginBottom: '16px', background: 'var(--bg-canvas)', padding: '14px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '10px' }}>
                              {locale === 'id' ? 'Alur Tahapan Fitur:' : 'Feature Stage Flow:'}
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${topic.flowDiagram.length}, 1fr)`, gap: '8px' }}>
                              {topic.flowDiagram.map((st, sIdx) => (
                                <div key={sIdx} style={{ background: 'var(--bg-surface)', padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                                  <span style={{ fontSize: '18px' }}>{st.icon}</span>
                                  <div style={{ fontSize: '11px', fontWeight: 700, marginTop: '2px', color: 'var(--text-main)' }}>
                                    {locale === 'id' ? st.titleId : st.titleEn}
                                  </div>
                                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                    {locale === 'id' ? st.descId : st.descEn}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '10px' }}>
                          {locale === 'id' ? 'Langkah-Langkah Operasional:' : 'Operational Steps:'}
                        </div>

                        <ol style={{ margin: '0 0 16px 0', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px', lineHeight: '1.6', color: 'var(--text-main)' }}>
                          {(locale === 'id' ? topic.stepsId : topic.stepsEn).map((step, sIdx) => (
                            <li key={sIdx}>{step}</li>
                          ))}
                        </ol>

                        {/* Warning Box */}
                        {(topic.warningsId || topic.warningsEn) && (
                          <div
                            style={{
                              background: 'rgba(239, 68, 68, 0.08)',
                              border: '1px solid rgba(239, 68, 68, 0.25)',
                              borderRadius: '8px',
                              padding: '12px 14px',
                              display: 'flex',
                              gap: '10px',
                              alignItems: 'flex-start',
                              fontSize: '12px',
                              color: 'var(--text-main)',
                              marginBottom: '10px',
                            }}
                          >
                            <span style={{ fontSize: '16px' }}>⚠️</span>
                            <div>
                              <strong>{locale === 'id' ? 'Perhatian Penting:' : 'Important Note:'}</strong>{' '}
                              {locale === 'id' ? topic.warningsId : topic.warningsEn}
                            </div>
                          </div>
                        )}

                        {/* Tips Box */}
                        {(topic.tipsId || topic.tipsEn) && (
                          <div
                            style={{
                              background: 'rgba(234, 179, 8, 0.08)',
                              border: '1px solid rgba(234, 179, 8, 0.25)',
                              borderRadius: '8px',
                              padding: '12px 14px',
                              display: 'flex',
                              gap: '10px',
                              alignItems: 'flex-start',
                              fontSize: '12px',
                              color: 'var(--text-main)',
                            }}
                          >
                            <span style={{ fontSize: '16px' }}>💡</span>
                            <div>
                              <strong>{locale === 'id' ? 'Tips Terbaik:' : 'Best Practice Tip:'}</strong>{' '}
                              {locale === 'id' ? topic.tipsId : topic.tipsEn}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Quick Keyboard Shortcuts Reference Card */}
            <div className="card" style={{ padding: '20px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 12px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>⌨️</span> {locale === 'id' ? 'Pintasan Keyboard Cepat (POS Hotkeys)' : 'Quick Keyboard Shortcuts (POS Hotkeys)'}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', fontSize: '12px' }}>
                <div style={{ background: 'var(--bg-canvas)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <kbd style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '2px 6px', fontWeight: 700 }}>F2</kbd>
                  <span style={{ fontWeight: 600 }}>{locale === 'id' ? 'Fokus Cari Produk' : 'Focus Product Search'}</span>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <kbd style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '2px 6px', fontWeight: 700 }}>F4</kbd>
                  <span style={{ fontWeight: 600 }}>{locale === 'id' ? 'Bayar / Checkout' : 'Pay / Checkout'}</span>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <kbd style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '2px 6px', fontWeight: 700 }}>Esc</kbd>
                  <span style={{ fontWeight: 600 }}>{locale === 'id' ? 'Batal / Tutup Modal' : 'Cancel / Close Modal'}</span>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <kbd style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '2px 6px', fontWeight: 700 }}>Ctrl + P</kbd>
                  <span style={{ fontWeight: 600 }}>{locale === 'id' ? 'Cetak Ulang Struk' : 'Reprint Last Receipt'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
    </div>
  );
}
