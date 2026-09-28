/**
 * M1-011 Pricing Engine Smoke Test
 * Tests: Base price resolution (Global vs Warehouse override),
 *        SalesChannel markup (Percentage & Fixed amount),
 *        Exclusive & Inclusive Tax calculations,
 *        Rounding modes (NEAREST, UP, DOWN).
 *
 * Usage:
 *   TEST_ADMIN_PASSWORD=<pwd> npx tsx apps/api/test/pricing-smoke.ts
 */

type LoginResponse = { accessToken: string; user: { email: string } };

async function req<T>(
  base: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${base}${path}`, init);
  const text = await res.text();
  const body = text ? (JSON.parse(text) as T) : ({} as T);
  if (!res.ok) {
    throw new Error(`[${init.method ?? 'GET'} ${path}] ${res.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

function auth(token: string): RequestInit {
  return { headers: { authorization: `Bearer ${token}` } };
}

function post(token: string, body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function put(token: string, body: unknown): RequestInit {
  return {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function del(token: string): RequestInit {
  return { method: 'DELETE', headers: { authorization: `Bearer ${token}` } };
}

async function main(): Promise<void> {
  const base = process.env.API_BASE_URL ?? 'http://localhost:3001';
  const email = process.env.TEST_ADMIN_EMAIL ?? 'admin@rjpos.local';
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!password) throw new Error('TEST_ADMIN_PASSWORD env is required');

  console.log(`\n🔑  Logging in as ${email}...`);
  const { accessToken } = await req<LoginResponse>(base, '/auth/login', post(email as any, { email, password }));
  console.log('✅  Login OK');

  const s = Date.now().toString().slice(-4);

  // 1. Setup prerequisite master data
  console.log('\n📦  Preparing test product & warehouse...');
  const uoms = await req<{ id: string }[]>(base, '/catalog/uoms', auth(accessToken));
  const categories = await req<{ id: string }[]>(base, '/catalog/categories', auth(accessToken));
  const brands = await req<{ id: string }[]>(base, '/catalog/brands', auth(accessToken));
  const warehouses = await req<{ id: string; code: string }[]>(base, '/company/warehouses', auth(accessToken));

  const mainWh = warehouses.find((w) => w.code === 'MAIN_WH') ?? warehouses[0];
  if (!mainWh) throw new Error('Main warehouse not found');

  // Create product with baseSellingPrice = 10000
  const product = await req<{ id: string; baseSellingPrice: number }>(base, '/catalog/products', post(accessToken, {
    code: `PROD_${s}`,
    sku: `SKU_PRICING_${s}`,
    barcode: `899${s}0001`,
    name: `Pricing Test Product ${s}`,
    categoryId: categories[0].id,
    brandId: brands[0].id,
    baseUomId: uoms[0].id,
    basePurchasePrice: 5000,
    baseSellingPrice: 10000,
  }));
  console.log('  ✅ Created Product (Base Selling Price: 10,000):', product.id);

  // Set warehouse-specific override = 12000
  await req(base, `/catalog/products/${product.id}/warehouses/${mainWh.id}`, put(accessToken, {
    sellingPrice: 12000,
  }));
  console.log('  ✅ Configured Warehouse Override Price: 12,000 for Warehouse', mainWh.code);

  // Create Tax PPN 11% Exclusive & 11% Inclusive
  const taxExcl = await req<{ id: string }>(base, '/contacts/taxes', post(accessToken, {
    code: `TAX_EXCL_${s}`, name: 'PPN 11% Excl', rate: 11, type: 'EXCLUSIVE', isDefault: false,
  }));
  const taxIncl = await req<{ id: string }>(base, '/contacts/taxes', post(accessToken, {
    code: `TAX_INCL_${s}`, name: 'PPN 11% Incl', rate: 11, type: 'INCLUSIVE', isDefault: false,
  }));
  console.log('  ✅ Created Exclusive & Inclusive Tax records');

  // Create SalesChannel with 10% markup + 1000 fixed amount markup
  const channel = await req<{ id: string }>(base, '/contacts/sales-channels', post(accessToken, {
    code: `CH_ONLINE_${s}`, name: 'GrabFood Online', channelType: 'MARKETPLACE', markupPercent: 10, markupAmount: 1000,
  }));
  console.log('  ✅ Created SalesChannel with +10% and +1,000 markup');

  // ── 2. Test Base Price & Warehouse Override Resolution ────────────────────
  console.log('\n💰  Testing Pricing Engine - Base Price & Override...');
  
  // Test without warehouseId -> basePrice = 10000
  const calc1 = await req<{ basePrice: number; warehouseOverrideApplied: boolean; unitPriceWithMarkup: number }>(
    base, '/catalog/pricing/calculate-line',
    post(accessToken, { productId: product.id, quantity: 1 }),
  );
  if (calc1.basePrice !== 10000 || calc1.warehouseOverrideApplied) {
    throw new Error(`Expected basePrice 10000 without override, got ${calc1.basePrice}`);
  }
  console.log('  ✅ Base Price (Global) resolved OK: 10,000');

  // Test WITH warehouseId -> basePrice = 12000
  const calc2 = await req<{ basePrice: number; warehouseOverrideApplied: boolean; unitPriceWithMarkup: number }>(
    base, '/catalog/pricing/calculate-line',
    post(accessToken, { productId: product.id, warehouseId: mainWh.id, quantity: 1 }),
  );
  if (calc2.basePrice !== 12000 || !calc2.warehouseOverrideApplied) {
    throw new Error(`Expected basePrice 12000 with warehouse override, got ${calc2.basePrice}`);
  }
  console.log('  ✅ Base Price (Warehouse Override) resolved OK: 12,000');

  // ── 3. Test Sales Channel Markup ──────────────────────────────────────────
  console.log('\n📈  Testing Pricing Engine - Sales Channel Markup...');
  // Price = 12000 * 1.10 + 1000 = 14200
  const calc3 = await req<{ unitPriceWithMarkup: number }>(
    base, '/catalog/pricing/calculate-line',
    post(accessToken, { productId: product.id, warehouseId: mainWh.id, salesChannelId: channel.id, quantity: 1 }),
  );
  if (calc3.unitPriceWithMarkup !== 14200) {
    throw new Error(`Expected unitPriceWithMarkup 14200, got ${calc3.unitPriceWithMarkup}`);
  }
  console.log('  ✅ Sales Channel Markup (+10% + 1,000) resolved OK: 14,200');

  // ── 4. Test Tax Calculation (Exclusive vs Inclusive) ──────────────────────
  console.log('\n🧾  Testing Pricing Engine - Tax Calculations...');
  
  // Exclusive Tax 11% for 2 items @ 14200
  // subtotal = 28400, taxAmount = 3124, grandTotal = 31524
  const calcExcl = await req<{ subtotal: number; taxAmount: number; grandTotal: number; taxType: string }>(
    base, '/catalog/pricing/calculate-line',
    post(accessToken, {
      productId: product.id,
      warehouseId: mainWh.id,
      salesChannelId: channel.id,
      taxId: taxExcl.id,
      quantity: 2,
    }),
  );
  if (calcExcl.subtotal !== 28400 || calcExcl.taxAmount !== 3124 || calcExcl.grandTotal !== 31524) {
    throw new Error(`Exclusive Tax calculation incorrect: subtotal=${calcExcl.subtotal}, tax=${calcExcl.taxAmount}, total=${calcExcl.grandTotal}`);
  }
  console.log('  ✅ Exclusive Tax 11% (Qty: 2): Subtotal=28,400, Tax=3,124, Total=31,524 OK');

  // Inclusive Tax 11% for 2 items @ 14200
  // grandTotal = 28400, taxAmount = 28400 - (28400 / 1.11) = 2814.4144, subtotal = 25585.5856
  const calcIncl = await req<{ subtotal: number; taxAmount: number; grandTotal: number; taxType: string }>(
    base, '/catalog/pricing/calculate-line',
    post(accessToken, {
      productId: product.id,
      warehouseId: mainWh.id,
      salesChannelId: channel.id,
      taxId: taxIncl.id,
      quantity: 2,
    }),
  );
  if (calcIncl.grandTotal !== 28400 || Math.abs(calcIncl.taxAmount - 2814.4144) > 0.01) {
    throw new Error(`Inclusive Tax calculation incorrect: grandTotal=${calcIncl.grandTotal}, tax=${calcIncl.taxAmount}`);
  }
  console.log(`  ✅ Inclusive Tax 11% (Qty: 2): Total=28,400, Net=${calcIncl.subtotal}, Tax=${calcIncl.taxAmount} OK`);

  // ── 5. Test Rounding Modes ────────────────────────────────────────────────
  console.log('\n🔄  Testing Invoice/Payment Rounding Modes...');
  
  // Nearest 100 Rp for 15340 -> 15300
  const roundNearest = await req<{ roundedAmount: number; roundingDifference: number }>(
    base, '/catalog/pricing/rounding',
    post(accessToken, { amount: 15340, precision: 100, mode: 'NEAREST' }),
  );
  if (roundNearest.roundedAmount !== 15300 || roundNearest.roundingDifference !== -40) {
    throw new Error(`NEAREST rounding failed: ${JSON.stringify(roundNearest)}`);
  }
  console.log('  ✅ Rounding NEAREST (15,340 -> 100s): 15,300 (diff: -40) OK');

  // UP 100 Rp for 15340 -> 15400
  const roundUp = await req<{ roundedAmount: number; roundingDifference: number }>(
    base, '/catalog/pricing/rounding',
    post(accessToken, { amount: 15340, precision: 100, mode: 'UP' }),
  );
  if (roundUp.roundedAmount !== 15400 || roundUp.roundingDifference !== 60) {
    throw new Error(`UP rounding failed: ${JSON.stringify(roundUp)}`);
  }
  console.log('  ✅ Rounding UP (15,340 -> 100s): 15,400 (diff: +60) OK');

  // DOWN 100 Rp for 15380 -> 15300
  const roundDown = await req<{ roundedAmount: number; roundingDifference: number }>(
    base, '/catalog/pricing/rounding',
    post(accessToken, { amount: 15380, precision: 100, mode: 'DOWN' }),
  );
  if (roundDown.roundedAmount !== 15300 || roundDown.roundingDifference !== -80) {
    throw new Error(`DOWN rounding failed: ${JSON.stringify(roundDown)}`);
  }
  console.log('  ✅ Rounding DOWN (15,380 -> 100s): 15,300 (diff: -80) OK');

  // ── 6. Cleanup ────────────────────────────────────────────────────────────
  console.log('\n🧹  Cleaning up pricing test records...');
  await req(base, `/contacts/sales-channels/${channel.id}`, del(accessToken));
  await req(base, `/contacts/taxes/${taxExcl.id}`, del(accessToken));
  await req(base, `/contacts/taxes/${taxIncl.id}`, del(accessToken));
  await req(base, `/catalog/products/${product.id}`, del(accessToken));
  console.log('  ✅ Test data cleaned up successfully');

  console.log('\n🎉  M1-011 Pricing Engine smoke test PASSED!\n');
}

main().catch((err: unknown) => {
  console.error('\n❌  Smoke test FAILED:', err);
  process.exit(1);
});
