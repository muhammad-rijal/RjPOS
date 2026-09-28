type LoginResponse = {
  accessToken: string;
  user: { id: string; email: string };
};

type CompanyProfile = {
  id: string;
  code: string;
  name: string;
  currency: string;
  timezone: string;
};

type OutletSummary = {
  id: string;
  code: string;
  name: string;
};

type WarehouseSummary = {
  id: string;
  code: string;
  name: string;
};

type RegisterSummary = {
  id: string;
  code: string;
  name: string;
};

type NumberGenResult = {
  documentNumber: string;
  seq: number;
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

  console.log('2. Querying company profile...');
  const profile = await request<CompanyProfile>(baseUrl, '/company/profile', { headers });
  if (!profile.code || profile.currency !== 'IDR') {
    throw new Error('Company profile query failed');
  }
  console.log(`Company: ${profile.name} (${profile.currency}/${profile.timezone})`);

  console.log('3. Updating company profile...');
  const updatedProfile = await request<CompanyProfile>(baseUrl, '/company/profile', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ phone: '+628123456789' }),
  });
  console.log('Updated profile successfully.');

  console.log('4. Creating test outlet...');
  const testOutletCode = `OUT_${Date.now()}`;
  const createdOutlet = await request<OutletSummary>(baseUrl, '/company/outlets', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      code: testOutletCode,
      name: 'Test Outlet',
    }),
  });
  console.log(`Created outlet ${createdOutlet.code}`);

  console.log('5. Creating test warehouse...');
  const testWarehouseCode = `WH_${Date.now()}`;
  const createdWarehouse = await request<WarehouseSummary>(baseUrl, '/company/warehouses', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      code: testWarehouseCode,
      name: 'Test Warehouse',
      outletId: createdOutlet.id,
    }),
  });
  console.log(`Created warehouse ${createdWarehouse.code}`);

  console.log('6. Creating test register...');
  const testRegisterCode = `POS_${Date.now()}`;
  const createdRegister = await request<RegisterSummary>(baseUrl, '/company/registers', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      outletId: createdOutlet.id,
      code: testRegisterCode,
      name: 'Test Register Terminal',
    }),
  });
  console.log(`Created register ${createdRegister.code}`);

  console.log('7. Testing document numbering sequence generator...');
  const generated1 = await request<NumberGenResult>(baseUrl, '/company/numbering-sequences/next', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      docType: 'SALES_INVOICE',
      outletId: createdOutlet.id,
    }),
  });
  console.log(`Generated Document Number #1: ${generated1.documentNumber}`);

  const generated2 = await request<NumberGenResult>(baseUrl, '/company/numbering-sequences/next', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      docType: 'SALES_INVOICE',
      outletId: createdOutlet.id,
    }),
  });
  console.log(`Generated Document Number #2: ${generated2.documentNumber}`);

  if (generated2.seq !== generated1.seq + 1) {
    throw new Error(`Sequence increment failed. Expected ${generated1.seq + 1}, got ${generated2.seq}`);
  }

  console.log('8. Cleaning up test entities...');
  await request<{ message: string }>(baseUrl, `/company/registers/${createdRegister.id}`, { method: 'DELETE', headers });
  await request<{ message: string }>(baseUrl, `/company/warehouses/${createdWarehouse.id}`, { method: 'DELETE', headers });
  await request<{ message: string }>(baseUrl, `/company/outlets/${createdOutlet.id}`, { method: 'DELETE', headers });

  console.log('M1-008 Company & Numbering smoke test passed successfully.');
}

main().catch((error: unknown) => {
  console.error('Smoke test failed:', error);
  process.exitCode = 1;
});
