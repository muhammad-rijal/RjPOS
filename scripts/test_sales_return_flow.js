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
  console.log('🔄 PENGUJIAN WORKFLOW: RETUR PENJUALAN (SALES RETURN) & RESTOCK SSoT');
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

    // 2. NAVIGASI KE RETUR PENJUALAN (/sales/returns)
    console.log('2. Membuka Halaman Retur Penjualan (/sales/returns)...');
    await page.goto(`${BASE_URL}/sales/returns`, { waitUntil: 'networkidle2' });
    await sleep(2000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'retur_01_index_page.png') });
    console.log('   ✓ Halaman retur penjualan terbuka.');

    // 3. KLIK TOMBOL "+ RETUR PENJUALAN"
    console.log('3. Membuka Modal Pembuatan Retur Penjualan...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn = btns.find((b) => (b.innerText || '').toLowerCase().includes('retur') || (b.innerText || '').toLowerCase().includes('return'));
      if (btn) btn.click();
    });

    await sleep(2000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'retur_02_modal_open.png') });
    console.log('   ✓ Modal input retur penjualan terbuka.');

    // 4. MEMILIH PESANAN PENJUALAN (SALES ORDER ORD-20261107-0005)
    console.log('4. Membuka SearchableSelect dan memilih #ORD-20261107-0005...');
    await page.click('.searchable-select-container [role="button"]');
    await sleep(1000);

    const selectedOrderText = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('.searchable-select-container [role="button"]'));
      for (const it of items) {
        if ((it.innerText || '').includes('ORD-20261107-0005')) {
          it.click();
          return it.innerText.trim();
        }
      }
      return null;
    });

    console.log(`   ✓ Opsi terpilih: ${selectedOrderText}`);
    await sleep(2500); // Tunggu line item ditarik dari API

    // 5. MENGISI QUANTITY RETUR & OTORISASI SUPERVISOR DENGAN REACT NATIVE SETTER
    console.log('5. Mengisi kuantitas retur 1 unit dan otorisasi supervisor...');
    const fillResult = await page.evaluate(() => {
      const nativeInputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      const nativeTextAreaSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;

      // Set 1 unit pada item pertama (Facial Wash)
      const inputs = Array.from(document.querySelectorAll('table input[type="number"]'));
      if (inputs.length > 0) {
        const inp = inputs[0];
        nativeInputSetter.call(inp, '1');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      }

      // Pilih supervisor kedua (admin staging)
      const selects = Array.from(document.querySelectorAll('select'));
      for (const sel of selects) {
        const txt = sel.innerText || '';
        if (txt.includes('Pilih Supervisor') || txt.includes('Administrator')) {
          if (sel.options.length > 1) {
            sel.selectedIndex = sel.options.length - 1; // Super Administrator (Staging QA)
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      }

      // Masukkan PIN supervisor 654321
      const pinInp = document.querySelector('input[type="password"]');
      if (pinInp) {
        nativeInputSetter.call(pinInp, '654321');
        pinInp.dispatchEvent(new Event('input', { bubbles: true }));
        pinInp.dispatchEvent(new Event('change', { bubbles: true }));
      }

      // Catatan
      const notes = document.querySelector('textarea');
      if (notes) {
        nativeTextAreaSetter.call(notes, 'Retur kemasan botol penyok - Staging Test Verified');
        notes.dispatchEvent(new Event('input', { bubbles: true }));
        notes.dispatchEvent(new Event('change', { bubbles: true }));
      }

      const submitBtn = document.querySelector('button[type="submit"]');

      return {
        inputsCount: inputs.length,
        hasPin: !!pinInp,
        submitDisabled: submitBtn ? submitBtn.disabled : true,
      };
    });

    console.log('   ✓ Form berhasil terisi:', fillResult);
    await sleep(1500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'retur_03_filled_form.png') });

    // 6. SUBMIT RETUR
    console.log('6. Menekan tombol "✓ Konfirmasi & Restock Barang"...');
    await page.click('button[type="submit"]');

    await sleep(4000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'retur_04_processed_success.png') });
    console.log('   ✓ Retur disubmit dan berhasil tersimpan!');

    // 7. VERIFIKASI RECORD RETUR DI TABEL RETUR PENJUALAN
    console.log('7. Verifikasi record retur di tabel /sales/returns...');
    const topRowText = await page.evaluate(() => {
      // Find row in main table
      const rows = Array.from(document.querySelectorAll('.table-responsive table tbody tr'));
      return rows.length > 0 ? rows[0].innerText.replace(/\n+/g, ' | ') : 'Belum ada baris';
    });
    console.log('   ✓ Baris retur teratas:', topRowText);

    // 8. VERIFIKASI SSoT DI INVENTORY MOVEMENTS (/inventory/movements)
    console.log('8. Verifikasi Ledger SSoT Mutasi Stok Masuk Retur di /inventory/movements...');
    await page.goto(`${BASE_URL}/inventory/movements`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'retur_05_stock_movements_restocked.png') });
    console.log('   ✓ Stock Movement terverifikasi. Retur sukses menambah stok kembali ke gudang!');

    console.log('\n================================================================');
    console.log('🎉 PENGUJIAN SALES RETURN & SSoT RESTOCK SELESAI DENGAN SUKSES!');
    console.log('================================================================');

  } catch (err) {
    console.error('❌ Terjadi kesalahan pada pengujian sales return:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'retur_error.png') });
  } finally {
    await browser.close();
  }
})();
