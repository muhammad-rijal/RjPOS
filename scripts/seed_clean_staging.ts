import * as argon2 from 'argon2';
import { PrismaClient } from './src/generated/prisma-rbac/client';
import { seedSettings } from '../../prisma/seeds/01_settings.seed';

const prisma = new PrismaClient();

async function main() {
  console.log('🚀 Initializing Pristine Staging Foundation (Settings + Super Admin ONLY)...');

  // 1. Organization
  const org = await prisma.organization.upsert({
    where: { code: 'RJPOS' },
    update: {
      name: 'Glow & Glam Cosmetics Indonesia',
      status: 'ACTIVE',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      address: 'Grand Indonesia Shopping Town, Jl. M.H. Thamrin No. 1, Jakarta Pusat 10310',
      phone: '021-23580000',
    },
    create: {
      code: 'RJPOS',
      name: 'Glow & Glam Cosmetics Indonesia',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      status: 'ACTIVE',
      address: 'Grand Indonesia Shopping Town, Jl. M.H. Thamrin No. 1, Jakarta Pusat 10310',
      phone: '021-23580000',
    },
  });
  console.log(`✅ Organization created/verified: ${org.name} (${org.id})`);

  // 2. Settings (Permissions, Roles, Payment Methods, Channels, Taxes)
  console.log('-> Seeding System Roles & Permissions...');
  await seedSettings(prisma, org.id);
  console.log('✅ System Settings & RBAC Roles seeded.');

  // 3. Super Administrator
  console.log('-> Setting up Super Administrator (admin@rjpos.local & admin@rjpos.com)...');
  const passwordHash = await argon2.hash('StagingDemo2026!');
  const pinHash = await argon2.hash('654321');

  const adminRole = await prisma.role.findFirst({
    where: { organizationId: org.id, code: 'ADMIN' },
  });
  if (!adminRole) {
    throw new Error('ADMIN role not found after seeding settings!');
  }

  const superAdmins = [
    { email: 'admin@rjpos.local', displayName: 'Super Administrator (Owner)' },
    { email: 'admin@rjpos.com', displayName: 'Super Administrator' },
  ];

  for (const sa of superAdmins) {
    const user = await prisma.user.upsert({
      where: { email: sa.email },
      update: {
        organizationId: org.id,
        displayName: sa.displayName,
        passwordHash,
        pinHash,
        status: 'ACTIVE',
        defaultOutletId: null,
      },
      create: {
        organizationId: org.id,
        email: sa.email,
        displayName: sa.displayName,
        passwordHash,
        pinHash,
        status: 'ACTIVE',
        defaultOutletId: null,
      },
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: adminRole.id } },
      update: {},
      create: { userId: user.id, roleId: adminRole.id },
    });
  }

  console.log('✅ Super Administrator created successfully!');
  console.log('------------------------------------------------------------');
  console.log('DATABASE PRISTINE STATE VERIFICATION:');
  const counts = {
    outlets: await prisma.outlet.count(),
    warehouses: await prisma.warehouse.count(),
    products: await prisma.product.count(),
    customers: await prisma.customer.count(),
    suppliers: await prisma.supplier.count(),
    purchaseOrders: await prisma.purchaseOrder.count(),
    salesInvoices: await prisma.salesInvoice.count(),
    stockMovements: await prisma.stockMovement.count(),
    users: await prisma.user.count(),
  };
  console.table(counts);
  console.log('Credentials:');
  console.log('Email:    admin@rjpos.local (or admin@rjpos.com)');
  console.log('Password: StagingDemo2026!');
  console.log('PIN:      654321');
  console.log('------------------------------------------------------------');
}

main()
  .catch((e) => {
    console.error('Fatal initialization error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

