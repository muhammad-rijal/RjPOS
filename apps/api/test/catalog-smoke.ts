type LoginResponse = {
  accessToken: string;
  user: { id: string; email: string };
};

type Uom = { id: string; code: string; name: string };
type Category = { id: string; code: string; name: string };
type Brand = { id: string; code: string; name: string };
type Warehouse = { id: string; code: string; name: string };

type Product = {
  id: string;
  code: string;
  name: string;
  sku: string;
  barcode: string;
  basePurchasePrice: number;
  baseSellingPrice: number;
  isArchived: boolean;
};

type ProductWarehouseSetting = {
  id: string;
  productId: string;
  warehouseId: string;
  purchasePrice: number;
  sellingPrice: number;
  valuationCost: number;
  taxRate: number;
  rackLocation: string;
};

type UomConversion = {
  id: string;
  conversionRatio: number;
};

async function request<T>(baseUrl: string, path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json() as T;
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

  console.log('1. Logging in as admin...');
  const login = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const headers = {
    authorization: `Bearer ${login.accessToken}`,
    'content-type': 'application/json',
  };

  console.log('2. Querying seeded UOMs, Categories, Brands, and Warehouses...');
  const uoms = await request<Uom[]>(baseUrl, '/catalog/uoms', { headers });
  const categories = await request<Category[]>(baseUrl, '/catalog/categories', { headers });
  const brands = await request<Brand[]>(baseUrl, '/catalog/brands', { headers });
  const warehouses = await request<Warehouse[]>(baseUrl, '/company/warehouses', { headers });

  const pcsUom = uoms.find((u) => u.code === 'PCS');
  const boxUom = uoms.find((u) => u.code === 'BOX');
  if (!pcsUom || !boxUom || categories.length === 0 || brands.length === 0 || warehouses.length === 0) {
    throw new Error('Required seeded master data not found');
  }

  console.log('3. Creating test product with SKU, Barcode, and Base Prices...');
  const timestamp = Date.now();
  const testSku = `SKU_${timestamp}`;
  const testBarcode = `899${timestamp}`;

  const createdProduct = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      code: `PROD_${timestamp}`,
      name: `Test Premium Item ${timestamp}`,
      sku: testSku,
      barcode: testBarcode,
      description: 'Testing product master with per-warehouse pricing',
      categoryId: categories[0].id,
      brandId: brands[0].id,
      baseUomId: pcsUom.id,
      basePurchasePrice: 10000,
      baseSellingPrice: 15000,
      isLotTracked: true,
      isExpiryTracked: true,
    }),
  });
  console.log(`Created Product SKU: ${createdProduct.sku}, Barcode: ${createdProduct.barcode}`);

  console.log('4. Setting warehouse-specific price, valuation cost, tax, and rack location...');
  const mainWarehouse = warehouses[0];
  const warehouseSetting = await request<ProductWarehouseSetting>(
    baseUrl,
    `/catalog/products/${createdProduct.id}/warehouses/${mainWarehouse.id}`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        purchasePrice: 10500, // Warehouse specific purchase price
        sellingPrice: 16000,  // Warehouse specific selling price
        valuationCost: 10250, // Moving average valuation cost
        taxRate: 11,          // 11% PPN tax rate
        rackLocation: 'A-01-12',
      }),
    },
  );
  if (warehouseSetting.sellingPrice !== 16000 || warehouseSetting.taxRate !== 11) {
    throw new Error('Warehouse-specific pricing/tax override failed');
  }
  console.log(`Per-Warehouse Pricing configured for ${mainWarehouse.name}: Selling=${warehouseSetting.sellingPrice}, Tax=${warehouseSetting.taxRate}%, Rack=${warehouseSetting.rackLocation}`);

  console.log('4b. Querying and testing Outlet-Specific Prices & Valuation...');
  const outletPrices = await request<any[]>(baseUrl, `/catalog/products/${createdProduct.id}/outlet-prices`, { headers });
  if (outletPrices.length === 0) {
    throw new Error('Outlet prices were not auto-initialized for product');
  }
  console.log(`Outlet prices initialized for ${outletPrices.length} outlets.`);

  const targetOutlet = outletPrices[0].outlet;
  const updatedOutletPrice = await request<any>(
    baseUrl,
    `/catalog/products/${createdProduct.id}/outlet-prices/${targetOutlet.id}`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        sellingPrice: 17500,
        purchasePrice: 11000,
        valuationCost: 11000,
        taxRate: 11,
        minStock: 5,
        maxStock: 50,
        isActive: true,
      }),
    },
  );
  if (updatedOutletPrice.sellingPrice !== 17500) {
    throw new Error('Outlet price update failed');
  }
  console.log(`Outlet price updated for ${targetOutlet.name}: Selling=Rp ${updatedOutletPrice.sellingPrice}`);

  // Test copy field to all outlets
  const copyFieldRes = await request<any>(
    baseUrl,
    `/catalog/products/${createdProduct.id}/outlet-prices/copy-field`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sourceOutletId: targetOutlet.id,
        fieldName: 'sellingPrice',
      }),
    },
  );
  console.log(`Copy field result: ${copyFieldRes.message}`);

  // Test adjust valuation
  const valAdjustRes = await request<any>(
    baseUrl,
    `/catalog/products/${createdProduct.id}/outlet-prices/${targetOutlet.id}/adjust-valuation`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        valuationCost: 12000,
        reason: 'Penyesuaian valuasi stok akhir bulan',
      }),
    },
  );
  console.log(`Valuation adjusted: ${valAdjustRes.message}`);

  console.log('5. Looking up product by Barcode scan...');
  const scanned = await request<Product>(baseUrl, `/catalog/products/by-barcode/${testBarcode}`, { headers });
  if (scanned.id !== createdProduct.id) {
    throw new Error('Barcode scanner lookup failed');
  }
  console.log(`Barcode lookup successful for barcode ${testBarcode}`);

  console.log('6. Adding UOM conversion ratio (1 BOX = 12 PCS)...');
  const conversion = await request<UomConversion>(
    baseUrl,
    `/catalog/products/${createdProduct.id}/uom-conversions`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fromUomId: boxUom.id,
        toUomId: pcsUom.id,
        conversionRatio: 12,
      }),
    },
  );
  if (conversion.conversionRatio !== 12) {
    throw new Error('UOM conversion creation failed');
  }
  console.log('UOM Conversion created: 1 BOX = 12 PCS');

  console.log('7. Archiving product...');
  await request<{ message: string }>(baseUrl, `/catalog/products/${createdProduct.id}/archive`, {
    method: 'POST',
    headers,
  });

  const activeProducts = await request<{ items: Product[] }>(baseUrl, '/catalog/products', { headers });
  if (activeProducts.items.some((p) => p.id === createdProduct.id)) {
    throw new Error('Archived product still appears in default active product list');
  }
  console.log('Product archived successfully and excluded from default active list.');

  console.log('8. Restoring and cleaning up product...');
  await request<{ message: string }>(baseUrl, `/catalog/products/${createdProduct.id}/unarchive`, {
    method: 'POST',
    headers,
  });
  await request<{ message: string }>(baseUrl, `/catalog/products/${createdProduct.id}`, {
    method: 'DELETE',
    headers,
  });

  console.log('M1-009 Catalog Product Master smoke test passed successfully.');
}

main().catch((error: unknown) => {
  console.error('Smoke test failed:', error);
  process.exitCode = 1;
});
