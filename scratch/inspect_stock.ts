import { PrismaClient } from './apps/api/src/generated/prisma-rbac/client';
const prisma = new PrismaClient();

async function main() {
  const products = await prisma.product.findMany({
    where: { name: { contains: 'Somethinc' } },
    include: {
      stockBalances: true,
    }
  });

  console.log('--- PRODUCTS & BALANCES ---');
  for (const p of products) {
    console.log(`Product: [${p.id}] ${p.name} (SKU: ${p.sku})`);
    console.log('Balances:', p.stockBalances);
    
    const reservations = await prisma.stockReservation.findMany({
      where: { productId: p.id },
      include: {
        cart: true,
      }
    });
    console.log('Reservations:', reservations.map(r => ({
      id: r.id,
      cartId: r.cartId,
      cartStatus: r.cart?.status,
      cashier: r.cashierUserId,
      qtyReserved: r.qtyReserved,
      status: r.status,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt
    })));
  }

  const allActiveReservations = await prisma.stockReservation.findMany({
    where: { status: 'ACTIVE' },
    include: { product: true, cart: true }
  });
  console.log('--- ALL ACTIVE RESERVATIONS COUNT:', allActiveReservations.length);
  for (const ar of allActiveReservations) {
    console.log(`Active Res: [${ar.id}] ${ar.product.name} | qty: ${ar.qtyReserved} | cartId: ${ar.cartId} | cartStatus: ${ar.cart?.status} | expires: ${ar.expiresAt}`);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
