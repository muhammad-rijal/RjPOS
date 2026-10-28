import { config as configDotenv } from 'dotenv';
import { resolve } from 'node:path';
configDotenv({ path: resolve(__dirname, '../.env') });
configDotenv();

import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';
import { wipeDatabase } from './seeds/00_wipe.seed';
import { seedSettings } from './seeds/01_settings.seed';
import { seedMaster } from './seeds/02_master.seed';
import { seedTransactions } from './seeds/03_transactions.seed';
import { seedRestaurant } from './seeds/04_restaurant.seed';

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
  const onlyArg = args.find((a) => a.startsWith('--only='))?.split('=')[1]?.toLowerCase();

  const hasSkipTransactions =
    args.includes('--skip-transactions') ||
    args.includes('--no-transactions') ||
    args.includes('--without-transactions') ||
    args.includes('--clean') ||
    process.env.SEED_TRANSACTIONS === 'false' ||
    process.env.SEED_TRANSACTIONS === '0';

  const hasWithTransactions =
    args.includes('--with-transactions') ||
    args.includes('--include-transactions') ||
    args.includes('--transactions') ||
    process.env.SEED_TRANSACTIONS === 'true' ||
    process.env.SEED_TRANSACTIONS === '1';

  // 1. WIPE
  const shouldWipe = !onlyArg || onlyArg === 'all' || onlyArg === 'wipe' || onlyArg === 'master' || onlyArg === 'clean';
  if (shouldWipe) {
    await wipeDatabase(prisma, organization.id);
  }

  // 2. SETTINGS
  const shouldSeedSettings = !onlyArg || onlyArg === 'all' || onlyArg === 'settings' || onlyArg === 'master' || onlyArg === 'clean' || onlyArg === 'restaurant';
  if (shouldSeedSettings) {
    await seedSettings(prisma, organization.id);
  }

  // 3. MASTER DATA
  const shouldSeedMaster = !onlyArg || onlyArg === 'all' || onlyArg === 'master' || onlyArg === 'clean';
  if (shouldSeedMaster) {
    await seedMaster(prisma, organization.id);
  }

  // 4. RESTAURANT DATA
  const shouldSeedRestaurant = !onlyArg || onlyArg === 'all' || onlyArg === 'restaurant' || onlyArg === 'master' || onlyArg === 'clean';
  if (shouldSeedRestaurant) {
    await seedRestaurant(prisma, organization.id);
  }

  // 5. TRANSACTIONS (OPTIONAL)
  let shouldSeedTransactions = false;
  if (onlyArg === 'transactions') {
    shouldSeedTransactions = true;
  } else if (onlyArg === 'master' || onlyArg === 'clean' || onlyArg === 'settings' || onlyArg === 'restaurant') {
    shouldSeedTransactions = false;
  } else if (hasSkipTransactions) {
    shouldSeedTransactions = false;
  } else if (hasWithTransactions) {
    shouldSeedTransactions = true;
  } else {
    // If SEED_TRANSACTIONS is explicitly 'false', skip. Otherwise default to running transactions.
    shouldSeedTransactions = process.env.SEED_TRANSACTIONS !== 'false';
  }

  if (shouldSeedTransactions) {
    await seedTransactions(prisma, organization.id);
  } else {
    console.log('\n⏭️  [3/3] Data Transaksi Kasir dilewati (--skip-transactions / SEED_TRANSACTIONS=false).');
    console.log('✨ Master Data siap digunakan untuk pengujian UAT bersih (0 transaksi).');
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
