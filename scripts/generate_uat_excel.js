const ExcelJS = require('exceljs');
const path = require('path');
const { allScenarios } = require('./uat_scenarios_data');

const moduleWorksheets = [
  { name: '1. Master Data', sheetName: '1. Master Data', focus: 'Organisasi, Outlet, Gudang, Rak, Role RBAC, Karyawan, Pelanggan B2B/B2C, Supplier, Satuan UoM, Aturan Restriksi Hapus', dependency: 'Awal (Clean DB: Super Admin RJPOS saja)' },
  { name: '2. Katalog & Produk', sheetName: '2. Katalog & Produk', focus: 'Kategori, Multi-UOM & Rasio, Produk Standar, Varian Matrix, BoM KiT Retail, BoM Resep F&B, Lot & Expiry FEFO', dependency: 'Outlet, Gudang, Satuan UoM' },
  { name: '3. Pengadaan & AP', sheetName: '3. Pengadaan & AP', focus: 'Purchase Order Multi-UoM (Dus), Multi-Level Approval, GRN Konversi Pcs, 3-Way Match, AP Invoice, Aging, Retur', dependency: 'Supplier, Produk, Gudang' },
  { name: '4. Mutasi Stok & Opname', sheetName: '4. Mutasi Stok & Opname', focus: 'Transfer Antar Gudang In-Transit, Penyesuaian Stok Supervisor PIN, Opname Blind Count & Konversi, Ledger Mutasi Abadi (SSoT)', dependency: 'Gudang Asal & Tujuan, Stok GRN' },
  { name: '5. Penjualan & AR', sheetName: '5. Penjualan & AR', focus: 'Sales Order B2B TOP NET 30, Penjualan Langsung Kas, Limit Kredit, Alokasi Pembayaran Auto-FIFO, Tagihan Kolektif, Nota Retur', dependency: 'Pelanggan TOP, Stok Barang Jadi' },
  { name: '6. Loyalitas & Promo', sheetName: '6. Loyalitas & Promo', focus: 'Diskon Persen, BOGO/Buy-X-Get-Y, Promo Khusus Channel, Poin Loyalitas (Perolehan & Tukar), Rollback Pembatalan', dependency: 'Pelanggan Member, Produk Promo' },
  { name: '7. Kasir POS', sheetName: '7. Kasir POS Retail', focus: 'Buka Shift Modal Awal, Barcode Scan, Penjualan Dus, Ledger BoM KiT Pcs, Multi-Cashier Reservation (BR-008), Split Tender, Void, Closing Guard (BR-009)', dependency: 'Sesi Kasir Aktif, Stok Retail' },
  { name: '8. Restoran & KDS', sheetName: '8. Restoran & KDS', focus: 'Meja Resto, Collision Guard, Modifiers, Routing KDS Dapur/Bar, Checker Slip, Round 2 Order, Pindah Meja, Gabung Meja, Split Bill, Guest Check (SC 5% + PB1 10%), Takeaway Fee, Food Waste, Shift Close Guard (M12-024)', dependency: 'Outlet RESTAURANT, Meja, Resep' },
  { name: '9. Customer Display (CFD)', sheetName: '9. Customer Display (CFD)', focus: 'Sinkronisasi Keranjang Kasir Realtime, Pop-up QRIS Dinamis, Tampilan Idle Carousel Promo, Rating Kepuasan Pelanggan (CSAT)', dependency: 'Sesi Kasir & Device CFD Terhubung' },
  { name: '10. Laporan & Finansial', sheetName: '10. Laporan & Finansial', focus: 'Laba Rugi Realtime (FIFO HPP), Valuasi Persediaan, Laporan Penjualan Per Channel, Histori Z-Report Kasir, Ekspor Excel/CSV', dependency: 'Transaksi Penjualan & Pembelian Terjadi' },
  { name: '11. Hardware & Keamanan', sheetName: '11. Hardware & Keamanan', focus: 'ESC/POS Thermal 80mm, Laci Kasir RJ11, Jejak Audit ISO 27001, Sensor Masking Data Pribadi (PDP), Proteksi Brute-Force, Enforcing RBAC Guard', dependency: 'Hardware Printer & Akun Berbagai Role' }
];

