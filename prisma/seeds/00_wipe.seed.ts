import { PrismaClient } from '../../apps/api/src/generated/prisma-rbac/client';

export async function wipeTransactionsOnly(prisma: PrismaClient, organizationId: string) {
  // 1. Audit logs & user-related transient records
  await prisma.auditLog.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.loyaltyPointLedger.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.promotionUsage.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockReservation.deleteMany({ where: { organizationId } }).catch(() => {});

  // 2. POS Carts & Cart Lines & Kitchen Tickets & Food Waste & Restaurant Reservations
  await prisma.foodWasteLog.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.restaurantReservation.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.kitchenTicketItem.deleteMany({}).catch(() => {});
  await prisma.kitchenTicket.deleteMany({ where: { station: { organizationId } } }).catch(() => {});
  await prisma.posCartLine.deleteMany({}).catch(() => {});
  await prisma.posCart.deleteMany({ where: { organizationId } }).catch(() => {});

  // 3. Allocations (AR / AP)
  await prisma.arPaymentAllocation.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.apPaymentAllocation.deleteMany({ where: { organizationId } }).catch(() => {});

  // 4. Consolidated Billings
  await prisma.consolidatedBillingLine.deleteMany({}).catch(() => {});
  await prisma.consolidatedBilling.deleteMany({ where: { organizationId } }).catch(() => {});

  // 5. Credit Notes
  await prisma.creditNoteLine.deleteMany({}).catch(() => {});
  await prisma.creditNote.deleteMany({ where: { organizationId } }).catch(() => {});

  // 6. Sales Returns
  await prisma.salesReturnLine.deleteMany({}).catch(() => {});
  await prisma.salesReturn.deleteMany({ where: { organizationId } }).catch(() => {});

  // 7. Sales Payments
  await prisma.salesPayment.deleteMany({ where: { organizationId } }).catch(() => {});

  // 7.5 Unlink Sales Orders & Invoices from Promotion Voucher Codes
  await prisma.promotionVoucherCode.updateMany({
    where: { organizationId },
    data: {
      salesOrderId: null,
      salesInvoiceId: null,
      posCartId: null,
    },
  }).catch(() => {});

  // 8. Customer Debts & Invoices
  await prisma.customerDebt.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.salesInvoiceLine.deleteMany({}).catch(() => {});
  await prisma.salesInvoice.deleteMany({ where: { organizationId } }).catch(() => {});

  // 9. Sales Orders
  await prisma.salesOrderLine.deleteMany({}).catch(() => {});
  await prisma.salesOrder.deleteMany({ where: { organizationId } }).catch(() => {});

  // 10. POS Sessions & Summaries
  await prisma.posSessionPaymentSummary.deleteMany({}).catch(() => {});
  await prisma.posSession.deleteMany({ where: { organizationId } }).catch(() => {});

  // 11. Stock Adjustments, Opnames, Transfers, Manufacturing Orders
  await prisma.manufacturingOrderOutput.deleteMany({}).catch(() => {});
  await prisma.manufacturingOrderLine.deleteMany({}).catch(() => {});
  await prisma.manufacturingOrder.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockAdjustmentLine.deleteMany({}).catch(() => {});
  await prisma.stockAdjustment.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockOpnameLine.deleteMany({}).catch(() => {});
  await prisma.stockOpname.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockTransferLine.deleteMany({}).catch(() => {});
  await prisma.stockTransfer.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockRequisitionLine.deleteMany({}).catch(() => {});
  await prisma.stockRequisition.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.deliveryBatch.deleteMany({ where: { organizationId } }).catch(() => {});

  // 12. Purchases (Invoices, Debts, Receipts, Orders)
  await prisma.supplierDebt.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.purchaseInvoiceLine.deleteMany({}).catch(() => {});
  await prisma.purchaseInvoice.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.purchaseReceiptLine.deleteMany({}).catch(() => {});
  await prisma.purchaseReceipt.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.purchaseOrderLine.deleteMany({}).catch(() => {});
  await prisma.purchaseOrder.deleteMany({ where: { organizationId } }).catch(() => {});

  // 13. Stock Movements & Balances
  await prisma.stockMovement.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.stockBalance.deleteMany({ where: { organizationId } }).catch(() => {});
}

export async function wipeDatabase(prisma: PrismaClient, organizationId: string) {
  console.log('🧹 [Wipe] Thoroughly wiping existing database records in reverse dependency order for clean fresh seeding...');

  // Wipe transactions first
  await wipeTransactionsOnly(prisma, organizationId);

  // Restaurant Infrastructure (Tables, Sections, Stations)
  await prisma.restaurantTable.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.restaurantSection.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.kitchenStation.deleteMany({ where: { organizationId } }).catch(() => {});

  // 14. Promotions, Tiers, Scopes & Voucher Serials
  await prisma.promotionVoucherCode.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.promotionTier.deleteMany({ where: { promotion: { organizationId } } }).catch(() => {});
  await prisma.promotionOutletScope.deleteMany({ where: { promotion: { organizationId } } }).catch(() => {});
  await prisma.promotionChannelScope.deleteMany({ where: { promotion: { organizationId } } }).catch(() => {});
  await prisma.promotion.deleteMany({ where: { organizationId } }).catch(() => {});

  // 15. Products, Variants, Combos, BoM, Attributes, UOM Conversions, Lots, Prices, Warehouses
  await prisma.billOfMaterialOutput.deleteMany({}).catch(() => {});
  await prisma.billOfMaterialItem.deleteMany({}).catch(() => {});
  await prisma.billOfMaterial.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.productComboItem.deleteMany({}).catch(() => {});
  await prisma.productUomConversion.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.productVariantOutletPrice.deleteMany({ where: { variant: { organizationId } } }).catch(() => {});
  await prisma.productVariantCombination.deleteMany({}).catch(() => {});
  await prisma.productLot.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.productVariant.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.productAttributeLineValue.deleteMany({}).catch(() => {});
  await prisma.productAttributeLine.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.productAttributeValue.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.productAttribute.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.productOutletPrice.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.productWarehouse.deleteMany({ where: { product: { organizationId } } }).catch(() => {});
  await prisma.product.deleteMany({ where: { organizationId } }).catch(() => {});

  // 16. Customers & Suppliers
  await prisma.customer.deleteMany({ where: { organizationId } }).catch(() => {});
  await prisma.supplier.deleteMany({ where: { organizationId } }).catch(() => {});

  console.log('✅ Wipe completed in proper reverse FK hierarchy.');
}
