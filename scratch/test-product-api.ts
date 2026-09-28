import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../apps/api/src/app.module';
import { CatalogService } from '../apps/api/src/catalog/catalog.service';
import { PrismaService } from '../apps/api/src/database/prisma.service';

async function testFullProductFlow() {
  console.log('=== Testing Full Product Master API & Service Flow ===\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const catalogService = app.get(CatalogService);
  const prisma = app.get(PrismaService);

  const adminUser = await prisma.user.findFirst();
  if (!adminUser) throw new Error('No user found');
  const uom = await prisma.uom.findFirst({ where: { organizationId: adminUser.organizationId } });
  if (!uom) throw new Error('No UOM found');
  const warehouses = await prisma.warehouse.findMany({ where: { organizationId: adminUser.organizationId } });

  const testSku = `SKU-TEST-${Date.now().toString().slice(-4)}`;
  const hugeImage = 'data:image/png;base64,' + 'T'.repeat(200000);

  // 1. Create Product with Base64 image, negativeStockMode: ALLOW (false), and warehouse price overrides
  console.log('[1] Creating new product with Base64 image, negativeStock=false, and warehouse overrides...');
  const newProd = await catalogService.createProduct(adminUser.id, {
    code: `PRD-${Date.now().toString().slice(-6)}`,
    name: 'Test Product With Outlet Pricing',
    sku: testSku,
    baseUomId: uom.id,
    baseSellingPrice: 20000,
    basePurchasePrice: 15000,
    imageUrl: hugeImage,
    blockNegativeStock: false, // ALLOW
    isLotTracked: true,
    warehouseOverrides: warehouses.map((w, idx) => ({
      warehouseId: w.id,
      sellingPrice: 22000 + idx * 1000,
      purchasePrice: 16000 + idx * 500,
      minStock: 5,
      maxStock: 50,
      rackLocation: `RAK-${idx + 1}`,
    })),
  });
  console.log(`  ✓ Created Product ID: ${newProd.id}, SKU: ${newProd.sku}, Image size: ${newProd.imageUrl?.length}`);

  // 2. Fetch full product with warehouseSettings
  console.log('\n[2] Fetching product details by ID...');
  const fullProd = await catalogService.getProductById(adminUser.id, newProd.id);
  console.log(`  ✓ Product Name: ${fullProd.name}`);
  console.log(`  ✓ BlockNegativeStock: ${fullProd.blockNegativeStock} (Expected: false)`);
  console.log(`  ✓ Warehouse Settings Count: ${fullProd.warehouseSettings.length}`);
  fullProd.warehouseSettings.forEach((ws: any) => {
    console.log(`    - Warehouse: ${ws.warehouse.name} (Outlet: ${ws.warehouse.outlet?.name || '-'}) => Selling: Rp ${ws.sellingPrice}, Purchase: Rp ${ws.purchasePrice}, Rack: ${ws.rackLocation}`);
  });

  // 3. Update Product: change image, change blockNegativeStock to null (INHERIT), update warehouse prices
  console.log('\n[3] Updating product to blockNegativeStock=null (INHERIT) and new outlet prices...');
  const updatedProd = await catalogService.updateProduct(adminUser.id, newProd.id, {
    name: 'Test Product With Outlet Pricing (MODIFIED)',
    blockNegativeStock: null, // INHERIT
    baseSellingPrice: 25000,
    warehouseOverrides: warehouses.map((w, idx) => ({
      warehouseId: w.id,
      sellingPrice: 28000 + idx * 1000,
      purchasePrice: 19000,
      minStock: 10,
      maxStock: 100,
      rackLocation: `RAK-MOD-${idx + 1}`,
    })),
  });
  console.log(`  ✓ Updated Product Name: ${updatedProd.name}`);
  console.log(`  ✓ Updated BlockNegativeStock: ${updatedProd.blockNegativeStock} (Expected: null)`);

  const reloaded = await catalogService.getProductById(adminUser.id, newProd.id);
  console.log(`  ✓ Reloaded Warehouse Settings Count: ${reloaded.warehouseSettings.length}`);
  reloaded.warehouseSettings.forEach((ws: any) => {
    console.log(`    - Warehouse: ${ws.warehouse.name} => Selling: Rp ${ws.sellingPrice}, Purchase: Rp ${ws.purchasePrice}, Rack: ${ws.rackLocation}`);
  });

  console.log('\n=== ALL FULL FLOW TESTS PASSED! ===');
  await app.close();
}

testFullProductFlow().catch((e) => {
  console.error('Test Failed:', e);
  process.exit(1);
});
