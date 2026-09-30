import 'dotenv/config';
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function main() {
  const apAllocs = await prisma.apPaymentAllocation.findMany({
    include: { paymentMethod: true, purchaseInvoice: true },
  });
  console.log('=== AP PAYMENT ALLOCATIONS ===');
  console.log('Count:', apAllocs.length);
  if (apAllocs.length > 0) {
    console.log('Sample AP Allocation:', {
      id: apAllocs[0].id,
      amount: apAllocs[0].amount,
      paymentMethod: apAllocs[0].paymentMethod?.name,
      referenceNumber: apAllocs[0].referenceNumber,
      allocatedAt: apAllocs[0].allocatedAt,
      notes: apAllocs[0].notes,
      invoiceNumber: apAllocs[0].purchaseInvoice?.invoiceNumber,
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

  if (paidInvoices.length > 0) {
    const sample = paidInvoices[0];
    console.log('Sample PAID Invoice:', {
      invoiceNumber: sample.invoiceNumber,
      totalAmount: sample.totalAmount,
      paidAmount: sample.paidAmount,
      status: sample.status,
      paymentsCount: sample.payments.length,
      samplePayment: sample.payments[0]
        ? {
            paymentNumber: sample.payments[0].paymentNumber,
            amount: sample.payments[0].amount,
            method: sample.payments[0].paymentMethod?.name,
            cashier: sample.payments[0].cashier?.displayName,
            date: sample.payments[0].paymentDate,
          }
        : null,
    });
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
