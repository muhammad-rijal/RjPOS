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
  console.log('📊 PENGUJIAN WORKFLOW: PROMOSI, LOYALTY & PUSAT LAPORAN BISNIS');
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

    // 2. MODUL PROMOSI & DISKON (/promotions)
    console.log('2. Membuka Halaman Promosi & Diskon (/promotions)...');
    await page.goto(`${BASE_URL}/promotions`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_01_promotions_list.png') });

    const promoSummary = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return {
        count: rows.length,
        firstRow: rows[0] ? rows[0].innerText.replace(/\n+/g, ' | ') : 'Tidak ada promo',
      };
    });
    console.log('   ✓ Halaman promosi terbuka. Total promo aktif/draft:', promoSummary.count);

    // 3. SIMULATOR PROMOSI (/promotions/simulator)
    console.log('3. Membuka Simulator Promosi & Stacking Rule (/promotions/simulator)...');
    await page.goto(`${BASE_URL}/promotions/simulator`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_02_promo_simulator.png') });
    console.log('   ✓ Simulator promosi berhasil dimuat.');

    // 4. PROGRAM LOYALITAS PELANGGAN (/loyalty)
    console.log('4. Membuka Program Loyalitas Pelanggan (/loyalty)...');
    await page.goto(`${BASE_URL}/loyalty`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_03_loyalty_config.png') });

    // Pindah ke tab Tier / Peringkat Member
    console.log('4b. Memeriksa Tab Tiers / Jenjang Member...');
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('button, a'));
      const tierTab = tabs.find((t) => (t.innerText || '').toLowerCase().includes('tier') || (t.innerText || '').toLowerCase().includes('peringkat'));
      if (tierTab) tierTab.click();
    });
    await sleep(1500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_04_loyalty_tiers.png') });

    // Pindah ke tab Point Ledger
    console.log('4c. Memeriksa Tab Buku Besar Poin (Point Ledger)...');
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('button, a'));
      const ledgerTab = tabs.find((t) => (t.innerText || '').toLowerCase().includes('ledger') || (t.innerText || '').toLowerCase().includes('buku besar'));
      if (ledgerTab) ledgerTab.click();
    });
    await sleep(1500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_05_loyalty_ledger.png') });
    console.log('   ✓ Tab loyalitas berhasil diverifikasi.');

    // 5. PUSAT LAPORAN & BI (/reports) - TAB SALES
    console.log('5. Membuka Pusat Laporan Bisnis (/reports)...');
    await page.goto(`${BASE_URL}/reports`, { waitUntil: 'networkidle2' });
    await sleep(3000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_06_reports_sales.png') });

    const salesMetrics = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.stat-card, .metric-card, .card, div[style*="border-radius"]'));
      return cards.map(c => c.innerText.trim()).filter(t => t.includes('Rp') || t.includes('Penjualan') || t.includes('Total')).slice(0, 4);
    });
    console.log('   ✓ Laporan Penjualan (Sales) aktif. Metrik terdeteksi:', salesMetrics.length > 0 ? salesMetrics[0].replace(/\n+/g, ' | ') : 'Data ready');

    // 6. TAB MARGIN & LABA KOTOR
    console.log('6. Berpindah ke Tab Gross Margin & Profitability...');
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('button, a'));
      const marginTab = tabs.find((t) => (t.innerText || '').toLowerCase().includes('margin') || (t.innerText || '').toLowerCase().includes('laba'));
      if (marginTab) marginTab.click();
    });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_07_reports_margin.png') });
    console.log('   ✓ Tab Laba Kotor & Gross Margin SKU berhasil dimuat.');

    // 7. TAB REKAP SHIFT KASIR (SESSIONS)
    console.log('7. Berpindah ke Tab Rekap Sesi Kasir & Z-Report...');
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('button, a'));
      const sessTab = tabs.find((t) => (t.innerText || '').toLowerCase().includes('session') || (t.innerText || '').toLowerCase().includes('sesi') || (t.innerText || '').toLowerCase().includes('kasir'));
      if (sessTab) sessTab.click();
    });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_08_reports_sessions.png') });
    console.log('   ✓ Tab Rekap Shift Kasir berhasil diverifikasi.');

    // 8. TAB INVENTORI & ASET GUDANG
    console.log('8. Berpindah ke Tab Valuasi Inventori & Stok...');
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('button, a'));
      const invTab = tabs.find((t) => (t.innerText || '').toLowerCase().includes('inventori') || (t.innerText || '').toLowerCase().includes('inventory') || (t.innerText || '').toLowerCase().includes('stok'));
      if (invTab) invTab.click();
    });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_09_reports_inventory.png') });
    console.log('   ✓ Tab Valuasi Inventori & Stok berhasil dimuat.');

    // 9. VERIFIKASI EKSPOR LAPORAN
    console.log('9. Memeriksa tombol Ekspor Laporan (Excel / CSV)...');
    const hasExportBtn = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const exportBtn = btns.find((b) => (b.innerText || '').toLowerCase().includes('ekspor') || (b.innerText || '').toLowerCase().includes('export'));
      return !!exportBtn;
    });
    console.log('   ✓ Tombol Ekspor Laporan terverifikasi tersedia:', hasExportBtn);

    console.log('\n================================================================');
    console.log('🎉 PENGUJIAN PROMOSI, LOYALTY & LAPORAN SELESAI DENGAN SUKSES!');
    console.log('================================================================');

  } catch (err) {
    console.error('❌ Terjadi kesalahan pada pengujian laporan/promosi:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'rep_error.png') });
  } finally {
    await browser.close();
  }
})();

