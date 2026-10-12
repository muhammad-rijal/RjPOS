import 'dotenv/config';
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function main() {
  const apAllocs = await prisma.apPaymentAllocation.findMany({
    include: { paymentMethod: true, purchaseInvoice: true },
  });
  console.log('=== AP PAYMENT ALLOCATIONS ===');
  console.log('Count:', apAllocs.length);
  const firstAp = apAllocs[0];
  if (firstAp) {
    console.log('Sample AP Allocation:', {
      id: firstAp.id,
      amount: firstAp.amount,
      paymentMethod: firstAp.paymentMethod?.name,
      referenceNumber: firstAp.referenceNumber,
      allocatedAt: firstAp.allocatedAt,
      notes: firstAp.notes,
      invoiceNumber: firstAp.purchaseInvoice?.invoiceNumber,
    });
  }

  const allInvoices = await prisma.salesInvoice.findMany({
    include: {
      payments: { include: { paymentMethod: true, cashier: true } },
      arAllocations: { include: { salesPayment: { include: { paymentMethod: true } } } },
    },
  });

  console.log('\n=== SALES INVOICES ===');
  console.log('Total Invoices:', allInvoices.length);
  const paidInvoices = allInvoices.filter((i) => i.status === 'PAID');
  console.log('PAID Invoices:', paidInvoices.length);
  const paidWithPayments = paidInvoices.filter(
    (i) => i.payments.length > 0 || i.arAllocations.length > 0,
  );
  console.log('PAID Invoices with Payment/Allocation History:', paidWithPayments.length);

  const sample = paidInvoices[0];
  if (sample) {
    const firstPay = sample.payments[0];
    console.log('Sample PAID Invoice:', {
      invoiceNumber: sample.invoiceNumber,
      totalAmount: sample.totalAmount,
      paidAmount: sample.paidAmount,
      status: sample.status,
      paymentsCount: sample.payments.length,
      samplePayment: firstPay
        ? {
            paymentNumber: firstPay.paymentNumber,
            amount: firstPay.amount,
            method: firstPay.paymentMethod?.name,
            cashier: firstPay.cashier?.displayName,
            date: firstPay.paymentDate,
          }
        : null,
    });
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
