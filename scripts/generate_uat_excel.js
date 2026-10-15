/**
 * RjPOS Enterprise - Comprehensive UAT (User Acceptance Testing) Excel Generator
 * Generates a professional multi-sheet Excel workbook with 120+ Normal and Bad Scenarios
 * covering all business processes: Master Data, Multi-UOM Catalog, Promotions, Core POS,
 * Customer Facing Display (CFD), Sales Order TOP, Direct Cash Sales, Consolidated Invoicing,
 * AR Aging & Payment, Procurement 3-Way Matching, AP Aging, Stock Transfers, Opname,
 * Financial P&L FIFO, Hardware ESC/POS, RBAC & Security.
 * Includes explicit ACTORS / ROLES for every single scenario.
 */

const ExcelJS = require('exceljs');
const path = require('path');

async function generateUatWorkbook() {
  console.log('🚀 Generating Comprehensive RjPOS Enterprise UAT Scenarios Excel Document...');

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RjPOS Enterprise QA & Solution Architecture Team';
  workbook.lastModifiedBy = 'Muhammad Rijal / Antigravity Lead Agent';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Color Palette Constants
  const COLOR_HEADER_BG = '1E293B'; // Dark Slate Navy
  const COLOR_TITLE_BG = '0F172A'; // Deep Navy
  const COLOR_WHITE = 'FFFFFF';
  const COLOR_BORDER = 'CBD5E1';
  const COLOR_ZEBRA = 'F8FAFC';
  
  const COLOR_BAD_BG = 'FEE2E2'; // Soft Red
  const COLOR_BAD_TXT = '991B1B'; // Dark Red
  const COLOR_NORMAL_BG = 'DCFCE7'; // Soft Green
  const COLOR_NORMAL_TXT = '166534'; // Dark Green
  const COLOR_EDGE_BG = 'FEF3C7'; // Soft Amber
  const COLOR_EDGE_TXT = '92400E'; // Dark Amber

  // Base Columns Definition (14 Columns including Actor / Role)
  const standardColumns = [
    { header: 'ID Skenario', key: 'id', width: 15 },
    { header: 'Modul / Area', key: 'module', width: 22 },
    { header: 'Sub-Proses Bisnis', key: 'subProcess', width: 26 },
    { header: 'Aktor / Pelaku (Role)', key: 'actor', width: 26 },
    { header: 'Tipe Skenario', key: 'scenarioType', width: 16 },
    { header: 'Judul Skenario', key: 'title', width: 36 },
    { header: 'Tujuan & Deskripsi Pengujian', key: 'description', width: 44 },
    { header: 'Pra-Kondisi (Pre-requisites)', key: 'preconditions', width: 32 },
    { header: 'Langkah-Langkah Pengujian (Test Steps)', key: 'steps', width: 50 },
    { header: 'Data Uji (Test Data)', key: 'testData', width: 34 },
    { header: 'Hasil yang Diharapkan (Expected Result)', key: 'expectedResult', width: 48 },
    { header: 'Kriteria Kelulusan (Pass Criteria)', key: 'passCriteria', width: 36 },
    { header: 'Status UAT', key: 'status', width: 16 },
    { header: 'Hasil Aktual / Catatan Penguji', key: 'notes', width: 30 },
  ];

  // =========================================================================
  // MASTER SCENARIOS DATABASE (121 Comprehensive Scenarios with Actors)
  // =========================================================================
  const allScenarios = [
    // -----------------------------------------------------------------------
    // MODULE 1: MASTER DATA, ORGANISASI & PENGATURAN OUTLET
    // -----------------------------------------------------------------------
    {
      id: 'UAT-MD-001',
      module: '1. Master Data',
      subProcess: 'Outlet Management',
      actor: 'Super Administrator',
      scenarioType: 'NORMAL',
      title: 'Penambahan Outlet Baru dengan Data Valid',
      description: 'Memastikan admin dapat mendaftarkan outlet baru dengan detail nama, kode, alamat, timezone, dan status ACTIVE.',
      preconditions: 'Login sebagai Super Admin (admin@rjpos.com). Masuk menu Perusahaan > Outlet.',
      steps: '1. Klik tombol "+ Tambah Outlet"\n2. Isi Kode Outlet unik, Nama Outlet, No Telepon, Email, dan Alamat\n3. Pilih Timezone "Asia/Jakarta"\n4. Pilih Kebijakan Stok Negatif "INHERIT" dan Alokasi Stok "FIFO"\n5. Klik "Simpan Outlet"',
      testData: 'Kode: OUT-JKT02, Nama: Outlet Senayan City, Timezone: Asia/Jakarta',
      expectedResult: 'Outlet berhasil disimpan, notifikasi sukses muncul, dan outlet baru tercantum pada tabel daftar outlet.',
      passCriteria: 'Data tersimpan di database dengan relasi organizationId yang tepat dan status ACTIVE.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-002',
      module: '1. Master Data',
      subProcess: 'Outlet Management',
      actor: 'Super Administrator',
      scenarioType: 'BAD SCENARIO',
      title: 'Penambahan Outlet dengan Kode Duplikat',
      description: 'Menguji ketahanan sistem terhadap upaya registrasi outlet dengan kode unik yang sudah terdaftar.',
      preconditions: 'Outlet dengan kode "GI_STORE" sudah ada di database.',
      steps: '1. Buka modal Tambah Outlet\n2. Masukkan Kode Outlet "GI_STORE"\n3. Lengkapi nama dan data lainnya\n4. Klik "Simpan Outlet"',
      testData: 'Kode: GI_STORE (duplikat)',
      expectedResult: 'Sistem menolak penyimpanan dengan pesan error validasi: "Kode outlet sudah digunakan, gunakan kode lain". Form tidak tertutup.',
      passCriteria: 'Tidak terjadi error 500 unhandled, respon 409 Conflict ditangani secara user-friendly.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-003',
      module: '1. Master Data',
      subProcess: 'Outlet Status Guard',
      actor: 'Store Manager / Admin',
      scenarioType: 'BAD SCENARIO',
      title: 'Penonaktifan Outlet saat Masih Ada Sesi Kasir Aktif',
      description: 'Mencegah penonaktifan outlet jika masih ada kasir yang membuka shift dan belum melakukan close shift.',
      preconditions: 'Outlet Grand Indonesia memiliki 1 sesi kasir aktif yang sedang bertransaksi.',
      steps: '1. Masuk menu Outlet > Klik Edit pada Outlet Grand Indonesia\n2. Ubah status outlet dari ACTIVE menjadi INACTIVE\n3. Klik "Simpan Outlet"',
      testData: 'Outlet ID: Grand Indonesia (Status Sesi: ACTIVE)',
      expectedResult: 'Sistem menolak penonaktifan dengan pesan peringatan: "Tidak dapat menonaktifkan outlet: Masih terdapat sesi kasir yang sedang aktif. Silakan lakukan closing shift kasir terlebih dahulu".',
      passCriteria: 'Integritas data transaksi kasir terlindungi, status outlet tetap ACTIVE.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-004',
      module: '1. Master Data',
      subProcess: 'Multi-Warehouse per Outlet',
      actor: 'Super Administrator / Logistik',
      scenarioType: 'NORMAL',
      title: 'Penambahan Multi-Gudang per Outlet (Gudang Display & Cadangan)',
      description: 'Memastikan satu outlet dapat memiliki beberapa lokasi gudang terpisah untuk membedakan persediaan di rak display dan gudang penyimpanan utama.',
      preconditions: 'Outlet Grand Indonesia aktif di sistem.',
      steps: '1. Masuk menu Gudang / Warehouse > Klik "+ Tambah Gudang"\n2. Pilih Outlet: Grand Indonesia\n3. Masukkan Nama: "Gudang Rak Display Toko" dan Kode: "WH-GI-DISP"\n4. Tambahkan gudang kedua: "Gudang Buffer Cadangan" (WH-GI-BUFF)\n5. Simpan masing-masing gudang',
      testData: 'Gudang 1: WH-GI-DISP, Gudang 2: WH-GI-BUFF',
      expectedResult: 'Kedua gudang terdaftar dan terhubung ke outlet yang sama, siap digunakan pada mutasi dan transaksi penjualan.',
      passCriteria: 'Relasi foreign key outletId dan warehouseId tercatat akurat di tabel warehouses.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-005',
      module: '1. Master Data',
      subProcess: 'Warehouse Validation',
      actor: 'Super Administrator',
      scenarioType: 'BAD SCENARIO',
      title: 'Pendaftaran Gudang Tanpa Mengaitkan ke Outlet Tertentu',
      description: 'Mencegah pembuatan gudang yang tidak memiliki kepemilikan outlet (orphan warehouse).',
      preconditions: 'Form pendaftaran gudang baru dibuka.',
      steps: '1. Buka modal Tambah Gudang\n2. Isi Nama Gudang "Gudang Tanpa Outlet"\n3. Kosongkan pilihan Outlet (tanpa memilih)\n4. Klik Simpan',
      testData: 'Outlet: null / tidak dipilih',
      expectedResult: 'Sistem menandai field Outlet dengan highlight merah dan pesan: "Outlet wajib dipilih untuk mengaitkan lokasi gudang". Form ditolak.',
      passCriteria: 'Validasi form mencegah request data tidak lengkap.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-006',
      module: '1. Master Data',
      subProcess: 'Document Sequence',
      actor: 'Super Administrator',
      scenarioType: 'NORMAL',
      title: 'Konfigurasi Penomoran Dokumen Otomatis (Document Sequence Reset Cycle)',
      description: 'Mengatur pola penomoran otomatis faktur (INV), pesanan penjualan (SO), dan pesanan pembelian (PO) dengan siklus reset bulanan / tahunan.',
      preconditions: 'Menu Pengaturan Organisasi > Penomoran Dokumen.',
      steps: '1. Masuk menu Penomoran Dokumen\n2. Atur format Invoice: "INV/{YYYY}/{MM}/{SEQ:5}" dengan Reset Cycle: MONTHLY\n3. Atur format SO: "SO/{YYYY}/{SEQ:4}" dengan Reset Cycle: YEARLY\n4. Simpan konfigurasi',
      testData: 'Format INV: INV/2026/10/00001, Reset Cycle: MONTHLY',
      expectedResult: 'Konfigurasi tersimpan, transaksi baru menghasilkan nomor urut sesuai format yang telah ditentukan.',
      passCriteria: 'Tabel document_sequences menyimpan prefix, padding digits, dan reset cycle dengan benar.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-007',
      module: '1. Master Data',
      subProcess: 'Tax Configuration',
      actor: 'Finance & Tax Admin',
      scenarioType: 'NORMAL',
      title: 'Konfigurasi Pajak PPN 11% (Inclusive vs Exclusive & Scope)',
      description: 'Menetapkan pengaturan tarif pajak PPN 11% dengan opsi Inclusive (harga sudah termasuk pajak) atau Exclusive (pajak ditambahkan di akhir).',
      preconditions: 'Menu Pengaturan > Pajak.',
      steps: '1. Buka menu Pajak > Tambah Tarif Pajak\n2. Masukkan Nama: "PPN 11%", Kode: "PPN11", Tarif: 11%\n3. Pilih Type: "EXCLUSIVE", Scope: "BOTH" (Berlaku untuk Penjualan & Pembelian)\n4. Jadikan sebagai Default Sales Tax\n5. Klik Simpan',
      testData: 'Tarif: 11%, Scope: BOTH, Type: EXCLUSIVE',
      expectedResult: 'Pajak PPN 11% tersimpan dan otomatis menjadi acuan default pada form pesanan penjualan dan pembelian.',
      passCriteria: 'Tax rate aktif dan terikat ke organisasi.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-008',
      module: '1. Master Data',
      subProcess: 'Customer TOP & Credit Limit',
      actor: 'Admin Penjualan / CRM Specialist',
      scenarioType: 'NORMAL',
      title: 'Pendaftaran Pelanggan B2B dengan Plafon Kredit & Fasilitas TOP Valid',
      description: 'Mendaftarkan akun pelanggan grosir / B2B dengan izin pembelian tempo (Terms of Payment: NET_30) dan plafon kredit Rp 25.000.000.',
      preconditions: 'Menu Kontak > Pelanggan.',
      steps: '1. Klik "+ Tambah Pelanggan"\n2. Isi Nama: "CV Maju Retail", No Telp, Email, Alamat Pengiriman\n3. Centang opsi "Izinkan Fasilitas Pembelian Tempo (TOP)"\n4. Pilih Syarat Pembayaran: "NET_30" (Jatuh tempo 30 hari)\n5. Masukkan Plafon Kredit (Credit Limit): Rp 25.000.000\n6. Simpan Pelanggan',
      testData: 'Nama: CV Maju Retail, TOP: NET_30, Credit Limit: Rp 25.000.000',
      expectedResult: 'Pelanggan berhasil didaftarkan dan memiliki atribut paymentTerm "NET_30" serta creditLimit Rp 25.000.000.',
      passCriteria: 'Pelanggan muncul pada dropdown seleksi Pesanan Penjualan TOP.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-009',
      module: '1. Master Data',
      subProcess: 'Customer Status Guard',
      actor: 'Credit Controller / Finance Manager',
      scenarioType: 'NORMAL',
      title: 'Pemblokiran Pelanggan Bermasalah (Status BLOCKED)',
      description: 'Mengubah status pelanggan menjadi BLOCKED untuk mencegah pembuatan pesanan penjualan baru akibat riwayat kredit macet.',
      preconditions: 'Pelanggan memiliki faktur tertunggak > 90 hari.',
      steps: '1. Buka detail Pelanggan "Toko Sinar Rejeki"\n2. Klik Edit Status Pelanggan\n3. Ubah status dari ACTIVE menjadi BLOCKED\n4. Masukkan Catatan: "Penangguhan fasilitas kredit karena keterlambatan pelunasan faktur INV-089"\n5. Klik Simpan Perubahan',
      testData: 'Status: BLOCKED',
      expectedResult: 'Status pelanggan berubah menjadi BLOCKED. Sistem akan mencegah transaksi baru atas nama pelanggan ini.',
      passCriteria: 'Field status pada tabel customers tersimpan sebagai BLOCKED.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-010',
      module: '1. Master Data',
      subProcess: 'Supplier Management',
      actor: 'Staff Pengadaan (Procurement Staff)',
      scenarioType: 'NORMAL',
      title: 'Pendaftaran Pemasok / Vendor Baru dengan Nomor Rekening & Syarat Pembayaran',
      description: 'Mendaftarkan mitra vendor baru dengan detail syarat pembayaran TOP (NET_14) dan nomor rekening bank untuk pelunasan utang.',
      preconditions: 'Menu Kontak > Pemasok / Supplier.',
      steps: '1. Klik "+ Tambah Pemasok"\n2. Masukkan Nama: "PT Sumber Pangan Sejahtera", PIC: Budi Santoso, Telepon\n3. Pilih Default Term of Payment: "NET_14"\n4. Isi No Rekening: BCA 882019281 a.n PT Sumber Pangan Sejahtera\n5. Klik Simpan Pemasok',
      testData: 'Nama: PT Sumber Pangan Sejahtera, TOP: NET_14, Bank: BCA',
      expectedResult: 'Data vendor tersimpan dan siap dipilih pada pembuatan Purchase Order.',
      passCriteria: 'Record supplier tersimpan dengan status ACTIVE.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-011',
      module: '1. Master Data',
      subProcess: 'User & Outlet Assignment',
      actor: 'Super Administrator',
      scenarioType: 'NORMAL',
      title: 'Penambahan User Kasir Baru, Penugasan Outlet & Pengaturan PIN Otorisasi',
      description: 'Mendaftarkan staf kasir baru, menetapkan izin hanya di Outlet Grand Indonesia, dan mengatur PIN kasir 6 digit.',
      preconditions: 'Menu Perusahaan > Pengguna.',
      steps: '1. Klik "+ Tambah Pengguna"\n2. Masukkan Nama, Email, Password, dan Peran: "Kasir (Cashier)"\n3. Pilih Penugasan Outlet: "Grand Indonesia" (Hanya outlet ini)\n4. Atur PIN Kasir / Supervisor: "123456"\n5. Simpan Pengguna',
      testData: 'Role: CASHIER, Outlet: Grand Indonesia, PIN: 123456',
      expectedResult: 'User berhasil dibuat. Saat kasir login, kasir hanya dapat melihat dan bertransaksi pada outlet yang ditugaskan.',
      passCriteria: 'Relasi user_outlets dan hash password/PIN tersimpan dengan aman.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-012',
      module: '1. Master Data',
      subProcess: 'User Status Guard',
      actor: 'Super Administrator',
      scenarioType: 'BAD SCENARIO',
      title: 'Penonaktifan Akun Kasir saat Sedang Membuka Shift Kasir Aktif',
      description: 'Mencegah penonaktifan staf kasir jika kasir bersangkutan sedang memiliki sesi shift yang masih OPEN di POS.',
      preconditions: 'Kasir "Rina" sedang bertugas dan shift POS berstatus OPEN.',
      steps: '1. Masuk menu Pengguna > Edit Kasir "Rina"\n2. Ubah status menjadi INACTIVE atau SUSPENDED\n3. Klik Simpan',
      testData: 'User ID Rina (Sesi POS: OPEN)',
      expectedResult: 'Sistem menolak dengan pesan error: "Gagal menonaktifkan pengguna: Staf kasir sedang membuka sesi kasir aktif. Kasir wajib melakukan closing shift kasir terlebih dahulu".',
      passCriteria: 'Akun kasir tetap ACTIVE sampai closing shift selesai.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-MD-013',
      module: '1. Master Data',
      subProcess: 'RBAC Permission Matrix',
      actor: 'Super Administrator / IT Security',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Peran Kustom (Custom Role) dengan 54 Hak Akses Granular',
      description: 'Membuat peran khusus "Supervisor Toko" yang memiliki hak otorisasi void & diskon, namun dibatasi tidak dapat melihat laporan laba rugi.',
      preconditions: 'Menu Perusahaan > Peran & Hak Akses.',
      steps: '1. Klik "+ Tambah Peran"\n2. Beri Nama: "Supervisor Toko"\n3. Centang permission: pos:void, pos:discount, inventory:read, sales:read\n4. Hapus centang permission: reports:margin (Laba Rugi) dan settings:manage\n5. Simpan Peran',
      testData: 'Nama Peran: Supervisor Toko, Hak Akses Otorisasi Aktif, Margin Nonaktif',
      expectedResult: 'Peran baru tersimpan pada tabel roles dengan relasi role_permissions yang sesuai matriks.',
      passCriteria: 'User dengan peran ini tidak memiliki akses ke endpoint /reports/margin (HTTP 403 Forbidden).',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 2: KATALOG PRODUK, MULTI-SATUAN (UOM), VARIAN & BATCH EXPIRE
    // -----------------------------------------------------------------------
    {
      id: 'UAT-CAT-001',
      module: '2. Katalog & Produk',
      subProcess: 'Product Creation',
      actor: 'Admin Katalog (Catalog Specialist)',
      scenarioType: 'NORMAL',
      title: 'Registrasi Produk Storable Baru dengan Barcode, Kategori & Brand',
      description: 'Menambahkan master barang persediaan baru dengan kode SKU, Barcode EAN-13, Kategori Minuman, dan Brand Nestle.',
      preconditions: 'Kategori dan Brand sudah tersedia.',
      steps: '1. Buka menu Katalog > Produk > "+ Tambah Produk"\n2. Masukkan SKU "NES-MILO-200", Barcode "8992761001011", Nama "Milo UHT 200ml"\n3. Tipe Produk: "Storable" (Mengurangi Stok)\n4. Masukkan Harga Beli Standar Rp 4.500 dan Harga Jual Rp 6.000\n5. Klik "Simpan Produk"',
      testData: 'SKU: NES-MILO-200, Barcode: 8992761001011, Harga: Rp 6.000',
      expectedResult: 'Produk berhasil didaftarkan dan langsung muncul pada pencarian katalog kasir.',
      passCriteria: 'Record masuk ke tabel products dengan status ACTIVE.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-002',
      module: '2. Katalog & Produk',
      subProcess: 'Barcode Guard',
      actor: 'Admin Katalog (Catalog Specialist)',
      scenarioType: 'BAD SCENARIO',
      title: 'Registrasi Produk dengan Barcode Duplikat',
      description: 'Memastikan sistem menolak penyimpanan produk baru yang menggunakan barcode yang sudah dipakai produk lain.',
      preconditions: 'Barcode "8992761001011" sudah terdaftar pada Milo UHT 200ml.',
      steps: '1. Buka modal Tambah Produk\n2. Masukkan SKU baru "NES-DANCOW-200" tapi masukkan Barcode sama "8992761001011"\n3. Klik "Simpan Produk"',
      testData: 'Barcode: 8992761001011 (duplikat)',
      expectedResult: 'Validasi form menolak dengan pesan error: "Barcode sudah terdaftar pada produk Milo UHT 200ml. Barcode harus unik".',
      passCriteria: 'Prisma unique constraint pada kolom barcode aktif dan ditangani tanpa error 500.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-003',
      module: '2. Katalog & Produk',
      subProcess: 'Multi-UOM Conversion',
      actor: 'Admin Katalog (Catalog Specialist)',
      scenarioType: 'NORMAL',
      title: 'Konfigurasi Multi-Satuan (UOM Conversion: 1 DUS = 24 PCS, 1 BOX = 12 PCS)',
      description: 'Menetapkan konversi satuan bertingkat agar produk dapat dibeli dari supplier dalam satuan DUS dan dijual per PCS atau per DUS di kasir.',
      preconditions: 'Produk Milo UHT 200ml memiliki satuan dasar "PCS".',
      steps: '1. Buka tab Satuan / UOM pada form produk Milo\n2. Tambahkan Satuan Konversi 1: Nama "DUS", Rasio: 24 (1 DUS = 24 PCS)\n3. Tambahkan Satuan Konversi 2: Nama "PACK", Rasio: 6 (1 PACK = 6 PCS)\n4. Masukkan Barcode khusus untuk satuan DUS: "8992761001099"\n5. Simpan pengaturan satuan',
      testData: 'Base UOM: PCS, Conversion: 1 DUS = 24 PCS',
      expectedResult: 'Konversi multi-satuan tersimpan. Saat kasir memindai barcode DUS, sistem otomatis menghitung 24 PCS.',
      passCriteria: 'Tabel product_uom_conversions menyimpan rasio konversi akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-004',
      module: '2. Katalog & Produk',
      subProcess: 'Tiered Pricing by UOM',
      actor: 'Admin Katalog & Harga',
      scenarioType: 'NORMAL',
      title: 'Konfigurasi Harga Jual Khusus Berdasarkan Satuan UOM (Harga Grosir DUS)',
      description: 'Menetapkan bahwa pembelian 1 DUS (24 PCS) memiliki harga Rp 132.000 (@ Rp 5.500/pcs), lebih murah dibanding harga eceran satuan Rp 6.000/pcs.',
      preconditions: 'Konversi UOM DUS = 24 PCS aktif.',
      steps: '1. Buka tab Harga Jual pada produk Milo\n2. Atur Harga Satuan Dasar (PCS): Rp 6.000\n3. Atur Harga Satuan Khusus (DUS): Rp 132.000\n4. Simpan pengaturan harga',
      testData: 'Harga Eceran: Rp 6.000/PCS, Harga Grosir: Rp 132.000/DUS',
      expectedResult: 'Saat transaksi kasir atau pesanan penjualan memilih satuan DUS, harga otomatis terpasang Rp 132.000.',
      passCriteria: 'Kalkulasi subtotal menggunakan harga spesifik satuan yang dipilih.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-005',
      module: '2. Katalog & Produk',
      subProcess: 'Batch & Expiry Tracking',
      actor: 'Admin Katalog (Catalog Specialist)',
      scenarioType: 'NORMAL',
      title: 'Registrasi Produk dengan Pelacakan Batch / Lot & Tanggal Kedaluwarsa Wajib',
      description: 'Mengaktifkan fitur pelacakan tanggal kadaluwarsa pada produk farmasi / makanan basah sehingga setiap mutasi masuk wajib mencatat nomor batch dan tanggal exp.',
      preconditions: 'Kategori Produk Farmasi / Makanan.',
      steps: '1. Buka Tambah Produk: "Obat Paracetamol Sirup 60ml"\n2. Centang opsi: "Wajib Pelacakan Nomor Batch & Tanggal Kedaluwarsa (Batch/Lot Tracking)"\n3. Tetapkan Kebijakan Alokasi: "FEFO (First Expired First Out)"\n4. Simpan Produk',
      testData: 'Produk: Paracetamol Sirup, Batch Tracking: ACTIVE, Policy: FEFO',
      expectedResult: 'Produk terdaftar dengan flag requiresBatch = true. Setiap penerimaan PO wajib menginput nomor batch & tanggal kedaluwarsa.',
      passCriteria: 'Flag batch tracking tersimpan di database.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-006',
      module: '2. Katalog & Produk',
      subProcess: 'Service & Non-Storable Product',
      actor: 'Kasir POS / Sales Officer',
      scenarioType: 'NORMAL',
      title: 'Penjualan Produk Non-Storable / Service (Jasa Titip / Ongkir) Tanpa Pengurangan Stok',
      description: 'Memastikan item jasa (Service / Non-Storable) dapat dijual di kasir dan dicetak pada struk tanpa memeriksa saldo inventori gudang.',
      preconditions: 'Produk Jasa "Biaya Kirim Kilat" berstatus NON_STORABLE / SERVICE.',
      steps: '1. Pada POS Kasir, tambahkan item "Biaya Kirim Kilat" senilai Rp 20.000\n2. Selesaikan transaksi tunai\n3. Cek kartu stok gudang untuk produk tersebut',
      testData: 'Item: Biaya Kirim Kilat (Rp 20.000, Tipe: SERVICE)',
      expectedResult: 'Transaksi berhasil, struk tercetak, dan kartu stok gudang tidak mengalami mutasi keluar (stok tidak berkurang).',
      passCriteria: 'Tabel stock_movements tidak mencatat pengurangan stok untuk produk tipe SERVICE.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-007',
      module: '2. Katalog & Produk',
      subProcess: 'Combo / Bundle Product',
      actor: 'Admin Katalog & Promosi',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Produk Paket / Combo (Bundle Item: 1 Paket = 1 Kopi + 1 Roti)',
      description: 'Menambahkan produk combo yang terdiri dari komponen item storable individual, sehingga saat combo terjual stok masing-masing komponen otomatis terpotong.',
      preconditions: 'Produk Kopi Americano (Stok: 50) dan Roti Croissant (Stok: 30) aktif.',
      steps: '1. Tambah Produk Baru > Tipe: "COMBO / BUNDLE"\n2. Beri Nama: "Paket Sarapan Pagi", Harga Paket: Rp 35.000\n3. Masukkan Komponen: 1 Pcs Kopi Americano + 1 Pcs Roti Croissant\n4. Simpan Paket Combo\n5. Jual 2 Paket Sarapan Pagi di kasir',
      testData: 'Paket Sarapan Pagi (1 Kopi + 1 Croissant), Qty Terjual: 2 Paket',
      expectedResult: 'Transaksi sukses. Stok Kopi Americano berkurang -2 Pcs dan stok Roti Croissant berkurang -2 Pcs di kartu stok.',
      passCriteria: 'Pemotongan stok komponen combo berjalan atomik dalam satu transaksi database.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-008',
      module: '2. Katalog & Produk',
      subProcess: 'Reorder Point Alert',
      actor: 'Admin Katalog / Inventory Specialist',
      scenarioType: 'NORMAL',
      title: 'Pengaturan Batas Minimum Stok (Reorder Point Alert) untuk Peringatan Restock',
      description: 'Menetapkan batas minimum persediaan (Min Stock: 10 Pcs). Saat stok turun di bawah batas, sistem otomatis memunculkan peringatan stok kritis.',
      preconditions: 'Produk Beras Premium 5kg saat ini memiliki stok 12 Pcs.',
      steps: '1. Buka edit produk Beras Premium 5kg\n2. Isi Minimum Stock: 10 Pcs, Maximum Stock: 100 Pcs\n3. Lakukan penjualan kasir sebanyak 5 Pcs (Sisa stok menjadi 7 Pcs)\n4. Buka menu Laporan Stok Kritis / Dashboard',
      testData: 'Min Stock: 10 Pcs, Stok Akhir: 7 Pcs',
      expectedResult: 'Produk Beras Premium muncul di daftar peringatan "Stok Kritis / Perlu Reorder" dengan badge merah.',
      passCriteria: 'Query reorder alert menampilkan item yang on-hand <= min_stock.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-009',
      module: '2. Katalog & Produk',
      subProcess: 'Product Price Guard',
      actor: 'Admin Katalog (Catalog Specialist)',
      scenarioType: 'BAD SCENARIO',
      title: 'Input Produk dengan Harga Jual Kurang dari Nol atau Kosong',
      description: 'Mencegah pendaftaran produk dengan harga jual bernilai negatif atau tidak diisi.',
      preconditions: 'Form pendaftaran produk baru.',
      steps: '1. Buka form Tambah Produk\n2. Isi nama produk, lalu masukkan Harga Jual: -5000\n3. Klik Simpan Produk',
      testData: 'Harga Jual: -5000 (negatif)',
      expectedResult: 'Sistem menolak dengan validasi: "Harga jual produk tidak boleh kurang dari 0". Form tidak dapat disubmit.',
      passCriteria: 'Validasi angka positif pada DTO backend aktif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CAT-010',
      module: '2. Katalog & Produk',
      subProcess: 'Product Deletion Guard',
      actor: 'Admin Katalog (Catalog Specialist)',
      scenarioType: 'BAD SCENARIO',
      title: 'Penghapusan Master Produk yang Sudah Memiliki Riwayat Transaksi Penjualan',
      description: 'Mencegah penghapusan permanen (Hard Delete) pada produk yang sudah tercatat pada faktur penjualan atau kartu stok.',
      preconditions: 'Produk Milo UHT sudah memiliki 10 riwayat transaksi penjualan.',
      steps: '1. Masuk menu Produk > Klik tombol Hapus pada Milo UHT\n2. Konfirmasi penghapusan pada dialog',
      testData: 'Produk ID Milo (Memiliki relasi di sales_order_lines)',
      expectedResult: 'Sistem menolak penghapusan dengan pesan: "Produk tidak dapat dihapus karena sudah memiliki riwayat transaksi penjualan. Gunakan opsi Nonaktifkan (Archive/Deactivate)".',
      passCriteria: 'Foreign key integrity terjaga, data audit finansial tidak korup.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 3: DISKON, PROMO ENGINE & LOYALITAS MEMBER
    // -----------------------------------------------------------------------
    {
      id: 'UAT-PRM-001',
      module: '3. Loyalitas & Promo',
      subProcess: 'Promotion Simulator',
      actor: 'Marketing Admin / Store Manager',
      scenarioType: 'NORMAL',
      title: 'Pengujian Aturan Promo Menggunakan Simulator Promo Sebelum Diterbitkan',
      description: 'Menguji skenario promo diskon 15% pada keranjang simulasi di menu Simulator Promo untuk memverifikasi kalkulasi diskon sebelum promo diaktifkan.',
      preconditions: 'Menu Promosi > Simulator Promo.',
      steps: '1. Buka menu Promosi > Simulator Promo\n2. Pilih aturan promo: "Diskon Belanja Akhir Pekan 15%"\n3. Masukkan produk simulasi senilai Rp 200.000 ke keranjang uji\n4. Klik "Jalankan Simulasi Kalkulasi"',
      testData: 'Nilai Keranjang Uji: Rp 200.000, Diskon Diharapkan: Rp 30.000',
      expectedResult: 'Simulator menampilkan rincian: Diskon Terhitung Rp 30.000, Total Akhir Rp 170.000, dan daftar aturan promo yang aktif.',
      passCriteria: 'Mesin kalkulasi promo memberikan hasil identik dengan aturan yang didefinisikan.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-002',
      module: '3. Loyalitas & Promo',
      subProcess: 'Volume Tiered Discount',
      actor: 'Marketing Admin',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Promo Diskon Persentase Bertingkat Berdasarkan Kuantitas (Volume Tier)',
      description: 'Menerapkan diskon bertingkat: Pembelian 5-9 Pcs diskon 5%, pembelian >= 10 Pcs diskon 10%.',
      preconditions: 'Aturan promo Tiered Volume dibuat dan berstatus ACTIVE.',
      steps: '1. Di POS Kasir, scan produk terkait sebanyak 10 Pcs @ Rp 20.000 (Subtotal Rp 200.000)\n2. Periksa baris diskon yang tertera di keranjang kasir',
      testData: 'Qty: 10 Pcs, Diskon Tier: 10% (Rp 20.000)',
      expectedResult: 'Sistem otomatis mengaplikasikan diskon 10% sebesar Rp 20.000. Total belanja menjadi Rp 180.000.',
      passCriteria: 'Promotion engine mengevaluasi kuantiti baris keranjang secara otomatis.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-003',
      module: '3. Loyalitas & Promo',
      subProcess: 'Buy X Get Y (BXGY)',
      actor: 'Marketing Admin',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Promo Beli X Gratis Y (Buy 2 Get 1 Free)',
      description: 'Setiap pembelian 2 Pcs Sabun Mandi otomatis mendapatkan gratis 1 Pcs sabun mandi yang sama (potongan 100% pada item ke-3).',
      preconditions: 'Promo Beli 2 Gratis 1 aktif.',
      steps: '1. Masukkan 3 Pcs Sabun Mandi @ Rp 15.000 ke keranjang kasir\n2. Amati kalkulasi diskon otomatis',
      testData: 'Item: 3 Pcs Sabun Mandi @ Rp 15.000',
      expectedResult: 'Item ke-3 otomatis mendapatkan potongan diskon Rp 15.000 (Free). Total yang harus dibayar adalah Rp 30.000 untuk 3 Pcs.',
      passCriteria: 'Aturan BXGY memotong nilai 1 item terendah.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-004',
      module: '3. Loyalitas & Promo',
      subProcess: 'Voucher Code Application',
      actor: 'Marketing Admin',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Kupon Voucher Kode Unik dengan Minimum Belanja & Kuota Penggunaan',
      description: 'Membuat kupon voucher "HEMAT50K" (Potongan Rp 50.000 dengan minimum belanja Rp 250.000, kuota pemakaian: 100 kali).',
      preconditions: 'Voucher HEMAT50K aktif di sistem.',
      steps: '1. Di POS Kasir, isi keranjang belanja senilai Rp 300.000\n2. Klik tombol "Kupon / Voucher"\n3. Masukkan kode voucher "HEMAT50K" lalu klik Terapkan\n4. Selesaikan transaksi',
      testData: 'Kode: HEMAT50K, Min Belanja: Rp 250.000, Kuota: 100',
      expectedResult: 'Voucher valid, total belanja terpotong Rp 50.000 menjadi Rp 250.000. Sisa kuota voucher berkurang dari 100 menjadi 99.',
      passCriteria: 'Tabel voucher_usages mencatat penggunaan voucher oleh orderId terkait.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-005',
      module: '3. Loyalitas & Promo',
      subProcess: 'Voucher Guard',
      actor: 'Kasir POS & Pelanggan',
      scenarioType: 'BAD SCENARIO',
      title: 'Input Kode Voucher yang Sudah Kedaluwarsa atau Kuota Habis di Kasir',
      description: 'Menguji proteksi saat kasir memasukkan kupon voucher yang tanggal berlakunya sudah lewat atau kuotanya sudah habis terpakai.',
      preconditions: 'Voucher "EXPIRED10" memiliki tanggal berakhir kemarin.',
      steps: '1. Pada keranjang kasir, klik Kupon Voucher\n2. Masukkan kode "EXPIRED10"\n3. Klik Terapkan',
      testData: 'Kode Voucher Expired',
      expectedResult: 'Sistem menolak dengan pesan error: "Kode voucher tidak valid atau telah melewati masa berlaku". Total keranjang tidak berubah.',
      passCriteria: 'Promotion engine memvalidasi startDate, endDate, dan maxUsage secara ketat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-006',
      module: '3. Loyalitas & Promo',
      subProcess: 'Member Registration & Tiering',
      actor: 'Kasir POS & Pelanggan Member',
      scenarioType: 'NORMAL',
      title: 'Registrasi Member Baru & Peringkat Level Loyalitas (Silver, Gold, Platinum)',
      description: 'Mendaftarkan pelanggan sebagai anggota program loyalitas dengan tingkatan Silver secara langsung dari layar kasir.',
      preconditions: 'Kasir dalam sesi POS aktif.',
      steps: '1. Klik tombol "Pelanggan / Member" > "+ Registrasi Member Baru"\n2. Masukkan Nama "Budi Hartono", No HP "081299998888", Email\n3. Pilih Tier Awal: "Silver"\n4. Simpan Member',
      testData: 'Nama: Budi Hartono, No HP: 081299998888, Tier: Silver',
      expectedResult: 'Member terdaftar dengan saldo poin 0 dan tier Silver. Member langsung terpilih pada keranjang transaksi kasir.',
      passCriteria: 'Record customer terhubung ke entitas loyalty_members.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-007',
      module: '3. Loyalitas & Promo',
      subProcess: 'Point Accumulation',
      actor: 'Kasir POS & Pelanggan Member',
      scenarioType: 'NORMAL',
      title: 'Akumulasi Poin Member Otomatis dari Transaksi Kasir POS (1 Poin per Rp 10.000)',
      description: 'Memastikan transaksi belanja member otomatis menambah saldo poin loyalitas sesuai aturan kelipatan belanja.',
      preconditions: 'Member Budi Hartono memiliki saldo awal 50 poin. Aturan: Rp 10.000 = 1 Poin.',
      steps: '1. Pilih member Budi Hartono di kasir\n2. Scan item belanja dengan total nilai Rp 200.000\n3. Selesaikan pembayaran tunai lunas\n4. Periksa saldo poin member pasca transaksi',
      testData: 'Belanja: Rp 200.000 -> Poin Didapat: +20 Poin',
      expectedResult: 'Transaksi berhasil. Saldo poin member bertambah 20 poin menjadi 70 poin. Struk mencetak poin yang diperoleh dan total poin terkini.',
      passCriteria: 'Tabel loyalty_point_ledgers mencatat mutasi EARN sebesar +20.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-008',
      module: '3. Loyalitas & Promo',
      subProcess: 'Point Redemption',
      actor: 'Kasir POS & Pelanggan Member',
      scenarioType: 'NORMAL',
      title: 'Penukaran (Redeem) Poin Loyalitas Member Sebagai Potongan Belanja di Kasir',
      description: 'Member menukarkan 50 poin loyalitas yang dimilikinya untuk memotong tagihan belanja sebesar Rp 50.000 (1 Poin = Rp 1.000).',
      preconditions: 'Member memiliki 70 poin aktif.',
      steps: '1. Pilih member di kasir dengan total belanja Rp 150.000\n2. Klik "Tukar Poin Member"\n3. Masukkan 50 Poin untuk ditukarkan\n4. Amati potongan pada total belanja\n5. Selesaikan pembayaran sisa Rp 100.000',
      testData: 'Redeem: 50 Poin = Potongan Rp 50.000',
      expectedResult: 'Total tagihan berkurang Rp 50.000 menjadi Rp 100.000. Saldo poin member berkurang menjadi 20 poin.',
      passCriteria: 'Mutasi REDEEM tercatat di ledger poin dan order menyimpan loyaltyDiscountAmount.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-009',
      module: '3. Loyalitas & Promo',
      subProcess: 'Point Guard',
      actor: 'Kasir POS',
      scenarioType: 'BAD SCENARIO',
      title: 'Penukaran Poin Melebihi Saldo Poin Member yang Tersedia',
      description: 'Mencegah kasir menginput penukaran poin melebihi saldo yang dimiliki oleh pelanggan.',
      preconditions: 'Member hanya memiliki saldo 20 poin.',
      steps: '1. Pada modal Tukar Poin Kasir, ketik nominal penukaran: 100 Poin\n2. Klik Terapkan Tukar Poin',
      testData: 'Redeem Input: 100 Poin vs Saldo Tersedia: 20 Poin',
      expectedResult: 'Sistem memblokir penukaran dengan pesan error: "Poin tidak mencukupi. Saldo poin member saat ini hanya 20 poin". Form ditolak.',
      passCriteria: 'Validasi saldo poin mencegah saldo poin negatif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRM-010',
      module: '3. Loyalitas & Promo',
      subProcess: 'Point Rollback on Void',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'NORMAL',
      title: 'Pengembalian Saldo Poin Otomatis (Point Rollback 2-Way) saat Transaksi Kasir di-Void',
      description: 'Saat transaksi yang menggunakan penukaran poin dan memperoleh poin di-void oleh supervisor, saldo poin yang di-redeem dikembalikan ke member dan poin yang diperoleh dibatalkan.',
      preconditions: 'Order ORD-101 menggunakan 50 poin redeem dan memperoleh 10 poin baru.',
      steps: '1. Supervisor melakukan Void Order ORD-101 dengan input PIN Supervisor dan alasan valid\n2. Selesaikan proses void\n3. Periksa saldo poin member',
      testData: 'Order di-void: Rollback Redeem +50 Poin, Cancel Earn -10 Poin',
      expectedResult: 'Saldo poin member pulih secara akurat (+50 poin yang pernah ditukar dikembalikan, dan +10 poin baru ditarik kembali).',
      passCriteria: 'Audit trail loyalty ledger mencatat pembalikan mutasi poin secara otomatis.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 4: TRANSAKSI KASIR POS (CORE POS)
    // -----------------------------------------------------------------------
    {
      id: 'UAT-POS-001',
      module: '4. Kasir POS',
      subProcess: 'Open Shift & Float',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Buka Sesi Kasir (Open Shift) dengan Input Modal Awal (Cash Float)',
      description: 'Kasir membuka shift baru di awal jam kerja dan menginput modal kas laci sebesar Rp 200.000.',
      preconditions: 'Register POS dalam status CLOSED.',
      steps: '1. Buka aplikasi POS Kasir\n2. Klik tombol "Buka Shift Kasir"\n3. Masukkan Nominal Modal Awal (Cash Float): Rp 200.000\n4. Klik "Konfirmasi Buka Shift"',
      testData: 'Modal Awal: Rp 200.000',
      expectedResult: 'Sesi kasir berstatus OPEN. Layar register kasir aktif dan siap melayani transaksi penjualan.',
      passCriteria: 'Record pos_sessions terbuat dengan openingCash = 200000 dan status OPEN.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-002',
      module: '4. Kasir POS',
      subProcess: 'Session Guard',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'BAD SCENARIO',
      title: 'Transaksi Kasir Ditolak Sebelum Membuka Sesi Shift',
      description: 'Mencegah pemindaian produk atau transaksi checkout jika kasir belum membuka sesi shift kerja.',
      preconditions: 'Register POS dalam keadaan CLOSED (Belum open shift).',
      steps: '1. Coba lakukan scan barcode produk atau klik item katalog\n2. Amati respon antarmuka kasir',
      testData: 'Percobaan transaksi tanpa sesi aktif',
      expectedResult: 'Sistem menampilkan modal pemberitahuan: "Sesi kasir belum dibuka. Silakan masukkan modal awal dan buka shift terlebih dahulu". Transaksi diblokir.',
      passCriteria: 'Endpoint POS menolak request jika tidak ada posSessionId aktif (HTTP 400/403).',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-003',
      module: '4. Kasir POS',
      subProcess: 'Barcode Scanning',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pemindaian Barcode Produk Cepat Menggunakan Barcode Scanner USB',
      description: 'Kasir memindai barcode produk berturut-turut secara cepat; keranjang otomatis menambahkan produk dan menambah kuantitas jika di-scan ulang.',
      preconditions: 'Sesi shift aktif.',
      steps: '1. Pindai barcode Milo UHT "8992761001011"\n2. Pindai barcode yang sama sekali lagi\n3. Pindai barcode Roti Sari Roti "8991001200112"',
      testData: 'Scan 2x Milo + 1x Sari Roti',
      expectedResult: 'Keranjang belanja memuat Milo Qty: 2 Pcs dan Sari Roti Qty: 1 Pcs dengan subtotal terhitung akurat dan cepat tanpa jeda.',
      passCriteria: 'Input barcode scanner dengan suffix Enter ditangani mulus.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-004',
      module: '4. Kasir POS',
      subProcess: 'Barcode Guard',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'BAD SCENARIO',
      title: 'Pemindaian Barcode Produk yang Belum Terdaftar di Master Data',
      description: 'Menguji respon sistem kasir saat memindai barcode asing yang tidak tercatat di database produk.',
      preconditions: 'Barcode "9999999999999" tidak ada di master produk.',
      steps: '1. Pindai barcode "9999999999999" pada form kasir',
      testData: 'Barcode tidak terdaftar',
      expectedResult: 'Muncul bunyi peringatan beep error dan toast notifikasi merah: "Produk dengan barcode 9999999999999 tidak ditemukan". Keranjang belanja tidak berubah.',
      passCriteria: 'Aplikasi kasir tetap stabil dan tidak hang/crash.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-005',
      module: '4. Kasir POS',
      subProcess: 'FEFO Allocation (Same Item Diff Expiry)',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Penjualan Item Sama dengan 2 Batch Berbeda Tanggal Kedaluwarsa (Auto-split FEFO)',
      description: 'Toko memiliki Susu UHT dengan 2 batch: Batch A (Exp: 10 Nov 2026, Stok: 3 pcs) dan Batch B (Exp: 20 Des 2026, Stok: 10 pcs). Kasir menjual 5 Pcs. Sistem harus otomatis membagi alokasi: 3 pcs dari Batch A dan 2 pcs dari Batch B.',
      preconditions: 'Stok Susu UHT memiliki 2 batch berbeda tanggal kedaluwarsa sesuai skenario.',
      steps: '1. Tambahkan Susu UHT sebanyak 5 Pcs ke keranjang belanja kasir\n2. Klik Pembayaran dan selesaikan transaksi\n3. Periksa rincian kartu stok dan alokasi batch pada pesanan',
      testData: 'Permintaan: 5 Pcs. Batch A (Exp terdekat): 3 Pcs, Batch B: 2 Pcs',
      expectedResult: 'Sistem otomatis membagi (auto-split) pengurangan stok: 3 Pcs terpotong dari Batch A (stok habis menjadi 0) dan 2 Pcs terpotong dari Batch B (sisa 8 pcs) berdasarkan aturan FEFO.',
      passCriteria: 'Tabel sales_order_lines atau batch_allocations mencatat lotId dan exp date akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-006',
      module: '4. Kasir POS',
      subProcess: 'Manual Lot Override',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pemilihan Manual Batch Lot Tertentu atas Permintaan Khusus Pelanggan',
      description: 'Pelanggan secara spesifik meminta batch dengan masa kadaluwarsa paling jauh (Batch B). Kasir dapat melakukan override pemilihan batch secara manual.',
      preconditions: 'Produk memiliki opsi pemilihan lot manual di kasir.',
      steps: '1. Klik ikon opsi lot pada baris item Susu UHT di keranjang\n2. Pilih manual "Batch B (Exp: 20 Des 2026)"\n3. Masukkan Qty: 2 Pcs\n4. Selesaikan transaksi',
      testData: 'Manual select Batch B (Bukan batch paling awal exp)',
      expectedResult: 'Transaksi berhasil memotong stok spesifik dari Batch B sebanyak 2 Pcs tanpa memotong Batch A.',
      passCriteria: 'LotId yang dipilih manual tersimpan pada record transaksi.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-007',
      module: '4. Kasir POS',
      subProcess: 'Hold Cart',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Gantung Transaksi (Hold Cart) saat Pelanggan Menambah Barang Lain',
      description: 'Kasir menyimpan sementara isi keranjang belanja pelanggan pertama yang sedang mengambil barang tambahan, lalu melayani pelanggan berikutnya tanpa kehilangan data.',
      preconditions: 'Keranjang memuat 3 barang senilai Rp 85.000.',
      steps: '1. Klik tombol "Gantung Transaksi (Hold Cart)"\n2. Masukkan catatan: "Pelanggan Baju Biru"\n3. Klik Konfirmasi Simpan\n4. Amati keranjang kasir',
      testData: 'Hold Cart: 3 item, Label: Pelanggan Baju Biru',
      expectedResult: 'Keranjang kasir kembali kosong dan siap melayani transaksi lain. Muncul indikator badge "1 Keranjang Digantung" di bilah atas kasir.',
      passCriteria: 'Cart disimpan dengan status HOLD di tabel carts/orders.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-008',
      module: '4. Kasir POS',
      subProcess: 'Resume Cart',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Panggil Kembali Keranjang Belanja yang Digantung (Resume Cart) & Selesaikan Pembayaran',
      description: 'Mengembalikan keranjang belanja yang sebelumnya digantung untuk melanjutkan proses penambahan barang dan pembayaran.',
      preconditions: 'Terdapat 1 keranjang berstatus HOLD.',
      steps: '1. Klik menu "Daftar Keranjang Tertunda (Hold List)"\n2. Pilih keranjang "Pelanggan Baju Biru"\n3. Klik "Lanjutkan Transaksi (Resume)"\n4. Tambahkan 1 barang baru lalu selesaikan pembayaran',
      testData: 'Resume Cart Pelanggan Baju Biru',
      expectedResult: 'Seluruh barang sebelumnya kembali tampil utuh di keranjang kasir. Transaksi dapat dilanjutkan hingga checkout lunas.',
      passCriteria: 'Status cart berubah dari HOLD menjadi ACTIVE / CHECKED_OUT.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-009',
      module: '4. Kasir POS',
      subProcess: 'Manual Discount Cashier',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Penerapan Diskon Manual Kasir di Bawah Ambang Batas Wewenang (<= 10%)',
      description: 'Kasir memberikan diskon manual sebesar 5% pada item yang kemasannya sedikit penyok sesuai batas kewenangan kasir (tanpa approval supervisor).',
      preconditions: 'Batas diskon mandiri kasir diatur maksimum 10%.',
      steps: '1. Klik item Milo pada keranjang kasir\n2. Masukkan Diskon Manual: 5%\n3. Klik Terapkan Diskon',
      testData: 'Diskon 5% pada item seharga Rp 10.000 (Diskon: Rp 500)',
      expectedResult: 'Diskon 5% langsung teraplikasi tanpa meminta PIN otorisasi supervisor.',
      passCriteria: 'Subtotal baris berkurang Rp 500, transaksi dapat langsung dibayar.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-010',
      module: '4. Kasir POS',
      subProcess: 'Discount Supervisor Approval',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'NORMAL',
      title: 'Diskon Manual Melebihi Ambang Batas Wewenang (> 20%) Memerlukan PIN Supervisor',
      description: 'Kasir mencoba memberikan diskon manual 25% (di atas wewenang kasir). Sistem mewajibkan verifikasi PIN Supervisor sebelum diskon dapat diterapkan.',
      preconditions: 'Threshold diskon kasir maksimum 10%.',
      steps: '1. Masukkan diskon manual 25% pada keranjang kasir\n2. Muncul modal otorisasi supervisor: "Diskon melebihi wewenang kasir"\n3. Supervisor memasukkan PIN yang benar (misal: 888999) dan memilih alasan "Diskon Kerusakan Kemasan Toko"\n4. Klik "Otorisasi Diskon"',
      testData: 'Diskon: 25%, PIN Supervisor Valid',
      expectedResult: 'Otorisasi berhasil. Diskon 25% teraplikasi pada keranjang belanja, dan nama supervisor tercatat pada audit log transaksi.',
      passCriteria: 'Field authorizedByUserId terisi ID supervisor pada record pesanan.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-011',
      module: '4. Kasir POS',
      subProcess: 'Discount Auth Guard',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'BAD SCENARIO',
      title: 'Diskon Manual Ditolak karena Salah Memasukkan PIN Supervisor',
      description: 'Mencegah pemberian diskon tinggi jika PIN supervisor yang dimasukkan salah.',
      preconditions: 'Modal otorisasi diskon terbuka.',
      steps: '1. Masukkan PIN Supervisor yang salah "000000"\n2. Klik Otorisasi',
      testData: 'PIN Supervisor: 000000 (Salah)',
      expectedResult: 'Sistem menampilkan pesan error: "PIN Supervisor tidak valid. Otorisasi ditolak". Diskon tidak diterapkan ke keranjang.',
      passCriteria: 'Audit log mencatat percobaan otorisasi gagal.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-012',
      module: '4. Kasir POS',
      subProcess: 'Cash Payment & Change',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pembayaran Tunggal Tunai (Cash) dengan Perhitungan Kembalian Akurat',
      description: 'Pelanggan membayar total tagihan Rp 75.000 dengan uang tunai pecahan Rp 100.000. Sistem menghitung kembalian Rp 25.000.',
      preconditions: 'Total belanja keranjang Rp 75.000.',
      steps: '1. Klik tombol "Bayar / Checkout"\n2. Pilih Metode Pembayaran: "Tunai (Cash)"\n3. Masukkan Uang Diterima: Rp 100.000 (atau klik tombol cepat Rp 100.000)\n4. Klik "Selesaikan Transaksi"',
      testData: 'Total: Rp 75.000, Tunai: Rp 100.000, Kembalian: Rp 25.000',
      expectedResult: 'Transaksi lunas seketika. Layar menampilkan kembalian Rp 25.000, laci kas terbuka, dan printer mencetak struk lunas.',
      passCriteria: 'Record sales_payments mencatat amount: 100000, changeAmount: 25000.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-013',
      module: '4. Kasir POS',
      subProcess: 'Cash Payment Guard',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'BAD SCENARIO',
      title: 'Pembayaran Tunai Ditolak karena Nominal Uang Kurang dari Total Tagihan',
      description: 'Mencegah kasir menyelesaikan transaksi pembayaran tunai jika nominal uang yang diterima kurang dari total belanja.',
      preconditions: 'Total belanja Rp 50.000.',
      steps: '1. Pada form pembayaran tunai, masukkan uang diterima: Rp 30.000\n2. Coba klik tombol "Selesaikan Pembayaran"',
      testData: 'Total: Rp 50.000, Diterima: Rp 30.000 (Kurang)',
      expectedResult: 'Tombol bayar dinonaktifkan atau sistem menampilkan pesan error: "Uang pembayaran kurang Rp 20.000. Transaksi tidak dapat diselesaikan".',
      passCriteria: 'Validasi front-end dan backend mencegah transaksi tunai underpaid.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-014',
      module: '4. Kasir POS',
      subProcess: 'Split Multi-Payment',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pembayaran Terpisah Ganda (Multi-Payment: Tunai + QRIS + Kartu Debit)',
      description: 'Pelanggan membayar total belanja Rp 225.000 menggunakan kombinasi 3 metode: Tunai Rp 50.000, QRIS Rp 75.000, dan sisa Rp 100.000 via Kartu Debit EDC BCA.',
      preconditions: 'Total belanja Rp 225.000.',
      steps: '1. Masuk menu Pembayaran > Pilih "Multi-Payment / Split Bayar"\n2. Pembayaran 1: Tunai Rp 50.000 > Klik Tambah Pembayaran\n3. Pembayaran 2: QRIS Rp 75.000 (Input Ref: QRIS-99182)\n4. Pembayaran 3: Debit BCA Rp 100.000 (Input No Kartu / Ref: EDC-4421)\n5. Klik "Selesaikan Transaksi"',
      testData: 'Tunai: Rp 50rb + QRIS: Rp 75rb + Debit: Rp 100rb = Rp 225.000',
      expectedResult: 'Transaksi berhasil lunas. Struk mencetak rincian masing-masing metode pembayaran beserta nomor referensinya secara lengkap.',
      passCriteria: 'Tabel sales_payments memuat 3 baris record payment untuk 1 orderId.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-015',
      module: '4. Kasir POS',
      subProcess: 'Dynamic QRIS Payment',
      actor: 'Kasir POS & Pelanggan E-Wallet',
      scenarioType: 'NORMAL',
      title: 'Pembayaran Non-Tunai Menggunakan Dynamic QRIS dengan Sinkronisasi Status Sukses',
      description: 'Kasir memilih metode QRIS; layar kasir dan layar CFD memunculkan kode QR dinamis sesuai nilai belanja. Setelah pelanggan scan dan membayar via e-wallet, transaksi otomatis terverifikasi lunas.',
      preconditions: 'Koneksi gateway QRIS aktif.',
      steps: '1. Di kasir, klik metode bayar "QRIS"\n2. Sistem men-generate Dynamic QRIS senilai Rp 88.000 di layar dan layar CFD\n3. Simulasikan callback sukses dari penyedia QRIS / klik tombol Verifikasi Pembayaran\n4. Selesaikan transaksi',
      testData: 'QRIS Nominal Rp 88.000',
      expectedResult: 'Status QRIS terverifikasi sukses. Struk tercetak dengan nomor referensi transaksi QRIS unik.',
      passCriteria: 'Status payment tersimpan sebagai COMPLETED dengan method type EWALLET.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-016',
      module: '4. Kasir POS',
      subProcess: 'Void Line Item',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'NORMAL',
      title: 'Pembatalan Baris Item di Keranjang (Void Line Item) dengan PIN Supervisor',
      description: 'Pelanggan membatalkan 1 barang di keranjang sebelum checkout. Kasir melakukan void item dengan memasukkan PIN Supervisor.',
      preconditions: 'Keranjang memiliki 3 produk.',
      steps: '1. Klik ikon tempat sampah / void pada baris item Sabun\n2. Muncul modal otorisasi: masukkan PIN Supervisor yang valid dan pilih alasan: "Pelanggan Batal Membeli"\n3. Klik "Konfirmasi Void"',
      testData: 'Void item Sabun Mandi, PIN Supervisor Valid',
      expectedResult: 'Baris item Sabun terhapus dari keranjang belanja. Subtotal belanja berkurang otomatis. Layar CFD memperbarui keranjang secara real-time.',
      passCriteria: 'Audit log mencatat aktivitas void line item dengan identitas kasir dan supervisor.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-017',
      module: '4. Kasir POS',
      subProcess: 'Full Bill Void & Restock',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'NORMAL',
      title: 'Pembatalan Seluruh Transaksi yang Sudah Lunas (Void Bill) dengan Restock Otomatis',
      description: 'Pelanggan membatalkan seluruh transaksi sesaat setelah struk keluar. Supervisor melakukan void order lunas; dana dikembalikan dan seluruh barang otomatis dikembalikan ke stok gudang.',
      preconditions: 'Transaksi ORD-2026-99 baru saja selesai.',
      steps: '1. Buka Riwayat Transaksi Kasir > Pilih Order ORD-2026-99\n2. Klik tombol "Void Transaksi (Batalkan Pesanan)"\n3. Masukkan PIN Supervisor valid dan isi alasan: "Salah input produk oleh kasir"\n4. Konfirmasi Void Transaksi\n5. Cek kartu stok gudang untuk produk terkait',
      testData: 'Order ORD-2026-99 senilai Rp 150.000 di-void',
      expectedResult: 'Status order berubah menjadi VOIDED. Dokumen invoice berubah menjadi VOIDED. Stok seluruh item bertambah kembali di kartu stok gudang.',
      passCriteria: 'Tabel stock_movements mencatat mutasi penyeimbang POS_RETURN / ADJUSTMENT_IN.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-018',
      module: '4. Kasir POS',
      subProcess: 'Void Reason Guard',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'BAD SCENARIO',
      title: 'Void Transaksi Ditolak karena Tidak Mengisi Alasan Pembatalan Wajib',
      description: 'Mencegah pembatalan transaksi tanpa adanya pencatatan alasan bisnis yang jelas.',
      preconditions: 'Modal void transaksi terbuka.',
      steps: '1. Masukkan PIN Supervisor yang benar\n2. Kosongkan kolom alasan void (tidak memilih/mengisi alasan)\n3. Coba klik tombol Konfirmasi Void',
      testData: 'Alasan void: kosong',
      expectedResult: 'Sistem menampilkan validasi error: "Alasan pembatalan transaksi wajib diisi untuk keperluan audit". Proses void dibatalkan.',
      passCriteria: 'Form mewajibkan field voidReason terisi.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-019',
      module: '4. Kasir POS',
      subProcess: 'Block Negative Stock Guard',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'BAD SCENARIO',
      title: 'Penjualan Ditolak saat Stok Habis jika Outlet Menerapkan Kebijakan Blokir Stok Negatif',
      description: 'Outlet Grand Indonesia mengaktifkan kebijakan blockNegativeStock = true. Kasir mencoba menjual item yang sisa stok fisiknya di sistem 0.',
      preconditions: 'Stok Kopi Arabika di sistem = 0.',
      steps: '1. Scan atau pilih produk Kopi Arabika di POS Kasir\n2. Coba tambahkan ke keranjang belanja',
      testData: 'Item dengan stok 0',
      expectedResult: 'Sistem memblokir penambahan ke keranjang dengan pesan: "Stok produk habis (0 Pcs). Penjualan stok negatif tidak diizinkan pada outlet ini".',
      passCriteria: 'Validasi stok mencegah transaksi item bersaldo nol.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-020',
      module: '4. Kasir POS',
      subProcess: 'Close Shift & Cash Count',
      actor: 'Kasir POS & Supervisor Kasir',
      scenarioType: 'NORMAL',
      title: 'Tutup Sesi Kasir (Close Shift), Penginputan Uang Fisik Kasir & Deteksi Selisih Kas',
      description: 'Kasir mengakhiri shift kerja, menghitung uang fisik di laci (misal: Rp 1.450.000 vs ekspektasi sistem Rp 1.450.000 -> Selisih Rp 0), lalu melakukan rekonsiliasi.',
      preconditions: 'Sesi kasir aktif dengan riwayat transaksi.',
      steps: '1. Klik tombol "Tutup Shift Kasir (Close Shift)"\n2. Masukkan rincian pecahan uang fisik (lembar 100rb, 50rb, 20rb, koin)\n3. Masukkan total uang fisik: Rp 1.450.000\n4. Sistem membandingkan dengan total penjualan sistem\n5. Klik "Konfirmasi Tutup Shift"',
      testData: 'Uang Fisik: Rp 1.450.000, Total Sistem: Rp 1.450.000 (Selisih: Rp 0)',
      expectedResult: 'Sesi kasir ditutup dengan status RECONCILED / CLOSED. Sistem mencatat waktu tutup dan selisih kas fisik.',
      passCriteria: 'Tabel pos_sessions mencatat closingCash, expectedCash, dan cashDifference.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-POS-021',
      module: '4. Kasir POS',
      subProcess: 'Z-Report Generation',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pencetakan Dokumen Rekonsiliasi Kasir & Ringkasan Penjualan Shift (Z-Report)',
      description: 'Mencetak laporan ringkasan penutupan shift (Z-Report) ke printer thermal yang memuat modal awal, total omzet tunai, non-tunai, void, diskon, dan selisih kas.',
      preconditions: 'Shift kasir baru saja ditutup.',
      steps: '1. Setelah closing shift, klik "Cetak Z-Report"\n2. Amati hasil cetak struk laporan pada printer kasir',
      testData: 'Z-Report Sesi Shift Kasir',
      expectedResult: 'Printer kasir mencetak dokumen Z-Report lengkap dengan header nama toko, nama kasir, jam buka-tutup, rincian pembayaran, dan tanda tangan kasir/supervisor.',
      passCriteria: 'Format ESC/POS Z-Report tercetak rapi dan data matematisnya akurat.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 5: LAYAR PELANGGAN (CUSTOMER FACING DISPLAY - CFD)
    // -----------------------------------------------------------------------
    {
      id: 'UAT-CFD-001',
      module: '5. Customer Display',
      subProcess: 'Realtime Cart Mirroring',
      actor: 'Kasir POS (Sync) & Pelanggan (Viewer)',
      scenarioType: 'NORMAL',
      title: 'Sinkronisasi Real-time Keranjang Belanja Kasir ke Layar CFD via WebSocket',
      description: 'Setiap barang yang di-scan atau diubah kuantitasnya di kasir langsung tampil di sisi kanan layar CFD tanpa reload halaman.',
      preconditions: 'Layar CFD terbuka pada monitor kedua (http://localhost:3000/pos/display).',
      steps: '1. Buka layar kasir di monitor 1 dan layar CFD di monitor 2\n2. Kasir memindai 2 item produk\n3. Periksa tampilan sisi kanan layar CFD',
      testData: 'Scan item Milo UHT & Sari Roti',
      expectedResult: 'Daftar belanjaan, kuantiti, harga satuan, dan Gross Subtotal muncul secara instan di sisi kanan CFD.',
      passCriteria: 'WebSocket / LocalStorage broadcast terkirim dalam waktu < 200ms.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-002',
      module: '5. Customer Display',
      subProcess: 'Display Proportion Layout',
      actor: 'Pelanggan (Viewer)',
      scenarioType: 'NORMAL',
      title: 'Proporsi Layout Layar 70% Konten Promosi (Kiri) dan 30% Rincian Belanja (Kanan)',
      description: 'Memastikan rasio pembagian layout layar CFD konsisten: 70% di sisi kiri untuk media promosi dan running text, serta 30% di sisi kanan untuk keranjang belanja.',
      preconditions: 'Layar CFD aktif pada resolusi Full HD (1920x1080) atau 1366x768.',
      steps: '1. Amati pembagian kolom layar CFD\n2. Verifikasi proporsi card promosi kiri dan card belanja kanan',
      testData: 'Resolusi Layar Standar',
      expectedResult: 'Area kiri memakan 70% lebar viewport, area kanan memakan 30% lebar viewport dengan desain simetris, rapi, dan estetis.',
      passCriteria: 'Layout CSS menggunakan flex: 70 / flex: 30 atau grid rasio 7:3 yang responsif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-003',
      module: '5. Customer Display',
      subProcess: 'Multi-Image Promo Slideshow',
      actor: 'Sistem CFD (Automated) & Pelanggan',
      scenarioType: 'NORMAL',
      title: 'Rotasi Slideshow Multi-Gambar Promo Otomatis dengan Timer Interval Halus',
      description: 'Jika admin mengunggah lebih dari 1 gambar promo (misal: 3 banner promo), layar CFD memutar gambar secara otomatis bergantian dengan transisi fade halus.',
      preconditions: 'Admin mengunggah 3 gambar promo aktif di pengaturan display.',
      steps: '1. Perhatikan card promo 70% pada layar CFD\n2. Amati perputaran slide gambar setiap 5 detik',
      testData: '3 Gambar Banner Promosi',
      expectedResult: 'Gambar 1 berganti ke Gambar 2 dan Gambar 3 secara halus (smooth transition) dan berulang terus-menerus tanpa glitch.',
      passCriteria: 'Interval carousel berjalan stabil tanpa memory leak.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-004',
      module: '5. Customer Display',
      subProcess: 'Promo Video Playback',
      actor: 'Sistem CFD (Automated) & Pelanggan',
      scenarioType: 'NORMAL',
      title: 'Pemutaran Media Video Promo Berulang (Maksimal 1 Video) Tanpa Lag',
      description: 'Jika media promo bertipe video diunggah, layar CFD memutar video dalam mode autoplay, muted (tanpa audio mengganggu), dan loop berulang.',
      preconditions: 'Video promo MP4 terpasang di pengaturan display.',
      steps: '1. Buka layar CFD dengan tipe media VIDEO\n2. Amati pemutaran video promosi',
      testData: 'Video promo MP4 (Ukuran < 20MB)',
      expectedResult: 'Video berputar otomatis, tajam, looping terus menerus, dan memenuhi container media promo 70% secara proporsional.',
      passCriteria: 'Tag HTML5 video memuat atribut autoplay, loop, muted, dan playsinline.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-005',
      module: '5. Customer Display',
      subProcess: 'Running Text News & Marquee',
      actor: 'Pelanggan (Viewer)',
      scenarioType: 'NORMAL',
      title: 'Running Text Berjalan (Promo & News / Social Media) dengan Kecepatan Baca Nyaman',
      description: 'Teks pengumuman berjalan di bagian bawah card promo bergerak dengan kecepatan stabil dan nyaman dibaca oleh mata pelanggan yang mengantre.',
      preconditions: 'Pengaturan Running Text diisi: "Dapatkan Diskon 10% Khusus Member Setiap Hari Jumat!".',
      steps: '1. Amati animasi running text pada bagian bawah card kiri 70%\n2. Pastikan teks tidak terlalu cepat dan tidak double-render',
      testData: 'Teks Promo & Info Akun Media Sosial',
      expectedResult: 'Teks berjalan mulus dari kanan ke kiri dengan kecepatan standar (animasi 25s - 35s), terbaca jelas tanpa patah-patah.',
      passCriteria: 'Animasi CSS marquee stabil tanpa perulangan teks yang bertumpuk.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-006',
      module: '5. Customer Display',
      subProcess: 'QRIS Modal on CFD',
      actor: 'Kasir POS & Pelanggan',
      scenarioType: 'NORMAL',
      title: 'Penampilan Pop-up Modal Dynamic QRIS di Layar CFD Saat Kasir Memilih QRIS',
      description: 'Saat kasir memilih metode QRIS di kasir, layar CFD otomatis menampilkan pop-up QRIS berukuran besar beserta instruksi cara bayar dan batas waktu.',
      preconditions: 'Kasir menekan tombol checkout QRIS.',
      steps: '1. Kasir klik bayar dengan QRIS\n2. Perhatikan perubahan tampilan di layar CFD\n3. Pelanggan memindai QRIS dari layar CFD menggunakan aplikasi mobile banking',
      testData: 'QRIS Code Display di CFD',
      expectedResult: 'Layar CFD menampilkan modal QRIS di tengah layar secara jelas dengan informasi nominal tagihan yang harus dibayar.',
      passCriteria: 'Event WebSocket payment_intent_qris diterima oleh CFD client.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-007',
      module: '5. Customer Display',
      subProcess: 'CSAT Rating Screen',
      actor: 'Pelanggan (Customer Touchscreen)',
      scenarioType: 'NORMAL',
      title: 'Layar Interaktif Rating Kepuasan Pelanggan (CSAT 1-5 Bintang) Pasca Pembayaran',
      description: 'Setelah pembayaran selesai, layar CFD bertransformasi menjadi layar penilaian kepuasan layanan dengan 5 bintang dan tag feedback (Cepat, Ramah, Bersih).',
      preconditions: 'Transaksi kasir baru saja lunas.',
      steps: '1. Kasir menyelesaikan transaksi\n2. Layar CFD berubah menjadi layar "Beri Penilaian Pengalaman Belanja Anda"\n3. Pelanggan menekan bintang 5 dan memilih tag "Pelayanan Ramah & Cepat"\n4. Klik "Kirim Penilaian"',
      testData: 'Rating: 5 Bintang, Tag: Pelayanan Cepat',
      expectedResult: 'Penilaian tersimpan ke database, muncul pesan "Terima Kasih atas Kunjungan Anda", lalu layar CFD kembali ke tampilan awal promo.',
      passCriteria: 'Tabel customer_ratings mencatat orderId, ratingScore (5), dan feedbackTags.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-CFD-008',
      module: '5. Customer Display',
      subProcess: 'Display Network Resilience',
      actor: 'Sistem CFD & Pelanggan',
      scenarioType: 'EDGE CASE',
      title: 'Ketahanan Layar CFD saat Koneksi Jaringan Kasir Terputus Sementara',
      description: 'Menguji ketahanan layar CFD jika koneksi jaringan lokal antara kasir dan CFD sempat terputus, lalu pulih kembali secara otomatis.',
      preconditions: 'Layar CFD aktif.',
      steps: '1. Putuskan sambungan jaringan kasir selama 5 detik\n2. Amati tampilan CFD\n3. Sambungkan kembali jaringan',
      testData: 'Simulasi Network Disconnect / Reconnect',
      expectedResult: 'Layar CFD tetap menampilkan promo offline tanpa crash, dan otomatis reconnect saat jaringan pulih.',
      passCriteria: 'WebSocket auto-reconnect handler aktif.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 6: PENJUALAN BACK-OFFICE, SALES ORDER TOP, DIRECT CASH & PIUTANG (AR)
    // -----------------------------------------------------------------------
    {
      id: 'UAT-SLS-001',
      module: '6. Penjualan & AR',
      subProcess: 'Sales Order TOP (B2B Credit)',
      actor: 'Staff Penjualan B2B (Sales Officer)',
      scenarioType: 'NORMAL',
      title: 'Buat Pesanan Penjualan (Sales Order TOP) dengan Termin Kredit Valid (NET_30)',
      description: 'Membuat pesanan penjualan tempo (Term of Payment) untuk mitra bisnis dengan syarat pembayaran NET 30 hari, memilih gudang pengeluaran, baris barang, dan alokasi stok.',
      preconditions: 'Pelanggan CV Maju Retail memiliki izin TOP aktif dan sisa plafon kredit mencukupi.',
      steps: '1. Buka menu Penjualan > Pesanan Penjualan > Klik "+ Buat Pesanan Penjualan"\n2. Pilih Mode: "Buat Pesanan Penjualan (Sales Order TOP)"\n3. Pilih Outlet & Gudang Pengeluaran\n4. Pilih Pelanggan B2B: "CV Maju Retail"\n5. Pilih Termin Pembayaran (TOP): "NET_30"\n6. Tambahkan 20 Pcs Minyak Goreng 2L @ Rp 35.000 (PPN 11%)\n7. Masukkan Catatan Pesanan\n8. Klik "Simpan Pesanan Penjualan TOP"',
      testData: 'Pelanggan: CV Maju Retail, TOP: NET_30, Subtotal: Rp 700.000 + PPN: Rp 77.000 = Total: Rp 777.000',
      expectedResult: 'Pesanan Penjualan tersimpan dengan tipe TOP_CREDIT dan status COMPLETED/CONFIRMED. Faktur tagihan UNPAID terbit otomatis dengan tanggal jatuh tempo 30 hari ke depan.',
      passCriteria: 'Pesanan tercatat di sales_orders (orderType: TOP_CREDIT) dan faktur tercatat di sales_invoices dengan outstandingAmount penuh.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-002',
      module: '6. Penjualan & AR',
      subProcess: 'TOP Permission Guard',
      actor: 'Staff Penjualan B2B (Sales Officer)',
      scenarioType: 'BAD SCENARIO',
      title: 'Buat Pesanan Penjualan TOP Ditolak - Pelanggan Tidak Berizin Fasilitas TOP',
      description: 'Mencegah pembuatan order kredit/tempo jika pelanggan yang dipilih adalah pelanggan umum / retail yang belum disetujui memiliki fasilitas TOP.',
      preconditions: 'Pelanggan "Toko Eceran Suka-Suka" tidak memiliki izin paymentTerm (hanya CASH).',
      steps: '1. Buka modal Buat Pesanan Penjualan > Pilih Mode "Sales Order TOP"\n2. Coba cari atau pilih pelanggan non-TOP pada daftar\n3. Jika dipaksa submit, amati respon sistem',
      testData: 'Pelanggan tanpa izin TOP',
      expectedResult: 'Dropdown hanya menampilkan pelanggan berizin TOP, atau sistem menampilkan error: "Pelanggan belum memiliki izin fasilitas TOP. Pilih pelanggan terdaftar dengan fasilitas kredit aktif atau gunakan Penjualan Direct Tunai".',
      passCriteria: 'Validasi backend /pos/orders/create memverifikasi customer.paymentTerm.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-003',
      module: '6. Penjualan & AR',
      subProcess: 'Credit Limit Guard',
      actor: 'Staff Penjualan B2B (Sales Officer)',
      scenarioType: 'BAD SCENARIO',
      title: 'Buat Pesanan Penjualan TOP Ditolak - Melebihi Plafon Limit Kredit (Credit Limit Exceeded)',
      description: 'Mencegah pemesanan penjualan kredit jika sisa piutang berjalan ditambah pesanan baru melebihi batas plafon kredit pelanggan.',
      preconditions: 'Pelanggan memiliki Plafon Kredit Rp 10.000.000 dan sisa piutang berjalan saat ini Rp 8.500.000 (Sisa plafon hanya Rp 1.500.000).',
      steps: '1. Pada mode Sales Order TOP, buat pesanan baru senilai Rp 3.000.000\n2. Klik Simpan Pesanan Penjualan TOP',
      testData: 'Plafon: Rp 10jt, Piutang Berjalan: Rp 8.5jt, Order Baru: Rp 3jt (Total Rp 11.5jt > limit)',
      expectedResult: 'Sistem memblokir penyimpanan dengan error: "Gagal memproses order kredit: Total piutang pelanggan akan melampaui batas plafon kredit (Limit: Rp 10.000.000, Total Berjalan: Rp 11.500.000). Harap lakukan pelunasan piutang terlebih dahulu".',
      passCriteria: 'Perhitungan eksposur kredit pelanggan ditegakkan secara ketat sebelum simpan order.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-004',
      module: '6. Penjualan & AR',
      subProcess: 'Blocked Customer Guard',
      actor: 'Staff Penjualan B2B (Sales Officer)',
      scenarioType: 'BAD SCENARIO',
      title: 'Buat Pesanan Penjualan TOP Ditolak - Pelanggan Berstatus BLOCKED',
      description: 'Mencegah pembuatan order kredit pada pelanggan yang telah diblokir akibat tunggakan pembayaran yang bermasalah.',
      preconditions: 'Pelanggan "PT Mitra Macet" berstatus BLOCKED di master data.',
      steps: '1. Coba pilih pelanggan "PT Mitra Macet" pada form Sales Order TOP\n2. Klik Simpan Pesanan',
      testData: 'Pelanggan berstatus BLOCKED',
      expectedResult: 'Sistem menolak dengan pesan error: "Pelanggan dalam status BLOCKED karena penangguhan penagihan. Transaksi penjualan kredit tidak diizinkan".',
      passCriteria: 'Status customer.status === "BLOCKED" membatalkan eksekusi use-case order.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-005',
      module: '6. Penjualan & AR',
      subProcess: 'Customer Selection Guard',
      actor: 'Staff Penjualan B2B (Sales Officer)',
      scenarioType: 'BAD SCENARIO',
      title: 'Buat Pesanan Penjualan TOP Ditolak - Kolom Pelanggan Dikosongkan',
      description: 'Memastikan pesanan penjualan tempo mewajibkan pemilihan entitas pelanggan (tidak boleh anonim / walk-in).',
      preconditions: 'Form modal Sales Order TOP terbuka.',
      steps: '1. Pilih mode "Sales Order TOP"\n2. Isi barang dan kuantiti, namun kosongkan pilihan Pelanggan\n3. Klik "Simpan Pesanan Penjualan TOP"',
      testData: 'Pelanggan: null / kosong',
      expectedResult: 'Muncul toast error merah: "Pilih Pelanggan untuk Pesanan Penjualan TOP (Wajib diisi)". Form tidak disubmit ke server.',
      passCriteria: 'Validasi front-end mencegah submit order TOP tanpa customerId.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-006',
      module: '6. Penjualan & AR',
      subProcess: 'Direct Cash Sales',
      actor: 'Staff Penjualan / Kasir Back-Office',
      scenarioType: 'NORMAL',
      title: 'Penjualan Direct Tunai (Direct Cash Sales) Back-Office Lunas',
      description: 'Membuat penjualan langsung non-POS (back-office invoice) dengan pembayaran tunai seketika, langsung memotong stok gudang dan menghasilkan faktur berstatus PAID.',
      preconditions: 'Login dengan izin penjualan back-office.',
      steps: '1. Buka menu Pesanan Penjualan > "+ Buat Pesanan Penjualan"\n2. Pilih Mode: "Form Penjualan Direct Tunai"\n3. Pilih Outlet & Gudang Pengeluaran\n4. Pilih Pelanggan (atau biarkan Pelanggan Umum)\n5. Tambahkan 10 Pcs Gula Pasir 1kg @ Rp 16.000\n6. Masukkan Catatan: "Penjualan Direct Tunai Gudang"\n7. Klik "Terbitkan Penjualan Direct & Faktur Lunas"',
      testData: '10 Pcs Gula Pasir @ Rp 16.000 = Total Rp 160.000 (Tunai Lunas)',
      expectedResult: 'Sistem menerbitkan faktur penjualan berstatus PAID, pembayaran tunai tercatat lunas seketika, dan stok gudang langsung terpotong 10 Pcs.',
      passCriteria: 'Sales invoice berstatus PAID, payments mencatat nominal lunas, dan stok berkurang di kartu stok.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-007',
      module: '6. Penjualan & AR',
      subProcess: 'Walk-in Direct Cash Sales',
      actor: 'Staff Penjualan / Kasir Back-Office',
      scenarioType: 'NORMAL',
      title: 'Penjualan Direct Tunai untuk Pelanggan Walk-In / Umum (Tanpa Registrasi Akun)',
      description: 'Melayani penjualan langsung tunai kepada pembeli umum tanpa perlu mendaftarkan akun member atau pelanggan baru terlebih dahulu.',
      preconditions: 'Form Penjualan Direct Tunai terbuka.',
      steps: '1. Pilih opsi Pelanggan: "Pelanggan Umum / Walk-in"\n2. Tambahkan produk belanjaan\n3. Klik Terbitkan Penjualan Direct Tunai',
      testData: 'Pelanggan: Walk-in / Umum, Tunai Lunas',
      expectedResult: 'Faktur tercatat atas nama Pelanggan Umum, transaksi lunas, dan struk faktur penjualan dapat langsung dicetak.',
      passCriteria: 'Field customerId bernilai null/undefined namun transaksi valid.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-008',
      module: '6. Penjualan & AR',
      subProcess: 'Direct Sale Stock Guard',
      actor: 'Staff Penjualan / Kasir Back-Office',
      scenarioType: 'BAD SCENARIO',
      title: 'Penjualan Direct Tunai Ditolak - Stok Gudang Tidak Mencukupi (Block Negative Stock)',
      description: 'Mencegah penerbitan penjualan direct jika jumlah barang yang dimasukkan melebihi sisa persediaan di gudang terpilih.',
      preconditions: 'Gudang hanya memiliki sisa stok 5 Pcs.',
      steps: '1. Pada form Penjualan Direct Tunai, ketik Kuantitas: 50 Pcs\n2. Klik Terbitkan Penjualan Direct',
      testData: 'Permintaan: 50 Pcs vs Stok Gudang: 5 Pcs',
      expectedResult: 'Sistem menolak dengan pesan error: "Stok tidak mencukupi untuk item [Nama Produk]. Sisa stok di gudang hanya 5 Pcs". Transaksi dibatalkan.',
      passCriteria: 'Validasi stok gudang memblokir mutasi minus.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-009',
      module: '6. Penjualan & AR',
      subProcess: 'Empty Line Item Guard',
      actor: 'Staff Penjualan / Kasir Back-Office',
      scenarioType: 'BAD SCENARIO',
      title: 'Penjualan Direct Tunai / SO TOP dengan Baris Item Kosong atau Qty 0',
      description: 'Mencegah penyimpanan order atau faktur tanpa adanya baris produk yang valid.',
      preconditions: 'Form pesanan terbuka tanpa baris item produk.',
      steps: '1. Kosongkan seluruh baris barang atau biarkan kuantiti = 0\n2. Klik tombol Simpan Pesanan',
      testData: 'Lines: [] atau Qty <= 0',
      expectedResult: 'Muncul notifikasi error: "Tambahkan minimal 1 barang penjualan dengan quantity > 0". Request tidak diproses.',
      passCriteria: 'Validasi validLines.length > 0 berjalan efektif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-010',
      module: '6. Penjualan & AR',
      subProcess: 'Sales Invoice Issuance',
      actor: 'Staff Penjualan / Billing Specialist',
      scenarioType: 'NORMAL',
      title: 'Penerbitan Faktur Penjualan Tunggal (Sales Invoice) & Penetapan Jatuh Tempo',
      description: 'Memverifikasi bahwa Sales Order TOP yang telah dikonfirmasi menghasilkan Faktur Penjualan dengan nomor faktur unik, tanggal tagihan, dan tanggal jatuh tempo yang sesuai termin.',
      preconditions: 'Sales Order SO-TOP-001 terdaftar dengan termin NET_30.',
      steps: '1. Masuk menu Penjualan > Faktur Penjualan\n2. Cari faktur hasil pesanan SO-TOP-001\n3. Periksa rincian faktur, tanggal terbit, dan tanggal jatuh tempo (due date)',
      testData: 'Faktur dari SO-TOP-001, Termin NET_30',
      expectedResult: 'Faktur berstatus UNPAID, total tagihan akurat, dan tanggal jatuh tempo tercatat tepat 30 hari sejak tanggal terbit.',
      passCriteria: 'Record sales_invoices terbuat dengan status UNPAID dan dueDate akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-011',
      module: '6. Penjualan & AR',
      subProcess: 'Consolidated Invoicing',
      actor: 'Billing & Invoicing Specialist',
      scenarioType: 'NORMAL',
      title: 'Konsolidasi Beberapa Sales Order Menjadi Satu Faktur Penjualan (Consolidated Invoicing)',
      description: 'Menggabungkan 3 pesanan penjualan (Sales Order) yang berasal dari pelanggan B2B yang sama menjadi satu lembar Faktur Penjualan Konsolidasi tunggal.',
      preconditions: 'Terdapat 3 Sales Order aktif atas nama CV Maju Retail yang belum difakturkan.',
      steps: '1. Buka menu Faktur Penjualan > Klik "+ Faktur Konsolidasi"\n2. Pilih Pelanggan: CV Maju Retail\n3. Centang 3 Sales Order yang akan digabungkan\n4. Klik "Terbitkan Faktur Konsolidasi"',
      testData: '3 SO digabungkan (SO-01: Rp 2jt, SO-02: Rp 3jt, SO-03: Rp 1.5jt -> Total Faktur Rp 6.5jt)',
      expectedResult: 'Satu faktur tunggal terbit senilai Rp 6.500.000 yang merangkum seluruh item dari ketiga pesanan tersebut.',
      passCriteria: 'Tabel consolidated_billing_orders mengaitkan ketiga SO ke satu invoiceId.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-012',
      module: '6. Penjualan & AR',
      subProcess: 'AR Full Settlement',
      actor: 'Staff Keuangan (Finance / AR Officer)',
      scenarioType: 'NORMAL',
      title: 'Penerimaan Pembayaran Piutang AR Penuh (Full Settlement) via Transfer Bank',
      description: 'Mencatat pelunasan faktur tagihan tempo yang ditransfer oleh pelanggan secara penuh ke rekening bank perusahaan.',
      preconditions: 'Faktur INV-2026-001 berstatus UNPAID senilai Rp 6.500.000.',
      steps: '1. Buka menu Penjualan > Pembayaran Tagihan > "+ Catat Pembayaran"\n2. Pilih Pelanggan: CV Maju Retail\n3. Masukkan Nominal Bayar: Rp 6.500.000 via Transfer Bank BCA\n4. Centang alokasi pelunasan pada INV-2026-001\n5. Klik "Simpan Pembayaran"',
      testData: 'Bayar Lunas: Rp 6.500.000',
      expectedResult: 'Status Faktur berubah menjadi PAID. Sisa tagihan menjadi Rp 0. Plafon kredit pelanggan kembali pulih sebesar Rp 6.500.000.',
      passCriteria: 'Tabel ar_payment_allocations mencatat alokasi pelunasan penuh.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-013',
      module: '6. Penjualan & AR',
      subProcess: 'AR Partial Settlement',
      actor: 'Staff Keuangan (Finance / AR Officer)',
      scenarioType: 'NORMAL',
      title: 'Penerimaan Pembayaran Piutang AR Parsial (Partial Payment Cicilan)',
      description: 'Pelanggan mencicil pembayaran sebesar Rp 3.000.000 dari total tagihan faktur Rp 10.000.000.',
      preconditions: 'Faktur tagihan Rp 10.000.000 aktif.',
      steps: '1. Catat pembayaran baru untuk pelanggan terkait\n2. Masukkan Nominal: Rp 3.000.000\n3. Alokasikan ke faktur tersebut\n4. Simpan pembayaran',
      testData: 'Bayar Sebagian: Rp 3.000.000 (Sisa Tagihan: Rp 7.000.000)',
      expectedResult: 'Status Faktur berubah menjadi PARTIALLY_PAID. Outstanding tagihan tercatat Rp 7.000.000. Riwayat pembayaran mencatat cicilan pertama.',
      passCriteria: 'Field paidAmount bertambah 3jt, outstandingAmount berkurang menjadi 7jt.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-014',
      module: '6. Penjualan & AR',
      subProcess: 'AR Overpayment Guard',
      actor: 'Staff Keuangan (Finance / AR Officer)',
      scenarioType: 'BAD SCENARIO',
      title: 'Pembayaran Piutang Melebihi Total Tagihan (Overpayment Guard)',
      description: 'Mencegah salah ketik pembayaran dengan nominal lebih besar daripada sisa saldo tagihan faktur tanpa konversi deposit.',
      preconditions: 'Sisa tagihan faktur adalah Rp 5.000.000.',
      steps: '1. Pada form pembayaran tagihan, alokasikan nominal Rp 7.000.000 pada faktur tersebut\n2. Klik Simpan Pembayaran',
      testData: 'Input Bayar: Rp 7.000.000 vs Tagihan: Rp 5.000.000',
      expectedResult: 'Sistem memberikan peringatan error: "Nominal pembayaran melebihi sisa tagihan faktur (Kelebihan Rp 2.000.000). Sesuaikan nominal atau masukkan ke deposit pelanggan".',
      passCriteria: 'Validasi backend menolak alokasi overpayment tanpa flag deposit.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-015',
      module: '6. Penjualan & AR',
      subProcess: 'AR Aging Dashboard',
      actor: 'Credit Controller / Finance Manager',
      scenarioType: 'NORMAL',
      title: 'Monitoring Dashboard Analisis Umur Piutang (AR Aging Dashboard) & Deteksi Overdue',
      description: 'Memantau distribusi tagihan piutang pelanggan berdasarkan kelompok umur jatuh tempo (Current, 1-30 hari, 31-60 hari, 61-90 hari, dan >90 hari overdue).',
      preconditions: 'Terdapat transaksi piutang dengan beragam tanggal jatuh tempo.',
      steps: '1. Buka menu Finansial > AR Aging Dashboard\n2. Periksa matriks umur piutang per pelanggan\n3. Filter pelanggan yang memiliki piutang > 60 hari overdue',
      testData: 'Dashboard AR Aging',
      expectedResult: 'Sistem menampilkan diagram dan tabel umur piutang yang dikelompokkan secara akurat berdasarkan selisih tanggal hari ini dengan due date.',
      passCriteria: 'Query kalkulasi AR Aging mengelompokkan saldo piutang sesuai bucket interval.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-016',
      module: '6. Penjualan & AR',
      subProcess: 'Sales Return & Restock',
      actor: 'Supervisor Penjualan / Staff Retur',
      scenarioType: 'NORMAL',
      title: 'Retur Penjualan (Sales Return) dengan Restocking Barang Layak Jual ke Gudang',
      description: 'Pelanggan mengembalikan 5 Pcs barang karena kelebihan order toko; barang diperiksa dalam kondisi tersegel baik dan dimasukkan kembali ke persediaan gudang.',
      preconditions: 'Faktur penjualan asli tercatat membeli 20 Pcs.',
      steps: '1. Buka menu Retur Penjualan > "+ Retur Baru"\n2. Pilih Faktur Asli > Pilih Produk > Qty Retur: 5 Pcs\n3. Pilih Kondisi: "Layak Jual / Restock ke Gudang"\n4. Pilih Metode Pengembalian: "Refund Tunai"\n5. Proses Retur',
      testData: 'Retur 5 Pcs (Kondisi: Baik / Restock)',
      expectedResult: 'Dokumen retur selesai, uang refund dikeluarkan, dan stok barang di gudang otomatis bertambah +5 Pcs pada kartu stok.',
      passCriteria: 'Tabel stock_movements mencatat mutasi masuk POS_RETURN.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-017',
      module: '6. Penjualan & AR',
      subProcess: 'Sales Return Scrap / Disposal',
      actor: 'Supervisor Penjualan / Staff Retur',
      scenarioType: 'NORMAL',
      title: 'Retur Penjualan Barang Rusak / Cacat (Disposal / Non-Restockable)',
      description: 'Pelanggan mengembalikan produk karena kemasan bocor di jalan; sistem mencatat retur namun tidak memasukkannya kembali ke stok siap jual (masuk scrap/disposal).',
      preconditions: 'Faktur asli tercatat.',
      steps: '1. Buat Retur Penjualan untuk 2 Pcs produk bocor\n2. Pilih Kondisi Barang: "Rusak / Cacat Pabrik (Karantina / Scrap)"\n3. Proses Retur',
      testData: 'Retur 2 Pcs Barang Rusak',
      expectedResult: 'Tagihan pelanggan dipotong/dikembalikan, namun kartu stok barang siap jual tidak bertambah (stok dialokasikan ke akun barang rusak).',
      passCriteria: 'Barang tidak menambah available on-hand stock.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-018',
      module: '6. Penjualan & AR',
      subProcess: 'Return Quantity Guard',
      actor: 'Supervisor Penjualan / Staff Retur',
      scenarioType: 'BAD SCENARIO',
      title: 'Retur Penjualan Ditolak - Kuantitas Melebihi Pembelian pada Faktur Asli',
      description: 'Mencegah manipulasi input kuantitas retur yang melebihi jumlah pembelian pada dokumen faktur asli.',
      preconditions: 'Faktur asli hanya membeli 3 Pcs.',
      steps: '1. Pada form Retur Penjualan, ketik Qty Retur: 10 Pcs\n2. Klik Proses Retur',
      testData: 'Input Retur: 10 Pcs vs Faktur Asli: 3 Pcs',
      expectedResult: 'Sistem memblokir dengan pesan validasi: "Kuantitas retur (10) tidak boleh melebihi kuantitas pembelian pada faktur asli (3 Pcs)".',
      passCriteria: 'Validasi kuantiti retur aktif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-019',
      module: '6. Penjualan & AR',
      subProcess: 'Credit Note Generation',
      actor: 'Staff Keuangan (Finance / AR Officer)',
      scenarioType: 'NORMAL',
      title: 'Penerbitan Nota Kredit (Credit Note) dari Retur Penjualan Sebagai Deposit',
      description: 'Pelanggan menyepakati bahwa dana retur sebesar Rp 500.000 tidak diambil tunai, melainkan disimpan sebagai saldo deposit Nota Kredit (Credit Note).',
      preconditions: 'Retur penjualan disetujui.',
      steps: '1. Pada form Retur, pilih Metode Pengembalian: "Deposit / Credit Note"\n2. Proses Retur\n3. Buka menu Finansial > Credit Notes',
      testData: 'Credit Note senilai Rp 500.000',
      expectedResult: 'Dokumen Credit Note terbit dengan status APPROVED senilai Rp 500.000 dan tercatat sebagai saldo deposit kredit pelanggan.',
      passCriteria: 'Record credit_notes terbuat dengan status APPROVED.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-020',
      module: '6. Penjualan & AR',
      subProcess: 'Credit Note Application',
      actor: 'Staff Keuangan (Finance / AR Officer)',
      scenarioType: 'NORMAL',
      title: 'Aplikasi Nota Kredit (Credit Note) untuk Memotong Faktur Penjualan TOP Berikutnya',
      description: 'Menggunakan saldo deposit Credit Note sebesar Rp 500.000 untuk memotong tagihan Faktur Penjualan TOP baru senilai Rp 2.000.000.',
      preconditions: 'Pelanggan memiliki Credit Note aktif Rp 500.000 dan Faktur Baru Rp 2.000.000.',
      steps: '1. Buka Faktur Baru > Klik "Terapkan Nota Kredit"\n2. Pilih Credit Note yang aktif\n3. Alokasikan Rp 500.000 untuk memotong tagihan\n4. Simpan Alokasi',
      testData: 'Faktur: Rp 2jt dipotong Credit Note Rp 500rb -> Sisa Tagihan Rp 1.500.000',
      expectedResult: 'Sisa tagihan faktur baru berkurang menjadi Rp 1.500.000. Status Credit Note berubah menjadi APPLIED / terpakai.',
      passCriteria: 'Tabel credit_note_applications mencatat relasi invoiceId dan creditNoteId.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SLS-021',
      module: '6. Penjualan & AR',
      subProcess: 'Order Void Guard',
      actor: 'Staff Penjualan B2B (Sales Officer)',
      scenarioType: 'BAD SCENARIO',
      title: 'Pembatalan / Void Sales Order yang Sudah Terbit Faktur atau Dibayar Ditolak',
      description: 'Mencegah pembatalan sepihak (Void) pada Sales Order jika faktur tagihannya sudah berstatus PAID atau sedang dalam proses pembayaran.',
      preconditions: 'Sales Order sudah memiliki faktur yang berstatus PAID.',
      steps: '1. Buka detail Sales Order yang fakturnya sudah lunas\n2. Coba klik tombol Void Order',
      testData: 'Order dengan faktur PAID',
      expectedResult: 'Sistem menolak tombol void dengan pesan: "Tidak dapat membatalkan pesanan: Faktur penjualan terkait sudah terbit dan memiliki riwayat pembayaran. Batalkan pembayaran terlebih dahulu".',
      passCriteria: 'Integritas dokumen transaksi relasional terjaga aman.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 7: PENGADAAN & UTANG USAHA (PROCUREMENT & AP)
    // -----------------------------------------------------------------------
    {
      id: 'UAT-PRC-001',
      module: '7. Pengadaan & AP',
      subProcess: 'Purchase Order Draft',
      actor: 'Staff Pengadaan (Procurement Staff)',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Purchase Order (PO) ke Supplier dengan Estimasi Harga Beli',
      description: 'Membuat dokumen pemesanan pembelian ke supplier PT Sumber Pangan untuk 100 Dus Mie Instan dan 50 Dus Minyak Goreng.',
      preconditions: 'Supplier PT Sumber Pangan aktif.',
      steps: '1. Buka menu Pengadaan > Purchase Order > "+ PO Baru"\n2. Pilih Supplier: PT Sumber Pangan\n3. Masukkan item barang, kuantiti, dan harga beli kesepakatan\n4. Pilih Gudang Penerimaan: Gudang Utama\n5. Klik "Simpan & Ajukan Approval"',
      testData: 'PO senilai Rp 18.500.000',
      expectedResult: 'Dokumen PO tersimpan dengan status SUBMITTED / WAITING_APPROVAL dan nomor seri PO otomatis.',
      passCriteria: 'Record purchase_orders terbuat dengan status SUBMITTED.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-002',
      module: '7. Pengadaan & AP',
      subProcess: 'PO Validation Guard',
      actor: 'Staff Pengadaan (Procurement Staff)',
      scenarioType: 'BAD SCENARIO',
      title: 'Pembuatan PO Ditolak karena Tidak Memilih Supplier atau Item Kosong',
      description: 'Mencegah pengajuan PO yang tidak memiliki informasi vendor atau tidak memiliki baris barang.',
      preconditions: 'Form PO baru dibuka.',
      steps: '1. Kosongkan pilihan supplier atau tidak menambahkan baris barang\n2. Klik Ajukan PO',
      testData: 'PO tanpa supplier / tanpa baris barang',
      expectedResult: 'Validasi form menandai field wajib dengan pesan error: "Supplier dan minimal 1 item barang wajib diisi". Form ditolak.',
      passCriteria: 'Validasi DTO pengadaan aktif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-003',
      module: '7. Pengadaan & AP',
      subProcess: 'PO Multi-Level Approval',
      actor: 'Manajer Pengadaan (Procurement Manager)',
      scenarioType: 'NORMAL',
      title: 'Approval Bertingkat Purchase Order oleh Manajer Pengadaan',
      description: 'Manajer Pengadaan memeriksa rincian PO bernilai di atas Rp 10.000.000 dan memberikan persetujuan sebelum PO dikirimkan ke vendor.',
      preconditions: 'PO berstatus SUBMITTED senilai Rp 18.500.000.',
      steps: '1. Login sebagai Manajer Pengadaan\n2. Buka PO yang menunggu persetujuan\n3. Klik "Setujui PO (Approve)"\n4. Konfirmasi persetujuan',
      testData: 'Approval PO bernilai Rp 18.500.000',
      expectedResult: 'Status PO berubah menjadi APPROVED / ISSUED. Dokumen PDF PO resmi siap dikirimkan kepada supplier.',
      passCriteria: 'Field approvedByUserId terisi ID manajer pengadaan.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-004',
      module: '7. Pengadaan & AP',
      subProcess: 'Full GRN with Batch & Expiry',
      actor: 'Staff Gudang (Warehouse Receiver)',
      scenarioType: 'NORMAL',
      title: 'Penerimaan Barang Penuh (Full GRN) dengan Penginputan No. Batch & Expiry Date',
      description: 'Truk vendor tiba di gudang. Staf gudang menerima seluruh 100 Dus Mie Instan dan menginput nomor batch pabrik serta tanggal kadaluwarsa pada lembar GRN.',
      preconditions: 'PO berstatus APPROVED dengan 100 Dus Mie Instan.',
      steps: '1. Buka menu Penerimaan Barang (GRN) > "+ Penerimaan Baru dari PO"\n2. Pilih No PO terkait\n3. Isi Qty Diterima: 100 Dus\n4. Masukkan No. Batch Pabrik: "BATCH-MIE-202610" dan Expiry Date: "2027-10-15"\n5. Klik "Posting Penerimaan Barang"',
      testData: 'Diterima: 100 Dus, Batch: BATCH-MIE-202610, Exp: 15 Okt 2027',
      expectedResult: 'GRN berstatus POSTED. Stok gudang otomatis bertambah +100 Dus pada kartu stok dengan nomor batch dan expiry date tercatat.',
      passCriteria: 'Tabel purchase_receipts dan product_lots terisi sinkron.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-005',
      module: '7. Pengadaan & AP',
      subProcess: 'Partial GRN',
      actor: 'Staff Gudang (Warehouse Receiver)',
      scenarioType: 'NORMAL',
      title: 'Penerimaan Barang Parsial (Partial GRN) & Pemantauan Sisa Qty Belum Datang',
      description: 'Supplier baru dapat mengirimkan 60 Dus dari total 100 Dus yang dipesan. Sistem mencatat penerimaan sebagian dan memantau sisa 40 Dus yang masih tertunggak.',
      preconditions: 'PO memesan 100 Dus.',
      steps: '1. Buat GRN untuk PO tersebut\n2. Isi Qty Diterima: 60 Dus\n3. Posting penerimaan barang',
      testData: 'PO: 100 Dus, Diterima: 60 Dus (Sisa: 40 Dus)',
      expectedResult: 'Status PO berubah menjadi PARTIALLY_RECEIVED. Stok bertambah 60 Dus. Dokumen PO mencatat sisa 40 Dus yang belum terpenuhi.',
      passCriteria: 'PO tetap terbuka sampai seluruh sisa barang diterima atau di-close.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-006',
      module: '7. Pengadaan & AP',
      subProcess: 'Over-Delivery Guard',
      actor: 'Staff Gudang (Warehouse Receiver)',
      scenarioType: 'BAD SCENARIO',
      title: 'Penerimaan Barang Ditolak karena Kuantitas Melebihi PO (Over-Delivery Guard)',
      description: 'Mencegah penerimaan fisik barang yang jumlahnya melebihi pesanan pembelian asli tanpa persetujuan revisi PO.',
      preconditions: 'Sisa PO yang belum dikirim adalah 40 Dus.',
      steps: '1. Pada form GRN, coba ketik Qty Diterima: 75 Dus\n2. Klik Posting Penerimaan',
      testData: 'Input Diterima: 75 Dus vs Sisa PO: 40 Dus',
      expectedResult: 'Sistem menolak dengan pesan error: "Kuantitas penerimaan (75 Dus) melebihi sisa kuantitas pesanan PO (40 Dus). Tolak kelebihan barang atau ajukan revisi PO".',
      passCriteria: 'Validasi over-delivery mencegah pembengkakan persediaan tidak terencana.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-007',
      module: '7. Pengadaan & AP',
      subProcess: 'Expired Goods Rejection',
      actor: 'Staff Gudang (Warehouse Receiver)',
      scenarioType: 'BAD SCENARIO',
      title: 'Penerimaan Barang Ditolak karena Tanggal Kedaluwarsa Sudah Lewat / Terlalu Dekat',
      description: 'Mencegah staf gudang menerima barang dari supplier yang tanggal kadaluwarsanya sudah lewat atau kurang dari batas minimal kebijakan penerimaan (misal: < 6 bulan).',
      preconditions: 'Form GRN untuk produk makanan basah.',
      steps: '1. Masukkan tanggal kedaluwarsa yang sudah lewat (misal: 2025-01-01)\n2. Klik Posting Penerimaan',
      testData: 'Expiry Date: 2025-01-01 (Sudah Kedaluwarsa)',
      expectedResult: 'Sistem memblokir penerimaan: "Barang tidak dapat diterima: Tanggal kedaluwarsa produk sudah terlewati. Wajib tolak barang kepada supplier".',
      passCriteria: 'Validasi expiry date penerimaan aktif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-008',
      module: '7. Pengadaan & AP',
      subProcess: '3-Way Matching Verification',
      actor: 'Staff Keuangan (Finance / AP Officer)',
      scenarioType: 'NORMAL',
      title: 'Pencatatan Faktur Pembelian (Purchase Bill) & Verifikasi 3-Way Matching',
      description: 'Staf keuangan memverifikasi kesesuaian antara dokumen Purchase Order, Berita Acara Penerimaan Barang (GRN), dan Faktur Tagihan Vendor (3-Way Matching).',
      preconditions: 'PO dan GRN 100 Dus Mie Instan sudah berstatus POSTED.',
      steps: '1. Buka menu Utang Usaha (AP) > Faktur Pembelian (Bill) > "+ Catat Faktur Vendor"\n2. Pilih No PO dan No GRN terkait\n3. Verifikasi kuantiti dan harga per unit\n4. Simpan Faktur Pembelian Vendor',
      testData: '3-Way Match: PO 100 Dus @ Rp 100rb = GRN 100 Dus = Bill Rp 10.000.000',
      expectedResult: '3-Way Matching berstatus MATCHED. Faktur utang usaha terbit berstatus UNPAID dan siap dijadwalkan pembayarannya.',
      passCriteria: 'Tabel purchase_invoices mencatat status UNPAID dan relasi 3-way matching valid.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-009',
      module: '7. Pengadaan & AP',
      subProcess: '3-Way Matching Discrepancy Guard',
      actor: 'Staff Keuangan (Finance / AP Officer)',
      scenarioType: 'BAD SCENARIO',
      title: '3-Way Matching Ditolak karena Selisih Harga / Kuantitas Melebihi Toleransi',
      description: 'Mencegah pengesahan tagihan vendor jika harga satuan pada faktur vendor lebih mahal daripada harga yang disepakati pada PO tanpa konfirmasi.',
      preconditions: 'PO menyepakati harga Rp 100.000/dus.',
      steps: '1. Catat faktur vendor dengan harga satuan Rp 125.000/dus (kenaikan 25% tanpa addendum PO)\n2. Klik Verifikasi & Posting Tagihan',
      testData: 'Harga PO: Rp 100.000 vs Tagihan Vendor: Rp 125.000',
      expectedResult: 'Sistem menandai selisih varians harga (Discrepancy) dan menahan penerbitan faktur: "Terdapat selisih harga sebesar Rp 25.000/dus (+25%). Diperlukan persetujuan penyesuaian harga dari Manajer Pengadaan".',
      passCriteria: 'Proteksi kebocoran kas akibat tagihan berlebih berjalan otomatis.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-010',
      module: '7. Pengadaan & AP',
      subProcess: 'AP Settlement',
      actor: 'Staff Keuangan (Finance / AP Officer)',
      scenarioType: 'NORMAL',
      title: 'Pelunasan Utang Usaha ke Pemasok (AP Payment) via Transfer Bank',
      description: 'Melakukan pembayaran tagihan utang vendor yang telah jatuh tempo melalui transfer bank dan mencatat bukti potong/transfer.',
      preconditions: 'Faktur vendor senilai Rp 10.000.000 berstatus UNPAID.',
      steps: '1. Buka menu Pembayaran Utang (AP) > "+ Catat Pembayaran Utang"\n2. Pilih Supplier: PT Sumber Pangan\n3. Masukkan Nominal Bayar: Rp 10.000.000 via Rekening Bank Mandiri Perusahaan\n4. Pilih faktur yang dilunasi\n5. Simpan Pembayaran Utang',
      testData: 'Bayar Utang Lunas: Rp 10.000.000',
      expectedResult: 'Status faktur pembelian berubah menjadi PAID. Saldo utang dagang perusahaan pada buku besar AP berkurang Rp 10.000.000.',
      passCriteria: 'Tabel ap_payment_allocations mencatat pelunasan akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-011',
      module: '7. Pengadaan & AP',
      subProcess: 'Partial AP Payment',
      actor: 'Staff Keuangan (Finance / AP Officer)',
      scenarioType: 'NORMAL',
      title: 'Pembayaran Utang AP Parsial (Cicilan Tagihan Vendor)',
      description: 'Membayar sebagian tagihan vendor sebesar Rp 4.000.000 dari total faktur Rp 10.000.000.',
      preconditions: 'Faktur utang aktif Rp 10.000.000.',
      steps: '1. Catat pembayaran AP sebesar Rp 4.000.000\n2. Alokasikan ke faktur vendor terkait\n3. Simpan pembayaran',
      testData: 'Bayar: Rp 4.000.000 (Sisa Utang: Rp 6.000.000)',
      expectedResult: 'Status faktur berubah menjadi PARTIALLY_PAID. Sisa saldo utang tercatat Rp 6.000.000.',
      passCriteria: 'Sisa utang berkurang proporsional.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-012',
      module: '7. Pengadaan & AP',
      subProcess: 'AP Aging Dashboard',
      actor: 'Finance & Accounting Manager',
      scenarioType: 'NORMAL',
      title: 'Monitoring Dashboard Analisis Umur Utang Vendor (AP Aging Dashboard)',
      description: 'Memantau jatuh tempo kewajiban pembayaran kepada seluruh supplier untuk mengatur arus kas keluar (cash outflow) perusahaan.',
      preconditions: 'Terdapat beberapa faktur utang vendor dengan berbagai tanggal jatuh tempo.',
      steps: '1. Masuk menu Finansial > AP Aging Dashboard\n2. Analisa pengelompokan utang (Belum Jatuh Tempo, 1-30 hari, 31-60 hari, >60 hari)\n3. Amati total kewajiban yang harus dibayar minggu ini',
      testData: 'Dashboard AP Aging',
      expectedResult: 'Dashboard menyajikan data umur utang vendor secara komprehensif, membantu perencanaan likuiditas kas.',
      passCriteria: 'Kalkulasi AP Aging akurat sesuai tanggal jatuh tempo faktur pembelian.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-PRC-013',
      module: '7. Pengadaan & AP',
      subProcess: 'Purchase Return & Debit Note',
      actor: 'Staff Gudang & Staff Pengadaan',
      scenarioType: 'NORMAL',
      title: 'Retur Pembelian ke Supplier (Purchase Return) & Penerbitan Nota Debit',
      description: 'Mengembalikan 10 Dus barang rusak kepada vendor dan menerbitkan Nota Debit (Debit Note) untuk memotong saldo utang usaha perusahaan.',
      preconditions: 'Barang diterima sebelumnya memiliki cacat bawaan pabrik.',
      steps: '1. Buka menu Pengadaan > Retur Pembelian > "+ Retur Baru"\n2. Pilih Supplier dan No Faktur Asli\n3. Masukkan Qty Retur: 10 Dus\n4. Pilih Alasan: "Cacat Pabrik"\n5. Proses Retur Pembelian',
      testData: 'Retur Pembelian 10 Dus @ Rp 100.000 = Rp 1.000.000',
      expectedResult: 'Dokumen retur selesai, stok gudang berkurang 10 Dus, dan Nota Debit terbit senilai Rp 1.000.000 untuk memotong tagihan vendor.',
      passCriteria: 'Saldo utang kepada supplier terkait otomatis berkurang Rp 1.000.000.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 8: MUTASI PERSEDIAAN, TRANSFER ANTAR-GUDANG & STOCK OPNAME
    // -----------------------------------------------------------------------
    {
      id: 'UAT-INV-001',
      module: '8. Inventori & Mutasi',
      subProcess: 'Transfer Out to In-Transit',
      actor: 'Staff Gudang Asal (Warehouse Dispatcher)',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Pengiriman Transfer Antar-Gudang (Transfer Out) -> Status IN_TRANSIT',
      description: 'Mengirimkan 30 Pcs barang dari Gudang Pusat ke Gudang Cabang Senayan City; stok langsung keluar dari gudang asal dan beralih ke status IN_TRANSIT.',
      preconditions: 'Gudang Pusat memiliki stok 100 Pcs.',
      steps: '1. Buka menu Inventori > Transfer Stok > "+ Transfer Baru"\n2. Pilih Gudang Asal: "Gudang Pusat" dan Gudang Tujuan: "Gudang Senayan City"\n3. Tambahkan produk Milo UHT Qty: 30 Pcs\n4. Klik "Kirim Barang (Transfer Out)"',
      testData: 'Kirim 30 Pcs Milo dari Pusat ke Senayan',
      expectedResult: 'Dokumen transfer berstatus IN_TRANSIT. Stok Gudang Pusat berkurang dari 100 menjadi 70 Pcs. Stok belum masuk ke Senayan (masih di jalan).',
      passCriteria: 'Tabel stock_transfers mencatat status IN_TRANSIT.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-002',
      module: '8. Inventori & Mutasi',
      subProcess: 'Transfer Out Guard',
      actor: 'Staff Gudang Asal (Warehouse Dispatcher)',
      scenarioType: 'BAD SCENARIO',
      title: 'Transfer Out Ditolak jika Kuantitas Melebihi Stok Tersedia di Gudang Asal',
      description: 'Mencegah pembuatan pengiriman transfer jika stok fisik yang tersedia di gudang asal kurang dari permintaan.',
      preconditions: 'Gudang asal hanya memiliki 10 Pcs.',
      steps: '1. Pada form Transfer Stok, masukkan Qty: 50 Pcs\n2. Klik Kirim Transfer',
      testData: 'Permintaan Transfer: 50 Pcs vs Stok Asal: 10 Pcs',
      expectedResult: 'Sistem menolak dengan pesan error: "Stok gudang asal tidak mencukupi untuk transfer. Stok tersedia: 10 Pcs".',
      passCriteria: 'Validasi transfer out mencegah stok gudang asal negatif.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-003',
      module: '8. Inventori & Mutasi',
      subProcess: 'Transfer In Receive',
      actor: 'Staff Gudang Tujuan (Warehouse Receiver)',
      scenarioType: 'NORMAL',
      title: 'Penerimaan Transfer Masuk di Gudang Tujuan (Transfer In dari Status IN_TRANSIT)',
      description: 'Truk pengiriman tiba di Gudang Senayan City; staf gudang tujuan memeriksa fisik 30 Pcs barang dan mengonfirmasi penerimaan transfer masuk.',
      preconditions: 'Terdapat transfer berstatus IN_TRANSIT sebanyak 30 Pcs.',
      steps: '1. Masuk menu Transfer Stok di Gudang Senayan City\n2. Buka dokumen transfer IN_TRANSIT terkait\n3. Verifikasi jumlah fisik barang (30 Pcs cocok)\n4. Klik "Konfirmasi Penerimaan Barang (Transfer In)"',
      testData: 'Terima 30 Pcs di Gudang Senayan',
      expectedResult: 'Status transfer berubah menjadi RECEIVED. Stok Gudang Senayan City bertambah +30 Pcs pada kartu stok.',
      passCriteria: 'Perjalanan stok tuntas, mutasi TRANSFER_IN tercatat di gudang tujuan.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-004',
      module: '8. Inventori & Mutasi',
      subProcess: 'Transfer Variance Resolution',
      actor: 'Staff Gudang Tujuan & Supervisor Logistik',
      scenarioType: 'EDGE CASE',
      title: 'Penanganan Selisih Barang Hilang / Rusak Selama Perjalanan (Variance In-Transit)',
      description: 'Dari 30 Pcs barang yang dikirim, 2 Pcs pecah di perjalanan truk. Staf menerima 28 Pcs barang baik dan mencatat 2 Pcs sebagai selisih rusak dalam perjalanan.',
      preconditions: 'Transfer IN_TRANSIT memuat 30 Pcs.',
      steps: '1. Pada form penerimaan transfer, masukkan Qty Diterima Baik: 28 Pcs dan Qty Rusak: 2 Pcs\n2. Masukkan alasan: "Pecah terbentur saat transportasi truk"\n3. Klik Konfirmasi Penerimaan Parsial & Adjustment',
      testData: 'Kirim: 30 Pcs -> Terima Baik: 28 Pcs, Selisih Rusak: 2 Pcs',
      expectedResult: 'Stok gudang tujuan bertambah +28 Pcs. Selisih 2 Pcs dicatat sebagai penyesuaian biaya kehilangan dalam perjalanan (Transit Loss) dengan audit log lengkap.',
      passCriteria: 'Integritas pembukuan stok tidak menggantung di status in-transit.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-005',
      module: '8. Inventori & Mutasi',
      subProcess: 'Stock Opname Session & Freeze',
      actor: 'Kepala Gudang / Tim Stock Opname',
      scenarioType: 'NORMAL',
      title: 'Pembuatan Sesi Stock Opname & Pembekuan Stok Sementara (Freeze Stock)',
      description: 'Membuka sesi stock opname bulanan di Gudang Toko dan membekukan status mutasi stok agar tidak terganggu aktivitas keluar-masuk saat perhitungan fisik berlangsung.',
      preconditions: 'Jadwal stock opname bulanan.',
      steps: '1. Buka menu Inventori > Stock Opname > "+ Sesi Opname Baru"\n2. Pilih Lokasi: Gudang Toko Grand Indonesia\n3. Pilih Cakupan: "Kategori Minuman"\n4. Centang opsi: "Bekukan Mutasi Selama Perhitungan Fisik (Freeze Stock)"\n5. Klik "Mulai Sesi Opname"',
      testData: 'Sesi Opname Kategori Minuman (Status: IN_PROGRESS / FROZEN)',
      expectedResult: 'Sesi opname aktif. Snapshot saldo buku tercatat di sistem sebagai acuan perbandingan hitung fisik.',
      passCriteria: 'Tabel opname_sessions terbuat dengan status IN_PROGRESS.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-006',
      module: '8. Inventori & Mutasi',
      subProcess: 'Frozen Stock Guard',
      actor: 'Kasir POS & Sistem Penjualan',
      scenarioType: 'BAD SCENARIO',
      title: 'Transaksi Penjualan Ditolak saat Item Sedang Dibekukan untuk Stock Opname',
      description: 'Mencegah penjualan kasir atau pengeluaran gudang atas barang yang sedang dalam proses perhitungan fisik stock opname beku.',
      preconditions: 'Kategori Minuman sedang dalam status pembekuan opname.',
      steps: '1. Di kasir POS, coba scan salah satu produk minuman yang sedang dibekukan\n2. Coba klik checkout',
      testData: 'Produk dalam status FROZEN opname',
      expectedResult: 'Sistem menolak dengan pesan peringatan: "Produk [Nama Produk] sedang dalam sesi Stock Opname aktif. Transaksi ditangguhkan sementara hingga sesi opname selesai".',
      passCriteria: 'Guard mencegah mutasi stok saat opname berlangsung.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-007',
      module: '8. Inventori & Mutasi',
      subProcess: 'Physical Count Entry & Variance',
      actor: 'Tim Pencatat Stock Opname',
      scenarioType: 'NORMAL',
      title: 'Penginputan Hasil Hitung Fisik (Physical Count) dan Deteksi Varians Selisih',
      description: 'Tim opname menginput hasil hitung fisik barang di rak; sistem secara otomatis menghitung selisih varians (stok buku vs stok fisik).',
      preconditions: 'Sesi opname aktif. Saldo buku Milo = 50 Pcs.',
      steps: '1. Pada lembar hitung opname, masukkan Hasil Hitung Fisik Milo UHT: 48 Pcs (Selisih -2 Pcs)\n2. Masukkan Hasil Hitung Teh Botol: 32 Pcs (Saldo buku 30 Pcs -> Selisih +2 Pcs)\n3. Klik "Hitung Varians Opname"',
      testData: 'Milo: Buku 50, Fisik 48 (Var -2). Teh: Buku 30, Fisik 32 (Var +2)',
      expectedResult: 'Tabel opname menampilkan kolom varians selisih dengan highlight merah untuk minus dan hijau untuk plus beserta estimasi nilai rupiah selisih.',
      passCriteria: 'Field physicalCount dan varianceQty terhitung otomatis.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-008',
      module: '8. Inventori & Mutasi',
      subProcess: 'Opname Adjustment Approval',
      actor: 'Internal Auditor / Kepala Gudang',
      scenarioType: 'NORMAL',
      title: 'Approval & Posting Penyesuaian Stok (Stock Adjustment) Hasil Stock Opname',
      description: 'Pimpinan gudang menyetujui hasil varians opname; sistem otomatis melakukan penyesuaian saldo kartu stok agar sesuai dengan jumlah fisik aktual.',
      preconditions: 'Varians opname telah diverifikasi.',
      steps: '1. Login sebagai Kepala Gudang\n2. Buka sesi opname yang menunggu approval\n3. Klik "Setujui & Posting Penyesuaian Stok (Adjust Stock)"\n4. Konfirmasi posting',
      testData: 'Posting Penyesuaian Selisih Opname',
      expectedResult: 'Sesi opname ditutup (status COMPLETED). Saldo kartu stok Milo disesuaikan menjadi 48 Pcs dan Teh Botol menjadi 32 Pcs. Pembekuan stok dicabut.',
      passCriteria: 'Tabel stock_movements mencatat tipe OPNAME_ADJUSTMENT.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-009',
      module: '8. Inventori & Mutasi',
      subProcess: 'Stock Card Audit',
      actor: 'Inventory Controller',
      scenarioType: 'NORMAL',
      title: 'Pengecekan Kartu Stok (Stock Card) Riwayat Mutasi Masuk/Keluar Realtime',
      description: 'Memeriksa keakuratan buku besar persediaan (Kartu Stok) per barang, per gudang, lengkap dengan tanggal, nomor dokumen referensi, mutasi masuk, keluar, dan saldo akhir.',
      preconditions: 'Barang telah mengalami beragam transaksi (PO, Sale, Transfer, Opname).',
      steps: '1. Buka menu Inventori > Kartu Stok\n2. Pilih Produk: Milo UHT 200ml dan Lokasi: Gudang Toko\n3. Periksa kronologi baris mutasi persediaan',
      testData: 'Kartu Stok Milo UHT',
      expectedResult: 'Kartu stok menampilkan urutan kronologis yang sinkron secara matematis: Saldo Awal + Masuk - Keluar = Saldo Akhir.',
      passCriteria: 'Integrity constraint saldo berjalan terbukti 100% konsisten.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-010',
      module: '8. Inventori & Mutasi',
      subProcess: 'Manual Stock Adjustment',
      actor: 'Supervisor Gudang',
      scenarioType: 'NORMAL',
      title: 'Penyesuaian Stok Manual (Manual Adjustment) dengan Alasan Kerusakan / Kehilangan',
      description: 'Melakukan penyesuaian stok keluar secara manual untuk 3 Pcs produk yang rusak akibat tertimpa rak gudang.',
      preconditions: 'Supervisor memiliki hak akses inventory:adjust.',
      steps: '1. Masuk menu Inventori > Penyesuaian Stok > "+ Penyesuaian Baru"\n2. Pilih Produk, Qty: -3 Pcs (Adjustment Out)\n3. Pilih Alasan Wajib: "Kerusakan Fisik di Gudang (Damaged)"\n4. Klik Simpan Penyesuaian',
      testData: 'Adjustment Out: 3 Pcs, Alasan: Damaged',
      expectedResult: 'Stok berkurang 3 Pcs, tercatat di kartu stok dengan keterangan alasan dan nama supervisor yang melakukan penyesuaian.',
      passCriteria: 'Record stock_adjustments tersimpan dengan status POSTED.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-INV-011',
      module: '8. Inventori & Mutasi',
      subProcess: 'Adjustment Reason Guard',
      actor: 'Supervisor Gudang',
      scenarioType: 'BAD SCENARIO',
      title: 'Penyesuaian Stok Manual Ditolak Tanpa Input Alasan Wajib',
      description: 'Mencegah penyesuaian stok liar tanpa adanya alasan pertanggungjawaban yang jelas.',
      preconditions: 'Form penyesuaian stok manual terbuka.',
      steps: '1. Masukkan kuantiti penyesuaian stok\n2. Kosongkan kolom alasan penyesuaian\n3. Klik Simpan',
      testData: 'Alasan penyesuaian: kosong',
      expectedResult: 'Sistem memblokir penyimpanan dengan error: "Alasan penyesuaian stok wajib diisi untuk kepatuhan audit inventori".',
      passCriteria: 'Field reason wajib terisi.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 9: LAPORAN FINANSIAL, HPP FIFO & BISNIS
    // -----------------------------------------------------------------------
    {
      id: 'UAT-REP-001',
      module: '9. Laporan & Finansial',
      subProcess: 'Sales Report & Filters',
      actor: 'Store Manager / Finance Staff',
      scenarioType: 'NORMAL',
      title: 'Laporan Penjualan Terinci (Gross, Net, Diskon, PPN, dan Metode Bayar)',
      description: 'Melihat dan memfilter laporan omzet penjualan berdasarkan rentang tanggal, filter outlet tertentu, kategori barang, dan breakdown metode pembayaran.',
      preconditions: 'Telah ada transaksi penjualan.',
      steps: '1. Buka menu Laporan > Tab Penjualan (Sales)\n2. Pilih rentang tanggal "Bulan Ini" dan pilih Outlet Grand Indonesia\n3. Klik Tampilkan Laporan\n4. Periksa ringkasan Gross Sales, Diskon Total, Net Sales, dan Pajak',
      testData: 'Laporan Penjualan Bulan Berjalan',
      expectedResult: 'Laporan menyajikan metrik penjualan akurat, grafik tren harian, dan tabel rincian transaksi per kasir.',
      passCriteria: 'Data agregat sesuai dengan penjumlahan matematis pesanan.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-REP-002',
      module: '9. Laporan & Finansial',
      subProcess: 'Gross Profit & P&L FIFO',
      actor: 'Finance & Accounting Manager',
      scenarioType: 'NORMAL',
      title: 'Laporan Laba Rugi & Gross Margin dengan Kalkulasi HPP FIFO Realtime',
      description: 'Memverifikasi perhitungan laba kotor (Gross Profit = Penjualan Bersih - Harga Pokok Penjualan HPP FIFO) secara otomatis dari pergerakan batch barang yang terjual.',
      preconditions: 'Barang terjual memiliki riwayat harga beli batch masuk FIFO yang beragam.',
      steps: '1. Buka menu Laporan > Tab Laba Rugi / Margin\n2. Pilih periode tanggal evaluasi\n3. Periksa perhitungan COGS / HPP dan Gross Profit Margin (%)',
      testData: 'Analisis Margin Laba Kotor FIFO',
      expectedResult: 'Sistem menampilkan Pendapatan, HPP FIFO akurat, Laba Kotor Nominal, dan Persentase Gross Margin (%) secara tepat.',
      passCriteria: 'HPP dihitung berdasarkan harga pokok aktual batch barang yang teralokasi.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-REP-003',
      module: '9. Laporan & Finansial',
      subProcess: 'Cashier Sessions Audit',
      actor: 'Store Manager / Head of Cashier',
      scenarioType: 'NORMAL',
      title: 'Laporan Performa Sesi Kasir & Z-Report Terpadu',
      description: 'Mengevaluasi seluruh riwayat buka-tutup shift kasir, total penerimaan uang tunai, non-tunai, void, dan deteksi selisih kas fisik (cash variance).',
      preconditions: 'Beberapa shift kasir telah ditutup.',
      steps: '1. Buka menu Laporan > Tab Sesi Kasir\n2. Filter kasir tertentu\n3. Periksa kolom Selisih Kas (Over / Short)',
      testData: 'Audit Sesi Kasir 30 Hari Terakhir',
      expectedResult: 'Tabel menampilkan seluruh sesi kasir, jam operasional, modal awal, total omzet, dan rincian selisih kas fisik yang disorot jelas jika terdapat selisih.',
      passCriteria: 'Data sesi kasir tersinkron dengan rekap Z-Report.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-REP-004',
      module: '9. Laporan & Finansial',
      subProcess: 'Inventory Valuation Report',
      actor: 'Finance & Accounting Manager',
      scenarioType: 'NORMAL',
      title: 'Laporan Nilai Aset Persediaan & Valuasi Stok FIFO',
      description: 'Mengetahui total nilai kapital aset persediaan barang yang ada di seluruh gudang toko berdasarkan kalkulasi valuasi FIFO.',
      preconditions: 'Stok gudang aktif.',
      steps: '1. Buka menu Laporan > Tab Inventori & Valuasi\n2. Periksa Total Nilai Aset Persediaan (Total Asset Valuation)\n3. Filter per kategori produk',
      testData: 'Valuasi Persediaan FIFO',
      expectedResult: 'Sistem menampilkan total nilai aset rupiah dari seluruh sisa stok on-hand dikalikan harga perolehan batch masing-masing.',
      passCriteria: 'Formula SUM(stok_batch * harga_beli_batch) terbukti akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-REP-005',
      module: '9. Laporan & Finansial',
      subProcess: 'CSAT Customer Satisfaction Analytics',
      actor: 'Marketing & Customer Care Lead',
      scenarioType: 'NORMAL',
      title: 'Laporan Kepuasan Pelanggan CFD (CSAT Analytics & Feedback Tags)',
      description: 'Menganalisis skor kepuasan pelanggan yang dihimpun dari touchscreen CFD, persentase rating bintang 1-5, dan tag masukan terfavorit.',
      preconditions: 'Pelanggan telah memberikan rating di CFD.',
      steps: '1. Buka menu Laporan > Tab Rating Kepuasan Pelanggan (Ratings)\n2. Periksa rata-rata skor CSAT (misal: 4.8 / 5.0)\n3. Analisa distribusi bintang dan tag feedback pelanggan',
      testData: 'Laporan CSAT CFD',
      expectedResult: 'Dashboard menampilkan grafik distribusi kepuasan pelanggan secara visual, memudahkan evaluasi keramahan kasir dan kecepatan pelayanan.',
      passCriteria: 'Agregasi rata-rata rating score dan feedback tag counter akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-REP-006',
      module: '9. Laporan & Finansial',
      subProcess: 'Excel & CSV Export',
      actor: 'Staff Laporan / User Operasional',
      scenarioType: 'NORMAL',
      title: 'Ekspor Seluruh Laporan ke Format Excel (.xlsx) dan CSV dengan Format Standar',
      description: 'Mengunduh laporan penjualan dan laba rugi ke file spreadsheet Excel (.xlsx) dengan header rapi, angka terformat mata uang, dan metadata tanggal.',
      preconditions: 'Data laporan tampil di layar.',
      steps: '1. Klik tombol "Ekspor ke Excel (.xlsx)"\n2. Klik tombol "Ekspor ke CSV"\n3. Buka file hasil unduhan di Microsoft Excel',
      testData: 'Ekspor Laporan Penjualan',
      expectedResult: 'File terunduh sempurna, seluruh baris data lengkap, kolom angka terformat number/currency, dan siap diolah tim akuntansi.',
      passCriteria: 'Fungsi exportReportToExcel menghasilkan file binary valid.',
      status: 'Belum Diuji',
      notes: '',
    },

    // -----------------------------------------------------------------------
    // MODULE 10: HARDWARE KASIR, KEAMANAN & RBAC
    // -----------------------------------------------------------------------
    {
      id: 'UAT-SEC-001',
      module: '10. Hardware & Keamanan',
      subProcess: 'ESC/POS Thermal Printing',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pencetakan Struk Transaksi ke Printer Thermal ESC/POS (58mm & 80mm)',
      description: 'Menguji pencetakan langsung struk belanja ke printer thermal kasir (ESC/POS command) via koneksi USB atau Network IP tanpa dialog browser print.',
      preconditions: 'Printer thermal 80mm terhubung dan terkonfigurasi di Pengaturan Hardware Kasir.',
      steps: '1. Selesaikan transaksi di kasir\n2. Sistem otomatis memicu perintah direct print ke printer thermal\n3. Amati hasil cetak struk fisik',
      testData: 'Printer ESC/POS 80mm',
      expectedResult: 'Struk tercetak instan, teks tajam, logo toko muncul, item belanja tersusun rata kanan-kiri, dan printer melakukan auto-cut kertas.',
      passCriteria: 'hardwareManager.printReceipt mengirim buffer ESC/POS valid.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-002',
      module: '10. Hardware & Keamanan',
      subProcess: 'Cash Drawer Kick Pulse',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Pembukaan Laci Kas Otomatis (Cash Drawer Kick RJ11) saat Pembayaran Tunai',
      description: 'Laci uang kasir (cash drawer) otomatis terbuka (terpicu sinyal kick pulse RJ11 via printer thermal) saat transaksi tunai selesai.',
      preconditions: 'Kabel RJ11 cash drawer terhubung ke printer thermal.',
      steps: '1. Selesaikan pembayaran tunai di kasir\n2. Amati reaksi fisik laci kasir',
      testData: 'Pembayaran Tunai Lunas',
      expectedResult: 'Laci kasir otomatis terbuka dengan bunyi "klik" tanpa perlu diputar manual menggunakan kunci fisik.',
      passCriteria: 'Perintah pulse ESC/POS (p 0 25 250) dikirim bersama struk tunai.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-003',
      module: '10. Hardware & Keamanan',
      subProcess: 'Receipt Reprint Watermark',
      actor: 'Kasir POS (Cashier)',
      scenarioType: 'NORMAL',
      title: 'Cetak Ulang Struk (Reprint) Berlabel Tanda "COPY / REPRINT"',
      description: 'Pelanggan meminta cetak ulang struk yang hilang; struk cetak kedua wajib mencantumkan label "REPRINT / DUPLIKAT" untuk mencegah manipulasi penagihan ganda.',
      preconditions: 'Order sudah selesai sebelumnya.',
      steps: '1. Buka Riwayat Transaksi Kasir > Pilih Order\n2. Klik tombol "Cetak Ulang Struk (Reprint)"\n3. Amati hasil struk yang keluar',
      testData: 'Reprint Struk Transaksi',
      expectedResult: 'Struk tercetak dengan watermark teks jelas: "*** REPRINT / SALINAN STRUK ***" beserta waktu pencetakan ulang.',
      passCriteria: 'Flag isReprint = true disematkan pada payload struk.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-004',
      module: '10. Hardware & Keamanan',
      subProcess: 'RBAC Authorization Guard',
      actor: 'Kasir POS (Unauthorized Access Attempt)',
      scenarioType: 'BAD SCENARIO',
      title: 'Pembatasan Hak Akses (RBAC): Kasir Diblokir Mengakses Menu Finansial & Pengaturan',
      description: 'Memastikan staf dengan peran Kasir tidak dapat membuka halaman Pengaturan Perusahaan, Konfigurasi Pajak, atau Laporan Margin.',
      preconditions: 'Login dengan akun staf Kasir.',
      steps: '1. Coba klik menu Pengaturan Perusahaan atau ketik URL langsung: "/company/settings"\n2. Coba buka URL laporan laba rugi: "/reports?tab=MARGIN"',
      testData: 'Role: CASHIER mencoba akses endpoint admin',
      expectedResult: 'Sistem mengarahkan ke halaman 403 Forbidden atau menampilkan alert: "Akses Ditolak: Peran Anda tidak memiliki izin untuk melihat modul ini".',
      passCriteria: 'Backend NestJS JwtAuthGuard & PermissionsGuard menolak akses (HTTP 403).',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-005',
      module: '10. Hardware & Keamanan',
      subProcess: 'Brute-Force PIN Lockout',
      actor: 'Kasir / Pelaku Percobaan Brute Force',
      scenarioType: 'BAD SCENARIO',
      title: 'Proteksi Brute-Force PIN Supervisor: Akun Terkunci Otomatis Setelah 5x Salah PIN',
      description: 'Mencegah penebakan PIN otorisasi supervisor secara berulang-ulang melalui proteksi lockout bertingkat.',
      preconditions: 'Form otorisasi void / diskon aktif.',
      steps: '1. Masukkan PIN yang salah secara berturut-turut sebanyak 5 kali\n2. Amati respon sistem pada percobaan ke-5',
      testData: '5x Percobaan PIN Salah Berturut-turut',
      expectedResult: 'Sistem mengunci otorisasi selama 15 menit dengan pesan: "Terlalu banyak percobaan PIN salah. Otorisasi supervisor ditangguhkan selama 15 menit demi keamanan".',
      passCriteria: 'Rate limiter dan failed pin attempt counter memicu lockout.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-006',
      module: '10. Hardware & Keamanan',
      subProcess: 'JWT Security Guard',
      actor: 'External Attacker / Unauthorized Client',
      scenarioType: 'BAD SCENARIO',
      title: 'Penolakan Akses API Tanpa Token JWT Valid (HTTP 401 Unauthorized)',
      description: 'Menguji pertahanan API backend terhadap request HTTP langsung tanpa melampirkan Authorization Bearer Token.',
      preconditions: 'Endpoint API RjPOS aktif.',
      steps: '1. Kirim request HTTP POST ke endpoint `/api/pos/orders/create` tanpa header Authorization\n2. Kirim request dengan token yang sudah expired',
      testData: 'Request API tanpa JWT',
      expectedResult: 'Server menolak request dengan status HTTP 401 Unauthorized dan pesan: "Unauthorized access: Bearer token is missing or invalid". Data tidak dapat diakses.',
      passCriteria: 'Semua endpoint non-public dilindungi JwtAuthGuard.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-007',
      module: '10. Hardware & Keamanan',
      subProcess: 'Audit Trail Log',
      actor: 'Super Administrator / IT Security',
      scenarioType: 'NORMAL',
      title: 'Audit Trail Log: Pencatatan Append-Only Setiap Aksi Void, Edit Harga & Adjustment Stok',
      description: 'Memastikan setiap aksi sensitif (void transaksi, perubahan harga, otorisasi diskon, penyesuaian stok) tercatat di tabel audit_logs dengan IP address, user agent, timestamp, dan old/new values.',
      preconditions: 'Aksi void atau adjustment baru saja dilakukan.',
      steps: '1. Buka menu Perusahaan > Audit Trail Log\n2. Filter aktivitas berdasarkan tipe: "VOID_TRANSACTION" atau "STOCK_ADJUSTMENT"\n3. Periksa rincian data audit log',
      testData: 'Audit Log Pemeriksaan Keamanan',
      expectedResult: 'Audit log memuat baris catatan lengkap: waktu kejadian, nama user, alamat IP, nilai data sebelum dan sesudah perubahan secara transparan dan tidak dapat diedit/dihapus (append-only).',
      passCriteria: 'Tabel audit_logs menyimpan riwayat lengkap untuk kepatuhan ISO 27001 & UU PDP.',
      status: 'Belum Diuji',
      notes: '',
    },
    {
      id: 'UAT-SEC-008',
      module: '10. Hardware & Keamanan',
      subProcess: '2FA OTP Security',
      actor: 'Super Administrator',
      scenarioType: 'NORMAL',
      title: 'Penerapan Kebijakan Two-Factor Authentication (2FA OTP) Saat Login Administrator',
      description: 'Mengaktifkan kebijakan 2FA OTP wajib bagi akun dengan hak istimewa (Super Admin & Store Manager) untuk mencegah pembobolan akun.',
      preconditions: 'Kebijakan 2FA OTP diaktifkan di Pengaturan Keamanan.',
      steps: '1. Login menggunakan email dan password Super Admin\n2. Sistem meminta input 6 digit kode OTP yang dikirimkan ke aplikasi autentikator / email\n3. Masukkan kode OTP valid\n4. Klik Verifikasi',
      testData: 'Login Admin dengan verifikasi 2FA OTP',
      expectedResult: 'Admin berhasil masuk ke dashboard setelah verifikasi OTP sukses. Login ditolak jika kode OTP salah atau kedaluwarsa.',
      passCriteria: 'Mekanisme two_factor_secrets dan verifikasi OTP berfungsi akurat.',
      status: 'Belum Diuji',
      notes: '',
    },
  ];

  // =========================================================================
  // DYNAMIC STATISTICS CALCULATION
  // =========================================================================
  const totalScenarios = allScenarios.length;
  const totalNormal = allScenarios.filter((s) => s.scenarioType === 'NORMAL').length;
  const totalBad = allScenarios.filter((s) => s.scenarioType === 'BAD SCENARIO').length;
  const totalEdge = allScenarios.filter((s) => s.scenarioType === 'EDGE CASE').length;

  // Distinct Modules for Stats
  const moduleNames = [
    '1. Master Data & Organisasi',
    '2. Katalog Produk & Multi-Satuan',
    '3. Loyalitas & Promo Engine',
    '4. Transaksi Kasir POS (Core)',
    '5. Layar Pelanggan (CFD)',
    '6. Penjualan, SO TOP & AR',
    '7. Pengadaan, PO & Utang AP',
    '8. Mutasi Stok, Transfer & Opname',
    '9. Laporan Finansial & HPP FIFO',
    '10. Hardware Kasir & Keamanan',
  ];

  const moduleMapping = [
    { name: moduleNames[0], filter: (s) => s.module.includes('Master Data') },
    { name: moduleNames[1], filter: (s) => s.module.includes('Katalog') },
    { name: moduleNames[2], filter: (s) => s.module.includes('Loyalitas') },
    { name: moduleNames[3], filter: (s) => s.module.includes('Kasir POS') },
    { name: moduleNames[4], filter: (s) => s.module.includes('Customer Display') },
    { name: moduleNames[5], filter: (s) => s.module.includes('Penjualan') },
    { name: moduleNames[6], filter: (s) => s.module.includes('Pengadaan') },
    { name: moduleNames[7], filter: (s) => s.module.includes('Inventori') },
    { name: moduleNames[8], filter: (s) => s.module.includes('Laporan') },
    { name: moduleNames[9], filter: (s) => s.module.includes('Keamanan') || s.module.includes('Hardware') },
  ];

  // =========================================================================
  // SHEET 1: EXECUTIVE SUMMARY & TESTING GUIDE (RINGKASAN & PANDUAN)
  // =========================================================================
  const summarySheet = workbook.addWorksheet('📋 Ringkasan & Panduan', {
    views: [{ showGridLines: true }],
  });

  summarySheet.columns = [
    { width: 5 },  // A
    { width: 34 }, // B
    { width: 36 }, // C
    { width: 26 }, // D
    { width: 26 }, // E
    { width: 24 }, // F
  ];

  // Title Banner
  summarySheet.mergeCells('B2:F2');
  const titleCell = summarySheet.getCell('B2');
  titleCell.value = 'DOKUMEN RENCANA PENGUJIAN AKSEPTASI PENGGUNA (UAT PLAN)';
  titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: COLOR_WHITE } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TITLE_BG } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  summarySheet.getRow(2).height = 42;

  summarySheet.mergeCells('B3:F3');
  const subTitleCell = summarySheet.getCell('B3');
  subTitleCell.value = 'Sistem POS Ritel & Inventori Terintegrasi RjPOS Enterprise | ISO/IEC 27001 & UU PDP Baseline';
  subTitleCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: COLOR_WHITE } };
  subTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } };
  subTitleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  summarySheet.getRow(3).height = 24;

  // Metadata Table
  const metaData = [
    ['Nama Aplikasi', 'RjPOS Enterprise Multi-Outlet Retail Platform'],
    ['Versi Target UAT', 'v1.0.0 Production Release Candidate (Phase M8.5 Completed)'],
    ['Tanggal Terbit Dokumen', '14 Oktober 2026'],
    ['Penyusun Dokumen', 'Tim QA & Solution Architecture RjPOS (Muhammad Rijal / Antigravity)'],
    ['Klasifikasi Dokumen', 'CONFIDENTIAL - INTERNAL USE ONLY'],
    ['Lingkup Pengujian', '10 Modul Bisnis: Master Data, Multi-UOM, Promo, POS, CFD, Sales TOP, Direct Sale, Procurement, Transfer, Opname, FIFO, Hardware & Keamanan'],
  ];

  let currentMetaRow = 5;
  metaData.forEach(([label, value]) => {
    summarySheet.getCell(`B${currentMetaRow}`).value = label;
    summarySheet.getCell(`B${currentMetaRow}`).font = { name: 'Arial', size: 10, bold: true, color: { argb: '334155' } };
    summarySheet.getCell(`B${currentMetaRow}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F1F5F9' } };
    summarySheet.mergeCells(`C${currentMetaRow}:F${currentMetaRow}`);
    const vCell = summarySheet.getCell(`C${currentMetaRow}`);
    vCell.value = value;
    vCell.font = { name: 'Arial', size: 10, color: { argb: '0F172A' } };
    summarySheet.getRow(currentMetaRow).height = 22;
    currentMetaRow++;
  });

  // KPI Metric Cards
  currentMetaRow += 2;
  const kpiRow = currentMetaRow;
  
  const kpiCards = [
    { label: 'TOTAL SKENARIO UAT', value: `${totalScenarios} Skenario`, colStart: 'B', colEnd: 'B', color: '1E293B', txtColor: 'FFFFFF' },
    { label: 'NORMAL (HAPPY PATH)', value: `${totalNormal} Kasus`, colStart: 'C', colEnd: 'C', color: COLOR_NORMAL_BG, txtColor: COLOR_NORMAL_TXT },
    { label: 'BAD SCENARIO (GUARDS)', value: `${totalBad} Kasus`, colStart: 'D', colEnd: 'D', color: COLOR_BAD_BG, txtColor: COLOR_BAD_TXT },
    { label: 'EDGE CASES / RECOVERY', value: `${totalEdge} Kasus`, colStart: 'E', colEnd: 'F', color: COLOR_EDGE_BG, txtColor: COLOR_EDGE_TXT },
  ];

  kpiCards.forEach((kpi) => {
    if (kpi.colStart !== kpi.colEnd) {
      summarySheet.mergeCells(`${kpi.colStart}${kpiRow}:${kpi.colEnd}${kpiRow}`);
      summarySheet.mergeCells(`${kpi.colStart}${kpiRow + 1}:${kpi.colEnd}${kpiRow + 1}`);
    }
    const cLabel = summarySheet.getCell(`${kpi.colStart}${kpiRow}`);
    cLabel.value = kpi.label;
    cLabel.font = { name: 'Arial', size: 9, bold: true, color: { argb: '475569' } };
    cLabel.alignment = { horizontal: 'center', vertical: 'middle' };
    cLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };

    const cVal = summarySheet.getCell(`${kpi.colStart}${kpiRow + 1}`);
    cVal.value = kpi.value;
    cVal.font = { name: 'Arial', size: 14, bold: true, color: { argb: kpi.txtColor } };
    cVal.alignment = { horizontal: 'center', vertical: 'middle' };
    cVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kpi.color } };
  });

  summarySheet.getRow(kpiRow).height = 22;
  summarySheet.getRow(kpiRow + 1).height = 36;

  // Module Breakdown Table
  currentMetaRow += 4;
  summarySheet.mergeCells(`B${currentMetaRow}:F${currentMetaRow}`);
  const sec1 = summarySheet.getCell(`B${currentMetaRow}`);
  sec1.value = '📊 DISTRIBUSI MODUL, AKTOR & TIPE SKENARIO UAT (LENGKAP)';
  sec1.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLOR_WHITE } };
  sec1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } };
  sec1.alignment = { vertical: 'middle', indent: 1 };
  summarySheet.getRow(currentMetaRow).height = 28;

  currentMetaRow++;
  const distHeaders = ['No', 'Modul Proses Bisnis', 'Skenario Normal (Happy Path)', 'Bad Scenario / Guard', 'Total Skenario'];
  distHeaders.forEach((dh, idx) => {
    const colLetter = String.fromCharCode(66 + idx);
    const cell = summarySheet.getCell(`${colLetter}${currentMetaRow}`);
    cell.value = dh;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: '0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  summarySheet.getRow(currentMetaRow).height = 24;

  moduleMapping.forEach((m, idx) => {
    currentMetaRow++;
    const scs = allScenarios.filter(m.filter);
    const normalCount = scs.filter((s) => s.scenarioType === 'NORMAL').length;
    const badCount = scs.filter((s) => s.scenarioType !== 'NORMAL').length;

    summarySheet.getCell(`B${currentMetaRow}`).value = idx + 1;
    summarySheet.getCell(`B${currentMetaRow}`).alignment = { horizontal: 'center' };
    summarySheet.getCell(`C${currentMetaRow}`).value = m.name;
    summarySheet.getCell(`D${currentMetaRow}`).value = `${normalCount} Skenario`;
    summarySheet.getCell(`D${currentMetaRow}`).alignment = { horizontal: 'center' };
    summarySheet.getCell(`D${currentMetaRow}`).font = { bold: true, color: { argb: COLOR_NORMAL_TXT } };
    summarySheet.getCell(`E${currentMetaRow}`).value = `${badCount} Skenario`;
    summarySheet.getCell(`E${currentMetaRow}`).alignment = { horizontal: 'center' };
    summarySheet.getCell(`E${currentMetaRow}`).font = { bold: true, color: { argb: COLOR_BAD_TXT } };
    summarySheet.getCell(`F${currentMetaRow}`).value = `${scs.length} Skenario`;
    summarySheet.getCell(`F${currentMetaRow}`).alignment = { horizontal: 'center' };
    summarySheet.getCell(`F${currentMetaRow}`).font = { bold: true, color: { argb: '0F172A' } };
    summarySheet.getRow(currentMetaRow).height = 20;
  });

  // Sign-Off Block
  currentMetaRow += 3;
  summarySheet.mergeCells(`B${currentMetaRow}:F${currentMetaRow}`);
  const sec2 = summarySheet.getCell(`B${currentMetaRow}`);
  sec2.value = '✍️ LEMBAR PENGESAHAN HASIL PENGUJIAN (UAT SIGN-OFF)';
  sec2.font = { name: 'Arial', size: 11, bold: true, color: { argb: COLOR_WHITE } };
  sec2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } };
  sec2.alignment = { vertical: 'middle', indent: 1 };
  summarySheet.getRow(currentMetaRow).height = 28;

  currentMetaRow++;
  summarySheet.getCell(`B${currentMetaRow}`).value = 'Peran Otorisasi';
  summarySheet.getCell(`C${currentMetaRow}`).value = 'Nama Lengkap & Jabatan';
  summarySheet.getCell(`D${currentMetaRow}`).value = 'Status Rekomendasi';
  summarySheet.mergeCells(`E${currentMetaRow}:F${currentMetaRow}`);
  summarySheet.getCell(`E${currentMetaRow}`).value = 'Tanda Tangan & Tanggal';
  ['B', 'C', 'D', 'E', 'F'].forEach((col) => {
    summarySheet.getCell(`${col}${currentMetaRow}`).font = { name: 'Arial', size: 10, bold: true };
    summarySheet.getCell(`${col}${currentMetaRow}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };
    summarySheet.getCell(`${col}${currentMetaRow}`).alignment = { vertical: 'middle', horizontal: 'center' };
  });
  summarySheet.getRow(currentMetaRow).height = 24;

  const signRoles = [
    'Lead QA & Tester',
    'Store Manager / Operasional Ritel',
    'Kepala Gudang & Inventori',
    'Staff & Manajer Penjualan (Sales B2B)',
    'Finance & Accounting Manager',
    'Project Owner & Direksi',
  ];

  signRoles.forEach((role) => {
    currentMetaRow++;
    summarySheet.getCell(`B${currentMetaRow}`).value = role;
    summarySheet.getCell(`B${currentMetaRow}`).font = { bold: true };
    summarySheet.getCell(`C${currentMetaRow}`).value = '...........................................';
    summarySheet.getCell(`D${currentMetaRow}`).value = '[  ] DITERIMA   [  ] REVISI';
    summarySheet.getCell(`D${currentMetaRow}`).alignment = { horizontal: 'center' };
    summarySheet.mergeCells(`E${currentMetaRow}:F${currentMetaRow}`);
    summarySheet.getCell(`E${currentMetaRow}`).value = '................... , ..... / ..... / 2026';
    summarySheet.getRow(currentMetaRow).height = 30;
  });

  // =========================================================================
  // HELPER FUNCTION: POPULATE SCENARIO SHEET WITH 14 COLUMNS INCLUDING ACTOR
  // =========================================================================
  function populateSheet(sheet, scenarios, sheetTitle) {
    sheet.columns = standardColumns;
    sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: 4 }];

    // Row 1: Header Banner (Merged A1:N1 for 14 columns)
    sheet.mergeCells('A1:N1');
    const r1 = sheet.getCell('A1');
    r1.value = `DAFTAR SKENARIO UAT: ${sheetTitle.toUpperCase()}`;
    r1.font = { name: 'Arial', size: 12, bold: true, color: { argb: COLOR_WHITE } };
    r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_TITLE_BG } };
    r1.alignment = { vertical: 'middle', indent: 1 };
    sheet.getRow(1).height = 34;

    // Row 2: Sub-info
    sheet.mergeCells('A2:N2');
    const r2 = sheet.getCell('A2');
    r2.value = `Total Skenario: ${scenarios.length} | Kolom Aktor / Pelaku (Role) menunjukkan peran pelaksana skenario (Kasir, Supervisor, Sales B2B, Gudang, Finance, dll).`;
    r2.font = { name: 'Arial', size: 9.5, italic: true, color: { argb: '64748B' } };
    r2.alignment = { vertical: 'middle', indent: 1 };
    sheet.getRow(2).height = 20;

    // Row 3: Empty Separator
    sheet.getRow(3).height = 6;

    // Row 4: Column Headers (14 columns)
    const headerRow = sheet.getRow(4);
    headerRow.height = 28;
    standardColumns.forEach((col, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = col.header;
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLOR_WHITE } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_HEADER_BG } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: COLOR_BORDER } },
        left: { style: 'thin', color: { argb: COLOR_BORDER } },
        bottom: { style: 'medium', color: { argb: '0F172A' } },
        right: { style: 'thin', color: { argb: COLOR_BORDER } },
      };
    });

    // Populate Data Rows
    scenarios.forEach((sc, index) => {
      const rowNum = 5 + index;
      const row = sheet.getRow(rowNum);
      row.values = [
        sc.id,
        sc.module,
        sc.subProcess,
        sc.actor,
        sc.scenarioType,
        sc.title,
        sc.description,
        sc.preconditions,
        sc.steps,
        sc.testData,
        sc.expectedResult,
        sc.passCriteria,
        sc.status,
        sc.notes,
      ];

      const isEven = index % 2 === 0;
      const rowBgColor = isEven ? 'FFFFFF' : COLOR_ZEBRA;

      for (let colIdx = 1; colIdx <= 14; colIdx++) {
        const cell = row.getCell(colIdx);
        cell.font = { name: 'Arial', size: 9.5, color: { argb: '0F172A' } };
        cell.alignment = { vertical: 'top', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: COLOR_BORDER } },
          left: { style: 'thin', color: { argb: COLOR_BORDER } },
          bottom: { style: 'thin', color: { argb: COLOR_BORDER } },
          right: { style: 'thin', color: { argb: COLOR_BORDER } },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBgColor } };

        // Specific Center Alignments: ID, Actor, ScenarioType, Status
        if (colIdx === 1 || colIdx === 13) {
          cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
        }

        // Column 4: Actor / Role Styling
        if (colIdx === 4) {
          cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
          cell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: '0369A1' } };
        }

        // Column 5: Scenario Type Pill Colors
        if (colIdx === 5) {
          cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
          cell.font = { name: 'Arial', size: 9.5, bold: true };
          if (sc.scenarioType === 'BAD SCENARIO') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BAD_BG } };
            cell.font.color = { argb: COLOR_BAD_TXT };
          } else if (sc.scenarioType === 'NORMAL') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NORMAL_BG } };
            cell.font.color = { argb: COLOR_NORMAL_TXT };
          } else {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_EDGE_BG } };
            cell.font.color = { argb: COLOR_EDGE_TXT };
          }
        }

        // Column 13: Status Pill Colors
        if (colIdx === 13) {
          cell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: '64748B' } };
        }
      }

      row.height = 70; // Comfortable multi-line view
    });

    // Auto-filter on row 4 across all 14 columns
    sheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4, column: 14 },
    };
  }

  // =========================================================================
  // SHEET 2: MASTER LIST (ALL 121 SCENARIOS IN ONE COMPREHENSIVE VIEW)
  // =========================================================================
  const masterSheet = workbook.addWorksheet('📑 Seluruh Skenario (Master)', {
    views: [{ showGridLines: true }],
  });
  populateSheet(masterSheet, allScenarios, 'Seluruh Alur Bisnis & Skenario Lengkap RjPOS');

  // =========================================================================
  // PROCESS-SPECIFIC SHEETS (10 DEDICATED PROCESS MODULES)
  // =========================================================================
  const sheetDefinitions = [
    {
      name: '1. Master Data & Peran',
      filter: (s) => s.module.includes('Master Data'),
      title: 'Master Data Organisasi, Multi-Gudang, Pajak, Syarat Bayar & Hak Akses Peran',
    },
    {
      name: '2. Katalog & Multi-Satuan',
      filter: (s) => s.module.includes('Katalog'),
      title: 'Katalog Produk, Multi-Satuan UOM, Harga Grosir, Batch Expiry & Combo',
    },
    {
      name: '3. Loyalitas & Promo',
      filter: (s) => s.module.includes('Loyalitas'),
      title: 'Simulator Promo, Diskon Bertingkat, BXGY, Voucher, Poin Member & Rollback',
    },
    {
      name: '4. Transaksi Kasir POS',
      filter: (s) => s.module.includes('Kasir POS'),
      title: 'Core POS: Shift, Scan, Auto-Split FEFO, Hold/Resume, Multi-Payment & Z-Report',
    },
    {
      name: '5. Customer Display (CFD)',
      filter: (s) => s.module.includes('Customer Display'),
      title: 'Layar Pelanggan CFD: Realtime Sync, Slideshow Promo 70%, Video & Rating CSAT',
    },
    {
      name: '6. Penjualan, SO TOP & AR',
      filter: (s) => s.module.includes('Penjualan'),
      title: 'Sales Order TOP Kredit, Penjualan Direct Tunai, Faktur Konsolidasi & Piutang AR',
    },
    {
      name: '7. Pengadaan, PO & Utang AP',
      filter: (s) => s.module.includes('Pengadaan'),
      title: 'Purchase Order Approval, Penerimaan GRN Batch, 3-Way Matching & Utang AP',
    },
    {
      name: '8. Mutasi Stok & Opname',
      filter: (s) => s.module.includes('Inventori'),
      title: 'Transfer Antar-Gudang IN_TRANSIT, Stock Opname Beku, Varians & Kartu Stok',
    },
    {
      name: '9. Laporan & HPP FIFO',
      filter: (s) => s.module.includes('Laporan'),
      title: 'Laba Rugi HPP FIFO, Valuasi Persediaan, Sesi Kasir & Ekspor Excel/CSV',
    },
    {
      name: '10. Hardware & Keamanan',
      filter: (s) => s.module.includes('Keamanan') || s.module.includes('Hardware'),
      title: 'Printer Thermal ESC/POS, Cash Drawer RJ11, Brute-Force Lockout & Audit Trail',
    },
  ];

  sheetDefinitions.forEach((def) => {
    const scenariosForSheet = allScenarios.filter(def.filter);
    const subSheet = workbook.addWorksheet(def.name, {
      views: [{ showGridLines: true }],
    });
    populateSheet(subSheet, scenariosForSheet, def.title);
  });

  // =========================================================================
  // SAVE WORKBOOK TO FILE (HANDLING EBUSY GRACEFULLY IF EXCEL IS OPEN)
  // =========================================================================
  const outputPath = path.resolve('d:/Project/RjPOS/UAT_Scenarios_RjPOS.xlsx');
  try {
    await workbook.xlsx.writeFile(outputPath);
    console.log(`\n✅ UAT Excel Workbook successfully regenerated at: ${outputPath}`);
  } catch (err) {
    if (err.code === 'EBUSY') {
      const fallbackPath = path.resolve('d:/Project/RjPOS/UAT_Scenarios_RjPOS_Updated.xlsx');
      await workbook.xlsx.writeFile(fallbackPath);
      console.log(`\n⚠️ Primary file ${outputPath} is currently opened in Excel.`);
      console.log(`✅ Saved latest updated version with all expanded scenarios to: ${fallbackPath}`);
    } else {
      throw err;
    }
  }

  console.log(`📊 Total Scenarios Generated: ${allScenarios.length}`);
  console.log(`📑 Total Worksheets Created: ${workbook.worksheets.length}`);
}

generateUatWorkbook().catch((err) => {
  console.error('❌ Failed to generate UAT workbook:', err);
  process.exit(1);
});
