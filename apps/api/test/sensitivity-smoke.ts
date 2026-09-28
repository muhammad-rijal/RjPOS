/**
 * M1-014 Data Classification & Sensitive Field Masking Smoke Test
 * Tests:
 *   1. Field masking (phone, email, creditLimit, taxId) for users WITHOUT sensitive view permissions.
 *   2. Full unmasked field access for users WITH sensitive view permissions.
 *   3. Audit access logging (SENSITIVE_DATA_ACCESSED) when viewing unmasked data.
 *
 * Usage:
 *   TEST_ADMIN_PASSWORD=<pwd> npx tsx apps/api/test/sensitivity-smoke.ts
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

function del(token: string): RequestInit {
  return { method: 'DELETE', headers: { authorization: `Bearer ${token}` } };
}

async function main(): Promise<void> {
  const base = process.env.API_BASE_URL ?? 'http://localhost:3001';
  const email = process.env.TEST_ADMIN_EMAIL ?? 'admin@rjpos.local';
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!password) throw new Error('TEST_ADMIN_PASSWORD env is required');

  console.log(`\n🔒  Testing Sensitive Data Classification & Field Masking...`);

  // 1. Login as Admin
  const { accessToken: adminToken } = await req<LoginResponse>(base, '/auth/login', post(email as any, { email, password }));
  const s = Date.now().toString().slice(-4);

  // 2. Fetch permissions list to get permission IDs
  const allPerms = await req<Array<{ id: string; code: string }>>(base, '/access/permissions', auth(adminToken));
  const getPermIds = (codes: string[]) => allPerms.filter((p) => codes.includes(p.code)).map((p) => p.id);

  // Create standard Role & Role with Sensitive Permissions
  const roleStd = await req<{ id: string }>(base, '/access/roles', post(adminToken, {
    code: `ROLE_STD_${s}`, name: 'Standard Staff', permissionIds: getPermIds(['customer.view', 'supplier.view']),
  }));

  const roleSens = await req<{ id: string }>(base, '/access/roles', post(adminToken, {
    code: `ROLE_SENS_${s}`, name: 'Sensitive Data Viewer', permissionIds: getPermIds(['customer.view', 'customer.view_sensitive', 'supplier.view', 'supplier.view_sensitive', 'audit.view']),
  }));

  // 3. Create test users
  const userStdEmail = `user_std_${s}@rjpos.local`;
  const userSensEmail = `user_sens_${s}@rjpos.local`;
  const userPwd = 'Test.12345678';

  const userStd = await req<{ id: string }>(base, '/access/users', post(adminToken, {
    email: userStdEmail, displayName: 'Standard Staff User', password: userPwd, roleIds: [roleStd.id],
  }));

  const userSens = await req<{ id: string }>(base, '/access/users', post(adminToken, {
    email: userSensEmail, displayName: 'Sensitive Staff User', password: userPwd, roleIds: [roleSens.id],
  }));

  // Login as standard user & sensitive user
  const { accessToken: stdToken } = await req<LoginResponse>(base, '/auth/login', post(userStdEmail as any, { email: userStdEmail, password: userPwd }));
  const { accessToken: sensToken } = await req<LoginResponse>(base, '/auth/login', post(userSensEmail as any, { email: userSensEmail, password: userPwd }));

  // 4. Create test Customer & Supplier as Admin
  const customer = await req<{ id: string }>(base, '/contacts/customers', post(adminToken, {
    code: `CUST_SENS_${s}`, name: 'Indra Wijaya', phone: '08123456789', email: 'indra@test.local', creditLimit: 5000000,
  }));

  const supplier = await req<{ id: string }>(base, '/contacts/suppliers', post(adminToken, {
    code: `SUPP_SENS_${s}`, name: 'PT Mitra Utama', phone: '02112345678', email: 'mitra@test.local', taxId: '12.345.678.9-000.000',
  }));

  // 5. Test Field Masking for Standard User (without sensitive view permission)
  console.log('\n  🕶️  Testing Field Masking for Standard User...');
  const custStdRes = await req<{ phone: string; email: string; creditLimit: number }>(
    base, `/contacts/customers/${customer.id}`, auth(stdToken),
  );
  if (custStdRes.phone !== '0812****789' || custStdRes.email !== 'in***@test.local' || custStdRes.creditLimit !== 0) {
    throw new Error(`Customer field masking failed: ${JSON.stringify(custStdRes)}`);
  }
  console.log('  ✅ Customer fields masked OK for standard user (phone: 0812****789, email: in***@test.local, creditLimit: 0)');

  const suppStdRes = await req<{ phone: string; email: string; taxId: string }>(
    base, `/contacts/suppliers/${supplier.id}`, auth(stdToken),
  );
  if (suppStdRes.phone !== '0211****678' || suppStdRes.email !== 'mi***@test.local' || suppStdRes.taxId !== '12.345.***.***') {
    throw new Error(`Supplier field masking failed: ${JSON.stringify(suppStdRes)}`);
  }
  console.log('  ✅ Supplier fields masked OK for standard user (phone: 0211****678, email: mi***@test.local, taxId: 12.345.***.***)');

  // 6. Test Unmasked Access & Audit Access Logging for Authorized Sensitive User
  console.log('\n  🔓 Testing Unmasked Access & Sensitive Data Audit Logging...');
  const custSensRes = await req<{ phone: string; email: string; creditLimit: number }>(
    base, `/contacts/customers/${customer.id}`, auth(sensToken),
  );
  if (custSensRes.phone !== '08123456789' || custSensRes.email !== 'indra@test.local' || custSensRes.creditLimit !== 5000000) {
    throw new Error(`Unmasked customer access failed: ${JSON.stringify(custSensRes)}`);
  }
  console.log('  ✅ Unmasked Customer access OK for authorized user');

  const suppSensRes = await req<{ phone: string; email: string; taxId: string }>(
    base, `/contacts/suppliers/${supplier.id}`, auth(sensToken),
  );
  if (suppSensRes.phone !== '02112345678' || suppSensRes.email !== 'mitra@test.local' || suppSensRes.taxId !== '12.345.678.9-000.000') {
    throw new Error(`Unmasked supplier access failed: ${JSON.stringify(suppSensRes)}`);
  }
  console.log('  ✅ Unmasked Supplier access OK for authorized user');

  // Verify Audit Log entry for SENSITIVE_DATA_ACCESSED
  const auditLogs = await req<{ items: { action: string; entityType: string }[] }>(
    base, '/access/audit?action=SENSITIVE_DATA_ACCESSED', auth(sensToken),
  );
  if (!auditLogs.items?.some((a) => a.action === 'SENSITIVE_DATA_ACCESSED')) {
    throw new Error('SENSITIVE_DATA_ACCESSED audit log entry missing');
  }
  console.log('  ✅ SENSITIVE_DATA_ACCESSED audit event logged successfully');

  // 7. Cleanup
  console.log('\n🧹  Cleaning up test data...');
  await req(base, `/contacts/customers/${customer.id}`, del(adminToken));
  await req(base, `/contacts/suppliers/${supplier.id}`, del(adminToken));
  await req(base, `/access/users/${userStd.id}`, del(adminToken));
  await req(base, `/access/users/${userSens.id}`, del(adminToken));
  await req(base, `/access/roles/${roleStd.id}`, del(adminToken));
  await req(base, `/access/roles/${roleSens.id}`, del(adminToken));
  console.log('  ✅ Cleaned up sensitivity test records');

  console.log('\n🎉  M1-014 Data Classification & Field Masking smoke test PASSED!\n');
}

main().catch((err: unknown) => {
  console.error('\n❌  Sensitivity smoke test FAILED:', err);
  process.exit(1);
});
