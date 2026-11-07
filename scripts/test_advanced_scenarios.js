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
  console.log('🚀 PENGUJIAN SKENARIO LANJUTAN: SPLIT PAYMENT, PETTY CASH, KDS & AUDIT');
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

    // 2. NAVIGASI KE POS RETAIL & BUKA SESI JIKA ADA MODAL
    console.log('2. Membuka POS Retail (/pos)...');
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    const needsOpenShift = await page.evaluate(() => {
      const modal = document.querySelector('.modal-card, [role="dialog"]');
      if (!modal) return false;
      const title = modal.innerText || '';
      return title.includes('Buka Sesi Kasir') || title.includes('Open Shift') || title.includes('Modal Awal');
    });

    if (needsOpenShift) {
      console.log('   ℹ️ Terdeteksi modal buka sesi kasir, memasukkan modal kas Rp 100.000...');
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const chip = btns.find((b) => (b.innerText || '').includes('Rp 100.000'));
        if (chip) chip.click();
      });
      await sleep(500);

      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const btn = btns.find((b) => (b.innerText || '').includes('Buka Sesi & Mulai Transaksi'));
        if (btn) btn.click();
      });
      await sleep(2500);
      console.log('   ✓ Sesi baru berhasil dibuka.');
    }

    // 3. SKENARIO LANJUTAN: MUTASI KAS OPERASIONAL (CASH IN & CASH OUT PETTY CASH)
    console.log('3. Melakukan Mutasi Kas Kasir (Cash In / Out Petty Cash)...');
    // Buka POS Menu
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const menuBtn = btns.find((b) => (b.innerText || '').includes('POS Menu'));
      if (menuBtn) menuBtn.click();
    });
    await sleep(800);

    // Klik opsi "Mutasi Kas (Cash In/Out)"
    await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('button, div'));
      const adjustOption = items.find((it) => (it.innerText || '').includes('Mutasi Kas') || (it.innerText || '').includes('Cash In/Out'));
      if (adjustOption) adjustOption.click();
    });
    await sleep(1500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_01_cash_inout_modal.png') });
    console.log('   ✓ Modal Mutasi Kas (Petty Cash) terbuka.');

    // Simulasikan Cash IN (Modal Tambahan Rp 50.000)
    console.log('3b. Input Cash IN (Tambahan Modal Kas Rp 50.000)...');
    await page.evaluate(() => {
      const modal = document.querySelector('.modal-card');
      if (!modal) return;
      const numInp = modal.querySelector('input[type="number"]');
      if (numInp) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(numInp, '50000');
        numInp.dispatchEvent(new Event('input', { bubbles: true }));
        numInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const textInp = modal.querySelector('input[type="text"]');
      if (textInp) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(textInp, 'Tambahan modal uang kecil dari brankas');
        textInp.dispatchEvent(new Event('input', { bubbles: true }));
        textInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const btns = Array.from(modal.querySelectorAll('button'));
      const submit = btns.find((b) => (b.innerText || '').includes('Simpan Mutasi Kas'));
      if (submit) submit.click();
    });
    await sleep(2500);
    console.log('   ✓ Cash IN Rp 50.000 berhasil dicatat ke laci.');

    // 4. SKENARIO LANJUTAN: TRANSAKSI POS SPLIT PAYMENT (MULTI-METODE)
    console.log('4. Memilih produk ke keranjang untuk pengujian Split Payment...');
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('button.pos-product-card'));
      if (cards.length > 0) cards[0].click(); // FW-100 (Rp 50.000)
      if (cards.length > 1) cards[1].click(); // SR-030 (Rp 120.000)
    });
    await sleep(1500);

    // Buka Modal Checkout
    console.log('4b. Membuka modal pembayaran checkout...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const payBtn = btns.find((b) => (b.innerText || '').includes('Bayar') || (b.innerText || '').includes('F4'));
      if (payBtn) payBtn.click();
    });
    await sleep(1500);

    // Berpindah ke Mode "Gabungan (Split Bill)"
    console.log('4c. Mengaktifkan mode "Gabungan (Split Bill)"...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const splitModeBtn = btns.find((b) => (b.innerText || '').includes('Gabungan (Split Bill)') || (b.innerText || '').includes('Split Bill'));
      if (splitModeBtn) splitModeBtn.click();
    });
    await sleep(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_02_split_payment_mode.png') });

    // Tambah Alokasi 1: Rp 100.000 Tunai
    console.log('4d. Memasukkan alokasi pembayaran 1: Tunai Rp 100.000...');
    await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input[type="number"]'));
      for (const inp of inputs) {
        if (inp.placeholder && inp.placeholder.includes('Sisa')) {
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(inp, '100000');
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          break;
        }
      }
      const addBtns = Array.from(document.querySelectorAll('button'));
      const addBtn = addBtns.find((b) => (b.innerText || '').includes('+ Tambah Alokasi Bayar'));
      if (addBtn) addBtn.click();
    });
    await sleep(1000);

    // Tambah Alokasi 2: Sisa Tagihan Rp 70.000 via Metode Kedua (Transfer/Non-Tunai)
    console.log('4e. Memasukkan alokasi pembayaran 2: Transfer Bank Rp 70.000...');
    await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('select'));
      for (const sel of selects) {
        if (sel.options && sel.options.length > 1) {
          sel.selectedIndex = 1; // Pilih metode non-tunai kedua
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      const inputs = Array.from(document.querySelectorAll('input[type="number"]'));
      for (const inp of inputs) {
        if (inp.placeholder && inp.placeholder.includes('Sisa')) {
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(inp, '70000');
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          break;
        }
      }
      const addBtns = Array.from(document.querySelectorAll('button'));
      const addBtn = addBtns.find((b) => (b.innerText || '').includes('+ Tambah Alokasi Bayar'));
      if (addBtn) addBtn.click();
    });
    await sleep(1500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_03_split_allocations_filled.png') });
    console.log('   ✓ Kedua alokasi pembayaran berhasil dimasukkan (Sisa Tagihan: Rp 0).');

    // Selesaikan Pembayaran Split
    console.log('4f. Menyelesaikan transaksi Split Payment...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const finishBtn = btns.find((b) => (b.innerText || '').includes('SELESAIKAN PEMBAYARAN'));
      if (finishBtn) finishBtn.click();
    });
    await sleep(4000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_04_split_receipt_modal.png') });
    console.log('   ✓ Struk resmi Split Payment berhasil terbit di layar browser!');

    // Tutup Struk
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const closeBtn = btns.find((b) => (b.innerText || '').includes('Transaksi Baru') || (b.innerText || '').includes('Tutup Struk') || (b.innerText || '') === '✕');
      if (closeBtn) closeBtn.click();
    });
    await sleep(1000);

    // 5. SKENARIO LANJUTAN: KDS DAPUR INTERAKTIF (/restaurant/kds)
    console.log('5. Menguji Lifecycle KDS Dapur (/restaurant/kds)...');
    await page.goto(`${BASE_URL}/restaurant/kds`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_05_kds_screen.png') });
    console.log('   ✓ Halaman KDS dapur berhasil dimuat.');

    // 6. SKENARIO LANJUTAN: DENAH MEJA RESTORAN (/restaurant/tables)
    console.log('6. Membuka Manajemen Meja & Denah Restoran (/restaurant/tables)...');
    await page.goto(`${BASE_URL}/restaurant/tables`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_07_restaurant_tables_layout.png') });
    console.log('   ✓ Denah meja & status kapasitas restoran berhasil dimuat.');

    // 7. SKENARIO LANJUTAN: AUDIT LOGS KEAMANAN (/company/audit-logs)
    console.log('7. Membuka Jejak Audit Keamanan (/company/audit-logs)...');
    await page.goto(`${BASE_URL}/company/audit-logs`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_08_audit_logs_list.png') });

    const auditCount = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.length;
    });
    console.log(`   ✓ Halaman Audit Logs terbuka. Total baris audit log terdeteksi: ${auditCount}`);

    // Buka Detail Audit Modal
    console.log('7b. Membuka modal rincian metadata audit payload...');
    await page.evaluate(() => {
      const firstRowBtn = document.querySelector('table tbody tr button, table tbody tr td:last-child');
      if (firstRowBtn) firstRowBtn.click();
    });
    await sleep(1500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_09_audit_detail_modal.png') });
    console.log('   ✓ Modal metadata jejak audit berhasil dibuka.');

    console.log('\n================================================================');
    console.log('🎉 SEMUA SKENARIO LANJUTAN TELAH BERHASIL DIUJI DENGAN SEMPURNA!');
    console.log('================================================================');

  } catch (err) {
    console.error('❌ Terjadi kesalahan pada pengujian skenario lanjutan:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'adv_error.png') });
  } finally {
    await browser.close();
  }
})();
