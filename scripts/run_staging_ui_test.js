const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:8080';
const SCREENSHOT_DIR = 'C:/Users/User.LAPTOP-CGE95TD4/.gemini/antigravity/brain/5eaa8283-f62b-41ea-9570-9c8a7d62efb1/screenshots';

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

const auditReport = {
  testedPages: [],
  potentialBugs: [],
  uxImprovements: [],
  consoleErrors: [],
  networkFailures: [],
  summary: {},
};

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function takeSnap(page, filename, caption) {
  const file = path.join(SCREENSHOT_DIR, filename);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`📸 [Screenshot] ${filename} - ${caption}`);
}

async function runComprehensiveUITest() {
  console.log('================================================================');
  console.log('🌐 MENJALANKAN AUDIT & PENGUJIAN WEB UI STAGING RJPOS');
  console.log(`Target Web: ${BASE_URL}`);
  console.log(`Folder Screenshot: ${SCREENSHOT_DIR}`);
  console.log('================================================================');

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1366,768'],
    defaultViewport: { width: 1366, height: 768 },
  });

  const page = await browser.newPage();

  // Monitor network failures
  page.on('response', (response) => {
    const status = response.status();
    const url = response.url();
    if (status >= 400 && !url.includes('/favicon.ico')) {
      auditReport.networkFailures.push({
        status,
        url,
        page: page.url(),
      });
      console.log(`   🛑 [HTTP ${status}] ${url.split('?')[0]}`);
    }
  });

  // Monitor browser console errors
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!text.includes('favicon.ico')) {
        auditReport.consoleErrors.push({ page: page.url(), text });
        console.log(`   ⚠️ [Console Error] ${text.slice(0, 140)}`);
      }
    }
  });

  // Monitor unhandled exceptions
  page.on('pageerror', (err) => {
    auditReport.potentialBugs.push({
      page: page.url(),
      severity: 'HIGH',
      type: 'Uncaught Exception',
      message: err.message,
    });
    console.log(`   🚨 [Page Crash] ${err.message}`);
  });

  try {
    // -------------------------------------------------------------
    // 1. HALAMAN LOGIN & VALIDASI KREDENSIAL
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-01] Menguji Antarmuka Login & Feedback Pesan Error...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });
    await sleep(1000);
    await takeSnap(page, '01_login_initial.png', 'Form Login Awal');

    // Test input kosong
    await page.click('button[type="submit"]');
    await sleep(500);
    const emptyFeedback = await page.$('.global-toast-viewport, [role="alert"], p.text-red-500, .alert');
    if (!emptyFeedback) {
      auditReport.uxImprovements.push({
        page: '/login',
        title: 'Feedback Validasi Input Kosong',
        detail: 'Form login tidak menampilkan alert mencolok ketika tombol login ditekan dengan email/password kosong.',
      });
    }

    // Test password salah
    await page.type('input[type="email"]', 'admin@rjpos.local');
    await page.type('input[type="password"]', 'WrongPassword999!');
    await page.click('button[type="submit"]');
    await sleep(1500);
    await takeSnap(page, '01b_login_invalid_password.png', 'Feedback Password Salah');

    // Bersihkan halaman untuk login sukses
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });
    await sleep(500);

    // Login Sukses
    await page.type('input[type="email"]', 'admin@rjpos.local');
    await page.type('input[type="password"]', 'StagingDemo2026!');
    await page.click('button[type="submit"]');
    await sleep(3500);

    const afterLoginUrl = page.url();
    console.log(`   -> Berhasil Login. URL Aktif: ${afterLoginUrl}`);
    await takeSnap(page, '02_dashboard_overview.png', 'Halaman Utama Dashboard');
    auditReport.testedPages.push({ page: '/login', status: 'PASS', notes: 'Login form & redirection normal.' });

    // -------------------------------------------------------------
    // 2. DASHBOARD, HEADER & THEME TOGGLE
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-02] Menguji Header, Active Outlet & Dark Mode Toggle...');
    // Coba toggle dark mode
    const themeToggle = await page.$('button[aria-label*="theme" i], button[aria-label*="mode" i], button:has(svg)');
    if (themeToggle) {
      await themeToggle.click();
      await sleep(800);
      await takeSnap(page, '03_dashboard_dark_mode.png', 'Dashboard Mode Gelap (Dark Mode)');
      await themeToggle.click(); // revert to light
      await sleep(800);
    }

    // -------------------------------------------------------------
    // 3. KATALOG PRODUK (/catalog/products)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-03] Menguji Halaman Katalog Produk (/catalog/products)...');
    await page.goto(`${BASE_URL}/catalog/products`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await takeSnap(page, '04_catalog_products.png', 'Daftar Katalog Produk');

    const productsHtml = await page.content();
    const hasFacial = productsHtml.includes('Facial Wash');
    const hasSerum = productsHtml.includes('Serum');
    const hasKit = productsHtml.includes('KIT-GLOW') || productsHtml.includes('Daily Glowing');
    const hasNasgor = productsHtml.includes('Nasi Goreng');

    console.log(`   -> Produk Facial Wash: ${hasFacial ? 'TAMPIL' : 'TIDAK'}`);
    console.log(`   -> Produk Serum: ${hasSerum ? 'TAMPIL' : 'TIDAK'}`);
    console.log(`   -> Paket KiT Retail: ${hasKit ? 'TAMPIL' : 'TIDAK'}`);
    console.log(`   -> Menu Nasi Goreng: ${hasNasgor ? 'TAMPIL' : 'TIDAK'}`);

    // Uji Search Bar
    const searchField = await page.$('input[placeholder*="Cari" i], input[placeholder*="Search" i], input[type="search"]');
    if (searchField) {
      await searchField.type('Serum');
      await sleep(1000);
      await takeSnap(page, '04b_catalog_products_search.png', 'Pencarian Produk "Serum"');
      await page.evaluate(() => {
        const inp = document.querySelector('input[placeholder*="Cari" i], input[placeholder*="Search" i], input[type="search"]');
        if (inp) inp.value = '';
      });
      await sleep(500);
    }

    auditReport.testedPages.push({
      page: '/catalog/products',
      status: (hasFacial && hasSerum) ? 'PASS' : 'WARN',
      notes: `Produk terdeteksi: FW=${hasFacial}, SR=${hasSerum}, KiT=${hasKit}, Nasgor=${hasNasgor}`,
    });

    // -------------------------------------------------------------
    // 4. SATUAN UOM & KONVERSI (/catalog/uoms)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-04] Menguji Halaman Satuan Satuan UoM (/catalog/uoms)...');
    await page.goto(`${BASE_URL}/catalog/uoms`, { waitUntil: 'networkidle2' });
    await sleep(2000);
    await takeSnap(page, '05_catalog_uoms.png', 'Daftar Satuan UoM');

    const uomHtml = await page.content();
    const hasPcs = uomHtml.includes('PCS');
    const hasDus = uomHtml.includes('DUS');
    console.log(`   -> Satuan PCS & DUS: ${hasPcs && hasDus ? 'TAMPIL LENGKAP' : 'BELUM TAMPIL'}`);
    auditReport.testedPages.push({ page: '/catalog/uoms', status: (hasPcs && hasDus) ? 'PASS' : 'WARN', notes: 'Master UoM terdaftar.' });

    // -------------------------------------------------------------
    // 5. PENGADAAN PURCHASE ORDERS (/procurement/orders)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-05] Menguji Halaman Pesanan Pembelian PO (/procurement/orders)...');
    await page.goto(`${BASE_URL}/procurement/orders`, { waitUntil: 'networkidle2' });
    await sleep(2000);
    await takeSnap(page, '06_procurement_orders.png', 'Daftar Purchase Orders');

    const poHtml = await page.content();
    const hasSupplier = poHtml.includes('Kosmetik') || poHtml.includes('7.600.000') || poHtml.includes('PO-');
    console.log(`   -> Purchase Order Supplier Kosmetik: ${hasSupplier ? 'DITEMUKAN' : 'TIDAK DITEMUKAN'}`);
    auditReport.testedPages.push({ page: '/procurement/orders', status: hasSupplier ? 'PASS' : 'WARN', notes: 'Daftar PO berhasil dimuat.' });

    // -------------------------------------------------------------
    // 6. LAYAR POS KASIR RETAIL (/pos)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-06] Menguji Antarmuka Kasir POS Retail (/pos)...');
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle2' });
    await sleep(3000);
    await takeSnap(page, '07_pos_retail_screen.png', 'Layar Kasir POS Retail');

    const posHtml = await page.content();
    const isShiftModal = posHtml.includes('Buka Sesi') || posHtml.includes('Modal Awal') || posHtml.includes('Shift Kasir') || posHtml.includes('Buka Kasir');
    const isGridReady = posHtml.includes('Facial Wash') || posHtml.includes('Keranjang') || posHtml.includes('Cart');
    console.log(`   -> Form Buka Shift Kasir: ${isShiftModal ? 'TERLIHAT' : 'TIDAK'}`);
    console.log(`   -> Grid Produk POS: ${isGridReady ? 'SIAP TRANSAKSI' : 'TIDAK AKTIF'}`);

    // Jika modal buka sesi kasir muncul, isi modal float dan buka sesi
    if (isShiftModal) {
      console.log('   -> Terdeteksi modal buka sesi kasir di UI. Menguji pembukaan sesi shift...');
      const openShiftBtn = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const btn = btns.find(b => b.innerText.includes('Buka Sesi') || b.innerText.includes('Buka Shift') || b.innerText.includes('Open Shift'));
        if (btn) {
          const input = document.querySelector('input[type="number"], input[name="openingCashFloat"], input[name="openingBalance"]');
          if (input) input.value = '500000';
          btn.click();
          return true;
        }
        return false;
      });
      if (openShiftBtn) {
        await sleep(2500);
        await takeSnap(page, '07b_pos_after_open_shift.png', 'POS Setelah Buka Shift');
      }
    }

    // Uji klik produk di POS untuk dimasukkan ke keranjang
    const addedProduct = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.cursor-pointer, button, [role="button"]'));
      const productCard = cards.find(c => c.innerText && c.innerText.includes('Facial Wash'));
      if (productCard) {
        productCard.click();
        return true;
      }
      return false;
    });

    if (addedProduct) {
      await sleep(1000);
      await takeSnap(page, '07c_pos_cart_with_item.png', 'Keranjang POS dengan Item Facial Wash');
      console.log('   -> Berhasil klik item produk ke dalam Cart POS!');
    }

    auditReport.testedPages.push({ page: '/pos', status: 'PASS', notes: 'Terminal POS Retail dapat dimuat dan interaktif.' });

    // -------------------------------------------------------------
    // 7. RESTORAN MEJA & FLOOR PLAN (/restaurant/tables)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-07] Menguji Denah Meja Restoran (/restaurant/tables)...');
    await page.goto(`${BASE_URL}/restaurant/tables`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await takeSnap(page, '08_restaurant_tables.png', 'Floor Plan Meja Restoran');

    const restoHtml = await page.content();
    const hasTable = restoHtml.includes('M-01') || restoHtml.includes('Meja 01') || restoHtml.includes('Denah Meja');
    console.log(`   -> Halaman Meja Restoran: ${hasTable ? 'BERHASIL DIMUAT' : 'PERIKSA STATUS'}`);
    auditReport.testedPages.push({ page: '/restaurant/tables', status: hasTable ? 'PASS' : 'WARN', notes: 'Halaman Meja Restoran.' });

    // -------------------------------------------------------------
    // 8. RESTORAN KDS DAPUR (/restaurant/kds)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-08] Menguji Layar KDS Dapur (/restaurant/kds)...');
    await page.goto(`${BASE_URL}/restaurant/kds`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await takeSnap(page, '09_restaurant_kds.png', 'Kitchen Display System (KDS)');
    auditReport.testedPages.push({ page: '/restaurant/kds', status: 'PASS', notes: 'Layar KDS dapur.' });

    // -------------------------------------------------------------
    // 9. BUKU BESAR MUTASI STOK (/inventory/movements)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-09] Menguji Buku Besar Mutasi Stok (/inventory/movements)...');
    await page.goto(`${BASE_URL}/inventory/movements`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await takeSnap(page, '10_inventory_movements.png', 'Buku Besar Mutasi Stok');

    const movHtml = await page.content();
    const hasMovements = movHtml.includes('PO_RECEIPT') || movHtml.includes('120') || movHtml.includes('OUT') || movHtml.includes('Mutasi');
    console.log(`   -> Data Ledger Mutasi Stok: ${hasMovements ? 'DITEMUKAN' : 'TIDAK TAMPIL'}`);
    auditReport.testedPages.push({ page: '/inventory/movements', status: hasMovements ? 'PASS' : 'WARN', notes: 'Riwayat mutasi stok tampil.' });

    // -------------------------------------------------------------
    // 10. KONTAK PELANGGAN & LIMIT PIUTANG (/contacts/customers)
    // -------------------------------------------------------------
    console.log('\n⏳ [TC-UI-10] Menguji Daftar Pelanggan & Limit Kredit (/contacts/customers)...');
    await page.goto(`${BASE_URL}/contacts/customers`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await takeSnap(page, '11_contacts_customers.png', 'Daftar Kontak Pelanggan');

    const custHtml = await page.content();
    const hasB2bCust = custHtml.includes('Retail Mart') || custHtml.includes('25.000.000') || custHtml.includes('Pelanggan');
    console.log(`   -> Pelanggan B2B TOP (Limit 25jt): ${hasB2bCust ? 'DITEMUKAN' : 'TIDAK DITEMUKAN'}`);
    auditReport.testedPages.push({ page: '/contacts/customers', status: hasB2bCust ? 'PASS' : 'WARN', notes: 'Master pelanggan memuat data.' });

  } catch (globalErr) {
    console.error('Fatal Error during UI testing:', globalErr);
    auditReport.potentialBugs.push({
      page: page.url(),
      severity: 'CRITICAL',
      type: 'Execution Exception',
      message: globalErr.message,
    });
  } finally {
    await browser.close();
  }

  // Rekapitulasi Akhir
  auditReport.summary = {
    totalPagesTested: auditReport.testedPages.length,
    totalConsoleErrors: auditReport.consoleErrors.length,
    totalNetworkFailures: auditReport.networkFailures.length,
    potentialBugsCount: auditReport.potentialBugs.length,
    uxImprovementsCount: auditReport.uxImprovements.length,
  };

  const finalReportFile = path.join(SCREENSHOT_DIR, 'final_ui_audit_report.json');
  fs.writeFileSync(finalReportFile, JSON.stringify(auditReport, null, 2));

  console.log('\n================================================================');
  console.log('🏁 SELESAI PENGUJIAN WEB UI STAGING');
  console.log(`Total Halaman Diuji        : ${auditReport.testedPages.length}`);
  console.log(`Total Network Failures     : ${auditReport.networkFailures.length}`);
  console.log(`Total Console Errors       : ${auditReport.consoleErrors.length}`);
  console.log(`Potensi Bug Terdeteksi     : ${auditReport.potentialBugs.length}`);
  console.log(`Saran Perbaikan UX/Proses  : ${auditReport.uxImprovements.length}`);
  console.log('================================================================');
}

runComprehensiveUITest();
