const { PrismaClient } = require('../apps/api/dist/generated/prisma-rbac/client.js');
const prisma = new PrismaClient();

async function runTest() {
  console.log('=== Verifying ProductOutletPrice DB & Relations ===\n');

  const user = await prisma.user.findFirst();
  if (!user) throw new Error('No user found');
  const orgId = user.organizationId;

  const uom = await prisma.uom.findFirst({ where: { organizationId: orgId } });
  const outlets = await prisma.outlet.findMany({ where: { organizationId: orgId } });
  console.log(`Organization ID: ${orgId}`);
  console.log(`Outlets count: ${outlets.length}`);
  outlets.forEach(o => console.log(`  - Outlet ID: ${o.id}, Name: ${o.name}, Code: ${o.code}`));

  const testSku = `TEST-PRICING-${Date.now().toString().slice(-4)}`;
  const testCode = `CODE-${Date.now().toString().slice(-4)}`;

  // 1. Create Product
  console.log('\n[1] Creating test product...');
  const product = await prisma.product.create({
    data: {
      organizationId: orgId,
      code: testCode,
      name: 'Product Outlet Pricing Test',
      sku: testSku,
      baseUomId: uom.id,
      baseSellingPrice: 75000,
      basePurchasePrice: 50000,
    },
  });
  console.log(`  ✓ Created Product: ${product.name} (ID: ${product.id})`);

  // 2. Auto-seed outlet prices for all outlets
  console.log('\n[2] Seeding outlet prices for all outlets...');
  for (const ot of outlets) {
    await prisma.productOutletPrice.create({
      data: {
        productId: product.id,
        outletId: ot.id,
        sellingPrice: product.baseSellingPrice,
        purchasePrice: product.basePurchasePrice,
        valuationCost: product.basePurchasePrice,
        taxRate: 11,
        minStock: 10,
        maxStock: 200,
        isActive: true,
      },
    });
  }

  // 3. Fetch product including outletPrices and verify relations
  console.log('\n[3] Querying product with outletPrices relation...');
  const fetched = await prisma.product.findUnique({
    where: { id: product.id },
    include: {
      outletPrices: {
        include: { outlet: true },
      },
    },
  });
  console.log(`  ✓ Fetched product has ${fetched.outletPrices.length} outlet prices:`);
  fetched.outletPrices.forEach(op => {
    console.log(`    - Outlet: ${op.outlet.name} (${op.outlet.code}) | Selling: Rp ${op.sellingPrice} | Purchase: Rp ${op.purchasePrice} | ValCost: Rp ${op.valuationCost} | Active: ${op.isActive}`);
  });

  // 4. Update an outlet price
  console.log('\n[4] Updating outlet price for first outlet...');
  const firstOutlet = outlets[0];
  const updatedOp = await prisma.productOutletPrice.update({
    where: {
      productId_outletId: {
        productId: product.id,
        outletId: firstOutlet.id,
      },
    },
    data: {
      sellingPrice: 85000,
      valuationCost: 52000,
      isActive: false, // inactive for this outlet
    },
  });
  console.log(`  ✓ Updated: Selling=Rp ${updatedOp.sellingPrice}, ValCost=Rp ${updatedOp.valuationCost}, Active=${updatedOp.isActive}`);

  // 5. Cleanup
  console.log('\n[5] Cleaning up test product...');
  await prisma.productOutletPrice.deleteMany({ where: { productId: product.id } });
  await prisma.product.delete({ where: { id: product.id } });
  console.log('  ✓ Cleaned up.');

  console.log('\n=== ALL DATABASE TESTS PASSED! ===');
  await prisma.$disconnect();
}

runTest().catch(async (e) => {
  console.error('Test error:', e);
  await prisma.$disconnect();
  process.exit(1);
});
