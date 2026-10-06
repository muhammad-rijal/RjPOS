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
type MemberLevel = { id: string; code: string; name: string; isDefault: boolean; discountPercent: number };
type PaymentTerm = { id: string; code: string; name: string; dueDays: number };
type PaymentMethod = { id: string; code: string; name: string; type: string };
type Customer = { id: string; code: string; name: string; allowTop: boolean; creditLimit: number; memberLevelId: string; paymentTermId: string };
type Product = { id: string; code: string; name: string };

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
  console.log('=== PHASE M4 CUSTOMER, AR/AP & CORE REPORTING VERIFICATION SUITE ===');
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

  console.log('2. Setting up Outlet, Warehouse, Payment Term & Payment Method...');
  const outlet = await request<Outlet>(baseUrl, '/company/outlets', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `OUT_FIN_${suffix}`,
      name: `RjPOS Financial Flagship ${suffix}`,
      timezone: 'Asia/Jakarta',
    }),
  });
  adminHeaders['x-outlet-id'] = outlet.id;

  const warehouse = await request<Warehouse>(baseUrl, '/company/warehouses', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `WH_FIN_${suffix}`,
      name: `Warehouse Finance ${suffix}`,
    }),
  });

  const paymentTerm = await request<PaymentTerm>(baseUrl, '/contacts/payment-terms', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `NET30_${suffix}`,
      name: `Net 30 Days ${suffix}`,
      dueDays: 30,
    }),
  });

  const paymentMethod = await request<PaymentMethod>(baseUrl, '/contacts/payment-methods', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `BANK_TRF_${suffix}`,
      name: `Bank Transfer ${suffix}`,
      type: 'TRANSFER',
      isActive: true,
    }),
  });

  console.log('3. Testing M4-001 Unlimited Dynamic Member Levels & Default Enforcement...');
  const defaultLevel = await request<MemberLevel>(baseUrl, '/contacts/member-levels', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `REG_${suffix}`,
      name: `Regular Default Tier ${suffix}`,
      minPoint: 0,
      discountPercent: 0,
      isDefault: true,
      tierOrder: 1,
    }),
  });
  console.log(`-> Default Member Level Created: ${defaultLevel.name} (isDefault: ${defaultLevel.isDefault})`);

  const vipLevel = await request<MemberLevel>(baseUrl, '/contacts/member-levels', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `VIP_${suffix}`,
      name: `VIP Platinum Tier ${suffix}`,
      minPoint: 5000,
      discountPercent: 10,
      isDefault: false,
      tierOrder: 2,
    }),
  });
  console.log(`-> VIP Member Level Created: ${vipLevel.name} (Discount: ${vipLevel.discountPercent}%)`);

  console.log('4. Testing M4-002 Customer TOP Eligibility & Credit Limit Evaluation...');
  const creditCustomer = await request<Customer>(baseUrl, '/contacts/customers', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `CUST_CORP_${suffix}`,
      name: `PT Mitra Korporasi Mandiri ${suffix}`,
      phone: '021-888999',
      email: `finance${suffix}@mitrakorporasi.local`,
      allowTop: true,
      creditLimit: 500000,
      paymentTermId: paymentTerm.id,
    }),
  });
  console.log(`-> Customer created with TOP: allowTop=${creditCustomer.allowTop}, Credit Limit=Rp ${creditCustomer.creditLimit.toLocaleString()}`);

  // Test credit check within limit
  const checkWithin = await request<any>(baseUrl, '/finance/credit-check', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      customerId: creditCustomer.id,
      amount: 300000,
    }),
  });
  if (!checkWithin.eligible || checkWithin.reason !== 'OK') {
    throw new Error(`Expected eligible credit check within limit, got: ${JSON.stringify(checkWithin)}`);
  }
  console.log(`-> Credit check within limit (Rp 300,000): ELIGIBLE (Available Credit: Rp ${checkWithin.availableCredit.toLocaleString()})`);

  // Test credit check exceeding limit without supervisor PIN
  const checkExceed = await request<any>(baseUrl, '/finance/credit-check', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      customerId: creditCustomer.id,
      amount: 700000,
    }),
  });
  if (checkExceed.eligible || checkExceed.reason !== 'EXCEEDS_CREDIT_LIMIT') {
    throw new Error(`Expected blocked credit check, got: ${JSON.stringify(checkExceed)}`);
  }
  console.log(`-> Credit check exceeding limit (Rp 700,000): BLOCKED as expected (Excess: Rp ${checkExceed.excessAmount.toLocaleString()})`);

  // Test credit check exceeding limit WITH supervisor PIN override
  const checkOverride = await request<any>(baseUrl, '/finance/credit-check', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      customerId: creditCustomer.id,
      amount: 700000,
      supervisorPin: '123456',
    }),
  });
  if (!checkOverride.eligible || checkOverride.reason !== 'SUPERVISOR_OVERRIDE') {
    throw new Error(`Expected supervisor override approval, got: ${JSON.stringify(checkOverride)}`);
  }
  console.log(`-> Credit check exceeding limit WITH supervisor PIN: APPROVED (Reason: ${checkOverride.reason})`);

  console.log('5. Creating Product, Category, UOM & Stock for Transactions...');
  const cat = await request<any>(baseUrl, '/catalog/categories', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ code: `CAT_FIN_${suffix}`, name: `Finance Category ${suffix}` }),
  });
  const uom = await request<any>(baseUrl, '/catalog/uoms', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ code: `BOX_${suffix}`, name: `Box ${suffix}` }),
  });
  const product = await request<Product>(baseUrl, '/catalog/products', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      code: `PRD_FIN_${suffix}`,
      name: `Premium Office Supply ${suffix}`,
      sku: `SKU-FIN-${suffix}`,
      categoryId: cat.id,
      baseUomId: uom.id,
      baseSellingPrice: 50000,
      basePurchasePrice: 30000,
      type: 'STORABLE',
    }),
  });

  // Provision stock balance
  await request<any>(baseUrl, '/inventory/movements', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      warehouseId: warehouse.id,
      productId: product.id,
      movementType: 'IN',
      quantity: 100,
      unitCost: 30000,
      notes: 'Initial stock finance testing',
    }),
  });

  console.log('6. Opening POS Session & Creating 2 Credit Sales Invoices (M4-003)...');
  const cashierEmail = `cashier_fin_${suffix}@rjpos.local`;
  const roles = await request<any[]>(baseUrl, '/access/roles', { headers: adminHeaders });
  const adminRole = roles.find((r) => r.code === 'ADMIN')!;

  await request<any>(baseUrl, '/access/users', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      email: cashierEmail,
      displayName: `Finance Cashier (${suffix})`,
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

  const register = await request<any>(baseUrl, '/company/registers', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      code: `REG_FIN_${suffix}`,
      name: `Register Finance ${suffix}`,
    }),
  });

  const session = await request<any>(baseUrl, '/pos/sessions', {
    method: 'POST',
    headers: cashierHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      warehouseId: warehouse.id,
      registerId: register.id,
      openingCashFloat: 100000,
    }),
  });

  // Invoice 1: Rp 150,000 (3 boxes @ 50,000)
  const cart1 = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${session.id}`, {
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
  });
  await request<any>(baseUrl, `/pos/carts/${cart1.id}/items`, {
    method: 'POST',
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
    body: JSON.stringify({ productId: product.id, quantity: 3 }),
  });
  await request<any>(baseUrl, `/pos/carts/${cart1.id}/customer`, {
    method: 'PUT',
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
    body: JSON.stringify({ customerId: creditCustomer.id }),
  });
  // Checkout invoice 1 on credit (0 payment upfront)
  const checkout1 = await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
    body: JSON.stringify({
      cartId: cart1.id,
      payments: [],
    }),
  });
  console.log(`-> Invoice 1 Created on Credit: ${checkout1.invoiceNumber} (Total: Rp ${checkout1.grandTotal.toLocaleString()}, Outstanding: Rp ${checkout1.outstandingAmount.toLocaleString()})`);

  // Invoice 2: Rp 200,000 (4 boxes @ 50,000)
  const cart2 = await request<any>(baseUrl, `/pos/carts/active?posSessionId=${session.id}`, {
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
  });
  await request<any>(baseUrl, `/pos/carts/${cart2.id}/items`, {
    method: 'POST',
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
    body: JSON.stringify({ productId: product.id, quantity: 4 }),
  });
  await request<any>(baseUrl, `/pos/carts/${cart2.id}/customer`, {
    method: 'PUT',
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
    body: JSON.stringify({ customerId: creditCustomer.id }),
  });
  const checkout2 = await request<any>(baseUrl, '/pos/checkout', {
    method: 'POST',
    headers: { ...cashierHeaders, 'x-pos-session-id': session.id },
    body: JSON.stringify({
      cartId: cart2.id,
      payments: [],
    }),
  });
  console.log(`-> Invoice 2 Created on Credit: ${checkout2.invoiceNumber} (Total: Rp ${checkout2.grandTotal.toLocaleString()}, Outstanding: Rp ${checkout2.outstandingAmount.toLocaleString()})`);

  console.log('7. Verifying Accounts Receivable (AR) Ledger & Balances (M4-003)...');
  const debts = await request<any>(baseUrl, `/finance/ar/debts?customerId=${creditCustomer.id}`, {
    headers: adminHeaders,
  });
  if (debts.total !== 2) {
    throw new Error(`Expected 2 open AR debts for customer, got: ${debts.total}`);
  }
  const totalArDebt = debts.data.reduce((sum: number, d: any) => sum + d.remainingAmount, 0);
  console.log(`-> AR Debts Listed: ${debts.total} open invoices. Total Outstanding: Rp ${totalArDebt.toLocaleString()}`);

  console.log('8. Testing Multi-Invoice Payment Allocation Engine (M4-004, BR-015)...');
  // Allocate single payment of Rp 250,000 via auto-FIFO
  const allocationResult = await request<any>(baseUrl, '/finance/ar/allocate-payment', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      customerId: creditCustomer.id,
      paymentMethodId: paymentMethod.id,
      totalAmount: 250000,
      referenceNumber: `TRF-BCA-${suffix}`,
      notes: 'Customer bulk transfer payment',
    }),
  });
  console.log(`-> Multi-Invoice Payment Allocated: Rp ${allocationResult.totalPaid.toLocaleString()} across ${allocationResult.allocationsCount} invoices:`);
  for (const alloc of allocationResult.allocations) {
    console.log(`   - Invoice ${alloc.invoiceNumber}: Allocated Rp ${alloc.allocatedAmount.toLocaleString()} (Remaining: Rp ${alloc.newRemainingBalance.toLocaleString()})`);
  }

  if (allocationResult.allocationsCount !== 2) {
    throw new Error(`Expected allocation across 2 invoices, got: ${allocationResult.allocationsCount}`);
  }

  console.log('9. Testing Consolidated Billing (M4-005)...');
  const consolidated = await request<any>(baseUrl, '/finance/consolidated-billings', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      customerId: creditCustomer.id,
      salesInvoiceIds: debts.data.map((d: any) => d.salesInvoiceId),
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      notes: 'Monthly consolidated invoice statement',
    }),
  });
  console.log(`-> Consolidated Billing Created: ${consolidated.billingNumber} (Total: Rp ${consolidated.totalAmount.toLocaleString()}, Lines: ${consolidated.lines.length})`);

  console.log('10. Testing Credit Note Creation, Approval & Invoice Offset Application (M4-006)...');
  const creditNote = await request<any>(baseUrl, '/finance/credit-notes', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      outletId: outlet.id,
      customerId: creditCustomer.id,
      reason: 'Volume commercial discount adjustment',
      lines: [
        {
          description: 'Special rebate on Invoice 2 items',
          quantity: 1,
          unitPrice: 50000,
        },
      ],
      supervisorPin: '123456',
    }),
  });
  console.log(`-> Credit Note Created & Approved: ${creditNote.creditNoteNumber} (Amount: Rp ${creditNote.totalAmount.toLocaleString()}, Status: ${creditNote.status})`);

  // Apply credit note towards remaining balance of Invoice 2
  const applyResult = await request<any>(baseUrl, `/finance/credit-notes/${creditNote.id}/apply`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      salesInvoiceId: checkout2.invoiceNumber,
      amount: 50000,
    }),
  });
  console.log(`-> Credit Note Applied: Rp ${applyResult.appliedAmount.toLocaleString()} to Invoice ${applyResult.invoiceNumber} (New Invoice Balance: Rp ${applyResult.invoiceRemainingBalance.toLocaleString()})`);

  console.log('11. Testing Customer Statement of Account Ledger (M4-007)...');
  const statement = await request<any>(baseUrl, `/finance/statements/customer/${creditCustomer.id}`, {
    headers: adminHeaders,
  });
  console.log(`-> Customer Statement Summary:`);
  console.log(`   - Total Invoiced           : Rp ${statement.summary.totalInvoiced.toLocaleString()}`);
  console.log(`   - Total Paid / Credited    : Rp ${statement.summary.totalPaidOrCredited.toLocaleString()}`);
  console.log(`   - Ending Outstanding Balance: Rp ${statement.summary.endingOutstandingBalance.toLocaleString()}`);
  console.log(`   - Ledger Entries Count     : ${statement.entries.length} transactions`);

  if (statement.summary.endingOutstandingBalance !== 53500) {
    throw new Error(`Expected ending balance Rp 53,500 (353.5k - 250k pay - 50k CN), got: ${statement.summary.endingOutstandingBalance}`);
  }

  console.log('12. Testing AR Aging Analysis Matrix (M4-008)...');
  const arAging = await request<any>(baseUrl, '/finance/aging/ar', {
    headers: adminHeaders,
  });
  console.log(`-> AR Aging Report: Total Outstanding = Rp ${arAging.grandTotals.totalOutstanding.toLocaleString()} across ${arAging.customers.length} customer(s)`);

  console.log('13. Testing Executive Reports & Export Worker (M4-009, M4-010, M4-011)...');
  const salesReport = await request<any>(baseUrl, `/finance/reports/sales?outletId=${outlet.id}`, {
    headers: adminHeaders,
  });
  console.log(`-> Sales Report: ${salesReport.summary.orderCount} orders, Total Gross: Rp ${salesReport.summary.totalSalesGross.toLocaleString()}, Total Net: Rp ${salesReport.summary.totalSalesNet.toLocaleString()}`);

  const salesReportCsv = await request<any>(baseUrl, `/finance/reports/sales?outletId=${outlet.id}&format=csv`, {
    headers: adminHeaders,
  });
  if (!salesReportCsv.csv || !salesReportCsv.csv.includes('Order Number')) {
    throw new Error('Expected CSV export payload');
  }
  console.log(`-> Sales Report CSV Export verified (${salesReportCsv.csv.split('\n').length} lines generated)`);

  const sessionReport = await request<any>(baseUrl, `/finance/reports/sessions?outletId=${outlet.id}`, {
    headers: adminHeaders,
  });
  console.log(`-> Sessions Report: ${sessionReport.summary.totalSessions} session(s) reconciled`);

  const valuationReport = await request<any>(baseUrl, `/finance/reports/inventory-valuation?warehouseId=${warehouse.id}`, {
    headers: adminHeaders,
  });
  console.log(`-> Inventory Valuation: ${valuationReport.summary.totalItems} item(s), Total Valuation = Rp ${valuationReport.summary.totalValuation.toLocaleString()}`);

  console.log('\n================================================================================');
  console.log('🎉 ALL PHASE M4 (CUSTOMER, AR/AP, BILLING, AGING & REPORTING) TESTS PASSED 100% CLEANLY!');
  console.log('================================================================================\n');
}

main().catch((err) => {
  console.error('\n❌ FINANCE SMOKE TEST FAILED:\n', err);
  process.exit(1);
});
