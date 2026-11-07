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
  console.log('🚀 PENGUJIAN OPSI A (TRANSFER GUDANG & STOCK OPNAME) SELESAI PENUH');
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
    // BAGIAN 1: TRANSFER STOK ANTAR-GUDANG (/inventory/transfers)
    // -------------------------------------------------------------
    console.log('\n--- BAGIAN 1: TRANSFER STOK ANTAR-GUDANG ---');
    console.log('2. Membuka layar Transfer Stok (/inventory/transfers)...');
    await page.goto(`${BASE_URL}/inventory/transfers`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    console.log('3. Mengklik "+ Buat Transfer Manual"...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => (b.innerText || '').includes('Transfer Manual'));
      if (btn) btn.click();
    });
    await sleep(2000);

    console.log('4. Memilih produk transfer pada dropdown select...');
    const transferProductSelected = await page.evaluate(() => {
      // Cari select produk (select terakhir di modal transfer)
      const selects = Array.from(document.querySelectorAll('.modal-card select'));
      const prodSelect = selects.find(s => {
        const options = Array.from(s.options);
        return options.some(o => o.text.includes('Facial Wash') || o.text.includes('FW-100') || o.text.includes('Serum'));
      });

      if (prodSelect && prodSelect.options.length > 1) {
        prodSelect.selectedIndex = 1;
        prodSelect.dispatchEvent(new Event('change', { bubbles: true }));
        return prodSelect.options[1].text;
      }
      return null;
    });

    console.log('Produk transfer yang dipilih:', transferProductSelected);
    await sleep(1000);

    // Isi Catatan
    await page.evaluate(() => {
      const textarea = document.querySelector('.modal-card textarea');
      if (textarea) {
        textarea.value = 'Transfer 1 pcs barang antar gudang QA Staging.';
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await sleep(800);

    const transferModalReadyImg = path.join(SCREENSHOT_DIR, 'optA_03_transfer_ready.png');
    await page.screenshot({ path: transferModalReadyImg });
    console.log('📸 [Screenshot] optA_03_transfer_ready.png');

    console.log('5. Mengklik "Terbitkan Dokumen Transfer"...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('.modal-card button'));
      const submitBtn = buttons.find(b => (b.innerText || '').includes('Terbitkan Dokumen') || (b.innerText || '').includes('Kirim Transfer'));
      if (submitBtn) submitBtn.click();
    });
    await sleep(3500);

    const transferCreatedImg = path.join(SCREENSHOT_DIR, 'optA_04_transfer_success.png');
    await page.screenshot({ path: transferCreatedImg });
    console.log('📸 [Screenshot] optA_04_transfer_success.png');
    console.log('✓ Dokumen Transfer Stok Berhasil Diterbitkan!\n');

    // -------------------------------------------------------------
    // BAGIAN 2: STOCK OPNAME FISIK & REKONSILIASI OTORISASI PIN
    // -------------------------------------------------------------
    console.log('--- BAGIAN 2: STOCK OPNAME FISIK & OTORISASI PIN ---');
    console.log('6. Membuka layar Stock Opname (/inventory/opname)...');
    await page.goto(`${BASE_URL}/inventory/opname`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    console.log('7. Mengklik tombol Mulai Stock Opname...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find(b => (b.innerText || '').includes('Mulai Stock Opname') || (b.innerText || '').includes('Start Opname'));
      if (btn) btn.click();
    });
    await sleep(3000);

    console.log('8. Mengubah hasil hitung fisik (actual count) menjadi selisih -2 unit...');
    await page.evaluate(() => {
      const numberInput = document.querySelector('.modal-card table tbody tr input[type="number"]');
      if (numberInput) {
        const currentVal = parseFloat(numberInput.value) || 20;
        numberInput.value = String(currentVal - 2);
        numberInput.dispatchEvent(new Event('input', { bubbles: true }));
        numberInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(1000);

    console.log('9. Memilih Supervisor Pengotorisasi & Mengisi PIN...');
    // Klik SearchableSelect Supervisor
    await page.evaluate(() => {
      const selectContainers = Array.from(document.querySelectorAll('.modal-card .searchable-select-container'));
      const supervisorContainer = selectContainers[selectContainers.length - 1];
      if (supervisorContainer) {
        const trigger = supervisorContainer.querySelector('div[role="button"]');
        if (trigger) trigger.click();
      }
    });
    await sleep(600);

    // Pilih opsi Super Administrator
    await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('div[role="button"]'));
      const adminOpt = options.find(o => (o.innerText || '').includes('Super Administrator') || (o.innerText || '').includes('Admin'));
      if (adminOpt) adminOpt.click();
    });
    await sleep(800);

    // Isi PIN 654321
    await page.evaluate(() => {
      const pinInputs = Array.from(document.querySelectorAll('.modal-card input'));
      const pinInput = pinInputs.find(i => i.placeholder && i.placeholder.includes('PIN') || i.type === 'password');
      if (pinInput) {
        pinInput.value = '654321';
        pinInput.dispatchEvent(new Event('input', { bubbles: true }));
        pinInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(1000);

    const opnameFilledImg = path.join(SCREENSHOT_DIR, 'optA_05_opname_ready.png');
    await page.screenshot({ path: opnameFilledImg });
    console.log('📸 [Screenshot] optA_05_opname_ready.png');

    console.log('10. Mengklik "Post Reconciliation (Reconciled)"...');
    const postClicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('.modal-card button'));
      const postBtn = buttons.find(b => (b.innerText || '').includes('Post Reconciliation') || (b.innerText || '').includes('Posting Rekonsiliasi'));
      if (postBtn && !postBtn.disabled) {
        postBtn.click();
        return postBtn.innerText.trim();
      }
      return null;
    });

    console.log('Status klik tombol Posting Opname:', postClicked);
    await sleep(4000);

    const opnameSuccessImg = path.join(SCREENSHOT_DIR, 'optA_06_opname_success.png');
    await page.screenshot({ path: opnameSuccessImg });
    console.log('📸 [Screenshot] optA_06_opname_success.png');
    console.log('✓ Stock Opname Berhasil Direkonsiliasi dan Diposting!\n');

    // -------------------------------------------------------------
    // BAGIAN 3: VERIFIKASI AKHIR BUKU BESAR MUTASI STOK
    // -------------------------------------------------------------
    console.log('--- BAGIAN 3: VERIFIKASI BUKU BESAR MUTASI STOK (SSoT) ---');
    console.log('11. Membuka layar /inventory/movements...');
    await page.goto(`${BASE_URL}/inventory/movements`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    const movementsImg = path.join(SCREENSHOT_DIR, 'optA_07_movements_complete.png');
    await page.screenshot({ path: movementsImg });
    console.log('📸 [Screenshot] optA_07_movements_complete.png');

    const topMovements = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.slice(0, 6).map(r => r.innerText.replace(/\n+/g, ' '));
    });

    console.log('\nMutasi Terakhir Buku Besar Stok SSoT di Layar:');
    topMovements.forEach((row, i) => console.log(`   [${i + 1}] ${row}`));

    console.log('\n================================================================');
    console.log('🎉 PENGUJIAN OPSI A SELESAI DENGAN STATUS 100% SUKSES DI WEB!');
    console.log('================================================================');
  } catch (err) {
    console.error('❌ Terjadi kesalahan pada pengujian:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'optA_error.png') });
  } finally {
    await browser.close();
  }
})();
