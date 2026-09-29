import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(__dirname, '../.env') });
config();
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';
const p = new PrismaClient();

async function main() {
  const result = {
    organizations: await p.organization.count(),
    users: await p.user.count(),
    outlets: await p.outlet.count(),
    warehouses: await p.warehouse.count(),
    products: await p.product.count(),
    customers: await p.customer.count(),
    suppliers: await p.supplier.count(),
    promotions: await p.promotion.count(),
    promotionUsages: await p.promotionUsage.count(),
    loyaltyPointLedgers: await p.loyaltyPointLedger.count(),
    posSessions: await p.posSession.count(),
    salesOrders: await p.salesOrder.count(),
    salesInvoices: await p.salesInvoice.count(),
    customerDebts: await p.customerDebt.count(),
    creditNotes: await p.creditNote.count(),
    purchaseOrders: await p.purchaseOrder.count(),
    purchaseReceipts: await p.purchaseReceipt.count(),
    purchaseInvoices: await p.purchaseInvoice.count(),
    supplierDebts: await p.supplierDebt.count(),
    stockOpnames: await p.stockOpname.count(),
    stockAdjustments: await p.stockAdjustment.count(),
    stockTransfers: await p.stockTransfer.count(),
    stockMovements: await p.stockMovement.count(),
    stockBalances: await p.stockBalance.count(),
  };
  console.log('--- SEED AUDIT SUMMARY ---');
  console.log(JSON.stringify(result, null, 2));
}

main().finally(() => p.$disconnect());
