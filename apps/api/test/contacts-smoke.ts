/**
 * M1-010 Contacts Smoke Test
 * Tests: MemberLevel, Customer (+ loyalty + archive), PaymentTerm,
 *        Supplier (+ archive), PaymentMethod, Tax, SalesChannel
 *
 * Usage:
 *   TEST_ADMIN_PASSWORD=<pwd> npx tsx apps/api/test/contacts-smoke.ts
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
  return { headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } };
}

function post<B extends object>(token: string, body: B): RequestInit {
  return {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function put<B extends object>(token: string, body: B): RequestInit {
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
  // ── MemberLevel ──────────────────────────────────────────────────────────
  console.log('\n📋  Testing MemberLevel...');
  const mlCode = `SMOKE_VIP_${s}`;
  const ml = await req<{ id: string }>(base, '/contacts/member-levels', post(accessToken, {
    code: mlCode, name: 'VIP', minPoint: 2000, discountPercent: 15,
  }));
  console.log('  ✅ Created MemberLevel:', ml.id);

  const mlList = await req<{ id: string }[]>(base, '/contacts/member-levels', auth(accessToken));
  if (!mlList.some((m: any) => m.id === ml.id)) throw new Error('MemberLevel not in list');
  console.log('  ✅ List MemberLevels OK');

  await req(base, `/contacts/member-levels/${ml.id}`, put(accessToken, { discountPercent: 20 }));
  console.log('  ✅ Update MemberLevel OK');

  // ── Customer ─────────────────────────────────────────────────────────────
  console.log('\n👤  Testing Customer...');
  const customer = await req<{ id: string }>(base, '/contacts/customers', post(accessToken, {
    code: `CUST_SMOKE_${s}`,
    name: 'Budi Santoso',
    phone: '08123456789',
    email: `budi_${s}@test.local`,
    memberLevelId: ml.id,
    creditLimit: 1000000,
  }));
  console.log('  ✅ Created Customer:', customer.id);

  const custList = await req<{ data: { id: string }[] }>(
    base, '/contacts/customers?limit=5', auth(accessToken),
  );
  if (!custList.data.some((c: any) => c.id === customer.id)) throw new Error('Customer not in list');
  console.log('  ✅ List Customers OK');

  const custDetail = await req<{ id: string; memberLevel: { code: string } }>(
    base, `/contacts/customers/${customer.id}`, auth(accessToken),
  );
  if (custDetail.memberLevel.code !== mlCode) throw new Error('MemberLevel relation wrong');
  console.log('  ✅ Get Customer with MemberLevel OK');

  // Loyalty points
  const afterAdd = await req<{ loyaltyPoints: number }>(
    base, `/contacts/customers/${customer.id}/loyalty`,
    post(accessToken, { delta: 500, reason: 'smoke-test purchase' }),
  );
  if (afterAdd.loyaltyPoints !== 500) throw new Error(`Expected 500 points, got ${afterAdd.loyaltyPoints}`);
  console.log('  ✅ Add Loyalty Points OK (500 pts)');

  const afterDeduct = await req<{ loyaltyPoints: number }>(
    base, `/contacts/customers/${customer.id}/loyalty`,
    post(accessToken, { delta: -200, reason: 'smoke-test redeem' }),
  );
  if (afterDeduct.loyaltyPoints !== 300) throw new Error(`Expected 300 points, got ${afterDeduct.loyaltyPoints}`);
  console.log('  ✅ Deduct Loyalty Points OK (300 pts remaining)');

  // Archive / Unarchive customer
  await req(base, `/contacts/customers/${customer.id}/archive`, post(accessToken, {}));
  const archivedList = await req<{ data: { id: string }[] }>(
    base, '/contacts/customers?limit=100', auth(accessToken),
  );
  if (archivedList.data.some((c: any) => c.id === customer.id)) throw new Error('Archived customer should not appear in default list');
  console.log('  ✅ Archive Customer OK');

  await req(base, `/contacts/customers/${customer.id}/unarchive`, post(accessToken, {}));
  const restoredList = await req<{ data: { id: string }[] }>(
    base, '/contacts/customers?limit=100', auth(accessToken),
  );
  if (!restoredList.data.some((c: any) => c.id === customer.id)) throw new Error('Unarchived customer not in list');
  console.log('  ✅ Unarchive Customer OK');

  // ── PaymentTerm ───────────────────────────────────────────────────────────
  console.log('\n📅  Testing PaymentTerm...');
  const termCode = `SMOKE_NET14_${s}`;
  const term = await req<{ id: string }>(base, '/contacts/payment-terms', post(accessToken, {
    code: termCode, name: 'Net 14 Days', dueDays: 14, discountPercent: 1, discountDays: 5,
  }));
  console.log('  ✅ Created PaymentTerm:', term.id);

  await req<{ id: string }[]>(base, '/contacts/payment-terms', auth(accessToken));
  console.log('  ✅ List PaymentTerms OK');

  // ── Supplier ──────────────────────────────────────────────────────────────
  console.log('\n🏭  Testing Supplier...');
  const supplier = await req<{ id: string }>(base, '/contacts/suppliers', post(accessToken, {
    code: `SUPP_SMOKE_${s}`,
    name: 'PT Maju Bersama',
    phone: '02112345678',
    taxId: '12.345.678.9-000.000',
    paymentTermId: term.id,
  }));
  console.log('  ✅ Created Supplier:', supplier.id);

  const suppDetail = await req<{ paymentTerm: { code: string } }>(
    base, `/contacts/suppliers/${supplier.id}`, auth(accessToken),
  );
  if (suppDetail.paymentTerm.code !== termCode) throw new Error('PaymentTerm relation wrong');
  console.log('  ✅ Supplier ↔ PaymentTerm relation OK');

  await req(base, `/contacts/suppliers/${supplier.id}/archive`, post(accessToken, {}));
  console.log('  ✅ Archive Supplier OK');

  await req(base, `/contacts/suppliers/${supplier.id}/unarchive`, post(accessToken, {}));
  console.log('  ✅ Unarchive Supplier OK');

  // ── PaymentMethod ─────────────────────────────────────────────────────────
  console.log('\n💳  Testing PaymentMethod...');
  const pm = await req<{ id: string }>(base, '/contacts/payment-methods', post(accessToken, {
    code: `SMOKE_VOUCHER_${s}`, name: 'Gift Voucher', type: 'OTHER', sortOrder: 10,
  }));
  console.log('  ✅ Created PaymentMethod:', pm.id);

  await req(base, `/contacts/payment-methods/${pm.id}`, put(accessToken, { isActive: false }));
  console.log('  ✅ Toggle PaymentMethod inactive OK');

  // ── Tax ───────────────────────────────────────────────────────────────────
  console.log('\n🧾  Testing Tax...');
  const tax = await req<{ id: string; isDefault: boolean }>(base, '/contacts/taxes', post(accessToken, {
    code: `SMOKE_PPN5_${s}`, name: 'PPN 5% (Barang Mewah)', rate: 5, type: 'EXCLUSIVE', isDefault: false,
  }));
  console.log('  ✅ Created Tax:', tax.id);
  if (tax.isDefault) throw new Error('New tax should not be default');

  // Set as default — this should unset PPN_11
  const taxDefault = await req<{ isDefault: boolean }>(
    base, `/contacts/taxes/${tax.id}`,
    put(accessToken, { isDefault: true }),
  );
  if (!taxDefault.isDefault) throw new Error('Tax should now be default');
  console.log('  ✅ Tax default toggle OK');

  // Restore PPN_11 as default
  const allTaxes = await req<{ id: string; code: string }[]>(base, '/contacts/taxes', auth(accessToken));
  const ppn11 = allTaxes.find((t: any) => t.code === 'PPN_11');
  if (!ppn11) throw new Error('PPN_11 not found in taxes list');
  await req(base, `/contacts/taxes/${ppn11.id}`, put(accessToken, { isDefault: true }));
  console.log('  ✅ List Taxes & restore PPN_11 default OK');

  // ── SalesChannel ─────────────────────────────────────────────────────────────
  console.log('\n🛒  Testing SalesChannel...');
  const ot = await req<{ id: string }>(base, '/contacts/sales-channels', post(accessToken, {
    code: `SMOKE_MKT_${s}`, name: 'Blibli (Test)', channelType: 'MARKETPLACE', markupPercent: 5, taxId: ppn11.id, sortOrder: 99,
  }));
  console.log('  ✅ Created SalesChannel:', ot.id);

  const otDetail = await req<{ tax: { code: string } }>(
    base, `/contacts/sales-channels/${ot.id}`, auth(accessToken),
  );
  if (otDetail.tax.code !== 'PPN_11') throw new Error('SalesChannel ↔ Tax relation wrong');
  console.log('  ✅ SalesChannel ↔ Tax relation OK');

  const otList = await req<{ id: string }[]>(base, '/contacts/sales-channels', auth(accessToken));
  if (!otList.some((o: any) => o.id === ot.id)) throw new Error('SalesChannel not in list');
  console.log('  ✅ List SalesChannels OK');

  // ── Cleanup ───────────────────────────────────────────────────────────────
  console.log('\n🧹  Cleaning up smoke test data...');
  await req(base, `/contacts/sales-channels/${ot.id}`, del(accessToken));
  await req(base, `/contacts/taxes/${tax.id}`, del(accessToken));
  await req(base, `/contacts/payment-methods/${pm.id}`, del(accessToken));
  await req(base, `/contacts/suppliers/${supplier.id}`, del(accessToken));
  await req(base, `/contacts/payment-terms/${term.id}`, del(accessToken));
  await req(base, `/contacts/customers/${customer.id}`, del(accessToken));
  await req(base, `/contacts/member-levels/${ml.id}`, del(accessToken));
  console.log('  ✅ All smoke test data deleted');

  console.log('\n🎉  M1-010 Contacts smoke test PASSED!\n');
}

main().catch((err: unknown) => {
  console.error('\n❌  Smoke test FAILED:', err);
  process.exitCode = 1;
});
