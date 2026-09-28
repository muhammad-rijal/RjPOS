import { OutletAccessService } from '../src/auth/outlet-access.guard';
import type { AuthenticatedUser } from '../src/auth/jwt-auth.guard';

async function runOutletIsolationTests() {
  console.log('🚀 Starting Multi-Outlet & Data Isolation Security Verification...\n');

  const mockPrisma: any = {
    userOutletAccess: { findUnique: async () => null },
    user: { findUnique: async () => null },
  };
  const outletService = new OutletAccessService(mockPrisma);

  // 1. Mock Users
  const userSingleOutlet: AuthenticatedUser = {
    sub: 'user-single',
    email: 'kasir.jakarta@rjpos.local',
    organizationId: 'org-main',
    isSuperAdmin: false,
    allowedOutletIds: ['outlet-jakarta'],
    activeOutletId: 'outlet-jakarta',
  };

  const userMultiOutlet: AuthenticatedUser = {
    sub: 'user-multi',
    email: 'manager.regional@rjpos.local',
    organizationId: 'org-main',
    isSuperAdmin: false,
    allowedOutletIds: ['outlet-jakarta', 'outlet-bandung'],
    activeOutletId: 'outlet-jakarta',
  };

  const userSuperAdmin: AuthenticatedUser = {
    sub: 'user-admin',
    email: 'owner@rjpos.local',
    organizationId: 'org-main',
    isSuperAdmin: true,
    allowedOutletIds: [],
    activeOutletId: 'outlet-jakarta',
  };

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // --- Test Case 1: Single-outlet user trying to read unauthorized outlet ---
  try {
    await outletService.assertOutletAccess(userSingleOutlet, 'outlet-bandung');
    assert(false, 'Single-outlet user should be FORBIDDEN from accessing outlet-bandung');
  } catch (err: any) {
    assert(err.status === 403, 'Single-outlet user blocked with 403 Forbidden when requesting unauthorized outlet-bandung');
  }

  // --- Test Case 2: Single-outlet user reading allowed outlet ---
  try {
    const result = await outletService.assertOutletAccess(userSingleOutlet, 'outlet-jakarta');
    assert(result === true, 'Single-outlet user allowed access to assigned outlet-jakarta');
  } catch {
    assert(false, 'Single-outlet user should be permitted on assigned outlet-jakarta');
  }

  // --- Test Case 3: Single-outlet user trying to write transaction for unauthorized outlet ---
  try {
    outletService.resolveWriteOutlet(userSingleOutlet, 'outlet-bandung');
    assert(false, 'Single-outlet user should NOT be able to write transactions for outlet-bandung');
  } catch (err: any) {
    assert(err.status === 403, 'Single-outlet user write to unauthorized outlet rejected with 403');
  }

  // --- Test Case 4: Single-outlet user write defaulting to activeOutletId ---
  const writeOutlet = outletService.resolveWriteOutlet(userSingleOutlet);
  assert(writeOutlet === 'outlet-jakarta', 'Single-outlet user write resolves to activeOutletId: outlet-jakarta');

  // --- Test Case 5: Multi-outlet user accessing assigned outlets ---
  const canAccessJkt = await outletService.assertOutletAccess(userMultiOutlet, 'outlet-jakarta');
  const canAccessBdg = await outletService.assertOutletAccess(userMultiOutlet, 'outlet-bandung');
  assert(canAccessJkt && canAccessBdg, 'Multi-outlet user allowed access to both outlet-jakarta and outlet-bandung');

  // --- Test Case 6: Multi-outlet user accessing non-assigned outlet ---
  try {
    await outletService.assertOutletAccess(userMultiOutlet, 'outlet-surabaya');
    assert(false, 'Multi-outlet user should be FORBIDDEN from accessing outlet-surabaya');
  } catch (err: any) {
    assert(err.status === 403, 'Multi-outlet user blocked with 403 when requesting outlet-surabaya');
  }

  // --- Test Case 7: Multi-outlet user switching active write context ---
  const multiWriteJkt = outletService.resolveWriteOutlet(userMultiOutlet, 'outlet-jakarta');
  const multiWriteBdg = outletService.resolveWriteOutlet(userMultiOutlet, 'outlet-bandung');
  assert(multiWriteJkt === 'outlet-jakarta' && multiWriteBdg === 'outlet-bandung', 'Multi-outlet user can create transactions in either assigned outlet');

  // --- Test Case 8: Read scope where clause generation ---
  const singleWhere = outletService.getReadOutletWhere(userSingleOutlet);
  assert(JSON.stringify(singleWhere) === JSON.stringify({ in: ['outlet-jakarta'] }), 'Single user read scope strictly equals assigned outlet list');

  const multiWhere = outletService.getReadOutletWhere(userMultiOutlet);
  assert(JSON.stringify(multiWhere) === JSON.stringify({ in: ['outlet-jakarta', 'outlet-bandung'] }), 'Multi-user read scope filters across all allowed outlets');

  const specificWhere = outletService.getReadOutletWhere(userMultiOutlet, 'outlet-bandung');
  assert(specificWhere === 'outlet-bandung', 'Specific query filter validated and resolved');

  // --- Test Case 9: SuperAdmin bypass ---
  const adminAccess = await outletService.assertOutletAccess(userSuperAdmin, 'outlet-surabaya');
  assert(adminAccess === true, 'SuperAdmin can access any outlet in organization');

  console.log(`\n📊 Verification Summary: ${passed} Passed, ${failed} Failed\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runOutletIsolationTests().catch((e) => {
  console.error('Fatal error running outlet isolation smoke test:', e);
  process.exit(1);
});
