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
type Role = { id: string; code: string };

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

  console.log('=== Phase M3 Group 2: POS Session Management & Multi-Cashier Closing Guard Smoke Test ===');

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

  console.log('2. Fetching outlet, warehouse, register, and roles...');
  const outlets = await request<Outlet[]>(baseUrl, '/company/outlets', { headers: adminHeaders });
  const warehouses = await request<Warehouse[]>(baseUrl, '/company/warehouses', { headers: adminHeaders });
  const roles = await request<Role[]>(baseUrl, '/access/roles', { headers: adminHeaders });

  const suffix = Date.now().toString().slice(-4);
  const outlet = outlets[0]!;
  const cashierRole = roles.find((r) => r.code === 'CASHIER') || roles.find((r) => r.code === 'STAFF')!;

  // Create dedicated warehouse for test to ensure clean active session count
  const warehouse = await request<Warehouse>(baseUrl, '/company/warehouses', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `WH_POS_${suffix}`,
      name: `POS Session Test Warehouse ${suffix}`,
    }),
  });

  const register1 = await request<Register>(baseUrl, `/company/registers`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `REG_POS1_${suffix}`,
      name: `Register POS 1 (${suffix})`,
    }),
  });

  const register2 = await request<Register>(baseUrl, `/company/registers`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `REG_POS2_${suffix}`,
      name: `Register POS 2 (${suffix})`,
    }),
  });

  console.log('3. Creating 2 cashier users for multi-cashier closing test...');
  const cashier1Email = `cashier1_${suffix}@rjpos.local`;
  const cashier2Email = `cashier2_${suffix}@rjpos.local`;

  const cashier1 = await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashier1Email,
      displayName: `Cashier 1 (${suffix})`,
      password,
      roleIds: [cashierRole.id],
      outletIds: [outlet.id],
    }),
  });

  const cashier2 = await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashier2Email,
      displayName: `Cashier 2 (${suffix})`,
      password,
      roleIds: [cashierRole.id],
      outletIds: [outlet.id],
    }),
  });

  // Login as Cashier 1
  const loginCashier1 = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: cashier1Email, password }),
  });
  const cashier1Headers = {
    'content-type': 'application/json',
    authorization: `Bearer ${loginCashier1.accessToken}`,
  };

  // Login as Cashier 2
  const loginCashier2 = await request<LoginResponse>(baseUrl, '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: cashier2Email, password }),
  });
  const cashier2Headers = {
    'content-type': 'application/json',
    authorization: `Bearer ${loginCashier2.accessToken}`,
  };

  console.log('4. Cashier 1 opening session with Rp 500,000 float...');
  const session1 = await request<any>(baseUrl, '/pos/sessions', {
    method: 'POST',
    headers: cashier1Headers,
    body: JSON.stringify({
      outletId: outlet.id,
      warehouseId: warehouse.id,
      registerId: register1.id,
      openingCashFloat: 500000,
    }),
  });

  if (session1.status !== 'OPEN' || session1.openingCashFloat !== 500000) {
    throw new Error(`Invalid session 1 initialization: ${JSON.stringify(session1)}`);
  }
  console.log(`-> Session 1 opened: ${session1.sessionNumber} (ID: ${session1.id})`);

  console.log('5. Validating duplicate open session rejection for Cashier 1...');
  let duplicateRejected = false;
  try {
    await request<any>(baseUrl, '/pos/sessions', {
      method: 'POST',
      headers: cashier1Headers,
      body: JSON.stringify({
        outletId: outlet.id,
        warehouseId: warehouse.id,
        registerId: register2.id,
        openingCashFloat: 100000,
      }),
    });
  } catch (err: any) {
    if (err.status === 400) {
      duplicateRejected = true;
    }
  }
  if (!duplicateRejected) {
    throw new Error('Expected duplicate open session for same cashier to be rejected with 400 Bad Request');
  }
  console.log('-> Correctly rejected duplicate session for cashier 1.');

  console.log('6. Recording Cash Out adjustment for Cashier 1...');
  const cashOut = await request<any>(baseUrl, `/pos/sessions/${session1.id}/cash-adjust`, {
    method: 'POST',
    headers: cashier1Headers,
    body: JSON.stringify({
      type: 'CASH_OUT',
      amount: 50000,
      reason: 'Petty cash for cleaning supply',
    }),
  });
  console.log(`-> Cash adjustment recorded: ${cashOut.message}`);

  console.log('7. Cashier 2 opening session with Rp 300,000 float in SAME warehouse...');
  const session2 = await request<any>(baseUrl, '/pos/sessions', {
    method: 'POST',
    headers: cashier2Headers,
    body: JSON.stringify({
      outletId: outlet.id,
      warehouseId: warehouse.id,
      registerId: register2.id,
      openingCashFloat: 300000,
    }),
  });
  console.log(`-> Session 2 opened: ${session2.sessionNumber} (ID: ${session2.id})`);

  console.log('8. Checking active sessions in warehouse (should be 2 active sessions)...');
  const activeSessions = await request<any[]>(
    baseUrl,
    `/pos/sessions/active?warehouseId=${warehouse.id}`,
    { headers: adminHeaders },
  );
  if (activeSessions.length < 2) {
    throw new Error(`Expected at least 2 active sessions, found: ${activeSessions.length}`);
  }
  console.log(`-> Found ${activeSessions.length} active sessions in warehouse.`);

  console.log('9. Multi-Cashier Rule: Cashier 1 closes shift independently (2 cashiers active -> no PIN required)...');
  const summary1 = await request<any>(baseUrl, `/pos/sessions/${session1.id}/summary`, { headers: cashier1Headers });
  const expectedCash1 = summary1.cashReconciliation?.expectedCashInDrawer ?? 450000;

  const closeSession1 = await request<any>(baseUrl, `/pos/sessions/${session1.id}/close`, {
    method: 'POST',
    headers: cashier1Headers,
    body: JSON.stringify({
      closingCashActual: expectedCash1,
      closingNotes: 'Cashier 1 shift completed normally',
    }),
  });
  if (closeSession1.session.status !== 'CLOSED') {
    throw new Error(`Expected session 1 to be CLOSED, got ${closeSession1.session.status}`);
  }
  console.log(`-> Cashier 1 session successfully closed independently (Status: ${closeSession1.session.status}).`);

  console.log('10. Multi-Cashier Closing Guard (BR-009): Cashier 2 is now the LAST active cashier in warehouse...');
  console.log('    Attempting to close Cashier 2 shift WITHOUT Supervisor PIN (Must FAIL with 403)...');
  let guardBlocked = false;
  try {
    await request<any>(baseUrl, `/pos/sessions/${session2.id}/close`, {
      method: 'POST',
      headers: cashier2Headers,
      body: JSON.stringify({
        closingCashActual: 300000,
        closingNotes: 'Closing without PIN attempt',
      }),
    });
  } catch (err: any) {
    if (err.status === 403) {
      guardBlocked = true;
      console.log(`-> Correctly blocked by Guard: ${err.body?.message || err.message}`);
    }
  }
  if (!guardBlocked) {
    throw new Error('Expected single active cashier close to be BLOCKED with 403 Forbidden without Supervisor PIN');
  }

  console.log('11. Cashier 2 closing shift WITH Supervisor authorization (Supervisor PIN provided)...');
  const closeSession2 = await request<any>(baseUrl, `/pos/sessions/${session2.id}/close`, {
    method: 'POST',
    headers: cashier2Headers,
    body: JSON.stringify({
      closingCashActual: 295000, // Rp 5,000 discrepancy
      closingNotes: 'Shift end closing authorized by supervisor',
      supervisorPin: '123456',
      supervisorUserId: login.user.id,
    }),
  });

  if (closeSession2.session.status !== 'CLOSED') {
    throw new Error(`Expected session 2 to be CLOSED, got ${closeSession2.session.status}`);
  }
  console.log(`-> Cashier 2 session closed with supervisor approval!`);
  console.log(`-> Expected Cash: Rp ${closeSession2.session.closingCashExpected}`);
  console.log(`-> Actual Cash: Rp ${closeSession2.session.closingCashActual}`);
  console.log(`-> Discrepancy: Rp ${closeSession2.session.cashDifference}`);

  console.log('12. Querying Z-Report / closed session details...');
  const sessionSummary = await request<any>(baseUrl, `/pos/sessions/${session2.id}/summary`, {
    headers: adminHeaders,
  });
  if (sessionSummary.session.status !== 'CLOSED') {
    throw new Error(`Expected summary session status CLOSED, got ${sessionSummary.session.status}`);
  }

  console.log('=== ALL PHASE M3 GROUP 2 TESTS PASSED CLEANLY! ===\n');
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
