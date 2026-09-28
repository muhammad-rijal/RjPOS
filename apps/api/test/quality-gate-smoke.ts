/**
 * M1-016 Shared Configurations, CI Quality Gate, & Test Fixtures Smoke Test
 * Tests:
 *   1. Verification of Prettier, Husky commit hook, & GitHub Actions CI workflow files.
 *   2. Shared Test Fixtures builders validation.
 *
 * Usage:
 *   npx tsx apps/api/test/quality-gate-smoke.ts
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  buildCustomerFixture,
  buildOutletFixture,
  buildProductFixture,
  buildRoleFixture,
  buildSupplierFixture,
  buildUserFixture,
  buildWarehouseFixture,
} from './fixtures/test-fixtures';

async function main(): Promise<void> {
  console.log(`\n⚙️   Testing M1-016 Shared Configs, CI Quality Gate, & Test Fixtures...`);

  const rootDir = path.resolve(__dirname, '../../..');

  // 1. Verify Configuration Files
  console.log('\n  📁 Checking Shared Config & Quality Gate Files...');
  const filesToCheck = [
    '.prettierrc',
    '.prettierignore',
    'tsconfig.base.json',
    'scripts/pre-commit.js',
    '.husky/pre-commit',
    '.github/workflows/ci.yml',
  ];

  for (const relFile of filesToCheck) {
    const fullPath = path.join(rootDir, relFile);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Required quality gate configuration file missing: ${relFile}`);
    }
  }
  console.log('  ✅ Prettier, tsconfig.base.json, Husky pre-commit hook, & GitHub CI workflow present');

  // 2. Test Shared Test Fixtures Generators
  console.log('\n  🧪 Testing Shared Test Fixtures Generators...');

  const userFx = buildUserFixture({ displayName: 'Custom User' });
  if (!userFx.email.includes('@rjpos.local') || userFx.displayName !== 'Custom User') {
    throw new Error('User fixture generator failed');
  }

  const roleFx = buildRoleFixture();
  if (!roleFx.code.startsWith('ROLE_TEST_')) {
    throw new Error('Role fixture generator failed');
  }

  const custFx = buildCustomerFixture({ creditLimit: 2500000 });
  if (custFx.creditLimit !== 2500000 || !custFx.phone.startsWith('0812')) {
    throw new Error('Customer fixture generator failed');
  }

  const suppFx = buildSupplierFixture();
  if (!suppFx.taxId.includes('12.345.')) {
    throw new Error('Supplier fixture generator failed');
  }

  const prodFx = buildProductFixture({ basePrice: 20000 });
  if (prodFx.basePrice !== 20000 || !prodFx.sku.startsWith('SKU_FIX_')) {
    throw new Error('Product fixture generator failed');
  }

  const outletFx = buildOutletFixture();
  if (!outletFx.code.startsWith('OUT_FIX_')) {
    throw new Error('Outlet fixture generator failed');
  }

  const whFx = buildWarehouseFixture();
  if (!whFx.code.startsWith('WH_FIX_')) {
    throw new Error('Warehouse fixture generator failed');
  }

  console.log('  ✅ All 7 test fixture builders generated valid mock data structures');

  console.log('\n🎉  M1-016 Quality Gate & Shared Configs smoke test PASSED!\n');
}

main().catch((err) => {
  console.error('\n❌  Quality gate smoke test FAILED:', err);
  process.exit(1);
});
