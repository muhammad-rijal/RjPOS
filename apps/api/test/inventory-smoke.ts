type LoginResponse = {
  accessToken: string;
  user: { id: string; email: string };
};

type Warehouse = { id: string; code: string; name: string };
type Category = { id: string; code: string; name: string };
type Uom = { id: string; code: string; name: string };
type Product = { id: string; code: string; name: string };
type ProductLot = { id: string; lotNumber: string };
type StockMovement = { id: string; quantity: number; unitCost: number };
type StockBalance = { id: string; qtyOnHand: number; qtyReserved: number; qtyAvailable: number; avgCost: number };

async function request<T>(baseUrl: string, path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = (await response.json()) as T;
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function main(): Promise<void> {
  const baseUrl = process.env.AUTH_BASE_URL ?? 'http://localhost:3001';
  const email = process.env.TEST_ADMIN_EMAIL ?? 'admin@rjpos.local';
  const password = process.env.TEST_ADMIN_PASSWORD;

  if (!password) {
    throw new Error('TEST_ADMIN_PASSWORD is required for smoke test');
  }

  console.log('--- Phase M2 Inventory Smoke Test ---');
  console.log('1. Logging in as admin...');
  const login = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const authHeaders = {
    'content-type': 'application/json',
    authorization: `Bearer ${login.accessToken}`,
  };

  console.log('2. Fetching warehouse, category, and UOM...');
  const warehouses = await request<Warehouse[]>(baseUrl, '/company/warehouses', { headers: authHeaders });
  const categories = await request<Category[]>(baseUrl, '/catalog/categories', { headers: authHeaders });
  const uoms = await request<Uom[]>(baseUrl, '/catalog/uoms', { headers: authHeaders });

  if (warehouses.length === 0 || categories.length === 0 || uoms.length === 0) {
    throw new Error('Required master data missing (warehouse, category, uom)');
  }
  const warehouse = warehouses[0]!;
  const category = categories[0]!;
  const uom = uoms[0]!;

  console.log('3. Creating test storable product with lot & expiry tracking...');
  const suffix = Date.now().toString().slice(-4);
  const product = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      code: `PROD_INV_${suffix}`,
      name: `Inventory Test Product ${suffix}`,
      sku: `SKU_INV_${suffix}`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 2000,
      baseSellingPrice: 3000,
      isLotTracked: true,
      isExpiryTracked: true,
    }),
  });

  console.log('4. Creating product lot...');
  const lot = await request<ProductLot>(baseUrl, '/inventory/lots', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      productId: product.id,
      lotNumber: `LOT-INV-${suffix}`,
      expiryDate: '2027-12-31',
    }),
  });

  console.log('5. Recording Stock Movement IN (+100 units @ 2500)...');
  const movement = await request<StockMovement>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: product.id,
      lotId: lot.id,
      movementType: 'IN',
      quantity: 100,
      unitCost: 2500,
      referenceType: 'MANUAL_TEST',
      notes: 'Initial stock receipt',
    }),
  });

  if (movement.quantity !== 100) {
    throw new Error(`Expected movement quantity 100, got ${movement.quantity}`);
  }

  console.log('6. Verifying updated Stock Balance...');
  const balances = await request<StockBalance[]>(
    baseUrl,
    `/inventory/balances?warehouseId=${warehouse.id}`,
    { headers: authHeaders },
  );
  const targetBalance = balances.find((b: any) => b.productId === product.id && b.lotId === lot.id);

  if (!targetBalance) {
    throw new Error('Stock balance record not found');
  }
  if (targetBalance.qtyOnHand !== 100 || targetBalance.qtyAvailable !== 100) {
    throw new Error(`Expected qtyOnHand 100, qtyAvailable 100; got ${JSON.stringify(targetBalance)}`);
  }

  console.log('7. Reserving stock for multi-cashier cart (CART_TEST_01, 15 units)...');
  await request(baseUrl, '/inventory/reserve', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: product.id,
      lotId: lot.id,
      cartId: `CART_TEST_${suffix}`,
      qtyReserved: 15,
    }),
  });

  const reservedBalances = await request<StockBalance[]>(
    baseUrl,
    `/inventory/balances?warehouseId=${warehouse.id}`,
    { headers: authHeaders },
  );
  const resBalance = reservedBalances.find((b: any) => b.productId === product.id && b.lotId === lot.id);

  if (!resBalance || resBalance.qtyReserved !== 15 || resBalance.qtyAvailable !== 85) {
    throw new Error(`Expected qtyReserved 15, qtyAvailable 85; got ${JSON.stringify(resBalance)}`);
  }

  console.log('8. Testing negative stock policy blocking (attempting to remove 120 units)...');
  const negCheck = await fetch(`${baseUrl}/inventory/movements`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: product.id,
      lotId: lot.id,
      movementType: 'OUT',
      quantity: -120,
      referenceType: 'MANUAL_TEST',
    }),
  });

  if (negCheck.ok) {
    throw new Error('Negative stock movement should have been blocked');
  }
  console.log('   Negative stock policy correctly blocked overselling!');

  console.log('9. Releasing cart stock reservation...');
  await request(baseUrl, '/inventory/release-reservation', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      cartId: `CART_TEST_${suffix}`,
    }),
  });

  const releasedBalances = await request<StockBalance[]>(
    baseUrl,
    `/inventory/balances?warehouseId=${warehouse.id}`,
    { headers: authHeaders },
  );
  const relBalance = releasedBalances.find((b: any) => b.productId === product.id && b.lotId === lot.id);

  if (!relBalance || relBalance.qtyReserved !== 0 || relBalance.qtyAvailable !== 100) {
    throw new Error(`Expected qtyReserved 0, qtyAvailable 100 after release; got ${JSON.stringify(relBalance)}`);
  }

  console.log('10. Fetching stock card ledger statement...');
  const stockCard = await request<any[]>(
    baseUrl,
    `/inventory/stock-card?warehouseId=${warehouse.id}&productId=${product.id}`,
    { headers: authHeaders },
  );

  if (stockCard.length === 0) {
    throw new Error('Stock card statement returned no entries');
  }

  console.log('✅ Inventory Smoke Test passed clean!');
}

main().catch((error) => {
  console.error('❌ Inventory Smoke Test failed:', error);
  process.exit(1);
});
