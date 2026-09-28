import 'dotenv/config';
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function testProductUpdate() {
  console.log('--- Testing Product Update Scenarios ---');

  const product = await prisma.product.findFirst();
  if (!product) {
    console.log('No product found to test.');
    return;
  }

  console.log('Testing on product:', product.id, product.name);

  // Scenario 1: Update with empty strings (common frontend issue when category/brand/barcode is blank)
  try {
    const hugeImage = 'data:image/jpeg;base64,' + 'Z'.repeat(300000);
    const updated = await prisma.product.update({
      where: { id: product.id },
      data: {
        name: product.name + ' (Updated)',
        barcode: null, // should be null, not ""
        categoryId: null, // should be null, not ""
        brandId: null, // should be null, not ""
        imageUrl: hugeImage,
        blockNegativeStock: false, // ALLOW
        baseSellingPrice: 50000,
        basePurchasePrice: 35000,
      },
    });
    console.log('✓ Scenario 1: Product update with nulls & huge Base64 image succeeded! Image length:', updated.imageUrl?.length);
  } catch (err: any) {
    console.error('✗ Scenario 1 Failed:', err.message);
  }

  // Scenario 2: Test blockNegativeStock = null (INHERIT / FOLLOW_GENERAL_SETTING)
  try {
    const updated2 = await prisma.product.update({
      where: { id: product.id },
      data: {
        blockNegativeStock: null,
      },
    });
    console.log('✓ Scenario 2: blockNegativeStock = null (Inherit) succeeded! Value:', updated2.blockNegativeStock);
  } catch (err: any) {
    console.error('✗ Scenario 2 Failed:', err.message);
  }

  // Scenario 3: Test ProductWarehouse override creation
  const warehouse = await prisma.warehouse.findFirst();
  if (warehouse) {
    try {
      const pw = await prisma.productWarehouse.upsert({
        where: {
          productId_warehouseId: {
            productId: product.id,
            warehouseId: warehouse.id,
          },
        },
        create: {
          productId: product.id,
          warehouseId: warehouse.id,
          sellingPrice: 55000,
          purchasePrice: 38000,
          minStock: 10,
          maxStock: 100,
          rackLocation: 'RAK-A1',
        },
        update: {
          sellingPrice: 55000,
          purchasePrice: 38000,
          minStock: 10,
          maxStock: 100,
          rackLocation: 'RAK-A1',
        },
      });
      console.log(`✓ Scenario 3: ProductWarehouse for WH "${warehouse.name}" succeeded! Selling Price:`, pw.sellingPrice);
    } catch (err: any) {
      console.error('✗ Scenario 3 Failed:', err.message);
    }
  }

  await prisma.$disconnect();
}

testProductUpdate().catch(console.error);
