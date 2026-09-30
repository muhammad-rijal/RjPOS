import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(__dirname, '../.env') });
config();
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';
const prisma = new PrismaClient();

async function runDeleteRestrictTests() {
  console.log('🧪 Testing FOREIGN KEY ON DELETE RESTRICT enforcement...\n');
  let testPassCount = 0;
  let testTotal = 0;

  // Test 1: Attempt to delete an Organization that has dependent records
  testTotal++;
  try {
    const org = await prisma.organization.findFirst();
    if (org) {
      await prisma.organization.delete({ where: { id: org.id } });
      console.error('❌ Test 1 FAILED: Organization was deleted despite having dependent records!');
    }
  } catch (err: any) {
    if (err.code === 'P2003' || err.message?.includes('Foreign key constraint violated') || err.message?.includes('foreign key constraint')) {
      console.log('✅ Test 1 PASSED: Attempting to delete Organization with dependent records was BLOCKED by ON DELETE RESTRICT (P2003).');
      testPassCount++;
    } else {
      console.warn('⚠️ Test 1 Error:', err.message);
    }
  }

  // Test 2: Attempt to delete a Product that has SalesOrderLines and StockBalances
  testTotal++;
  try {
    const prod = await prisma.product.findFirst({ where: { sku: 'SKT-CERAMIDE-30G' } });
    if (prod) {
      await prisma.product.delete({ where: { id: prod.id } });
      console.error('❌ Test 2 FAILED: Product was deleted despite having transaction references!');
    }
  } catch (err: any) {
    if (err.code === 'P2003' || err.message?.includes('Foreign key constraint violated') || err.message?.includes('foreign key constraint')) {
      console.log('✅ Test 2 PASSED: Attempting to delete Product referenced in transactions was BLOCKED by ON DELETE RESTRICT (P2003).');
      testPassCount++;
    } else {
      console.warn('⚠️ Test 2 Error:', err.message);
    }
  }

  // Test 3: Attempt to delete a Customer that has SalesOrders & CustomerDebts
  testTotal++;
  try {
    const cust = await prisma.customer.findFirst({ where: { code: 'CUST_WALKIN' } });
    if (cust) {
      await prisma.customer.delete({ where: { id: cust.id } });
      console.error('❌ Test 3 FAILED: Customer was deleted despite having orders!');
    }
  } catch (err: any) {
    if (err.code === 'P2003' || err.message?.includes('Foreign key constraint violated') || err.message?.includes('foreign key constraint')) {
      console.log('✅ Test 3 PASSED: Attempting to delete Customer referenced in sales orders was BLOCKED by ON DELETE RESTRICT (P2003).');
      testPassCount++;
    } else {
      console.warn('⚠️ Test 3 Error:', err.message);
    }
  }

  // Test 4: Attempt to delete an Outlet that has Warehouses and POS Sessions
  testTotal++;
  try {
    const outlet = await prisma.outlet.findFirst({ where: { code: 'GI_STORE' } });
    if (outlet) {
      await prisma.outlet.delete({ where: { id: outlet.id } });
      console.error('❌ Test 4 FAILED: Outlet was deleted despite having sessions/warehouses!');
    }
  } catch (err: any) {
    if (err.code === 'P2003' || err.message?.includes('Foreign key constraint violated') || err.message?.includes('foreign key constraint')) {
      console.log('✅ Test 4 PASSED: Attempting to delete Outlet referenced in sessions was BLOCKED by ON DELETE RESTRICT (P2003).');
      testPassCount++;
    } else {
      console.warn('⚠️ Test 4 Error:', err.message);
    }
  }

  // Test 5: Attempt to delete a SalesInvoice that has CustomerDebt & Allocations
  testTotal++;
  try {
    const inv = await prisma.salesInvoice.findFirst({ where: { customerDebts: { some: {} } } });
    if (inv) {
      await prisma.salesInvoice.delete({ where: { id: inv.id } });
      console.error('❌ Test 5 FAILED: SalesInvoice was deleted despite having customer debt!');
    }
  } catch (err: any) {
    if (err.code === 'P2003' || err.message?.includes('Foreign key constraint violated') || err.message?.includes('foreign key constraint')) {
      console.log('✅ Test 5 PASSED: Attempting to delete SalesInvoice referenced in AR Debt was BLOCKED by ON DELETE RESTRICT (P2003).');
      testPassCount++;
    } else {
      console.warn('⚠️ Test 5 Error:', err.message);
    }
  }

  console.log(`\n🎉 Results: ${testPassCount} / ${testTotal} ON DELETE RESTRICT constraint tests PASSED!`);
}

runDeleteRestrictTests().finally(() => prisma.$disconnect());