async function generateUATExcel() {
  console.log('Generating comprehensive UAT Scenarios Excel workbook...');
  console.log(`Total scenarios loaded: ${allScenarios.length}`);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RjPOS System Quality Assurance Team';
  workbook.lastModifiedBy = 'Antigravity AI Quality Assurance';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Color Palette Definitions
  const NAVY = '1A365D';
  const BLUE_HEADER = '2B6CB0';
  const LIGHT_GRAY = 'F7FAFC';
  const BORDER_COLOR = 'CBD5E0';
  const WHITE = 'FFFFFF';

  // ----------------------------------------------------
  // SHEET 1: COVER & PANDUAN PENGUJIAN
  // ----------------------------------------------------
  const coverSheet = workbook.addWorksheet('0. Panduan Pengujian', {
    views: [{ showGridLines: false }]
  });

  coverSheet.columns = [
    { width: 5 },
    { width: 28 },
    { width: 45 },
    { width: 45 },
    { width: 20 }
  ];

  // Title Block
  coverSheet.mergeCells('B2:E2');
  const titleCell = coverSheet.getCell('B2');
  titleCell.value = 'RjPOS - MASTER UAT TEST SCENARIOS WORKBOOK';
  titleCell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: WHITE } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  coverSheet.getRow(2).height = 42;

  // Subtitle
  coverSheet.mergeCells('B3:E3');
  const subCell = coverSheet.getCell('B3');
  subCell.value = 'PENGUJIAN END-TO-END SYSTEM, RETAIL & RESTORAN MODE (CLEAN DATABASE PREREQUISITE)';
  subCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '2D3748' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'EDF2F7' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  coverSheet.getRow(3).height = 24;

  // Overview Information Box
  const infoRows = [
    ['Versi Dokumen', 'v3.0.0 (Comprehensive UAT Suite - All Functions & Edge Cases)'],
    ['Prasyarat Database', 'CLEAN DATABASE: Database kosong HANYA berisi 1 Super Admin (admin@rjpos.com / DevPassword123! / PIN: 123456)'],
    ['Cakupan Modul', '11 Modul Lengkap: Master Data, Katalog & Produk, PO & AP, Mutasi Stok, Penjualan & AR, Promo, Retail POS, Restoran & KDS, CFD, Laporan, Keamanan & Hardware'],
    ['Total Skenario', `${allScenarios.length} Skenario Lengkap (Happy Path, Negative Test, Boundary / Edge Cases)`],
    ['Tipe Kasus Uji', 'Positif (Valid Flow), Negatif (Error Guarding & Restrict Invariants), Edge Cases (Collision, Concurrency, FEFO, Void, Restrict Delete)'],
    ['Tanggal Rilis Dokumen', new Date().toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })]
  ];

  let curRow = 5;
  for (const [label, val] of infoRows) {
    coverSheet.getCell(`B${curRow}`).value = label;
    coverSheet.getCell(`B${curRow}`).font = { name: 'Calibri', bold: true, size: 10, color: { argb: '1A202C' } };
    coverSheet.getCell(`B${curRow}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };
    coverSheet.getCell(`B${curRow}`).alignment = { vertical: 'middle' };

    coverSheet.mergeCells(`C${curRow}:E${curRow}`);
    const valCell = coverSheet.getCell(`C${curRow}`);
    valCell.value = val;
    valCell.font = { name: 'Calibri', size: 10 };
    valCell.alignment = { vertical: 'middle' };
    coverSheet.getRow(curRow).height = 22;
    curRow++;
  }

  // Summary by Module
  curRow += 2;
  coverSheet.mergeCells(`B${curRow}:E${curRow}`);
  const summaryHeader = coverSheet.getCell(`B${curRow}`);
  summaryHeader.value = 'RINGKASAN SKENARIO PER MODUL';
  summaryHeader.font = { name: 'Calibri', bold: true, size: 12, color: { argb: WHITE } };
  summaryHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE_HEADER } };
  summaryHeader.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  coverSheet.getRow(curRow).height = 26;

  curRow++;
  coverSheet.getCell(`B${curRow}`).value = 'Nama Modul / Tab Sheet';
  coverSheet.getCell(`C${curRow}`).value = 'Fokus & Ruang Lingkup Pengujian';
  coverSheet.getCell(`D${curRow}`).value = 'Asumsi & Ketergantungan Data';
  coverSheet.getCell(`E${curRow}`).value = 'Jumlah Skenario';
  ['B', 'C', 'D', 'E'].forEach(col => {
    const c = coverSheet.getCell(`${col}${curRow}`);
    c.font = { name: 'Calibri', bold: true, size: 10, color: { argb: '2D3748' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };
    c.alignment = { vertical: 'middle', horizontal: col === 'E' ? 'center' : 'left' };
  });
  coverSheet.getRow(curRow).height = 22;

  curRow++;
  for (const m of moduleWorksheets) {
    const count = allScenarios.filter(s => s.module === m.name).length;
    coverSheet.getCell(`B${curRow}`).value = m.sheetName;
    coverSheet.getCell(`B${curRow}`).font = { name: 'Calibri', bold: true, size: 9 };
    coverSheet.getCell(`C${curRow}`).value = m.focus;
    coverSheet.getCell(`C${curRow}`).font = { name: 'Calibri', size: 9 };
    coverSheet.getCell(`D${curRow}`).value = m.dependency;
    coverSheet.getCell(`D${curRow}`).font = { name: 'Calibri', size: 9 };
    coverSheet.getCell(`E${curRow}`).value = `${count} Skenario`;
    coverSheet.getCell(`E${curRow}`).font = { name: 'Calibri', bold: true, size: 9 };
    coverSheet.getCell(`E${curRow}`).alignment = { horizontal: 'center' };
    coverSheet.getRow(curRow).height = 20;

    ['B', 'C', 'D', 'E'].forEach(col => {
      coverSheet.getCell(`${col}${curRow}`).border = {
        top: { style: 'thin', color: { argb: BORDER_COLOR } },
        bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
        left: { style: 'thin', color: { argb: BORDER_COLOR } },
        right: { style: 'thin', color: { argb: BORDER_COLOR } }
      };
    });
    curRow++;
  }

  // ----------------------------------------------------
  // TABLE FORMATTER FOR SHEETS
  // ----------------------------------------------------
  const columnsDef = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'ID Skenario', key: 'id', width: 14 },
    { header: 'Modul', key: 'module', width: 20 },
    { header: 'Sub-Proses / Fitur', key: 'subProcess', width: 22 },
    { header: 'Aktor', key: 'actor', width: 16 },
    { header: 'Tipe Test', key: 'scenarioType', width: 13 },
    { header: 'Judul Skenario', key: 'title', width: 34 },
    { header: 'Prasyarat / Setup Data', key: 'preconditions', width: 36 },
    { header: 'Langkah Pengujian (Step-by-Step)', key: 'steps', width: 55 },
    { header: 'Data Uji (Test Data)', key: 'testData', width: 32 },
    { header: 'Hasil yang Diharapkan (Expected Result)', key: 'expectedResult', width: 48 },
    { header: 'Kriteria Kelulusan (Pass Criteria)', key: 'passCriteria', width: 36 },
    { header: 'Status UAT (P/F/B)', key: 'status', width: 14 },
    { header: 'Catatan Penguji / Bug ID', key: 'notes', width: 25 }
  ];

  function formatScenarioSheet(ws, scenarios, sheetTitle, sheetColor) {
    ws.columns = columnsDef;

    // Header Title Row
    ws.insertRow(1, [sheetTitle]);
    ws.mergeCells(1, 1, 1, columnsDef.length);
    const headerTitle = ws.getCell(1, 1);
    headerTitle.value = sheetTitle;
    headerTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: WHITE } };
    headerTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sheetColor || NAVY } };
    headerTitle.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    ws.getRow(1).height = 30;

    // Column Headers Row (Row 2)
    const headerRow = ws.getRow(2);
    columnsDef.forEach((col, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = col.header;
      cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: WHITE } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE_HEADER } };
      cell.alignment = { horizontal: ['no', 'id', 'scenarioType', 'status'].includes(col.key) ? 'center' : 'left', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'medium', color: { argb: WHITE } },
        bottom: { style: 'medium', color: { argb: WHITE } },
        left: { style: 'thin', color: { argb: WHITE } },
        right: { style: 'thin', color: { argb: WHITE } }
      };
    });
    headerRow.height = 25;

    // Data Rows
    scenarios.forEach((sc, i) => {
      const rIdx = i + 3;
      const row = ws.getRow(rIdx);
      row.getCell(1).value = i + 1;
      row.getCell(2).value = sc.id;
      row.getCell(3).value = sc.module;
      row.getCell(4).value = sc.subProcess;
      row.getCell(5).value = sc.actor;
      row.getCell(6).value = sc.scenarioType;
      row.getCell(7).value = sc.title;
      row.getCell(8).value = sc.preconditions;
      row.getCell(9).value = sc.steps;
      row.getCell(10).value = sc.testData;
      row.getCell(11).value = sc.expectedResult;
      row.getCell(12).value = sc.passCriteria;
      row.getCell(13).value = 'Belum Diuji';
      row.getCell(14).value = sc.notes || '';

      row.height = 65;

      // Type Styling
      const typeCell = row.getCell(6);
      const st = String(sc.scenarioType || '').toLowerCase();
      if (st.includes('negatif') || st.includes('negative')) {
        typeCell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: '9B2C2C' } };
        typeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FED7D7' } };
      } else if (st.includes('edge') || st.includes('boundary')) {
        typeCell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: '744210' } };
        typeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEEBC8' } };
      } else {
        typeCell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: '22543D' } };
        typeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'C6F6D5' } };
      }

      // Border & Alignment
      for (let c = 1; c <= columnsDef.length; c++) {
        const cell = row.getCell(c);
        if (c !== 6) cell.font = { name: 'Calibri', size: 9 };
        cell.alignment = {
          vertical: 'top',
          wrapText: true,
          horizontal: [1, 2, 6, 13].includes(c) ? 'center' : 'left'
        };
        cell.border = {
          top: { style: 'thin', color: { argb: BORDER_COLOR } },
          bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
          left: { style: 'thin', color: { argb: BORDER_COLOR } },
          right: { style: 'thin', color: { argb: BORDER_COLOR } }
        };
        // Alternating row background for non-type cells
        if (c !== 6 && i % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT_GRAY } };
        }
      }

      // Status Validation Dropdown
      row.getCell(13).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: ['"Pass,Fail,Block,Belum Diuji"']
      };
    });
  }

  // Format Sheet 2: Master Sheet
  const masterSheet = workbook.addWorksheet('Master Semua Skenario', {
    views: [{ showGridLines: true, state: 'frozen', xSplit: 2, ySplit: 2 }]
  });
  formatScenarioSheet(masterSheet, allScenarios, 'SEMUA SKENARIO UAT RjPOS (160 KASUS UJI LENGKAP)', NAVY);

  // ----------------------------------------------------
  // SHEETS 3 - 13: MODUL PER MODUL
  // ----------------------------------------------------
  const sheetColors = [
    '2B6CB0', // Master Data (Blue)
    '2C7A7B', // Katalog (Teal)
    'C05621', // PO & AP (Orange)
    '4A5568', // Stok (Gray/Slate)
    '276749', // Penjualan (Green)
    '805AD5', // Promo (Purple)
    '3182CE', // Kasir Retail (Cyan/Blue)
    'DD6B20', // Restoran (Deep Orange)
    '319795', // CFD (Teal/Aqua)
    '4C51BF', // Laporan (Indigo)
    '744210'  // Hardware & Security (Amber/Brown)
  ];

  moduleWorksheets.forEach((m, idx) => {
    const scList = allScenarios.filter(s => s.module === m.name);
    const ws = workbook.addWorksheet(m.sheetName, {
      views: [{ showGridLines: true, state: 'frozen', xSplit: 2, ySplit: 2 }]
    });
    const colColor = sheetColors[idx % sheetColors.length];
    formatScenarioSheet(ws, scList, `SKENARIO UAT: ${m.name.toUpperCase()} (${scList.length} SKENARIO)`, colColor);
  });

  const outputPath = path.resolve(__dirname, '../UAT_Scenarios_RjPOS.xlsx');
  await workbook.xlsx.writeFile(outputPath);
  console.log(`Successfully generated UAT Excel workbook at: ${outputPath}`);

  // Duplicate as CleanDB version for clear naming
  const outputCleanDBPath = path.resolve(__dirname, '../UAT_Scenarios_RjPOS_CleanDB.xlsx');
  await workbook.xlsx.writeFile(outputCleanDBPath);
  console.log(`Successfully generated CleanDB copy at: ${outputCleanDBPath}`);
}

generateUATExcel().catch(err => {
  console.error('Error generating UAT Excel:', err);
  process.exit(1);
});
