import { PrismaClient } from '../../apps/api/src/generated/prisma-rbac/client';

export async function wipeDatabase(prisma: PrismaClient, organizationId: string) {
  console.log('🧹 [Wipe] Thoroughly wiping existing database records for clean fresh seeding...');

  // 1. Transaction Details, Payments, Invoices, Orders, Movements
  await prisma.auditLog.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.loyaltyPointLedger.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.promotionUsage.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.posCartLine.deleteMany({}).catch(() => {});
  await prisma.posCart.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockReservation.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.arPaymentAllocation.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.apPaymentAllocation.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.consolidatedBillingLine.deleteMany({}).catch(() => {});
  await prisma.consolidatedBilling.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.creditNoteLine.deleteMany({}).catch(() => {});
  await prisma.creditNote.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.salesReturnLine.deleteMany({}).catch(() => {});
  await prisma.salesReturn.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.salesPayment.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.salesInvoiceLine.deleteMany({}).catch(() => {});
  await prisma.salesInvoice.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.customerDebt.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.salesOrderLine.deleteMany({}).catch(() => {});
  await prisma.salesOrder.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.posSessionPaymentSummary.deleteMany({}).catch(() => {});
  await prisma.posSession.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockAdjustmentLine.deleteMany({}).catch(() => {});
  await prisma.stockAdjustment.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockOpnameLine.deleteMany({}).catch(() => {});
  await prisma.stockOpname.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockTransferLine.deleteMany({}).catch(() => {});
  await prisma.stockTransfer.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.purchaseInvoiceLine.deleteMany({}).catch(() => {});
  await prisma.purchaseInvoice.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.supplierDebt.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.purchaseReceiptLine.deleteMany({}).catch(() => {});
  await prisma.purchaseReceipt.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.purchaseOrderLine.deleteMany({}).catch(() => {});
  await prisma.purchaseOrder.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockMovement.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockBalance.deleteMany({ where: { organizationId } }).catch(() => {});

  // 2. Promotions & Scopes
  await prisma.promotionTier.deleteMany({ where: { promotion: { organizationId } } }).catch(() => {});
  await prisma.promotionOutletScope.deleteMany({ where: { promotion: { organizationId } } }).catch(() => {});
  await prisma.promotionChannelScope.deleteMany({ where: { promotion: { organizationId } } }).catch(() => {});
  await prisma.promotion.deleteMany({ where: { organizationId } }).catch(() => {});

  // 3. Products, Lots, Prices, Warehouses
  await prisma.productOutletPrice.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.productWarehouse.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.productLot.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.productUomConversion.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.productComboItem.deleteMany({}).catch(() => {});
  await prisma.product.deleteMany({ where: { organizationId } }).catch(() => {});

  // 4. Customers & Suppliers
  await prisma.customer.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.supplier.deleteMany({ where: { organizationId } }).catch(() => {});

  console.log('✅ Wipe completed.');
}
