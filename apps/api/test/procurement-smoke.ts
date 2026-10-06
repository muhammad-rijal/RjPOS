type LoginResponse = {
  accessToken: string;
  user: { id: string; email: string };
};

type Supplier = { id: string; code: string; name: string };
type Warehouse = { id: string; code: string; name: string };
type Category = { id: string; code: string; name: string };
type Uom = { id: string; code: string; name: string };
type Product = { id: string; code: string; name: string };
type PurchaseOrder = {
  id: string;
  poNumber: string;
  status: string;
  totalAmount: number;
  lines: Array<{ id: string; productId: string; uomId: string; qtyOrdered: number; unitPrice: number }>;
};
type PurchaseReceipt = { id: string; receiptNumber: string; status: string };
type PurchaseInvoice = { id: string; invoiceNumber: string; status: string; totalAmount: number; outstandingAmount: number };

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
  const password = process.env.TEST_ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD ?? 'Test.12345678';

  console.log('--- Phase M2 Procurement Smoke Test ---');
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

  console.log('2. Fetching supplier, warehouse, category, and UOM...');
  const suppliers = await request<Supplier[]>(baseUrl, '/contacts/suppliers', { headers: authHeaders });
  const warehouses = await request<Warehouse[]>(baseUrl, '/company/warehouses', { headers: authHeaders });
  const categories = await request<Category[]>(baseUrl, '/catalog/categories', { headers: authHeaders });
  const uoms = await request<Uom[]>(baseUrl, '/catalog/uoms', { headers: authHeaders });

  if (warehouses.length === 0 || categories.length === 0 || uoms.length === 0) {
    throw new Error('Required master data missing (warehouse, category, uom)');
  }

  let supplier = suppliers[0];
  if (!supplier) {
    supplier = await request<Supplier>(baseUrl, '/contacts/suppliers', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: `SUP_TEST_${Date.now().toString().slice(-4)}`,
        name: 'Default Test Supplier',
        contactName: 'Test Contact',
        email: 'supplier@test.local',
      }),
    });
  }

  const warehouse = warehouses[0]!;
  const category = categories[0]!;
  const uom = uoms[0]!;

  console.log('3. Creating test storable product...');
  const suffix = Date.now().toString().slice(-4);
  const product = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      code: `PROD_PROC_${suffix}`,
      name: `Procurement Test Product ${suffix}`,
      sku: `SKU_PROC_${suffix}`,
      type: 'STORABLE',
      categoryId: category.id,
      baseUomId: uom.id,
      basePurchasePrice: 5000,
      baseSellingPrice: 7500,
    }),
  });

  console.log('4. Creating Purchase Order (PO) with 100 units @ 5000...');
  const po = await request<PurchaseOrder>(baseUrl, '/procurement/purchase-orders', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      supplierId: supplier.id,
      notes: 'Smoke test Purchase Order',
      lines: [
        {
          productId: product.id,
          uomId: uom.id,
          qtyOrdered: 100,
          unitPrice: 5000,
          taxRate: 11,
        },
      ],
    }),
  });

  if (!po.poNumber || (po.status !== 'DRAFT' && po.status !== 'SUBMITTED') || po.lines.length !== 1) {
    throw new Error(`Unexpected PO created: ${JSON.stringify(po)}`);
  }
  const poLine = po.lines[0]!;

  console.log('4b. Approving Purchase Order (DRAFT -> SUBMITTED)...');
  await request<any>(baseUrl, `/procurement/purchase-orders/${po.id}/approve`, {
    method: 'POST',
    headers: authHeaders,
  });

  console.log('5. Creating Purchase Receipt (GRN) for partial delivery (50 units received)...');
  const receipt = await request<PurchaseReceipt>(baseUrl, '/procurement/purchase-receipts', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      purchaseOrderId: po.id,
      supplierId: supplier.id,
      warehouseId: warehouse.id,
      notes: 'Partial receipt 50 units',
      lines: [
        {
          poLineId: poLine.id,
          productId: product.id,
          lotNumber: `LOT-PO-${suffix}`,
          uomId: uom.id,
          qtyReceived: 50,
          unitCost: 5000,
        },
      ],
    }),
  });

  if (!receipt.receiptNumber || receipt.status !== 'POSTED') {
    throw new Error(`Unexpected Purchase Receipt created: ${JSON.stringify(receipt)}`);
  }

  console.log('6. Verifying Purchase Order status updated to PARTIALLY_RECEIVED...');
  const poList = await request<PurchaseOrder[]>(baseUrl, '/procurement/purchase-orders', { headers: authHeaders });
  const updatedPo = poList.find((p) => p.id === po.id);

  if (!updatedPo || updatedPo.status !== 'PARTIALLY_RECEIVED') {
    throw new Error(`Expected PO status PARTIALLY_RECEIVED, got ${updatedPo?.status}`);
  }

  console.log('7. Creating Purchase Invoice (AP) from Purchase Receipt...');
  const invoice = await request<PurchaseInvoice>(baseUrl, '/procurement/purchase-invoices', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      supplierId: supplier.id,
      purchaseReceiptId: receipt.id,
      dueDate: '2026-12-31',
    }),
  });

  if (!invoice.invoiceNumber || invoice.status !== 'UNPAID' || invoice.totalAmount !== 250000) {
    throw new Error(`Unexpected Purchase Invoice created: ${JSON.stringify(invoice)}`);
  }

  console.log('✅ Procurement Smoke Test passed clean!');
}

main().catch((error) => {
  console.error('❌ Procurement Smoke Test failed:', error);
  process.exit(1);
});
