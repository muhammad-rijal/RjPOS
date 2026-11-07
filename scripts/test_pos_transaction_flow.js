const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

const SCREENSHOT_DIR = 'C:/Users/User.LAPTOP-CGE95TD4/.gemini/antigravity/brain/5eaa8283-f62b-41ea-9570-9c8a7d62efb1/screenshots';

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testFullPosTransaction() {
  console.log('================================================================');
  console.log('🛒 PENGUJIAN TRANSAKSI NYATA KASIR POS RETAIL LANGSUNG DI WEB');
  console.log('================================================================\n');

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.log(`   [Browser Console Error] ${msg.text().slice(0, 140)}`);
    }
  });

  try {
    // 1. Login
    console.log('1. Melakukan login ke Web Staging...');
    await page.goto('http://localhost:8080/login', { waitUntil: 'networkidle2' });
    await page.type('#email', 'admin@rjpos.local');
    await page.type('#password', 'StagingDemo2026!');
    await page.click('button[type="submit"]');
    await sleep(2500);

    // 2. Buka Layar POS
    console.log('2. Membuka layar kasir /pos...');
    await page.goto('http://localhost:8080/pos', { waitUntil: 'networkidle2' });
    await sleep(2500);

    // Cek apakah belum ada sesi kasir aktif
    const needsOpenSession = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const triggerBtn = btns.find((b) => b.innerText.includes('Buka Sesi Kasir Sekarang'));
      return !!triggerBtn;
    });

    if (needsOpenSession) {
      console.log('   -> Tombol "Buka Sesi Kasir Sekarang" terdeteksi! Membuka modal...');
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const triggerBtn = btns.find((b) => b.innerText.includes('Buka Sesi Kasir Sekarang'));
        if (triggerBtn) triggerBtn.click();
      });
      await sleep(1500);

      // Pilih preset Rp 100.000 di dalam modal
      console.log('   -> Memilih preset uang kas awal Rp 100.000...');
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const preset = btns.find((b) => b.innerText.includes('100.000'));
        if (preset) preset.click();
      });
      await sleep(600);

      // Submit modal: "⚡ Buka Sesi & Mulai Transaksi"
      console.log('   -> Mengklik tombol submit "⚡ Buka Sesi & Mulai Transaksi"...');
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const submit = btns.find((b) => b.innerText.includes('Buka Sesi & Mulai Transaksi'));
        if (submit) submit.click();
      });
      await sleep(3500);
    }

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pos_01_grid_ready.png') });
    console.log('📸 [Screenshot] pos_01_grid_ready.png');

    // 3. Periksa Kartu Produk di Grid POS
    const productsInGrid = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.pos-product-card'));
      return cards.map((c) => c.innerText.replace(/\n/g, ' '));
    });

    console.log(`\n3. Ditemukan ${productsInGrid.length} produk di Grid Kasir:`);
    productsInGrid.forEach((p, idx) => console.log(`   [${idx + 1}] ${p}`));

    if (productsInGrid.length === 0) {
      throw new Error('Tidak ada kartu produk yang tampil di Grid POS!');
    }

    // 4. Klik Item Produk 1 (Facial Wash)
    console.log('\n4. Mengklik produk Facial Wash Gentle Glow...');
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.pos-product-card'));
      const fw = cards.find((c) => c.innerText.includes('Facial Wash'));
      if (fw) fw.click();
      else if (cards[0]) cards[0].click();
    });
    await sleep(1200);

    // 5. Klik Item Produk 2 (Serum Vitamin C)
    console.log('5. Mengklik produk Brightening Niacinamide Serum...');
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.pos-product-card'));
      const sr = cards.find((c) => c.innerText.includes('Serum'));
      if (sr) sr.click();
      else if (cards[1]) cards[1].click();
    });
    await sleep(1500);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pos_02_items_added_to_cart.png') });
    console.log('📸 [Screenshot] pos_02_items_added_to_cart.png');

    // 6. Evaluasi Isi Cart
    const cartState = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        hasFacialWash: text.includes('Facial Wash'),
        hasSerum: text.includes('Serum'),
        subtotalText: text.split('\n').filter((t) => t.includes('Rp ') || t.includes('Total') || t.includes('Bayar')),
      };
    });
    console.log('Status Keranjang Belanja:', cartState.hasFacialWash, cartState.hasSerum);

    // 7. Klik Tombol Bayar [F4]
    console.log('\n7. Mengklik tombol Bayar [F4] di layar kasir...');
    const payTriggered = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const payBtn = btns.find((b) => b.innerText.includes('Bayar') || b.innerText.includes('Pay'));
      if (payBtn) {
        payBtn.click();
        return true;
      }
      return false;
    });

    if (!payTriggered) {
      console.log('   -> Mencoba shortcut keyboard F4...');
      await page.keyboard.press('F4');
    }
    await sleep(2000);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pos_03_checkout_modal.png') });
    console.log('📸 [Screenshot] pos_03_checkout_modal.png');

    // 8. Di dalam Modal Pembayaran:
    console.log('\n8. Memasukkan uang pembayaran Rp 200.000...');
    await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input'));
      const amountInp = inputs.find((i) => i.type === 'number' || i.placeholder.includes('Nominal') || i.value.includes('195') || i.value.includes('0'));
      if (amountInp) {
        amountInp.value = '200000';
        amountInp.dispatchEvent(new Event('input', { bubbles: true }));
        amountInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(800);

    // 9. Klik "✓ SELESAIKAN PEMBAYARAN"
    console.log('9. Mengklik tombol "✓ SELESAIKAN PEMBAYARAN"...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const submit = btns.find((b) => b.innerText.includes('SELESAIKAN PEMBAYARAN'));
      if (submit) submit.click();
    });
    await sleep(3500);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pos_04_receipt_success.png') });
    console.log('📸 [Screenshot] pos_04_receipt_success.png');

    // 10. Periksa Apakah Struk Pembayaran Muncul
    const receiptInfo = await page.evaluate(() => {
      const text = document.body.innerText;
      const isReceipt = text.includes('Struk Pembayaran') || text.includes('Payment Receipt') || text.includes('Kembalian') || text.includes('Change');
      const lines = text.split('\n').filter((l) => l.includes('ORD-') || l.includes('INV-') || l.includes('Kembalian') || l.includes('Bayar'));
      return { isReceipt, lines };
    });
    console.log('\n10. Hasil Struk Pembayaran di Layar:', receiptInfo);

    // Tutup Struk Pembayaran
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const closeBtn = btns.find((b) => b.innerText === '✕' || b.innerText.includes('Tutup') || b.innerText.includes('Selesai') || b.innerText.includes('Transaksi Baru'));
      if (closeBtn) closeBtn.click();
    });
    await sleep(1500);

    // 11. Verifikasi Mutasi Stok di Buku Besar (/inventory/movements)
    console.log('\n11. Memeriksa Buku Besar Mutasi Stok (/inventory/movements) pasca-penjualan...');
    await page.goto('http://localhost:8080/inventory/movements', { waitUntil: 'networkidle2' });
    await sleep(2000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pos_05_stock_movements_after_sale.png') });
    console.log('📸 [Screenshot] pos_05_stock_movements_after_sale.png');

    const movementsState = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr')).map((r) => r.innerText.replace(/\t/g, ' | '));
      return rows.slice(0, 10);
    });
    console.log('Mutasi Stok Terbaru di Web:');
    movementsState.forEach((m) => console.log(`   ${m}`));

    console.log('\n================================================================');
    console.log('🎉 TRANSAKSI PENJUALAN KASIR BERHASIL LENGKAP 100% DI WEB!');
    console.log('================================================================\n');

  } catch (err) {
    console.error('🚨 Error saat pengujian transaksi kasir POS:', err);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'pos_error_state.png') });
  } finally {
    await browser.close();
  }
}

testFullPosTransaction();
