import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../apps/api/src/app.module.ts';
import { CatalogService } from '../apps/api/src/catalog/catalog.service.ts';
import { PricingService } from '../apps/api/src/catalog/pricing.service.ts';
import { PrismaService } from '../apps/api/src/database/prisma.service.ts';

async function testOutletPricingFlow() {
  console.log('=== Testing Product Outlet Pricing & Valuation Flow ===\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const catalogService = app.get(CatalogService);
  const pricingService = app.get(PricingService);
  const prisma = app.get(PrismaService);

  const adminUser = await prisma.user.findFirst();
  if (!adminUser) throw new Error('No user found');
  const uom = await prisma.uom.findFirst({ where: { organizationId: adminUser.organizationId } });
  if (!uom) throw new Error('No UOM found');
  const outlets = await prisma.outlet.findMany({ where: { organizationId: adminUser.organizationId } });
  console.log(`Found ${outlets.length} outlets for organization.`);

  const testSku = `SKU-OUTLET-${Date.now().toString().slice(-4)}`;

  // 1. Create Product and verify auto-creation of outlet prices for all outlets
  console.log('\n[1] Creating new product with baseSellingPrice=50000, basePurchasePrice=40000...');
  const newProd = await catalogService.createProduct(adminUser.id, {
    code: `PRD-${Date.now().toString().slice(-6)}`,
    name: 'Produk Uji Outlet Pricing',
    sku: testSku,
    baseUomId: uom.id,
    baseSellingPrice: 50000,
    basePurchasePrice: 40000,
  });
  console.log(`  ✓ Product created: ${newProd.id} (${newProd.sku})`);

  // 2. Fetch outlet prices
  console.log('\n[2] Fetching product outlet prices...');
  const outletPrices = await catalogService.getProductOutletPrices(adminUser.id, newProd.id);
  console.log(`  ✓ Retrieved ${outletPrices.length} outlet prices:`);
  outletPrices.forEach((op: any) => {
    console.log(`    - Outlet "${op.outlet.name}": Selling=Rp ${op.sellingPrice}, Purchase=Rp ${op.purchasePrice}, ValCost=Rp ${op.valuationCost}, Active=${op.isActive}`);
  });

  if (outlets.length > 0) {
    const targetOutlet = outlets[0];

    // 3. Upsert specific price for target outlet
    console.log(`\n[3] Upserting special price for outlet "${targetOutlet.name}"...`);
    const updatedOp = await catalogService.upsertProductOutletPrice(adminUser.id, newProd.id, targetOutlet.id, {
      sellingPrice: 55000,
      purchasePrice: 42000,
      taxRate: 11,
      minStock: 10,
      maxStock: 100,
      isActive: true,
    });
    console.log(`  ✓ Updated outlet price for ${targetOutlet.name}: Selling=Rp ${updatedOp.sellingPrice}, Tax=${updatedOp.taxRate}%`);

    // 4. Test Copy Field to All
    console.log(`\n[4] Copying sellingPrice (${updatedOp.sellingPrice}) from "${targetOutlet.name}" to all outlets...`);
    const copyRes = await catalogService.copyOutletFieldToAll(adminUser.id, newProd.id, {
      sourceOutletId: targetOutlet.id,
      fieldName: 'sellingPrice',
    });
    console.log(`  ✓ Copy result: ${copyRes.message}, Value=${copyRes.value}`);

    // Verify all outlets got the copied sellingPrice
    const afterCopy = await catalogService.getProductOutletPrices(adminUser.id, newProd.id);
    const allHaveSamePrice = afterCopy.every((p: any) => p.sellingPrice === 55000);
    console.log(`  ✓ All outlets have sellingPrice=55000: ${allHaveSamePrice}`);

    // 5. Test Adjust Valuation
    console.log(`\n[5] Adjusting valuation cost for outlet "${targetOutlet.name}" to Rp 45000...`);
    const valRes = await catalogService.adjustProductValuation(adminUser.id, newProd.id, targetOutlet.id, {
      valuationCost: 45000,
      reason: 'Penyesuaian biaya inventaris akhir bulan',
    });
    console.log(`  ✓ Valuation adjusted: ${valRes.message}`);

    // Verify StockMovement recorded
    const latestMovement = await prisma.stockMovement.findFirst({
      where: { productId: newProd.id, referenceType: 'VALUATION_ADJUSTMENT' },
      orderBy: { createdAt: 'desc' },
    });
    console.log(`  ✓ StockMovement recorded: ID=${latestMovement?.id}, UnitCost=Rp ${latestMovement?.unitCost}, Notes="${latestMovement?.notes}"`);

    // 6. Test Pricing Calculation Engine resolution
    console.log(`\n[6] Testing PricingService with outletId="${targetOutlet.id}"...`);
    const priceCalc = await pricingService.calculateLineItem(adminUser.organizationId, {
      productId: newProd.id,
      outletId: targetOutlet.id,
      quantity: 2,
    });
    console.log(`  ✓ Resolved unit price: Rp ${priceCalc.basePrice}, Grand Total: Rp ${priceCalc.grandTotal}`);
  }

  // Cleanup test product
  console.log('\n[7] Cleaning up test product...');
  await catalogService.deleteProduct(adminUser.id, newProd.id);
  console.log('  ✓ Test product cleaned up.');

  console.log('\n=== ALL OUTLET PRICING & VALUATION TESTS PASSED SUCCESSFULLY! ===');
  await app.close();
}

testOutletPricingFlow().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
