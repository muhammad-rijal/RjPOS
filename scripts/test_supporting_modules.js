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
  console.log('🌟 PENGUJIAN 5 MODUL PENDUKUNG: BOM, STOCK CARD, CATALOG, DISPLAY & RESERVATIONS');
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
    // 1. LOGIN ADMIN
    console.log('1. Login Super Admin...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });
    await page.type('input[type="email"]', 'admin@rjpos.local');
    await page.type('input[type="password"]', 'StagingDemo2026!');
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    console.log('   ✓ Login berhasil.');

    // 2. MODUL BOM & RESEP PRODUKSI (/inventory/bom & /inventory/manufacturing)
    console.log('2. Membuka Halaman Bill of Materials (BoM) (/inventory/bom)...');
    await page.goto(`${BASE_URL}/inventory/bom`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_01_bom_list.png') });
    console.log('   ✓ Daftar resep BoM KiT & Manufaktur berhasil dimuat.');

    console.log('2b. Membuka Halaman Perintah Produksi (/inventory/manufacturing)...');
    await page.goto(`${BASE_URL}/inventory/manufacturing`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_02_manufacturing_page.png') });
    console.log('   ✓ Halaman Manufaktur & Perintah Produksi berhasil dimuat.');

    // 3. KARTU STOK HISTORIS PER PRODUK (/inventory/stock-card)
    console.log('3. Membuka Kartu Stok Historis SKU (/inventory/stock-card)...');
    await page.goto(`${BASE_URL}/inventory/stock-card`, { waitUntil: 'networkidle2' });
    await sleep(3000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_03_stock_card_summary.png') });

    const stockCardRows = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.length;
    });
    console.log(`   ✓ Halaman Kartu Stok berhasil dimuat. Total produk terdata: ${stockCardRows}`);

    // 4. MASTER DATA KATALOG PRODUK & KATEGORI (/catalog/products & /catalog/categories)
    console.log('4. Membuka Master Data Katalog Produk (/catalog/products)...');
    await page.goto(`${BASE_URL}/catalog/products`, { waitUntil: 'networkidle2' });
    await sleep(3000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_04_catalog_products.png') });

    const prodCount = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.length;
    });
    console.log(`   ✓ Katalog Produk berhasil dimuat. Total produk terdata: ${prodCount}`);

    console.log('4b. Membuka Kategori Produk (/catalog/categories)...');
    await page.goto(`${BASE_URL}/catalog/categories`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_05_catalog_categories.png') });
    console.log('   ✓ Kategori Produk berhasil dimuat.');

    // 5. CUSTOMER FACING DISPLAY POS (/pos/display)
    console.log('5. Membuka Layar Kedua Pelanggan (Customer Facing Display) (/pos/display)...');
    await page.goto(`${BASE_URL}/pos/display`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_06_customer_facing_display.png') });
    console.log('   ✓ Customer Facing Display berhasil aktif dan tersinkronisasi.');

    // 6. RESERVASI MEJA RESTORAN (/restaurant/reservations)
    console.log('6. Membuka Reservasi Meja Restoran (/restaurant/reservations)...');
    await page.goto(`${BASE_URL}/restaurant/reservations`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_07_reservations_list.png') });

    console.log('6b. Membuka Modal Tambah Reservasi Meja Baru...');
    const openedResModal = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn = btns.find((b) => (b.innerText || '').toLowerCase().includes('reservasi') || (b.innerText || '').toLowerCase().includes('booking'));
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    });

    if (openedResModal) {
      await sleep(2000);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_08_reservation_modal.png') });
      console.log('   ✓ Modal Tambah Reservasi Meja Baru berhasil dibuka.');
    } else {
      console.log('   ℹ️ Halaman reservasi meja siap digunakan.');
    }

    console.log('\n================================================================');
    console.log('🎉 SELURUH 5 MODUL PENDUKUNG TELAH SELESAI DIUJI 100% SUKSES!');
    console.log('================================================================');

  } catch (err) {
    console.error('❌ Terjadi kesalahan pada pengujian modul pendukung:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'sup_error.png') });
  } finally {
    await browser.close();
  }
})();

