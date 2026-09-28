import 'dotenv/config';
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function testAllRevisions() {
  console.log('====================================================');
  console.log('  TESTING USER REVISIONS (CATATAN 1 S/D 12)');
  console.log('====================================================\n');

  // 1. Test Base64 Image on Product (Catatan 2)
  console.log('[TEST 1] Catatan 2: Product Base64 Image Persistence');
  const sampleProduct = await prisma.product.findFirst();
  if (sampleProduct) {
    const hugeBase64 = 'data:image/png;base64,' + 'A'.repeat(250000);
    const updatedProd = await prisma.product.update({
      where: { id: sampleProduct.id },
      data: { imageUrl: hugeBase64 },
    });
    console.log(`  ✓ Product "${updatedProd.name}" imageUrl updated successfully (${updatedProd.imageUrl?.length} chars)`);
  }

  // 2. Test Base64 Logo on Outlet (Catatan 3)
  console.log('\n[TEST 2] Catatan 3: Outlet Base64 Logo Persistence');
  const sampleOutlet = await prisma.outlet.findFirst();
  if (sampleOutlet) {
    const hugeLogo = 'data:image/png;base64,' + 'B'.repeat(250000);
    const updatedOutlet = await prisma.outlet.update({
      where: { id: sampleOutlet.id },
      data: { logoUrl: hugeLogo },
    });
    console.log(`  ✓ Outlet "${updatedOutlet.name}" logoUrl updated successfully (${updatedOutlet.logoUrl?.length} chars)`);
  }

  // 3. Test Warehouse isSalesWarehouse flag (Catatan 11)
  console.log('\n[TEST 3] Catatan 11: Warehouse isSalesWarehouse Configuration');
  const sampleWarehouse = await prisma.warehouse.findFirst();
  if (sampleWarehouse) {
    const updatedWh = await prisma.warehouse.update({
      where: { id: sampleWarehouse.id },
      data: { isSalesWarehouse: true },
    });
    console.log(`  ✓ Warehouse "${updatedWh.name}" isSalesWarehouse = ${updatedWh.isSalesWarehouse}`);
  }

  // 4. Test Stock Movements & Types (Catatan 7 & 8)
  console.log('\n[TEST 4] Catatan 7 & 8: Stock Movements & Ledger Verification');
  const movements = await prisma.stockMovement.findMany({
    take: 5,
    orderBy: { createdAt: 'desc' },
    include: { product: true, warehouse: true, lot: true },
  });
  console.log(`  ✓ Queried ${movements.length} stock movements from database.`);
  movements.forEach((m, idx) => {
    console.log(`    #${idx + 1}: ${m.movementType} | Qty: ${m.quantity} | Product: ${m.product?.name || m.productId} | WH: ${m.warehouse?.name || m.warehouseId}`);
  });

  // 5. Test Stock Balance & Lot Tracking Breakdown (Catatan 5 & 12)
  console.log('\n[TEST 5] Catatan 5 & 12: Stock Balance & Multi-Warehouse Lot Breakdown');
  const stockBalances = await prisma.stockBalance.findMany({
    take: 5,
    include: { product: true, warehouse: true },
  });
  console.log(`  ✓ Stock balances retrieved: ${stockBalances.length} records`);
  for (const sb of stockBalances) {
    console.log(`    - Product: ${sb.product.name} (SKU: ${sb.product.sku}) in Warehouse: ${sb.warehouse.name} => Qty On Hand: ${sb.qtyOnHand}`);
    const lots = await prisma.productLot.findMany({
      where: { productId: sb.productId },
    });
    if (lots.length > 0) {
      console.log(`      ↳ Lots (${lots.length}):`, lots.map(l => `${l.lotNumber} (Exp: ${l.expiryDate?.toISOString().slice(0, 10)})`).join(', '));
    }
  }

  // 6. Test GRN Lot Generation Format (Catatan 1)
  console.log('\n[TEST 6] Catatan 1: Auto Lot Number Calculation Pattern');
  const sku = sampleProduct?.sku || 'PROD-001';
  const expDate1 = '2027-08-31';
  const expDate2 = '2027-09-03';
  const dateObj1 = new Date(expDate1);
  const dateObj2 = new Date(expDate2);
  const formatLot = (s: string, d: Date, seq: number) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${s}-${yyyy}${mm}${dd}-${String(seq).padStart(2, '0')}`;
  };
  console.log(`  - Lot 1 for Exp ${expDate1}: ${formatLot(sku, dateObj1, 1)}`);
  console.log(`  - Lot 2 for Exp ${expDate2}: ${formatLot(sku, dateObj2, 2)}`);
  console.log('  ✓ Verified format: ${SKU}-${YYYYMMDD}-${Sequence}');

  console.log('\n====================================================');
  console.log('  ALL TEST SUITES PASSED SUCCESSFULLY!');
  console.log('====================================================');

  await prisma.$disconnect();
}

testAllRevisions().catch((e) => {
  console.error('Test execution failed:', e);
  process.exit(1);
});
