/**
 * RjPOS Shared Test Fixtures Builder
 * Standardized test payload generators for integration and unit testing.
 */

export function buildUserFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    email: `test_user_${s}@rjpos.local`,
    displayName: `Test User ${s}`,
    password: 'Test.12345678',
    roleIds: [],
    ...overrides,
  };
}

export function buildRoleFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    code: `ROLE_TEST_${s}`,
    name: `Test Role ${s}`,
    permissionIds: [],
    ...overrides,
  };
}

export function buildCustomerFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    code: `CUST_TEST_${s}`,
    name: `Test Customer ${s}`,
    phone: `0812${s}6789`,
    email: `cust_${s}@test.local`,
    creditLimit: 1000000,
    ...overrides,
  };
}

export function buildSupplierFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    code: `SUPP_TEST_${s}`,
    name: `Test Supplier ${s}`,
    phone: `0211${s}6789`,
    email: `supp_${s}@test.local`,
    taxId: '12.345.678.9-000.000',
    ...overrides,
  };
}

export function buildProductFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    sku: `SKU_FIX_${s}`,
    barcode: `899${Date.now()}`,
    name: `Test Product ${s}`,
    basePrice: 15000,
    costPrice: 10000,
    isInventory: true,
    isActive: true,
    ...overrides,
  };
}

export function buildOutletFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    code: `OUT_FIX_${s}`,
    name: `Test Outlet ${s}`,
    address: 'Jl. Jendral Sudirman No. 123',
    phone: '0215551234',
    isActive: true,
    ...overrides,
  };
}

export function buildWarehouseFixture(overrides: Record<string, any> = {}) {
  const s = Date.now().toString().slice(-4);
  return {
    code: `WH_FIX_${s}`,
    name: `Test Warehouse ${s}`,
    outletId: null,
    isActive: true,
    ...overrides,
  };
}
