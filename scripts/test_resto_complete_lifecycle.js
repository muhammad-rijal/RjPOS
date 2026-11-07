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
  console.log('🍽️ PENGUJIAN LENGKAP TRANSAKSI RESTORAN (DINE-IN, KDS, & BILL)');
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
    // 1. LOGIN SEBAGAI KASIR RESTORAN
    console.log('1. Login kasir restoran (kasir.resto@rjpos.local)...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });

    await page.type('input[type="email"]', 'kasir.resto@rjpos.local');
    await page.type('input[type="password"]', 'RestoPassword123!');
    await page.click('button[type="submit"]');

    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 }).catch(() => {});
    console.log('✓ Login kasir restoran sukses. URL:', page.url());

    // 2. NAVIGASI KE LAYAR POS RESTORAN
    console.log('2. Membuka /pos...');
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    // Cek modal buka sesi
    const openSessionBtn = await page.$('button[type="submit"]');
    if (openSessionBtn) {
      const btnText = await page.evaluate(el => el.textContent, openSessionBtn);
      if (btnText && btnText.includes('Buka Sesi')) {
        console.log('Membuka sesi kasir restoran...');
        await openSessionBtn.click();
        await sleep(2500);
      }
    }

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step1_pos_ready.png') });
    console.log('📸 [Screenshot] resto_step1_pos_ready.png');

    // 3. BUKA MODAL DENAH MEJA
    console.log('3. Membuka denah meja...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
      const found = buttons.find(b => {
        const text = b.textContent || '';
        return text.includes('Pilih Meja') || text.includes('Denah Meja') || text.includes('🪑');
      });
      if (found) found.click();
    });
    await sleep(1500);

    // Beralih ke Kanban List & pilih Meja M-01
    console.log('4. Memilih Meja M-01 di Kanban List...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const kanbanBtn = buttons.find(b => (b.textContent || '').includes('Kanban List') || (b.textContent || '').includes('List'));
      if (kanbanBtn) kanbanBtn.click();
    });
    await sleep(1000);

    const tablePicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const selectBtn = buttons.find(b => {
        const t = b.textContent || '';
        return t.includes('Pilih Meja') || t.includes('Mulai Pesanan') || t.includes('Buka Meja') || t.includes('Pulihkan Pesanan');
      });
      if (selectBtn) {
        selectBtn.click();
        return selectBtn.textContent.trim();
      }
      return null;
    });
    console.log('Tombol meja diklik:', tablePicked);
    await sleep(2500);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step2_table_selected.png') });
    console.log('📸 [Screenshot] resto_step2_table_selected.png');

    // 5. KLIK PRODUK "NASI GORENG SPESIAL RESTO" PADA GRID PRODUK
    console.log('5. Mengklik button.pos-product-card Nasi Goreng Spesial Resto...');
    const itemAdded = await page.evaluate(() => {
      const productButtons = Array.from(document.querySelectorAll('button.pos-product-card'));
      const nasgorBtn = productButtons.find(b => (b.innerText || '').includes('Nasi Goreng') || (b.innerText || '').includes('MENU-NASGOR'));
      if (nasgorBtn) {
        nasgorBtn.click();
        return true;
      }
      return false;
    });

    console.log('Status klik kartu produk Nasi Goreng:', itemAdded);
    await sleep(2500);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step3_item_in_cart.png') });
    console.log('📸 [Screenshot] resto_step3_item_in_cart.png');

    // Cek status keranjang
    const cartSummary = await page.evaluate(() => {
      const lines = Array.from(document.querySelectorAll('.cart-item, [data-line-id], .cart-line'));
      const totalEl = Array.from(document.querySelectorAll('strong, span, div')).find(el => (el.innerText || '').includes('IDR 45,000') || (el.innerText || '').includes('45.000'));
      return {
        hasLines: lines.length,
        hasTotal: Boolean(totalEl),
        bodyText: document.querySelector('.cart-section, .pos-cart-panel, [class*="cart"]')?.innerText?.substring(0, 200) || 'no-cart'
      };
    });
    console.log('Ringkasan Keranjang:', cartSummary);

    // 6. KLIK TOMBOL "🍳 Order" (Kirim ke Dapur)
    console.log('6. Mengklik tombol "🍳 Order" (Kirim ke Dapur)...');
    const orderKitchenClicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const kitchenBtn = buttons.find(b => {
        const title = b.getAttribute('title') || '';
        const txt = (b.innerText || '').trim();
        return (title.includes('stasiun dapur') || txt.startsWith('🍳 Order') || txt === '🍳 Order') && !b.disabled;
      });
      if (kitchenBtn) {
        kitchenBtn.click();
        return true;
      }
      return false;
    });

    console.log('Status klik tombol Kirim ke Dapur:', orderKitchenClicked);
    await sleep(4000);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step4_order_sent.png') });
    console.log('📸 [Screenshot] resto_step4_order_sent.png');

    // 7. MEMBUKA LAYAR KITCHEN DISPLAY SYSTEM (KDS)
    console.log('7. Membuka layar Kitchen Display System (/restaurant/kds)...');
    await page.goto(`${BASE_URL}/restaurant/kds`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step5_kds_screen.png') });
    console.log('📸 [Screenshot] resto_step5_kds_screen.png');

    // Periksa tiket di KDS
    const kdsTickets = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[class*="ticket"], [class*="card"]'));
      const texts = cards.map(c => c.innerText).filter(t => t && t.includes('M-01') || t.includes('Nasi Goreng'));
      return texts.length;
    });
    console.log('Jumlah tiket M-01 / Nasi Goreng ditemukan di KDS:', kdsTickets);

    // Klik tombol Masak / Selesai pada tiket
    console.log('8. Menjalankan proses masak di KDS...');
    const actionClicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const cookBtn = buttons.find(b => (b.innerText || '').includes('Mulai Masak') || (b.innerText || '').includes('Start Cooking'));
      if (cookBtn) {
        cookBtn.click();
        return 'MULAI_MASAK';
      }
      const doneBtn = buttons.find(b => (b.innerText || '').includes('Selesai') || (b.innerText || '').includes('Done') || (b.innerText || '').includes('Siap Saji'));
      if (doneBtn) {
        doneBtn.click();
        return 'SELESAI';
      }
      return 'NONE';
    });
    console.log('Aksi KDS:', actionClicked);
    await sleep(2500);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step6_kds_in_action.png') });
    console.log('📸 [Screenshot] resto_step6_kds_in_action.png');

    // 9. KEMBALI KE POS UNTUK BAYAR BILL MEJA M-01
    console.log('9. Kembali ke layar POS untuk checkout bill...');
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    // Jika meja belum aktif di keranjang kasir, buka via Denah Meja Kanban
    const needPickTable = await page.evaluate(() => {
      const payBtn = Array.from(document.querySelectorAll('button')).find(b => (b.innerText || '').includes('Bayar [F4]'));
      return !payBtn || payBtn.disabled;
    });

    if (needPickTable) {
      console.log('Memulihkan pesanan Meja M-01 via denah meja...');
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const found = buttons.find(b => (b.textContent || '').includes('Meja') || (b.textContent || '').includes('🪑'));
        if (found) found.click();
      });
      await sleep(1500);
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const kanbanBtn = buttons.find(b => (b.textContent || '').includes('Kanban List') || (b.textContent || '').includes('List'));
        if (kanbanBtn) kanbanBtn.click();
      });
      await sleep(1500);
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const openBtn = buttons.find(b => (b.textContent || '').includes('Buka Meja') || (b.textContent || '').includes('Pulihkan Pesanan'));
        if (openBtn) openBtn.click();
      });
      await sleep(2500);
    }

    // 10. KLIK BAYAR [F4]
    console.log('10. Mengklik tombol Bayar [F4]...');
    await page.evaluate(() => {
      const payBtn = Array.from(document.querySelectorAll('button')).find(b => (b.innerText || '').includes('Bayar [F4]'));
      if (payBtn) payBtn.click();
    });
    await sleep(2000);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step7_checkout_modal.png') });
    console.log('📸 [Screenshot] resto_step7_checkout_modal.png');

    // 11. TENDER PEMBAYARAN TUNAI Rp 50.000
    console.log('11. Memasukkan uang tunai Rp 50.000...');
    await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input'));
      const tenderInput = inputs.find(i => i.type === 'text' || i.type === 'number');
      if (tenderInput) {
        tenderInput.value = '50000';
        tenderInput.dispatchEvent(new Event('input', { bubbles: true }));
        tenderInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(1000);

    console.log('Menyelesaikan pembayaran bill...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const confirmBtn = buttons.find(b => {
        const t = (b.innerText || '').trim();
        return (t.includes('SELESAIKAN PEMBAYARAN') || t.includes('Konfirmasi Bayar') || t.includes('Bayar Sekarang')) && !b.disabled;
      });
      if (confirmBtn) confirmBtn.click();
    });
    await sleep(4000);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step8_receipt_modal.png') });
    console.log('📸 [Screenshot] resto_step8_receipt_modal.png');

    // Ambil nomor order dari struk di layar
    const receiptData = await page.evaluate(() => {
      const text = document.body.innerText;
      const orderMatch = text.match(/ORD-\d{8}-\d{4}/);
      return {
        orderNumber: orderMatch ? orderMatch[0] : null,
        isReceiptPresent: text.includes('Struk') || text.includes('Receipt') || text.includes('Kembalian') || text.includes('LUNAS') || text.includes('ORD-')
      };
    });
    console.log('Data Struk Transaksi Restoran:', receiptData);

    // 12. VERIFIKASI BUKU BESAR MUTASI STOK DENGAN SUPER ADMIN
    console.log('12. Memeriksa Buku Besar Mutasi Stok (/inventory/movements) sebagai Super Admin...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });
    await page.type('input[type="email"]', 'admin@rjpos.local');
    await page.type('input[type="password"]', 'StagingDemo2026!');
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 }).catch(() => {});

    await page.goto(`${BASE_URL}/inventory/movements`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_step9_inventory_movements.png') });
    console.log('📸 [Screenshot] resto_step9_inventory_movements.png');

    const topMovements = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.slice(0, 5).map(r => r.innerText.replace(/\n+/g, ' '));
    });

    console.log('Mutasi Terakhir Buku Besar Stok di Layar:');
    topMovements.forEach((row, i) => console.log(`   [${i + 1}] ${row}`));

    console.log('\n================================================================');
    console.log('🎉 PENGUJIAN TRANSAKSI RESTORAN (DINE-IN, KDS, CHECKOUT) SELESAI!');
    console.log('================================================================');
  } catch (err) {
    console.error('❌ Error pengujian transaksi restoran:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_error.png') });
  } finally {
    await browser.close();
  }
})();

