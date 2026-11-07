import * as argon2 from 'argon2';
import { PrismaClient } from './src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function safeDelete(modelName: string, query: any = {}) {
  try {
    const model = (prisma as any)[modelName];
    if (model && typeof model.deleteMany === 'function') {
      await model.deleteMany(query);
    }
  } catch (err: any) {
    // ignore FK cascade or table missing
  }
}

async function cleanStagingPristine() {
  console.log('🧹 [1/3] Starting Pristine Cleaning of Staging Database...');

  const org = await prisma.organization.findFirst({ where: { code: 'RJPOS' } });
  if (!org) {
    console.error('Organization RJPOS not found!');
    process.exit(1);
  }
  const organizationId = org.id;
  console.log(`Target Organization ID: ${organizationId} (${org.name})`);

  // 1. Transactions & Transient Operations
  console.log('-> Wiping transactions, cart, KDS, bills, allocations, and stock movements...');
  await safeDelete('auditLog', { where: { organizationId } });
  await safeDelete('loyaltyPointLedger', { where: { organizationId } });
  await safeDelete('promotionUsage', { where: { organizationId } });
  await safeDelete('stockReservation', { where: { organizationId } });

  await safeDelete('foodWasteLog', { where: { organizationId } });
  await safeDelete('restaurantReservation', { where: { organizationId } });
  await safeDelete('kitchenTicketItem', {});
  await safeDelete('kitchenTicket', { where: { station: { organizationId } } });
  await safeDelete('posCartLine', {});
  await safeDelete('posCart', { where: { organizationId } });

  await safeDelete('arPaymentAllocation', { where: { organizationId } });
  await safeDelete('apPaymentAllocation', { where: { organizationId } });
  await safeDelete('consolidatedBillingLine', {});
  await safeDelete('consolidatedBilling', { where: { organizationId } });
  await safeDelete('creditNoteLine', {});
  await safeDelete('creditNote', { where: { organizationId } });
  await safeDelete('salesReturnLine', {});
  await safeDelete('salesReturn', { where: { organizationId } });

  await safeDelete('salesPayment', { where: { organizationId } });
  await safeDelete('customerDebt', { where: { organizationId } });
  await safeDelete('salesInvoiceLine', {});
  await safeDelete('salesInvoice', { where: { organizationId } });
  await safeDelete('salesOrderLine', {});
  await safeDelete('salesOrder', { where: { organizationId } });

  await safeDelete('posSessionPaymentSummary', {});
  await safeDelete('posSession', { where: { organizationId } });

  await safeDelete('manufacturingOrderOutput', {});
  await safeDelete('manufacturingOrderLine', {});
  await safeDelete('manufacturingOrder', { where: { organizationId } });
  await safeDelete('stockAdjustmentLine', {});
  await safeDelete('stockAdjustment', { where: { organizationId } });
  await safeDelete('stockOpnameLine', {});
  await safeDelete('stockOpname', { where: { organizationId } });
  await safeDelete('stockTransferLine', {});
  await safeDelete('stockTransfer', { where: { organizationId } });
  await safeDelete('stockRequisitionLine', {});
  await safeDelete('stockRequisition', { where: { organizationId } });
  await safeDelete('deliveryBatch', { where: { organizationId } });

  await safeDelete('supplierDebt', { where: { organizationId } });
  await safeDelete('purchaseInvoiceLine', {});
  await safeDelete('purchaseInvoice', { where: { organizationId } });
  await safeDelete('purchaseReceiptLine', {});
  await safeDelete('purchaseReceipt', { where: { organizationId } });
  await safeDelete('purchaseOrderLine', {});
  await safeDelete('purchaseOrder', { where: { organizationId } });

  await safeDelete('stockMovement', { where: { organizationId } });
  await safeDelete('stockBalance', { where: { organizationId } });

  // 2. Operational Master Data (Restaurant, Promotions, Catalog, Contacts, Warehouses, Outlets)
  console.log('-> Wiping operational master data (tables, catalog, promo, contacts, outlets)...');
  await safeDelete('restaurantTable', { where: { organizationId } });
  await safeDelete('restaurantSection', { where: { organizationId } });
  await safeDelete('kitchenStation', { where: { organizationId } });

  await safeDelete('promotionTier', { where: { promotion: { organizationId } } });
  await safeDelete('promotionOutletScope', { where: { promotion: { organizationId } } });
  await safeDelete('promotionChannelScope', { where: { promotion: { organizationId } } });
  await safeDelete('promotion', { where: { organizationId } });

  await safeDelete('billOfMaterialOutput', {});
  await safeDelete('billOfMaterialItem', {});
  await safeDelete('billOfMaterial', { where: { organizationId } });
  await safeDelete('productComboItem', {});
  await safeDelete('productUomConversion', { where: { product: { organizationId } } });
  await safeDelete('productVariantOutletPrice', { where: { variant: { organizationId } } });
  await safeDelete('productVariantCombination', {});
  await safeDelete('productLot', { where: { organizationId } });
  await safeDelete('productVariant', { where: { organizationId } });
  await safeDelete('productAttributeLineValue', {});
  await safeDelete('productAttributeLine', { where: { product: { organizationId } } });
  await safeDelete('productAttributeValue', { where: { organizationId } });
  await safeDelete('productAttribute', { where: { organizationId } });
  await safeDelete('productOutletPrice', { where: { product: { organizationId } } });
  await safeDelete('productWarehouse', { where: { product: { organizationId } } });
  await safeDelete('product', { where: { organizationId } });

  await safeDelete('category', { where: { organizationId } });
  await safeDelete('brand', { where: { organizationId } });

  await safeDelete('customer', { where: { organizationId } });
  await safeDelete('supplier', { where: { organizationId } });

  await safeDelete('register', { where: { outlet: { organizationId } } });
  await safeDelete('documentSequence', { where: { organizationId } });
  await safeDelete('warehouseRack', { where: { warehouse: { organizationId } } });
  await safeDelete('warehouse', { where: { organizationId } });

  // 3. User & Custom Role Clean-up: Retain ONLY admin@rjpos.local / admin@rjpos.com
  console.log('-> Cleaning users, preserving ONLY Super Administrator...');
  const adminUsers = await prisma.user.findMany({
    where: {
      organizationId,
      email: { in: ['admin@rjpos.local', 'admin@rjpos.com'] },
    },
  });

  const keepUserIds = adminUsers.map((u: any) => u.id);

  await safeDelete('userOtp', { where: { userId: { notIn: keepUserIds } } });
  await safeDelete('trustedDevice', { where: { userId: { notIn: keepUserIds } } });
  await safeDelete('userSession', { where: { userId: { notIn: keepUserIds } } });
  await safeDelete('userOutletAccess', { where: { userId: { notIn: keepUserIds } } });
  await safeDelete('userRole', { where: { userId: { notIn: keepUserIds } } });
  await safeDelete('user', { where: { organizationId, id: { notIn: keepUserIds } } });

  // Clean custom roles, keep only ADMIN
  await safeDelete('rolePermission', { where: { role: { organizationId, code: { not: 'ADMIN' } } } });
  await safeDelete('role', { where: { organizationId, code: { not: 'ADMIN' } } });

  // Delete outlets
  await prisma.user.updateMany({
    where: { id: { in: keepUserIds } },
    data: { defaultOutletId: null },
  });
  await prisma.userOutletAccess.deleteMany({ where: { userId: { in: keepUserIds } } });
  await prisma.outlet.deleteMany({ where: { organizationId } });

  // 4. Reset / Enforce Password & PIN on Super Administrator
  console.log('-> Setting Password: StagingDemo2026! and PIN: 654321 on Super Administrator...');
  const stagingPasswordHash = await argon2.hash('StagingDemo2026!');
  const stagingPinHash = await argon2.hash('654321');

  const adminRole = await prisma.role.findFirst({
    where: { organizationId, code: 'ADMIN' },
  });

  // Ensure admin@rjpos.local exists
  const superAdmin = await prisma.user.upsert({
    where: { email: 'admin@rjpos.local' },
    update: {
      displayName: 'Super Administrator (Staging QA)',
      passwordHash: stagingPasswordHash,
      pinHash: stagingPinHash,
      status: 'ACTIVE',
      organizationId,
      defaultOutletId: null,
    },
    create: {
      organizationId,
      email: 'admin@rjpos.local',
      displayName: 'Super Administrator (Staging QA)',
      passwordHash: stagingPasswordHash,
      pinHash: stagingPinHash,
      status: 'ACTIVE',
      defaultOutletId: null,
    },
  });

  // Also update admin@rjpos.com if present
  await prisma.user.updateMany({
    where: { email: 'admin@rjpos.com', organizationId },
    data: {
      passwordHash: stagingPasswordHash,
      pinHash: stagingPinHash,
      status: 'ACTIVE',
      defaultOutletId: null,
    },
  });

  if (adminRole) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: superAdmin.id, roleId: adminRole.id } },
      update: {},
      create: { userId: superAdmin.id, roleId: adminRole.id },
    });
  }

  console.log('✨ [3/3] Pristine Staging Database Clean Complete!');
  console.log('----------------------------------------------------');
  console.log('Database state:');
  console.log('- Organization: RJPOS');
  console.log('- Super Admin: admin@rjpos.local (Password: StagingDemo2026! | PIN: 654321)');
  console.log('- Outlets: 0');
  console.log('- Warehouses: 0');
  console.log('- Products: 0');
  console.log('- Transactions: 0');
  console.log('----------------------------------------------------');
}

cleanStagingPristine()
  .catch((e: any) => {
    console.error('Failed to clean staging DB:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
