import 'dotenv/config';
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function main() {
  const allMovements = await prisma.stockMovement.findMany({
    include: { product: true, warehouse: true },
    orderBy: { createdAt: 'desc' },
  });

  const isCuid = (str: string) => /^c[a-z0-9]{24}$/i.test(str);
  const cuidMovements = allMovements.filter((m) => m.referenceId && isCuid(m.referenceId));

  console.log(`Total movements: ${allMovements.length}`);
  console.log(`Movements with CUID/raw-id referenceId: ${cuidMovements.length}`);

  const typesSummary: Record<string, number> = {};
  for (const m of cuidMovements) {
    const key = `${m.movementType} | refType: ${m.referenceType}`;
    typesSummary[key] = (typesSummary[key] || 0) + 1;
  }
  console.log('Summary by movementType & referenceType:', typesSummary);

  if (cuidMovements.length > 0) {
    console.log('\nSample CUID movements:');
    cuidMovements.slice(0, 10).forEach((m) => {
      console.log({
        id: m.id,
        createdAt: m.createdAt,
        product: m.product.name,
        type: m.movementType,
        refType: m.referenceType,
        refId: m.referenceId,
        notes: m.notes,
      });
    });
  }

  // Also check if any stockMovement has createdAt > current time
  const now = new Date();
  const futureMovements = allMovements.filter((m) => new Date(m.createdAt) > now);
  console.log(`\nMovements in the future (createdAt > ${now.toISOString()}): ${futureMovements.length}`);
  if (futureMovements.length > 0) {
    console.log('Sample future movements:');
    futureMovements.slice(0, 5).forEach((m) => {
      console.log({
        id: m.id,
        createdAt: m.createdAt,
        type: m.movementType,
        refId: m.referenceId,
      });
    });
  }

  // Check sales orders, invoices, payments in future
  const futureOrders = await prisma.salesOrder.findMany({
    where: { createdAt: { gt: now } },
    select: { id: true, orderNumber: true, createdAt: true },
  });
  console.log(`\nSales orders in future: ${futureOrders.length}`);
  if (futureOrders.length > 0) {
    console.log('Sample future orders:', futureOrders.slice(0, 5));
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
