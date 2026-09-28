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
type Customer = { id: string; code: string; name: string };
type SalesChannel = { id: string; code: string; name: string };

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

  console.log('=== Phase M3 Group 3: POS Cart, Multi-Cashier Stock Reservation, Hold & Restore Smoke Test ===');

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

  console.log('2. Fetching master data (outlet, warehouse, register, category, uom)...');
  const outlets = await request<Outlet[]>(baseUrl, '/company/outlets', { headers: adminHeaders });
  const warehouses = await request<Warehouse[]>(baseUrl, '/company/warehouses', { headers: adminHeaders });
  const categories = await request<Category[]>(baseUrl, '/catalog/categories', { headers: adminHeaders });
  const uoms = await request<Uom[]>(baseUrl, '/catalog/uoms', { headers: adminHeaders });
  const customers = await request<Customer[]>(baseUrl, '/contacts/customers', { headers: adminHeaders });
  const salesChannels = await request<SalesChannel[]>(baseUrl, '/contacts/sales-channels', { headers: adminHeaders });

  const outlet = outlets[0]!;
  const warehouse = warehouses[0]!;
  const category = categories[0]!;
  const uom = uoms[0]!;

  const registers = await request<Register[]>(baseUrl, `/company/registers?outletId=${outlet.id}`, {
    headers: adminHeaders,
  });
  const register = registers[0]!;

  console.log('3. Creating test storable product with initial stock balance (50 units)...');
  const suffix = Date.now().toString().slice(-4);
  const product = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `PROD_CART_${suffix}`,
      name: `Cart Test Product ${suffix}`,
      sku: `SKU_CART_${suffix}`,
      barcode: `899${suffix}12345`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 5000,
      baseSellingPrice: 10000,
      blockNegativeStock: true,
    }),
  });

  // Add initial stock via movement IN (50 units)
  await request<any>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: product.id,
      movementType: 'IN',
      quantity: 50,
      unitCost: 5000,
      notes: 'Initial stock setup for POS Cart smoke test',
    }),
  });

  // Create dedicated cashier user for this test
  const cashierEmail = `cashier_cart_${suffix}@rjpos.local`;
  const roles = await request<any[]>(baseUrl, '/access/roles', { headers: adminHeaders });
  const adminRole = roles.find((r) => r.code === 'ADMIN')!;

  await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashierEmail,
      displayName: `Cart Cashier (${suffix})`,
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
  };

  console.log('4. Opening a POS Session for cashier...');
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
  console.log(`-> Session opened: ${session.sessionNumber} (ID: ${session.id})`);

  console.log('5. Fast product search for POS...');
  const searchResults = await request<any[]>(
    baseUrl,
    `/pos/products/search?warehouseId=${warehouse.id}&query=${product.code}`,
    { headers: cashierHeaders },
  );
  if (searchResults.length === 0 || searchResults[0].stock.qtyAvailable !== 50) {
    throw new Error(`Product search verification failed: ${JSON.stringify(searchResults)}`);
  }
  console.log(`-> Search OK: Found '${searchResults[0].name}' (Available: ${searchResults[0].stock.qtyAvailable})`);

  console.log('6. Initializing active POS cart for session...');
  const activeCart = await request<any>(
    baseUrl,
    `/pos/carts/active?posSessionId=${session.id}`,
    { headers: cashierHeaders },
  );
  if (activeCart.status !== 'ACTIVE' || activeCart.lines.length !== 0) {
    throw new Error(`Invalid active cart initialization: ${JSON.stringify(activeCart)}`);
  }
  console.log(`-> Active cart created: ${activeCart.cartNumber} (ID: ${activeCart.id})`);

  console.log('7. Adding 10 units of product to cart (Testing Stock Reservation BR-008)...');
  const cartWithItem = await request<any>(
    baseUrl,
    `/pos/carts/${activeCart.id}/items`,
    {
      method: 'POST',
      headers: cashierHeaders,
      body: JSON.stringify({
        productId: product.id,
        quantity: 10,
        discountAmount: 5000, // Rp 5,000 line discount
      }),
    },
  );

  if (cartWithItem.lines.length !== 1 || cartWithItem.lines[0].quantity !== 10) {
    throw new Error(`Failed to add item to cart: ${JSON.stringify(cartWithItem)}`);
  }
  console.log(`-> Item added to cart: ${cartWithItem.lines[0].productName} x10 (Subtotal: Rp ${cartWithItem.summary.subtotal})`);

  console.log('8. Verifying stock balance reservation (Available should now be 40, Reserved 10)...');
  const balances = await request<any[]>(
    baseUrl,
    `/inventory/balances?warehouseId=${warehouse.id}`,
    { headers: adminHeaders },
  );
  const prodBalance = balances.find((b) => b.productId === product.id);
  if (!prodBalance || prodBalance.qtyReserved !== 10 || prodBalance.qtyAvailable !== 40) {
    throw new Error(`Stock reservation balance incorrect: ${JSON.stringify(prodBalance)}`);
  }
  console.log(`-> Stock balance verified: On-Hand=${prodBalance.qtyOnHand}, Reserved=${prodBalance.qtyReserved}, Available=${prodBalance.qtyAvailable}`);

  console.log('9. Testing overselling block (attempting to add 45 more units when only 40 are available)...');
  let oversellBlocked = false;
  try {
    await request<any>(baseUrl, `/pos/carts/${activeCart.id}/items`, {
      method: 'POST',
      headers: cashierHeaders,
      body: JSON.stringify({
        productId: product.id,
        quantity: 45,
      }),
    });
  } catch (err: any) {
    if (err.status === 400) {
      oversellBlocked = true;
      console.log(`-> Correctly blocked by Stock Reservation Guard: ${err.body?.message || err.message}`);
    }
  }
  if (!oversellBlocked) {
    throw new Error('Expected overselling to be blocked by stock reservation');
  }

  console.log('10. Updating cart line quantity to 15 (additional 5 units reserved)...');
  const lineId = cartWithItem.lines[0].id;
  const updatedCart = await request<any>(
    baseUrl,
    `/pos/carts/${activeCart.id}/items/${lineId}`,
    {
      method: 'PUT',
      headers: cashierHeaders,
      body: JSON.stringify({
        quantity: 15,
      }),
    },
  );
  if (updatedCart.lines[0].quantity !== 15) {
    throw new Error(`Cart line update failed: ${JSON.stringify(updatedCart)}`);
  }
  console.log(`-> Cart line updated to qty 15. New Grand Total: Rp ${updatedCart.summary.grandTotal}`);

  console.log('11. Assigning Customer & Sales Channel to Cart (M3-004)...');
  if (customers.length > 0) {
    await request<any>(baseUrl, `/pos/carts/${activeCart.id}/customer`, {
      method: 'PUT',
      headers: cashierHeaders,
      body: JSON.stringify({ customerId: customers[0]!.id }),
    });
    console.log(`-> Assigned customer: ${customers[0]!.name}`);
  }

  if (salesChannels.length > 0) {
    const channel = salesChannels.find((sc) => sc.code !== 'STORE') ?? salesChannels[0]!;
    await request<any>(baseUrl, `/pos/carts/${activeCart.id}/sales-channel`, {
      method: 'PUT',
      headers: cashierHeaders,
      body: JSON.stringify({ salesChannelId: channel.id }),
    });
    console.log(`-> Assigned sales channel: ${channel.name} (Prices dynamically updated)`);
  }

  console.log('12. Testing Hold & Restore Cart (M3-003)...');
  const heldCart = await request<any>(baseUrl, `/pos/carts/${activeCart.id}/hold`, {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({ notes: 'Customer stepped away to get cash' }),
  });
  if (heldCart.status !== 'HOLD') {
    throw new Error(`Expected cart status HOLD, got: ${heldCart.status}`);
  }
  console.log(`-> Cart held successfully: ${heldCart.cartNumber} (Notes: ${heldCart.notes})`);

  const heldList = await request<any[]>(
    baseUrl,
    `/pos/carts/held?posSessionId=${session.id}`,
    { headers: cashierHeaders },
  );
  if (heldList.length === 0) {
    throw new Error('Expected at least 1 held cart in list');
  }
  console.log(`-> Held carts query returned ${heldList.length} cart(s).`);

  console.log('13. Restoring held cart back to ACTIVE...');
  const restoredCart = await request<any>(baseUrl, `/pos/carts/${activeCart.id}/restore`, {
    method: 'POST',
    headers: cashierHeaders,
  });
  if (restoredCart.status !== 'ACTIVE') {
    throw new Error(`Expected restored cart status ACTIVE, got: ${restoredCart.status}`);
  }
  console.log(`-> Cart restored to ACTIVE: ${restoredCart.cartNumber}`);

  console.log('14. Removing line item and releasing reservation...');
  const clearedCart = await request<any>(
    baseUrl,
    `/pos/carts/${activeCart.id}/items/${lineId}`,
    {
      method: 'DELETE',
      headers: cashierHeaders,
    },
  );
  if (clearedCart.lines.length !== 0) {
    throw new Error(`Expected empty cart after line deletion, got: ${clearedCart.lines.length}`);
  }

  const finalBalances = await request<any[]>(
    baseUrl,
    `/inventory/balances?warehouseId=${warehouse.id}`,
    { headers: adminHeaders },
  );
  const finalProdBal = finalBalances.find((b) => b.productId === product.id);
  if (!finalProdBal || finalProdBal.qtyReserved !== 0 || finalProdBal.qtyAvailable !== 50) {
    throw new Error(`Stock reservation not released properly: ${JSON.stringify(finalProdBal)}`);
  }
  console.log(`-> Stock reservation released cleanly: Reserved=${finalProdBal.qtyReserved}, Available=${finalProdBal.qtyAvailable}`);

  console.log('15. Closing POS session with supervisor approval...');
  await request<any>(baseUrl, `/pos/sessions/${session.id}/close`, {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      closingCashActual: 500000,
      supervisorPin: '123456',
    }),
  });

  console.log('=== ALL PHASE M3 GROUP 3 TESTS PASSED CLEANLY! ===\n');
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
