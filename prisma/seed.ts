import { config as configDotenv } from 'dotenv';
import { resolve } from 'node:path';
configDotenv({ path: resolve(__dirname, '../.env') });
configDotenv();

import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';
import { wipeDatabase } from './seeds/00_wipe.seed';
import { seedSettings } from './seeds/01_settings.seed';
import { seedMaster } from './seeds/02_master.seed';
import { seedTransactions } from './seeds/03_transactions.seed';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('🌱 Starting RjPOS Database Seeding Pipeline...\n');

  // 1. Ensure Organization exists
  const organization = await prisma.organization.upsert({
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

  const args = process.argv.slice(2);
  const onlyArg = args.find((a) => a.startsWith('--only='))?.split('=')[1];

  if (!onlyArg || onlyArg === 'all' || onlyArg === 'wipe') {
    await wipeDatabase(prisma, organization.id);
  }

  if (!onlyArg || onlyArg === 'settings' || onlyArg === 'all') {
    await seedSettings(prisma, organization.id);
  }

  if (!onlyArg || onlyArg === 'master' || onlyArg === 'all') {
    await seedMaster(prisma, organization.id);
  }

  if (!onlyArg || onlyArg === 'transactions' || onlyArg === 'all') {
    await seedTransactions(prisma, organization.id);
  }

  console.log('\n🎉 ALL DATABASE SEEDING COMPLETED SUCCESSFULLY!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
