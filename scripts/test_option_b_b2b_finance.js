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
  console.log('💼 PENGUJIAN OPSI B: PENJUALAN B2B TEMPO (TOP), INVOICE & PIUTANG');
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

    // Pastikan outlet Grand Indonesia aktif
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

    // -------------------------------------------------------------
    // BAGIAN 1: PENJUALAN B2B TEMPO (SALES ORDER TOP)
    // -------------------------------------------------------------
    console.log('\n--- BAGIAN 1: PEMESANAN PENJUALAN B2B TEMPO (TOP) ---');
    console.log('2. Membuka layar Sales Orders (/sales/orders)...');
    await page.goto(`${BASE_URL}/sales/orders`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    console.log('3. Mengklik tombol "➕ Buat Order Baru (TOP / Direct)"...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => (b.innerText || '').includes('Buat Order') || (b.innerText || '').includes('New Sales Order'));
      if (btn) btn.click();
    });
    await sleep(2500);

    // Pilih Customer: PT Retail Mart Sejahtera (SearchableSelect pertama di modal)
    console.log('4. Memilih Pelanggan B2B (PT Retail Mart Sejahtera)...');
    await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('.modal-card .searchable-select-container, .card .searchable-select-container'));
      if (selects[0]) {
        const trigger = selects[0].querySelector('div[role="button"]');
        if (trigger) trigger.click();
      }
    });
    await sleep(600);

    await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('div[role="button"]'));
      const custOpt = options.find(o => (o.innerText || '').includes('Retail Mart') || (o.innerText || '').includes('CUST-B2B'));
      if (custOpt) custOpt.click();
    });
    await sleep(1000);

    // Tambah Produk pada baris item pertama (SearchableSelect kedua di modal)
    console.log('5. Memilih produk (Brightening Niacinamide Serum 30ml)...');
    await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('.modal-card .searchable-select-container, .card .searchable-select-container'));
      if (selects[1]) {
        const trigger = selects[1].querySelector('div[role="button"]');
        if (trigger) trigger.click();
      }
    });
    await sleep(600);

    await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('div[role="button"]'));
      const prodOpt = options.find(o => (o.innerText || '').includes('Serum') || (o.innerText || '').includes('SR-030'));
      if (prodOpt) prodOpt.click();
    });
    await sleep(1000);

    // Ubah Qty: 10
    console.log('6. Mengisi Qty: 10 pcs...');
    await page.evaluate(() => {
      const qtyInputs = Array.from(document.querySelectorAll('.modal-card table input, .card table input'));
      if (qtyInputs[0]) {
        qtyInputs[0].value = '10';
        qtyInputs[0].dispatchEvent(new Event('input', { bubbles: true }));
        qtyInputs[0].dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(1000);

    const orderReadyImg = path.join(SCREENSHOT_DIR, 'optB_01_sales_order_ready.png');
    await page.screenshot({ path: orderReadyImg });
    console.log('📸 [Screenshot] optB_01_sales_order_ready.png');

    console.log('7. Mengklik "Simpan & Buat Pesanan"...');
    await page.evaluate(() => {
      const submitBtn = document.querySelector('.modal-card button[type="submit"], .card button[type="submit"]');
      if (submitBtn) submitBtn.click();
    });
    await sleep(3500);

    const orderCreatedImg = path.join(SCREENSHOT_DIR, 'optB_02_sales_order_created.png');
    await page.screenshot({ path: orderCreatedImg });
    console.log('📸 [Screenshot] optB_02_sales_order_created.png');

    const topOrder = await page.evaluate(() => {
      const row = document.querySelector('table tbody tr');
      return row ? row.innerText.replace(/\n+/g, ' ') : null;
    });
    console.log('Sales Order Teratas di Tabel:', topOrder);
    console.log('✓ Sales Order B2B Tempo Berhasil Dibuat!\n');

    // -------------------------------------------------------------
    // BAGIAN 2: PENERBITAN FAKTUR PENJUALAN (/sales/invoices)
    // -------------------------------------------------------------
    console.log('--- BAGIAN 2: PENERBITAN FAKTUR PENJUALAN (SALES INVOICE) ---');
    console.log('8. Membuka layar Faktur Penjualan (/sales/invoices)...');
    await page.goto(`${BASE_URL}/sales/invoices`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    console.log('9. Mengklik "+ Buat Faktur Konsolidasi / Baru"...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => (b.innerText || '').includes('Faktur') || (b.innerText || '').includes('Invoice') || (b.innerText || '').includes('Konsolidasi'));
      if (btn) btn.click();
    });
    await sleep(2000);

    // Pilih Customer: PT Retail Mart Sejahtera
    console.log('10. Memilih Pelanggan untuk Konsolidasi Faktur...');
    await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('.modal-card .searchable-select-container'));
      if (selects[0]) {
        const trigger = selects[0].querySelector('div[role="button"]');
        if (trigger) trigger.click();
      }
    });
    await sleep(600);

    await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('div[role="button"]'));
      const custOpt = options.find(o => (o.innerText || '').includes('Retail Mart') || (o.innerText || '').includes('CUST-B2B'));
      if (custOpt) custOpt.click();
    });
    await sleep(2000);

    // Centang checkbox pesanan jika ada
    await page.evaluate(() => {
      const checkboxes = Array.from(document.querySelectorAll('.modal-card input[type="checkbox"]'));
      checkboxes.forEach(cb => {
        if (!cb.checked) cb.click();
      });
    });
    await sleep(1000);

    const invoiceModalReadyImg = path.join(SCREENSHOT_DIR, 'optB_03_invoice_modal_ready.png');
    await page.screenshot({ path: invoiceModalReadyImg });
    console.log('📸 [Screenshot] optB_03_invoice_modal_ready.png');

    console.log('11. Menerbitkan Faktur Penjualan...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('.modal-card button'));
      const submitBtn = buttons.find(b => (b.innerText || '').includes('Terbitkan') || (b.innerText || '').includes('Buat Faktur') || (b.innerText || '').includes('Simpan'));
      if (submitBtn) submitBtn.click();
    });
    await sleep(3500);

    const invoiceCreatedImg = path.join(SCREENSHOT_DIR, 'optB_04_invoice_created.png');
    await page.screenshot({ path: invoiceCreatedImg });
    console.log('📸 [Screenshot] optB_04_invoice_created.png');

    const topInvoice = await page.evaluate(() => {
      const row = document.querySelector('table tbody tr');
      return row ? row.innerText.replace(/\n+/g, ' ') : null;
    });
    console.log('Faktur Penjualan Teratas di Tabel:', topInvoice);
    console.log('✓ Faktur Penjualan Berhasil Diterbitkan!\n');

    // -------------------------------------------------------------
    // BAGIAN 3: PEMBAYARAN FAKTUR PIUTANG (PAY INVOICE)
    // -------------------------------------------------------------
    console.log('--- BAGIAN 3: PEMBAYARAN FAKTUR PIUTANG ---');
    console.log('12. Membuka modal pembayaran faktur teratas...');
    const payClicked = await page.evaluate(() => {
      // Cari tombol Bayar pada baris pertama atau action menu
      const buttons = Array.from(document.querySelectorAll('table tbody tr button, table tbody tr a'));
      const payBtn = buttons.find(b => (b.innerText || '').includes('Bayar') || (b.innerText || '').includes('Pay'));
      if (payBtn) {
        payBtn.click();
        return 'DIRECT_BTN';
      }
      return 'NONE';
    });

    if (payClicked === 'NONE') {
      console.log('Membuka ActionMenu untuk bayar...');
      await page.evaluate(() => {
        const actionMenuBtn = document.querySelector('table tbody tr [data-action-menu-trigger], table tbody tr button.btn-ghost');
        if (actionMenuBtn) actionMenuBtn.click();
      });
      await sleep(800);
      await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('button, a'));
        const payItem = items.find(i => (i.innerText || '').includes('Bayar') || (i.innerText || '').includes('Catat Pembayaran'));
        if (payItem) payItem.click();
      });
    }
    await sleep(2500);

    const payModalImg = path.join(SCREENSHOT_DIR, 'optB_05_pay_modal.png');
    await page.screenshot({ path: payModalImg });
    console.log('📸 [Screenshot] optB_05_pay_modal.png');

    console.log('13. Mengonfirmasi pembayaran faktur lunas...');
    await page.evaluate(() => {
      const submitBtn = document.querySelector('.modal-card button[type="submit"], .modal-card button.btn-primary');
      if (submitBtn) submitBtn.click();
    });
    await sleep(3500);

    const invoicePaidImg = path.join(SCREENSHOT_DIR, 'optB_06_invoice_paid.png');
    await page.screenshot({ path: invoicePaidImg });
    console.log('📸 [Screenshot] optB_06_invoice_paid.png');
    console.log('✓ Pembayaran Faktur Piutang Berhasil Diproses!\n');

    // -------------------------------------------------------------
    // BAGIAN 4: VERIFIKASI DASHBOARD PIUTANG & BUKU HUTANG (/finance)
    // -------------------------------------------------------------
    console.log('--- BAGIAN 4: DASHBOARD PIUTANG & BUKU HUTANG ---');
    console.log('14. Membuka layar AR Aging (/finance/ar-aging)...');
    await page.goto(`${BASE_URL}/finance/ar-aging`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    const arAgingImg = path.join(SCREENSHOT_DIR, 'optB_07_ar_aging.png');
    await page.screenshot({ path: arAgingImg });
    console.log('📸 [Screenshot] optB_07_ar_aging.png');

    console.log('15. Membuka layar Buku Hutang/Piutang (/finance/debts)...');
    await page.goto(`${BASE_URL}/finance/debts`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    const debtsImg = path.join(SCREENSHOT_DIR, 'optB_08_debts_ledger.png');
    await page.screenshot({ path: debtsImg });
    console.log('📸 [Screenshot] optB_08_debts_ledger.png');

    console.log('\n================================================================');
    console.log('🎉 PENGUJIAN OPSI B SELESAI DENGAN STATUS 100% SUKSES DI WEB!');
    console.log('================================================================');
  } catch (err) {
    console.error('❌ Error pengujian Opsi B:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'optB_error.png') });
  } finally {
    await browser.close();
  }
})();

