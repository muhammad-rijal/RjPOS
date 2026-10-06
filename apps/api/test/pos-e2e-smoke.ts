import { config as configDotenv } from 'dotenv';
import { resolve } from 'node:path';
configDotenv({ path: resolve(__dirname, '../../../.env') });
configDotenv();

type LoginResponse = {
  accessToken: string;
  user: { id: string; email: string };
};

type Outlet = { id: string; code: string; name: string };
type Warehouse = { id: string; code: string; name: string };
type Register = { id: string; code: string; name: string };
type Category = { id: string; code: string; name: string };
type Uom = { id: string; code: string; name: string };
type Product = { id: string; code: string; name: string };
type PaymentMethod = { id: string; code: string; name: string; type: string };

async function request<T>(baseUrl: string, path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = (await response.json()) as any;
  if (!response.ok) {
    const error: any = new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body as T;
}

async function main(): Promise<void> {
  const baseUrl = process.env.AUTH_BASE_URL ?? process.env.API_BASE_URL ?? 'http://localhost:3001';
  const email = process.env.TEST_ADMIN_EMAIL ?? process.env.SEED_ADMIN_EMAIL ?? 'admin@rjpos.local';
  const password = process.env.TEST_ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD ?? 'Test.12345678';

  console.log('================================================================================');
  console.log('=== PHASE M3 COMPREHENSIVE POS CORE END-TO-END VERIFICATION (M3-013) ===');
  console.log('================================================================================\n');

  console.log('1. Authenticating as Administrator...');
  const login = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const adminHeaders = {
    'content-type': 'application/json',
    authorization: `Bearer ${login.accessToken}`,
  };

  const suffix = Date.now().toString().slice(-4);

  console.log('2. Setting up Branded Store Outlet, Warehouse & Dual Registers (BR-013)...');
  const outlet = await request<Outlet>(baseUrl, '/company/outlets', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `OUT_E2E_${suffix}`,
      name: `RjPOS Flagship Store ${suffix}`,
      timezone: 'Asia/Jakarta',
      logoUrl: 'https://rjpos.local/assets/logos/flagship_store.png',
      address: 'Jl. Thamrin Boulevard No. 1, Jakarta Pusat',
      phone: '021-99887766',
      email: 'flagship@rjpos.local',
      website: 'https://rjpos.co.id',
      socialMedia: '@rjpos.official',
      receiptHeaderNotes: 'Cabang Utama Flagship Jakarta',
      receiptFooter: 'Terima kasih atas kunjungan Anda!',
    }),
  });

  const warehouse = await request<Warehouse>(baseUrl, '/company/warehouses', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `WH_E2E_${suffix}`,
      name: `Flagship Warehouse ${suffix}`,
    }),
  });

  const registerA = await request<Register>(baseUrl, '/company/registers', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `REG_E2E_A_${suffix}`,
      name: `Register POS A (${suffix})`,
    }),
  });

  const registerB = await request<Register>(baseUrl, '/company/registers', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `REG_E2E_B_${suffix}`,
      name: `Register POS B (${suffix})`,
    }),
  });

  const categories = await request<Category[]>(baseUrl, '/catalog/categories', { headers: adminHeaders });
  const uoms = await request<Uom[]>(baseUrl, '/catalog/uoms', { headers: adminHeaders });
  const paymentMethods = await request<PaymentMethod[]>(baseUrl, '/contacts/payment-methods', { headers: adminHeaders });

  const category = categories[0]!;
  const uom = uoms[0]!;
  const cashPm = paymentMethods.find((p) => p.type === 'CASH') ?? paymentMethods[0]!;
  const cardPm = paymentMethods.find((p) => p.type === 'CARD') ?? paymentMethods[1] ?? cashPm;

  console.log('3. Provisioning Storable Products and Stock Ledger...');
  const prod1 = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `PROD_E2E1_${suffix}`,
      name: `Signature Espresso Blend ${suffix}`,
      sku: `SKU_E2E1_${suffix}`,
      barcode: `899${suffix}0001`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 15000,
      baseSellingPrice: 35000,
      blockNegativeStock: true,
    }),
  });

  const prod2 = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `PROD_E2E2_${suffix}`,
      name: `Artisan Sourdough Toast ${suffix}`,
      sku: `SKU_E2E2_${suffix}`,
      barcode: `899${suffix}0002`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 18000,
      baseSellingPrice: 42000,
      blockNegativeStock: true,
    }),
  });

  // Stock Movements IN (80 units & 40 units)
  await request<any>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: prod1.id,
      movementType: 'IN',
      quantity: 80,
      unitCost: 15000,
      notes: 'Initial stock setup for E2E',
    }),
  });

  await request<any>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: prod2.id,
      movementType: 'IN',
      quantity: 40,
      unitCost: 18000,
      notes: 'Initial stock setup for E2E',
    }),
  });

  console.log('4. Creating 2 Cashier Accounts for Multi-Cashier Operations...');
  const roles = await request<any[]>(baseUrl, '/access/roles', { headers: adminHeaders });
  const cashierRole = roles.find((r) => r.code === 'CASHIER') || roles.find((r) => r.code === 'STAFF')!;

  const cashierAEmail = `cashier_a_${suffix}@rjpos.local`;
  const cashierBEmail = `cashier_b_${suffix}@rjpos.local`;

  await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashierAEmail,
      displayName: `Cashier Alice (${suffix})`,
      password,
      roleIds: [cashierRole.id],
      outletIds: [outlet.id],
    }),
  });

  await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashierBEmail,
      displayName: `Cashier Bob (${suffix})`,
      password,
      roleIds: [cashierRole.id],
      outletIds: [outlet.id],
    }),
  });

  const loginA = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: cashierAEmail, password }),
  });
  const headersA = {
    'content-type': 'application/json',
    authorization: `Bearer ${loginA.accessToken}`,
    'x-outlet-id': outlet.id,
  };

  const loginB = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: cashierBEmail, password }),
  });
  const headersB = {
    'content-type': 'application/json',
    authorization: `Bearer ${loginB.accessToken}`,
    'x-outlet-id': outlet.id,
  };

  console.log('5. Opening 2 Concurrent POS Shift Sessions in Same Warehouse (M3-001, M3-002)...');
  const sessionA = await request<any>(baseUrl, '/pos/sessions', {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({
      outletId: outlet.id,
      warehouseId: warehouse.id,
      registerId: registerA.id,
      openingCashFloat: 500000,
    }),
  });

  const sessionB = await request<any>(baseUrl, '/pos/sessions', {
    method: 'POST',
    headers: headersB,
    body: JSON.stringify({
      outletId: outlet.id,
      warehouseId: warehouse.id,
      registerId: registerB.id,
      openingCashFloat: 300000,
    }),
  });

  console.log(`-> Session Alice: ${sessionA.sessionNumber}, Session Bob: ${sessionB.sessionNumber}`);

  console.log('6. Checking Live Customer Display State (M3-012)...');
  const displayIdle = await request<any>(baseUrl, `/pos/customer-display/${registerA.id}`, { headers: headersA });
  if (displayIdle.status !== 'WAITING_FOR_ITEMS') {
    throw new Error(`Customer display status unexpected: ${JSON.stringify(displayIdle)}`);
  }
  console.log(`-> Customer Display Active: ${displayIdle.message} (Cashier: ${displayIdle.cashierName})`);

  console.log('7. Testing Multi-Cashier Concurrent Stock Reservation (BR-008)...');
  // Alice adds 10 units of Prod 1
  const cartA = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${sessionA.id}`, { headers: headersA });
  await request<any>(baseUrl, `/pos/carts/${cartA.id}/items`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({ productId: prod1.id, quantity: 10 }),
  });

  // Bob adds 20 units of Prod 1 concurrently
  const cartB = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${sessionB.id}`, { headers: headersB });
  await request<any>(baseUrl, `/pos/carts/${cartB.id}/items`, {
    method: 'POST',
    headers: headersB,
    body: JSON.stringify({ productId: prod1.id, quantity: 20 }),
  });

  // Verify stock balance: 80 total - 30 reserved = 50 available
  const balMid = await request<any[]>(baseUrl, `/inventory/balances?warehouseId=${warehouse.id}`, { headers: adminHeaders });
  const balProd1 = balMid.find((b) => b.productId === prod1.id);
  if (!balProd1 || balProd1.qtyReserved !== 30 || balProd1.qtyAvailable !== 50) {
    throw new Error(`Concurrent reservation balance failed: ${JSON.stringify(balProd1)}`);
  }
  console.log(`-> Real-Time Multi-Cashier Reservation Verified: On-Hand=80, Reserved=30 (Alice:10 + Bob:20), Available=50`);

  console.log('8. Testing Hold and Restore Cart on Register A (M3-003)...');
  await request<any>(baseUrl, `/pos/carts/${cartA.id}/hold`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({ notes: 'Alice customer waiting for friend' }),
  });

  // Alice serves another quick transaction
  const cartA2 = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${sessionA.id}`, { headers: headersA });
  await request<any>(baseUrl, `/pos/carts/${cartA2.id}/items`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({ productId: prod2.id, quantity: 1 }),
  });
  await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({
      cartId: cartA2.id,
      payments: [{ paymentMethodId: cashPm.id, amount: 50000 }],
    }),
  });

  // Alice restores original held cart
  const restoredA = await request<any>(baseUrl, `/pos/carts/${cartA.id}/restore`, {
    method: 'POST',
    headers: headersA,
  });
  if (restoredA.status !== 'ACTIVE' || restoredA.lines.length !== 1) {
    throw new Error(`Restore cart failed: ${JSON.stringify(restoredA)}`);
  }
  console.log(`-> Cart A restored to ACTIVE with ${restoredA.lines.length} items`);

  console.log('9. Completing Checkout for Alice Cart A with Multi-Payment (Card + Cash) (M3-006)...');
  const checkoutA = await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({
      cartId: cartA.id,
      roundingPrecision: 100,
      payments: [
        { paymentMethodId: cardPm.id, amount: 200000, referenceNumber: 'EDC_FLG_001' },
        { paymentMethodId: cashPm.id, amount: 200000 },
      ],
    }),
  });
  console.log(`-> Alice Checkout Completed! Order: ${checkoutA.orderNumber}, Total: Rp ${checkoutA.totalAmount}, Change: Rp ${checkoutA.changeAmount}`);

  console.log('10. Generating Standard English Receipt & Testing Reprint Counter (BR-011, BR-013, M3-018)...');
  const receiptA = await request<any>(baseUrl, `/pos/orders/${checkoutA.salesOrderId}/receipt`, { headers: headersA });
  if (!receiptA.rawText.includes('TAX INVOICE') || !receiptA.rawText.includes('Powered by RjPOS')) {
    throw new Error('Receipt standard verification failed');
  }

  const reprintA1 = await request<any>(baseUrl, '/pos/orders/reprint', {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({ salesOrderId: checkoutA.salesOrderId }),
  });
  if (reprintA1.metadata.copyLabel !== 'COPY 1') {
    throw new Error(`Expected COPY 1, got ${reprintA1.metadata.copyLabel}`);
  }
  console.log(`-> English Receipt Verified and Reprint Counter validated (${reprintA1.metadata.copyLabel})`);

  console.log('11. Completing Checkout for Bob Cart B...');
  const checkoutB = await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: headersB,
    body: JSON.stringify({
      cartId: cartB.id,
      payments: [{ paymentMethodId: cashPm.id, amount: 800000 }],
    }),
  });
  console.log(`-> Bob Checkout Completed! Order: ${checkoutB.orderNumber}`);

  console.log('12. Testing Supervisor Void Transaction on Bob Order (M3-010)...');
  const voidB = await request<any>(baseUrl, '/pos/orders/void', {
    method: 'POST',
    headers: headersB,
    body: JSON.stringify({
      salesOrderId: checkoutB.salesOrderId,
      reason: 'Wrong payment method selected by cashier',
      supervisorPin: '123456',
    }),
  });
  if (voidB.status !== 'VOIDED') {
    throw new Error(`Void failed: ${JSON.stringify(voidB)}`);
  }
  console.log(`-> Bob Order Voided with Supervisor Authorization!`);

  console.log('13. Multi-Cashier Session Closing Guard (BR-009)...');
  console.log('    a. Alice closes shift independently (2 active cashiers -> no PIN required)...');
  const summaryA = await request<any>(baseUrl, `/pos/sessions/${sessionA.id}/summary`, { headers: headersA });
  const expectedCashAlice = summaryA.cashReconciliation?.expectedCashInDrawer ?? 703500;

  const closeAlice = await request<any>(baseUrl, `/pos/sessions/${sessionA.id}/close`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({
      closingCashActual: expectedCashAlice,
      closingNotes: 'Alice shift completed normally',
    }),
  });
  if (closeAlice.session.status !== 'CLOSED') {
    throw new Error(`Expected Alice session to be CLOSED`);
  }
  console.log(`    -> Alice session closed successfully without supervisor PIN.`);

  console.log('    b. Bob (LAST active cashier in warehouse) attempts closing WITHOUT PIN (Must fail 403)...');
  let bobGuardBlocked = false;
  try {
    await request<any>(baseUrl, `/pos/sessions/${sessionB.id}/close`, {
      method: 'POST',
      headers: headersB,
      body: JSON.stringify({ closingCashActual: 300000 }),
    });
  } catch (err: any) {
    if (err.status === 403) {
      bobGuardBlocked = true;
      console.log(`    -> Correctly BLOCKED with 403: ${err.body?.message || err.message}`);
    }
  }
  if (!bobGuardBlocked) {
    throw new Error('Expected Bob closing to be blocked by Guard BR-009');
  }

  console.log('    c. Bob closes shift WITH Supervisor PIN (123456)...');
  const closeBob = await request<any>(baseUrl, `/pos/sessions/${sessionB.id}/close`, {
    method: 'POST',
    headers: headersB,
    body: JSON.stringify({
      closingCashActual: 300000,
      supervisorPin: '123456',
      closingNotes: 'Bob shift closed with supervisor approval',
    }),
  });
  if (closeBob.session.status !== 'CLOSED') {
    throw new Error(`Expected Bob session to be CLOSED`);
  }
  console.log(`    -> Bob session closed successfully with Z-Report generated!`);

  console.log('\n================================================================================');
  console.log('🎉 ALL PHASE M3 POS CORE END-TO-END VERIFICATION TESTS PASSED 100% CLEANLY!');
  console.log('================================================================================\n');
}

main().catch((err) => {
  console.error('E2E Smoke test failed:', err);
  process.exit(1);
});
