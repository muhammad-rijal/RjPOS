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

  console.log('=== Phase M3 Group 4: POS Atomic Checkout, Multi-Payment, Void, Return & English Receipts Smoke Test ===');

  console.log('1. Logging in as admin...');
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

  console.log('2. Creating branded test outlet and warehouse (BR-013 Branding & Profile)...');
  const outlet = await request<Outlet>(baseUrl, '/company/outlets', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `OUT_SALES_${suffix}`,
      name: `RjPOS Grand Outlet ${suffix}`,
      timezone: 'Asia/Jakarta',
      logoUrl: 'https://rjpos.local/logos/grand_outlet.png',
      address: 'Jl. Sudirman No. 88, Jakarta Pusat',
      phone: '021-5551234',
      email: 'grandstore@rjpos.local',
      website: 'https://grandoutlet.co.id',
      socialMedia: '@grandoutlet.id',
      receiptHeaderNotes: 'Official Store RjPOS Indonesia',
      receiptFooter: 'Barang yang sudah dibeli dapat ditukar max 3 hari kerja.',
    }),
  });

  const warehouse = await request<Warehouse>(baseUrl, '/company/warehouses', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `WH_SALES_${suffix}`,
      name: `Sales Warehouse ${suffix}`,
    }),
  });

  const register = await request<Register>(baseUrl, '/company/registers', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `REG_SALES_${suffix}`,
      name: `Register Sales 1 (${suffix})`,
    }),
  });

  const categories = await request<Category[]>(baseUrl, '/catalog/categories', { headers: adminHeaders });
  const uoms = await request<Uom[]>(baseUrl, '/catalog/uoms', { headers: adminHeaders });
  const paymentMethods = await request<PaymentMethod[]>(baseUrl, '/contacts/payment-methods', { headers: adminHeaders });

  const category = categories[0]!;
  const uom = uoms[0]!;

  const cashPm = paymentMethods.find((p) => p.type === 'CASH') ?? paymentMethods[0]!;
  const cardPm = paymentMethods.find((p) => p.type === 'CARD') ?? paymentMethods[1] ?? cashPm;

  console.log('3. Creating test products with stock balance...');
  const prodA = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `PROD_SLSA_${suffix}`,
      name: `Kopi Susu Gula Aren ${suffix}`,
      sku: `SKU_SLSA_${suffix}`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 8000,
      baseSellingPrice: 20000,
    }),
  });

  const prodB = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `PROD_SLSB_${suffix}`,
      name: `Croissant Butter Premium ${suffix}`,
      sku: `SKU_SLSB_${suffix}`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 25000,
      baseSellingPrice: 50000,
    }),
  });

  // Stock movements IN
  await request<any>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: prodA.id,
      movementType: 'IN',
      quantity: 100,
      unitCost: 8000,
    }),
  });

  await request<any>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: prodB.id,
      movementType: 'IN',
      quantity: 50,
      unitCost: 25000,
    }),
  });

  console.log('4. Creating dedicated cashier and opening session...');
  const cashierEmail = `cashier_sales_${suffix}@rjpos.local`;
  const roles = await request<any[]>(baseUrl, '/access/roles', { headers: adminHeaders });
  const adminRole = roles.find((r) => r.code === 'ADMIN')!;

  await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashierEmail,
      displayName: `Sales Cashier (${suffix})`,
      password,
      roleIds: [adminRole.id],
      outletIds: [outlet.id],
    }),
  });

  const cashierLogin = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: cashierEmail, password }),
  });
  const cashierHeaders = {
    'content-type': 'application/json',
    authorization: `Bearer ${cashierLogin.accessToken}`,
    'x-active-outlet-id': outlet.id,
  };

  const session = await request<any>(baseUrl, '/pos/sessions', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      warehouseId: warehouse.id,
      registerId: register.id,
      openingCashFloat: 500000,
    }),
  });
  console.log(`-> Session opened: ${session.sessionNumber}`);

  console.log('5. Adding items to cart for checkout...');
  const cart = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${session.id}`, {
    headers: cashierHeaders,
  });

  // Add Prod A x2 (2 x 20,000 = 40,000)
  await request<any>(baseUrl, `/pos/carts/${cart.id}/items`, {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({ productId: prodA.id, quantity: 2 }),
  });

  // Add Prod B x1 (1 x 50,000 = 50,000)
  await request<any>(baseUrl, `/pos/carts/${cart.id}/items`, {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({ productId: prodB.id, quantity: 1 }),
  });

  console.log('6. Scenario 1: Performing Atomic Checkout with Multi-Payment (Card + Cash)...');
  const checkoutResult = await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      cartId: cart.id,
      roundingPrecision: 100,
      roundingMode: 'NEAREST',
      payments: [
        {
          paymentMethodId: cardPm.id,
          amount: 50000,
          referenceNumber: 'AUTH_EDC_99182',
        },
        {
          paymentMethodId: cashPm.id,
          amount: 60000, // Extra cash tendered
        },
      ],
      notes: 'Table 7 dine in',
    }),
  });

  if (checkoutResult.status !== 'COMPLETED' || checkoutResult.paymentStatus !== 'PAID') {
    throw new Error(`Checkout verification failed: ${JSON.stringify(checkoutResult)}`);
  }
  console.log(`-> Checkout successful! Order Number: ${checkoutResult.orderNumber}, Invoice: ${checkoutResult.invoiceNumber}`);
  console.log(`-> Total Amount: Rp ${checkoutResult.totalAmount}, Paid: Rp ${checkoutResult.paidAmount}, Change: Rp ${checkoutResult.changeAmount}`);

  console.log('7. Verifying inventory stock deduction after atomic checkout...');
  const balancesAfter = await request<any[]>(baseUrl, `/inventory/balances?warehouseId=${warehouse.id}`, {
    headers: adminHeaders,
  });
  const balA = balancesAfter.find((b) => b.productId === prodA.id);
  const balB = balancesAfter.find((b) => b.productId === prodB.id);

  if (balA?.qtyOnHand !== 98 || balA?.qtyReserved !== 0 || balB?.qtyOnHand !== 49 || balB?.qtyReserved !== 0) {
    throw new Error(`Inventory deduction failed: ProdA=${JSON.stringify(balA)}, ProdB=${JSON.stringify(balB)}`);
  }
  console.log(`-> Inventory correctly deducted: Prod A On-Hand=${balA?.qtyOnHand}, Prod B On-Hand=${balB?.qtyOnHand}`);

  console.log('8. Scenario 2: Generating English Receipt with Custom Branding (BR-011, BR-013, M3-018)...');
  const receipt = await request<any>(baseUrl, `/pos/orders/${checkoutResult.salesOrderId}/receipt`, {
    headers: cashierHeaders,
  });

  if (!receipt.header.logoUrl || !receipt.footer.branding.includes('RjPOS')) {
    throw new Error(`Receipt branding missing: ${JSON.stringify(receipt.header)}`);
  }
  if (!receipt.rawText.includes('TAX INVOICE') || !receipt.rawText.includes('CHANGE') || !receipt.rawText.includes('Powered by RjPOS')) {
    throw new Error(`Standard English receipt keywords missing in rawText:\n${receipt.rawText}`);
  }
  console.log('-> English Receipt generated OK with custom header, logo, and "Powered by RjPOS" branding!');
  console.log('--- Sample Receipt Printout Output ---');
  console.log(receipt.rawText);

  console.log('9. Scenario 3: Testing Receipt Reprint with Counter & Audit (M3-011, M3-018)...');
  const reprint1 = await request<any>(baseUrl, '/pos/orders/reprint', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({ salesOrderId: checkoutResult.salesOrderId, reason: 'Customer requested copy' }),
  });
  if (reprint1.metadata.copyLabel !== 'COPY 1') {
    throw new Error(`Expected reprint copy label COPY 1, got ${reprint1.metadata.copyLabel}`);
  }
  console.log(`-> Reprint 1 verified: ${reprint1.metadata.copyLabel} (Watermark: ${reprint1.metadata.watermark})`);

  const reprint2 = await request<any>(baseUrl, '/pos/orders/reprint', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({ salesOrderId: checkoutResult.salesOrderId, reason: 'Accountant duplicate' }),
  });
  if (reprint2.metadata.copyLabel !== 'COPY 2') {
    throw new Error(`Expected reprint copy label COPY 2, got ${reprint2.metadata.copyLabel}`);
  }
  console.log(`-> Reprint 2 verified: ${reprint2.metadata.copyLabel}`);

  console.log('10. Scenario 4: Testing Supervisor-Authorized Void Sale with Stock Reversal (M3-010)...');
  const voidResult = await request<any>(baseUrl, '/pos/orders/void', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      salesOrderId: checkoutResult.salesOrderId,
      reason: 'Wrong customer billing / cancel transaction',
      supervisorPin: '123456',
    }),
  });
  if (voidResult.status !== 'VOIDED') {
    throw new Error(`Void failed: ${JSON.stringify(voidResult)}`);
  }
  console.log(`-> Order voided successfully: ${voidResult.orderNumber}`);

  const balancesAfterVoid = await request<any[]>(baseUrl, `/inventory/balances?warehouseId=${warehouse.id}`, {
    headers: adminHeaders,
  });
  const balAVoid = balancesAfterVoid.find((b) => b.productId === prodA.id);
  if (balAVoid?.qtyOnHand !== 100) {
    throw new Error(`Stock reversal after void failed: ${JSON.stringify(balAVoid)}`);
  }
  console.log(`-> Inventory reversed after void: Prod A On-Hand restored to ${balAVoid.qtyOnHand}`);

  console.log('11. Scenario 5: Testing Sales Return / Refund with Restock (M3-010)...');
  // Create a second clean sale for return test
  const cart2 = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${session.id}`, {
    headers: cashierHeaders,
  });
  await request<any>(baseUrl, `/pos/carts/${cart2.id}/items`, {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({ productId: prodA.id, quantity: 3 }),
  });

  const checkout2 = await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      cartId: cart2.id,
      payments: [{ paymentMethodId: cashPm.id, amount: 70000 }],
    }),
  });

  const order2 = await request<any>(baseUrl, `/pos/orders/${checkout2.salesOrderId}`, {
    headers: cashierHeaders,
  });

  // Return 1 unit of Prod A
  const returnResult = await request<any>(baseUrl, '/pos/orders/return', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      salesOrderId: order2.id,
      refundPaymentMethodId: cashPm.id,
      reason: 'Defective item customer return',
      supervisorPin: '123456',
      lines: [
        {
          salesOrderLineId: order2.lines[0].id,
          quantity: 1,
        },
      ],
    }),
  });
  if (returnResult.status !== 'COMPLETED' || returnResult.refundAmount <= 0) {
    throw new Error(`Sales return failed: ${JSON.stringify(returnResult)}`);
  }
  console.log(`-> Sales Return processed: ${returnResult.returnNumber} (Refund Amount: Rp ${returnResult.refundAmount})`);

  console.log('12. Closing session cleanly...');
  await request<any>(baseUrl, `/pos/sessions/${session.id}/close`, {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      closingCashActual: 500000,
      supervisorPin: '123456',
    }),
  });

  console.log('=== ALL PHASE M3 GROUP 4 TESTS PASSED CLEANLY! ===\n');
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
