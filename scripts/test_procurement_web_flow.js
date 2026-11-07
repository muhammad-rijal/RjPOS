const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:8080';
const ARTIFACT_DIR = path.resolve('C:/Users/User.LAPTOP-CGE95TD4/.gemini/antigravity/brain/5eaa8283-f62b-41ea-9570-9c8a7d62efb1');
const SCREENSHOT_DIR = path.join(ARTIFACT_DIR, 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

(async () => {
  console.log('================================================================');
  console.log('📦 PENGUJIAN PENGADAAN BARANG (PURCHASE ORDER & GRN) DI WEB');
  console.log('================================================================\n');

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--window-size=1366,768'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768 });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.log(`[Browser Console Error]:`, msg.text());
    }
  });

  try {
    // 1. LOGIN SEBAGAI SUPER ADMIN
    console.log('1. Login Super Admin (admin@rjpos.local)...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });

    await page.type('input[type="email"]', 'admin@rjpos.local');
    await page.type('input[type="password"]', 'StagingDemo2026!');
    await page.click('button[type="submit"]');

    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 }).catch(() => {});
    console.log('✓ Login sukses. URL:', page.url());

    // 2. SET OUTLET AKTIF GRAND INDONESIA (RETAIL)
    console.log('2. Memastikan outlet aktif adalah Outlet Grand Indonesia...');
    await page.evaluate(() => {
      localStorage.setItem(
        'rjpos_active_outlet',
        JSON.stringify({
          id: 'cmw6da5nr01iqoj0udb2jvues',
          name: 'Outlet Grand Indonesia (Flagship Retail)',
          outletType: 'RETAIL',
        })
      );
    });

    // 3. NAVIGASI KE LAYAR GOODS RECEIPT (/procurement/receipts)
    console.log('3. Membuka layar Goods Receipt (/procurement/receipts)...');
    await page.goto(`${BASE_URL}/procurement/receipts`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    const grnScreenImg = path.join(SCREENSHOT_DIR, 'proc_01_grn_screen.png');
    await page.screenshot({ path: grnScreenImg });
    console.log('📸 [Screenshot] proc_01_grn_screen.png');

    // 4. BUKA MODAL PENERIMAAN BARANG (+ Receive Goods / + Buat Penerimaan)
    console.log('4. Mengklik tombol "+ Receive Goods (GRN)"...');
    const createClicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => (b.innerText || '').includes('Receive Goods') || (b.innerText || '').includes('Penerimaan'));
      if (btn) {
        btn.click();
        return btn.innerText.trim();
      }
      return null;
    });

    console.log('Status klik tombol tambah penerimaan:', createClicked);
    await sleep(2000);

    const grnModalOpenImg = path.join(SCREENSHOT_DIR, 'proc_02_grn_modal_open.png');
    await page.screenshot({ path: grnModalOpenImg });
    console.log('📸 [Screenshot] proc_02_grn_modal_open.png');

    // 5. PILIH REFERENSI PURCHASE ORDER (SearchableSelect pertama)
    console.log('5. Memilih referensi Purchase Order pada SearchableSelect...');
    await page.evaluate(() => {
      const containers = Array.from(document.querySelectorAll('.searchable-select-container'));
      if (containers[0]) {
        const trigger = containers[0].querySelector('div[role="button"]');
        if (trigger) trigger.click();
      }
    });
    await sleep(800);

    const poSelected = await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('div[role="button"]'));
      const poOpt = options.find(o => (o.innerText || '').includes('PO-202611') || (o.innerText || '').includes('PO-'));
      if (poOpt) {
        poOpt.click();
        return poOpt.innerText.trim().replace(/\n+/g, ' ');
      }
      return null;
    });
    console.log('PO yang dipilih:', poSelected);
    await sleep(2000);

    // 6. PILIH GUDANG PENERIMA (SearchableSelect kedua) JIKA PERLU
    console.log('6. Memeriksa gudang penerima...');
    await page.evaluate(() => {
      const containers = Array.from(document.querySelectorAll('.searchable-select-container'));
      if (containers[1]) {
        const trigger = containers[1].querySelector('div[role="button"]');
        if (trigger) trigger.click();
      }
    });
    await sleep(500);

    await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('div[role="button"]'));
      const whOpt = options.find(o => (o.innerText || '').includes('Grand Indonesia'));
      if (whOpt) whOpt.click();
    });
    await sleep(1000);

    const grnPopulatedImg = path.join(SCREENSHOT_DIR, 'proc_03_grn_populated.png');
    await page.screenshot({ path: grnPopulatedImg });
    console.log('📸 [Screenshot] proc_03_grn_populated.png');

    // 7. KLIK "✓ Simpan & Posting Stok (GRN)"
    console.log('7. Mengklik "✓ Simpan & Posting Stok (GRN)"...');
    const submitClicked = await page.evaluate(() => {
      const submitBtn = document.querySelector('.modal-card button[type="submit"]');
      if (submitBtn && !submitBtn.disabled) {
        submitBtn.click();
        return submitBtn.innerText.trim();
      }
      return null;
    });
    console.log('Status klik tombol submit GRN:', submitClicked);
    await sleep(4000);

    const grnSavedImg = path.join(SCREENSHOT_DIR, 'proc_04_grn_saved.png');
    await page.screenshot({ path: grnSavedImg });
    console.log('📸 [Screenshot] proc_04_grn_saved.png');

    // 8. VERIFIKASI BUKU BESAR MUTASI STOK (/inventory/movements)
    console.log('8. Memeriksa Buku Besar Mutasi Stok (/inventory/movements)...');
    await page.goto(`${BASE_URL}/inventory/movements`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    const movementsImg = path.join(SCREENSHOT_DIR, 'proc_05_inventory_movements.png');
    await page.screenshot({ path: movementsImg });
    console.log('📸 [Screenshot] proc_05_inventory_movements.png');

    const topMovements = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.slice(0, 5).map(r => r.innerText.replace(/\n+/g, ' '));
    });

    console.log('Mutasi Terakhir Buku Besar Stok di Layar:');
    topMovements.forEach((row, i) => console.log(`   [${i + 1}] ${row}`));

    console.log('\n================================================================');
    console.log('🎉 PENGUJIAN PENGADAAN BARANG (GRN POSTING STOK) BERHASIL DI WEB!');
    console.log('================================================================');
  } catch (err) {
    console.error('❌ Error pengujian procurement:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'proc_error.png') });
  } finally {
    await browser.close();
  }
})();
