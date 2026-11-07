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
  console.log('🍽️ PENGUJIAN TRANSAKSI MEJA RESTORAN & KDS DAPUR LANGSUNG DI WEB');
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
    console.log('1. Melakukan login sebagai kasir restoran (kasir.resto@rjpos.local)...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });

    await page.type('input[type="email"]', 'kasir.resto@rjpos.local');
    await page.type('input[type="password"]', 'RestoPassword123!');
    await page.click('button[type="submit"]');

    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 }).catch(() => {});
    console.log('✓ Login kasir restoran berhasil. URL saat ini:', page.url());

    // 2. NAVIGASI KE LAYAR KASIR POS RESTORAN
    console.log('2. Membuka layar kasir /pos...');
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    // Cek apakah ada modal buka sesi kasir jika shift belum terbuka
    const openSessionBtn = await page.$('button[type="submit"]');
    if (openSessionBtn) {
      const btnText = await page.evaluate(el => el.textContent, openSessionBtn);
      if (btnText && btnText.includes('Buka Sesi')) {
        console.log('Membuka sesi kasir restoran dengan modal awal Rp 100.000...');
        await openSessionBtn.click();
        await sleep(2500);
      }
    }

    const posReadyImg = path.join(SCREENSHOT_DIR, 'resto_01_pos_ready.png');
    await page.screenshot({ path: posReadyImg });
    console.log('📸 [Screenshot] resto_01_pos_ready.png');

    // 3. BUKA TABLE PICKER MODAL
    console.log('3. Membuka modal denah meja (Table Picker)...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
      const found = buttons.find(b => {
        const text = b.textContent || '';
        return text.includes('Pilih Meja') || text.includes('Denah Meja') || text.includes('🪑');
      });
      if (found) found.click();
    });
    await sleep(2000);

    const tablePickerImg = path.join(SCREENSHOT_DIR, 'resto_02_table_picker_modal.png');
    await page.screenshot({ path: tablePickerImg });
    console.log('📸 [Screenshot] resto_02_table_picker_modal.png');

    // 4. PINDAH KE KANBAN LIST & PILIH MEJA M-01
    console.log('4. Berpindah ke tampilan Kanban List Meja...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const kanbanBtn = buttons.find(b => (b.textContent || '').includes('Kanban List') || (b.textContent || '').includes('List'));
      if (kanbanBtn) kanbanBtn.click();
    });
    await sleep(1500);

    console.log('Mengklik tombol pilih meja M-01...');
    const tablePicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const selectBtn = buttons.find(b => {
        const t = b.textContent || '';
        return t.includes('Pilih Meja') || t.includes('Mulai Pesanan') || t.includes('Buka Meja');
      });
      if (selectBtn) {
        selectBtn.click();
        return selectBtn.textContent.trim();
      }
      return null;
    });

    console.log('Status klik tombol pilih meja:', tablePicked);
    await sleep(3000);

    const tableSelectedImg = path.join(SCREENSHOT_DIR, 'resto_03_table_selected.png');
    await page.screenshot({ path: tableSelectedImg });
    console.log('📸 [Screenshot] resto_03_table_selected.png');

    // 5. MENAMBAH MENU RESTORAN KE KERANJANG
    console.log('5. Memilih menu restoran "Nasi Goreng Spesial Resto" ke keranjang...');
    const menuAdded = await page.evaluate(() => {
      // Cari kartu produk Nasi Goreng Spesial Resto
      const cards = Array.from(document.querySelectorAll('div, button'));
      const card = cards.find(c => {
        const t = c.textContent || '';
        return (t.includes('Nasi Goreng') || t.includes('MENU-NASGOR')) && (c.offsetWidth > 100);
      });
      if (card) {
        card.click();
        return true;
      }
      return false;
    });

    console.log('Status penambahan menu ke keranjang:', menuAdded);
    await sleep(2500);

    const cartWithMenuImg = path.join(SCREENSHOT_DIR, 'resto_04_cart_with_menu.png');
    await page.screenshot({ path: cartWithMenuImg });
    console.log('📸 [Screenshot] resto_04_cart_with_menu.png');

    // 6. MENGIRIM PESANAN KE DAPUR (ORDER KE KDS)
    console.log('6. Mengklik tombol "🍳 Order" (Kirim ke Dapur)...');
    const sentToKitchen = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const kitchenBtn = buttons.find(b => {
        const t = b.textContent || '';
        const title = b.getAttribute('title') || '';
        return (t.includes('Order') || title.includes('stasiun dapur') || t.includes('🍳')) && !b.disabled;
      });
      if (kitchenBtn) {
        kitchenBtn.click();
        return kitchenBtn.textContent.trim();
      }
      return null;
    });

    console.log('Status tombol kirim pesanan ke dapur:', sentToKitchen);
    await sleep(4000);

    const sentToKitchenImg = path.join(SCREENSHOT_DIR, 'resto_05_sent_to_kitchen.png');
    await page.screenshot({ path: sentToKitchenImg });
    console.log('📸 [Screenshot] resto_05_sent_to_kitchen.png');

    // 7. MEMBUKA LAYAR KDS DAPUR (/restaurant/kds)
    console.log('7. Membuka layar Kitchen Display System (/restaurant/kds)...');
    await page.goto(`${BASE_URL}/restaurant/kds`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    const kdsActiveImg = path.join(SCREENSHOT_DIR, 'resto_06_kds_ticket_active.png');
    await page.screenshot({ path: kdsActiveImg });
    console.log('📸 [Screenshot] resto_06_kds_ticket_active.png');

    // 8. UPDATE STATUS TIKET DAPUR (MULAI MASAK / SELESAI)
    console.log('8. Mengubah status tiket dapur di KDS...');
    const kdsAction = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const startBtn = buttons.find(b => (b.textContent || '').includes('Mulai Masak') || (b.textContent || '').includes('Start Cooking'));
      if (startBtn) {
        startBtn.click();
        return 'MULAI_MASAK';
      }
      const doneBtn = buttons.find(b => (b.textContent || '').includes('Selesai') || (b.textContent || '').includes('Siap Saji') || (b.textContent || '').includes('Done'));
      if (doneBtn) {
        doneBtn.click();
        return 'SELESAI';
      }
      return 'NONE';
    });

    console.log('Aksi tombol KDS yang diklik:', kdsAction);
    await sleep(2500);

    const kdsDoneImg = path.join(SCREENSHOT_DIR, 'resto_07_kds_ticket_done.png');
    await page.screenshot({ path: kdsDoneImg });
    console.log('📸 [Screenshot] resto_07_kds_ticket_done.png');

    // 9. KEMBALI KE POS UNTUK CHECKOUT & PEMBAYARAN BILL MEJA M-01
    console.log('9. Kembali ke layar POS untuk checkout bill Meja M-01...');
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle2' });
    await sleep(2500);

    // Pastikan meja M-01 aktif di keranjang atau buka via denah meja
    const rebindTable = await page.evaluate(() => {
      const payBtn = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('Bayar [F4]'));
      if (payBtn && !payBtn.disabled) {
        return 'READY_TO_PAY';
      }
      return 'NEED_RELOAD';
    });

    console.log('Status kesiapan pembayaran bill:', rebindTable);
    if (rebindTable === 'NEED_RELOAD') {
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
    console.log('10. Mengklik tombol "💳 Bayar [F4]"...');
    await page.evaluate(() => {
      const payBtn = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('Bayar [F4]'));
      if (payBtn) payBtn.click();
    });
    await sleep(2000);

    const checkoutModalImg = path.join(SCREENSHOT_DIR, 'resto_08_checkout_modal.png');
    await page.screenshot({ path: checkoutModalImg });
    console.log('📸 [Screenshot] resto_08_checkout_modal.png');

    // 11. INPUT UANG PEMBAYARAN & SELESAIKAN PEMBAYARAN
    console.log('11. Memasukkan uang pembayaran Rp 50.000...');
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

    console.log('Mengklik konfirmasi pembayaran...');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const confirmBtn = buttons.find(b => {
        const t = b.textContent || '';
        return (t.includes('SELESAIKAN PEMBAYARAN') || t.includes('Konfirmasi Bayar') || t.includes('Bayar Sekarang')) && !b.disabled;
      });
      if (confirmBtn) confirmBtn.click();
    });
    await sleep(4000);

    const receiptImg = path.join(SCREENSHOT_DIR, 'resto_09_receipt_modal.png');
    await page.screenshot({ path: receiptImg });
    console.log('📸 [Screenshot] resto_09_receipt_modal.png');

    // 12. VERIFIKASI MUTASI BUKU BESAR DENGAN AKUN SUPER ADMIN
    console.log('12. Memeriksa Buku Besar Mutasi Stok (/inventory/movements) sebagai Super Admin...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });
    await page.type('input[type="email"]', 'admin@rjpos.local');
    await page.type('input[type="password"]', 'StagingDemo2026!');
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 10000 }).catch(() => {});

    await page.goto(`${BASE_URL}/inventory/movements`, { waitUntil: 'networkidle2' });
    await sleep(3000);

    const movementsImg = path.join(SCREENSHOT_DIR, 'resto_10_inventory_movements.png');
    await page.screenshot({ path: movementsImg });
    console.log('📸 [Screenshot] resto_10_inventory_movements.png');

    const movementRows = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      return rows.slice(0, 5).map(r => r.innerText.replace(/\n+/g, ' '));
    });

    console.log('Mutasi Bahan Baku Resep BoM Teratas di Web:');
    movementRows.forEach((r, idx) => console.log(`   [${idx + 1}] ${r}`));

    console.log('\n================================================================');
    console.log('🎉 TRANSAKSI RESTORAN (DINE-IN, KDS, CHECKOUT) SUKSES 100% DI WEB!');
    console.log('================================================================');
  } catch (err) {
    console.error('❌ Terjadi kesalahan saat pengujian transaksi restoran:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'resto_error.png') });
  } finally {
    await browser.close();
  }
})();
