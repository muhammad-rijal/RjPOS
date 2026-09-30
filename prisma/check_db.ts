import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(__dirname, '../.env') });
config();
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';
const p = new PrismaClient();

async function main() {
  console.log('🔍 Running Database & Referential Integrity Audit...\n');

  // 1. Check MySQL Foreign Key Delete Rules
  const fkConstraints: any[] = await p.$queryRawUnsafe(`
    SELECT 
      TABLE_NAME, 
      CONSTRAINT_NAME, 
      REFERENCED_TABLE_NAME, 
      DELETE_RULE, 
      UPDATE_RULE 
    FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS 
    WHERE CONSTRAINT_SCHEMA = DATABASE();
  `);

  console.log(`🔒 Total Foreign Key Constraints in MySQL: ${fkConstraints.length}`);
  const nonRestrict = fkConstraints.filter(
    (r) => r.DELETE_RULE !== 'RESTRICT' && r.DELETE_RULE !== 'NO ACTION'
  );
  if (nonRestrict.length === 0) {
    console.log('✅ ALL Foreign Key Constraints are set to ON DELETE RESTRICT (or NO ACTION)!');
  } else {
    console.warn('⚠️ Non-restrict FK constraints detected:', nonRestrict);
  }

  // 2. Count Records Across All Models
  const result = {
    organizations: await p.organization.count(),
    users: await p.user.count(),
    userOutletAccess: await p.userOutletAccess.count(),
    userRoles: await p.userRole.count(),
    roles: await p.role.count(),
    permissions: await p.permission.count(),
    rolePermissions: await p.rolePermission.count(),
    outlets: await p.outlet.count(),
    warehouses: await p.warehouse.count(),
    registers: await p.register.count(),
    categories: await p.category.count(),
    brands: await p.brand.count(),
    uoms: await p.uom.count(),
    products: await p.product.count(),
    productLots: await p.productLot.count(),
    productWarehouses: await p.productWarehouse.count(),
    productOutletPrices: await p.productOutletPrice.count(),
    productUomConversions: await p.productUomConversion.count(),
    productComboItems: await p.productComboItem.count(),
    customers: await p.customer.count(),
    memberLevels: await p.memberLevel.count(),
    suppliers: await p.supplier.count(),
    paymentMethods: await p.paymentMethod.count(),
    paymentTerms: await p.paymentTerm.count(),
    taxes: await p.tax.count(),
    salesChannels: await p.salesChannel.count(),
    promotions: await p.promotion.count(),
    promotionOutletScopes: await p.promotionOutletScope.count(),
    promotionChannelScopes: await p.promotionChannelScope.count(),
    promotionTiers: await p.promotionTier.count(),
    promotionUsages: await p.promotionUsage.count(),
    loyaltyConfig: await p.loyaltyProgramConfig.count(),
    loyaltyPointLedgers: await p.loyaltyPointLedger.count(),
    posSessions: await p.posSession.count(),
    posSessionPaymentSummaries: await p.posSessionPaymentSummary.count(),
    posCarts: await p.posCart.count(),
    posCartLines: await p.posCartLine.count(),
    salesOrders: await p.salesOrder.count(),
    salesOrderLines: await p.salesOrderLine.count(),
    salesInvoices: await p.salesInvoice.count(),
    salesInvoiceLines: await p.salesInvoiceLine.count(),
    salesPayments: await p.salesPayment.count(),
    salesReturns: await p.salesReturn.count(),
    salesReturnLines: await p.salesReturnLine.count(),
    customerDebts: await p.customerDebt.count(),
    arPaymentAllocations: await p.arPaymentAllocation.count(),
    creditNotes: await p.creditNote.count(),
    creditNoteLines: await p.creditNoteLine.count(),
    consolidatedBillings: await p.consolidatedBilling.count(),
    consolidatedBillingLines: await p.consolidatedBillingLine.count(),
    purchaseOrders: await p.purchaseOrder.count(),
    purchaseOrderLines: await p.purchaseOrderLine.count(),
    purchaseReceipts: await p.purchaseReceipt.count(),
    purchaseReceiptLines: await p.purchaseReceiptLine.count(),
    purchaseInvoices: await p.purchaseInvoice.count(),
    purchaseInvoiceLines: await p.purchaseInvoiceLine.count(),
    supplierDebts: await p.supplierDebt.count(),
    apPaymentAllocations: await p.apPaymentAllocation.count(),
    stockOpnames: await p.stockOpname.count(),
    stockOpnameLines: await p.stockOpnameLine.count(),
    stockAdjustments: await p.stockAdjustment.count(),
    stockAdjustmentLines: await p.stockAdjustmentLine.count(),
    stockTransfers: await p.stockTransfer.count(),
    stockTransferLines: await p.stockTransferLine.count(),
    stockMovements: await p.stockMovement.count(),
    stockBalances: await p.stockBalance.count(),
    stockReservations: await p.stockReservation.count(),
    auditLogs: await p.auditLog.count(),
  };

  console.log('\n--- SEED AUDIT SUMMARY ---');
  console.log(JSON.stringify(result, null, 2));

  // 3. Relational Connectivity Checks (Checking for any orphan rows or broken links)
  console.log('\n🔗 Checking Relational Integrity between Entities...');
  
  // Check sales orders have all relations
  const invalidOrders = await p.salesOrder.count({
    where: {
      OR: [
        { outletId: { equals: '' } },
        { warehouseId: { equals: '' } },
        { registerId: { equals: '' } },
        { posSessionId: { equals: '' } },
        { cashierUserId: { equals: '' } },
      ],
    },
  });
  console.log(`- Sales Orders with missing required headers: ${invalidOrders}`);

  // Check sales order lines
  const invalidOrderLines = await p.salesOrderLine.count({
    where: {
      OR: [
        { productId: { equals: '' } },
        { uomId: { equals: '' } },
        { salesOrderId: { equals: '' } },
      ],
    },
  });
  console.log(`- Sales Order Lines with missing product/uom/order: ${invalidOrderLines}`);

  // Check sales invoices lines
  const invalidInvoiceLines = await p.salesInvoiceLine.count({
    where: {
      OR: [
        { productId: { equals: '' } },
        { uomId: { equals: '' } },
        { salesInvoiceId: { equals: '' } },
      ],
    },
  });
  console.log(`- Sales Invoice Lines with missing product/uom/invoice: ${invalidInvoiceLines}`);

  // Check purchase order lines
  const invalidPoLines = await p.purchaseOrderLine.count({
    where: {
      OR: [
        { productId: { equals: '' } },
        { uomId: { equals: '' } },
        { purchaseOrderId: { equals: '' } },
      ],
    },
  });
  console.log(`- Purchase Order Lines with missing product/uom/order: ${invalidPoLines}`);

  // Check customer debts
  const customerDebtsWithoutInvoice = await p.customerDebt.count({
    where: { salesInvoiceId: { equals: '' } },
  });
  console.log(`- Customer Debts missing sales invoice: ${customerDebtsWithoutInvoice}`);

  // Check supplier debts
  const supplierDebtsWithoutInvoice = await p.supplierDebt.count({
    where: { purchaseInvoiceId: { equals: '' } },
  });
  console.log(`- Supplier Debts missing purchase invoice: ${supplierDebtsWithoutInvoice}`);

  console.log('\n✨ Relational connectivity audit complete.');
}

main().finally(() => p.$disconnect());
