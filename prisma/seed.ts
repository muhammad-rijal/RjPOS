import { config as configDotenv } from 'dotenv';
import { resolve } from 'node:path';
configDotenv({ path: resolve(__dirname, '../.env') });
configDotenv();
import * as argon2 from 'argon2';
import { PrismaClient } from '../apps/api/src/generated/prisma-rbac/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('🌱 Starting database seeding for Cosmetics & Beauty Store...');

  // 1. ORGANIZATION
  const organization = await prisma.organization.upsert({
    where: { code: 'RJPOS' },
    update: {
      name: 'Glow & Glam Cosmetics Indonesia',
      status: 'ACTIVE',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
    },
    create: {
      code: 'RJPOS',
      name: 'Glow & Glam Cosmetics Indonesia',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      status: 'ACTIVE',
    },
  });

  // 1.1 THOROUGH CLEANUP OF OLD DEMO / TEST RECORDS
  const COSMETIC_SKUS = [
    'SKT-CERAMIDE-30G', 'SMT-NIACIN-20ML', 'WRD-LIP-01', 'MAY-STAY-117',
    'AVO-TONER-100', 'SMT-CUSHION-02', 'SKT-SUNSCREEN-30', 'SKT-MUGWORT-40',
    'WRD-HYDRA-GEL', 'MAY-LASH-SEN', 'ACC-SPONGE-01', 'ACC-BRUSH-SET',
    // Produk Contoh Tanpa Stok (0 Stock / Out of Stock)
    'LOR-OIL-100', 'NIV-BODY-180', 'BIO-SUN-50G', 'HDL-LOTION-100', 'KHF-WASH-100',
  ];
  const COSMETIC_CATS = [
    // Main Root Categories (Berhierarki)
    'SKINCARE', 'MAKEUP', 'BODYCARE',
    // Subcategories (Anak / Child)
    'SKIN_MOIST', 'SKIN_SERUM', 'SKIN_TONER', 'SKIN_SUN', 'SKIN_MASK', 'SKIN_CLEAN',
    'MKP_LIP', 'MKP_EYE', 'MKP_FACE',
    'BODY_LOTION', 'BODY_HAIR',
    // Standalone Root Categories (Tidak Berhierarki / Mandiri)
    'TOOLS', 'PARFUM', 'GIFT_SET',
  ];
  const COSMETIC_BRANDS = [
    'SKINTIFIC', 'SOMETHINC', 'WARDAH', 'AVOSKIN', 'MAYBELLINE', 'GENERIC',
    'LOREAL', 'NIVEA', 'BIORE', 'HADALABO', 'KAHF',
  ];
  const COSMETIC_OUTLETS = ['GI_STORE', 'PIM_STORE', 'TP_STORE'];
  const COSMETIC_WAREHOUSES = ['WH_GI', 'WH_CENTRAL', 'WH_PIM', 'WH_TP'];

  // Clean old products
  const oldProducts = await prisma.product.findMany({
    where: { sku: { notIn: COSMETIC_SKUS } },
    select: { id: true },
  });
  if (oldProducts.length > 0) {
    const oldProdIds = oldProducts.map((p) => p.id);
    try {
      await prisma.posCartLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.salesOrderLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.salesInvoiceLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.salesReturnLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.purchaseOrderLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.purchaseReceiptLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.purchaseInvoiceLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.stockAdjustmentLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.stockOpnameLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.stockTransferLine.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.stockReservation.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.stockMovement.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.stockBalance.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.productOutletPrice.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.productWarehouse.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.productLot.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.productUomConversion.deleteMany({ where: { productId: { in: oldProdIds } } });
      await prisma.product.deleteMany({ where: { id: { in: oldProdIds } } });
    } catch (_) {}
  }

  // Clean old categories
  const oldCategories = await prisma.category.findMany({
    where: { code: { notIn: COSMETIC_CATS } },
    select: { id: true },
  });
  if (oldCategories.length > 0) {
    const oldCatIds = oldCategories.map((c) => c.id);
    try {
      await prisma.product.updateMany({ where: { categoryId: { in: oldCatIds } }, data: { categoryId: null } });
      await prisma.category.deleteMany({ where: { id: { in: oldCatIds } } });
    } catch (_) {}
  }

  // Clean old brands
  const oldBrands = await prisma.brand.findMany({
    where: { code: { notIn: COSMETIC_BRANDS } },
    select: { id: true },
  });
  if (oldBrands.length > 0) {
    const oldBrandIds = oldBrands.map((b) => b.id);
    try {
      await prisma.product.updateMany({ where: { brandId: { in: oldBrandIds } }, data: { brandId: null } });
      await prisma.brand.deleteMany({ where: { id: { in: oldBrandIds } } });
    } catch (_) {}
  }

  // Clean old warehouses
  const oldWarehouses = await prisma.warehouse.findMany({
    where: { code: { notIn: COSMETIC_WAREHOUSES } },
    select: { id: true },
  });
  if (oldWarehouses.length > 0) {
    const oldWhIds = oldWarehouses.map((w) => w.id);
    try {
      await prisma.stockBalance.deleteMany({ where: { warehouseId: { in: oldWhIds } } });
      await prisma.stockMovement.deleteMany({ where: { warehouseId: { in: oldWhIds } } });
      await prisma.productWarehouse.deleteMany({ where: { warehouseId: { in: oldWhIds } } });
      await prisma.warehouse.deleteMany({ where: { id: { in: oldWhIds } } });
    } catch (_) {}
  }

  // Clean old outlets
  const oldOutlets = await prisma.outlet.findMany({
    where: { code: { notIn: COSMETIC_OUTLETS } },
    select: { id: true },
  });
  if (oldOutlets.length > 0) {
    const oldOtIds = oldOutlets.map((o) => o.id);
    try {
      await prisma.userOutletAccess.deleteMany({ where: { outletId: { in: oldOtIds } } });
      await prisma.productOutletPrice.deleteMany({ where: { outletId: { in: oldOtIds } } });
      await prisma.register.deleteMany({ where: { outletId: { in: oldOtIds } } });
      await prisma.documentSequence.deleteMany({ where: { outletId: { in: oldOtIds } } });
      await prisma.warehouse.deleteMany({ where: { outletId: { in: oldOtIds } } });
      await prisma.outlet.deleteMany({ where: { id: { in: oldOtIds } } });
    } catch (_) {}
  }

  // 2. EXACTLY 3 OUTLETS (Toko Kosmetik)
  // Outlet 1: Grand Indonesia (Pusat & Flagship)
  const outletGI = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'GI_STORE' } },
    update: { name: 'Outlet Grand Indonesia (Flagship Pusat)', timezone: 'Asia/Jakarta', isDefault: true },
    create: {
      organizationId: organization.id,
      code: 'GI_STORE',
      name: 'Outlet Grand Indonesia (Flagship Pusat)',
      timezone: 'Asia/Jakarta',
      isDefault: true,
    },
  });

  // Outlet 2: Pondok Indah Mall (PIM 2 Jakarta)
  const outletPIM = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'PIM_STORE' } },
    update: { name: 'Outlet Pondok Indah Mall 2', timezone: 'Asia/Jakarta', isDefault: false },
    create: {
      organizationId: organization.id,
      code: 'PIM_STORE',
      name: 'Outlet Pondok Indah Mall 2',
      timezone: 'Asia/Jakarta',
      isDefault: false,
    },
  });

  // Outlet 3: Tunjungan Plaza Surabaya
  const outletTP = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'TP_STORE' } },
    update: { name: 'Outlet Tunjungan Plaza Surabaya', timezone: 'Asia/Jakarta', isDefault: false },
    create: {
      organizationId: organization.id,
      code: 'TP_STORE',
      name: 'Outlet Tunjungan Plaza Surabaya',
      timezone: 'Asia/Jakarta',
      isDefault: false,
    },
  });

  const activeOutlets = [outletGI, outletPIM, outletTP];

  // 2.1 USERS & ROLES SEEDING
  const defaultPasswordHash = await argon2.hash('admin123');

  const adminRole = await prisma.role.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'ADMIN' } },
    update: { name: 'Super Administrator' },
    create: {
      organizationId: organization.id,
      code: 'ADMIN',
      name: 'Super Administrator',
    },
  });

  const staffUsers = [
    { email: 'admin@rjpos.com', name: 'Administrator (Owner)', role: 'ADMIN' },
    { email: 'head@rjpos.local', name: 'Budi Santoso (Admin Head GI)', role: 'ADMIN' },
    { email: 'kasir@rjpos.local', name: 'Dewi Lestari (Kasir / BA)', role: 'CASHIER' },
    { email: 'gudang@rjpos.local', name: 'Ahmad Fauzi (Logistik Pusat)', role: 'WAREHOUSE' },
    { email: 'purchasing@rjpos.local', name: 'Rina Wijaya (Purchasing)', role: 'PROCUREMENT' },
    { email: 'finance@rjpos.local', name: 'Hendra Setiawan (Finance)', role: 'FINANCE' },
    { email: 'accounting@rjpos.local', name: 'Maya Putri (Accounting)', role: 'ACCOUNTING' },
    { email: 'supervisor@rjpos.local', name: 'Doni Pratama (Supervisor)', role: 'SUPERVISOR' },
  ];

  for (const sUser of staffUsers) {
    const roleObj = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: sUser.role } },
      update: { name: sUser.role },
      create: {
        organizationId: organization.id,
        code: sUser.role,
        name: sUser.role,
      },
    });

    const userRecord = await prisma.user.upsert({
      where: { email: sUser.email },
      update: {
        displayName: sUser.name,
        passwordHash: defaultPasswordHash,
        status: 'ACTIVE',
        organizationId: organization.id,
      },
      create: {
        organizationId: organization.id,
        email: sUser.email,
        displayName: sUser.name,
        passwordHash: defaultPasswordHash,
        status: 'ACTIVE',
      },
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: userRecord.id, roleId: roleObj.id } },
      update: {},
      create: { userId: userRecord.id, roleId: roleObj.id },
    });

    for (const ot of activeOutlets) {
      await prisma.userOutletAccess.upsert({
        where: { userId_outletId: { userId: userRecord.id, outletId: ot.id } },
        update: {},
        create: { userId: userRecord.id, outletId: ot.id },
      });
    }
  }

  // 3. WAREHOUSES (Outlet GI: 2 Gudang, Outlet PIM: 1 Gudang, Outlet TP: 1 Gudang)
  // GI Gudang 1: Toko POS GI
  const whGIToko = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'WH_GI' } },
    update: { name: 'Gudang Toko Grand Indonesia', isDefault: true, isSalesWarehouse: true, status: 'ACTIVE', outletId: outletGI.id },
    create: {
      organizationId: organization.id,
      outletId: outletGI.id,
      code: 'WH_GI',
      name: 'Gudang Toko Grand Indonesia',
      isDefault: true,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  // GI Gudang 2: Distribusi Pusat (Central Hub)
  const whCentral = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'WH_CENTRAL' } },
    update: { name: 'Gudang Utama Distribusi Pusat', isDefault: false, isSalesWarehouse: false, status: 'ACTIVE', outletId: outletGI.id },
    create: {
      organizationId: organization.id,
      outletId: outletGI.id,
      code: 'WH_CENTRAL',
      name: 'Gudang Utama Distribusi Pusat',
      isDefault: false,
      isSalesWarehouse: false,
      status: 'ACTIVE',
    },
  });

  // PIM Gudang: Toko POS PIM
  const whPIM = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'WH_PIM' } },
    update: { name: 'Gudang Toko PIM 2', isDefault: false, isSalesWarehouse: true, status: 'ACTIVE', outletId: outletPIM.id },
    create: {
      organizationId: organization.id,
      outletId: outletPIM.id,
      code: 'WH_PIM',
      name: 'Gudang Toko PIM 2',
      isDefault: false,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  // TP Gudang: Toko POS TP Surabaya
  const whTP = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'WH_TP' } },
    update: { name: 'Gudang Toko TP Surabaya', isDefault: false, isSalesWarehouse: true, status: 'ACTIVE', outletId: outletTP.id },
    create: {
      organizationId: organization.id,
      outletId: outletTP.id,
      code: 'WH_TP',
      name: 'Gudang Toko TP Surabaya',
      isDefault: false,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  // 4. REGISTERS (POS)
  for (const ot of activeOutlets) {
    await prisma.register.upsert({
      where: { outletId_code: { outletId: ot.id, code: `POS_${ot.code}` } },
      update: { name: `Kasir Utama ${ot.name}` },
      create: {
        outletId: ot.id,
        code: `POS_${ot.code}`,
        name: `Kasir Utama ${ot.name}`,
        status: 'ACTIVE',
      },
    });
  }

  // 5. DOCUMENT SEQUENCES
  const defaultDocTypes = ['SALES_INVOICE', 'PURCHASE_ORDER', 'STOCK_TRANSFER', 'STOCK_ADJUSTMENT', 'STOCK_RECEIPT'];
  for (const ot of activeOutlets) {
    for (const docType of defaultDocTypes) {
      await prisma.documentSequence.upsert({
        where: {
          organizationId_outletId_docType: {
            organizationId: organization.id,
            outletId: ot.id,
            docType,
          },
        },
        update: {},
        create: {
          organizationId: organization.id,
          outletId: ot.id,
          docType,
          prefix: `{docType}/${ot.code}/{YYYY}{MM}/`,
          currentSeq: 0,
          seqLength: 5,
          resetCycle: 'MONTHLY',
        },
      });
    }
  }

  // 6. UOMs (Kosmetik)
  const defaultUoms = [
    { code: 'PCS', name: 'Pieces / Satuan', symbol: 'pcs' },
    { code: 'BTL', name: 'Botol', symbol: 'btl' },
    { code: 'TUBE', name: 'Tube', symbol: 'tube' },
    { code: 'JAR', name: 'Jar / Pot', symbol: 'jar' },
    { code: 'BOX', name: 'Box / Kotak', symbol: 'box' },
  ];
  const uomMap = new Map<string, string>();
  for (const uom of defaultUoms) {
    const u = await prisma.uom.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: uom.code } },
      update: { name: uom.name, symbol: uom.symbol },
      create: { organizationId: organization.id, ...uom },
    });
    uomMap.set(uom.code, u.id);
  }

  // 7. HIERARCHICAL & STANDALONE CATEGORIES (Kosmetik & Beauty)
  // A. Root Categories (Ada yang berhierarki memiliki sub-kategori, ada yang mandiri)
  const rootCategories = [
    // Berhierarki (Memiliki sub-kategori)
    { code: 'SKINCARE', name: 'Skincare & Perawatan Wajah' },
    { code: 'MAKEUP', name: 'Kosmetik & Rias Wajah' },
    { code: 'BODYCARE', name: 'Perawatan Tubuh & Rambut' },
    // Tidak Berhierarki (Mandiri / Standalone tanpa sub-kategori)
    { code: 'TOOLS', name: 'Alat & Aksesoris Kecantikan' },
    { code: 'PARFUM', name: 'Parfum & Wewangian' },
    { code: 'GIFT_SET', name: 'Paket Hampers & Gift Set Kecantikan' },
  ];

  const catMap = new Map<string, string>();
  for (const c of rootCategories) {
    const cat = await prisma.category.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: c.code } },
      update: { name: c.name, parentId: null },
      create: { organizationId: organization.id, code: c.code, name: c.name, parentId: null },
    });
    catMap.set(c.code, cat.id);
  }

  // B. Sub-Categories (Memiliki parent category)
  const subCategories = [
    // Sub-kategori Skincare
    { code: 'SKIN_MOIST', name: 'Moisturizer & Pelembap Wajah', parentCode: 'SKINCARE' },
    { code: 'SKIN_SERUM', name: 'Serum & Essence Wajah', parentCode: 'SKINCARE' },
    { code: 'SKIN_TONER', name: 'Toner & Exfoliator', parentCode: 'SKINCARE' },
    { code: 'SKIN_SUN', name: 'Sunscreen & UV Protection', parentCode: 'SKINCARE' },
    { code: 'SKIN_MASK', name: 'Masker Wajah & Clay Stick', parentCode: 'SKINCARE' },
    { code: 'SKIN_CLEAN', name: 'Cleanser & Sabun Cuci Muka', parentCode: 'SKINCARE' },
    // Sub-kategori Makeup
    { code: 'MKP_LIP', name: 'Lip Cosmetics (Lipstick, Mousse & Tint)', parentCode: 'MAKEUP' },
    { code: 'MKP_EYE', name: 'Eye Makeup (Mascara, Eyeliner & Brow)', parentCode: 'MAKEUP' },
    { code: 'MKP_FACE', name: 'Complexion (Cushion, Foundation & Powder)', parentCode: 'MAKEUP' },
    // Sub-kategori Bodycare
    { code: 'BODY_LOTION', name: 'Body Lotion & Serum Tubuh', parentCode: 'BODYCARE' },
    { code: 'BODY_HAIR', name: 'Hair Care & Shampoo', parentCode: 'BODYCARE' },
  ];

  for (const sc of subCategories) {
    const parentId = catMap.get(sc.parentCode) || null;
    const subCat = await prisma.category.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: sc.code } },
      update: { name: sc.name, parentId },
      create: { organizationId: organization.id, code: sc.code, name: sc.name, parentId },
    });
    catMap.set(sc.code, subCat.id);
  }

  // 8. BRANDS (Kosmetik Populer)
  const cosmeticBrands = [
    { code: 'SKINTIFIC', name: 'Skintific' },
    { code: 'SOMETHINC', name: 'Somethinc' },
    { code: 'WARDAH', name: 'Wardah Beauty' },
    { code: 'AVOSKIN', name: 'Avoskin' },
    { code: 'MAYBELLINE', name: 'Maybelline New York' },
    { code: 'GENERIC', name: 'Beauty Essentials' },
    { code: 'LOREAL', name: "L'Oreal Paris" },
    { code: 'NIVEA', name: 'Nivea' },
    { code: 'BIORE', name: 'Biore UV' },
    { code: 'HADALABO', name: 'Hada Labo Tokyo/Japan' },
    { code: 'KAHF', name: 'Kahf Men Care' },
  ];
  const brandMap = new Map<string, string>();
  for (const b of cosmeticBrands) {
    const brand = await prisma.brand.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: b.code } },
      update: { name: b.name },
      create: { organizationId: organization.id, ...b },
    });
    brandMap.set(b.code, brand.id);
  }

  // 9. TAXES (PPN 11%, PPN 0%, PB1 10%)
  const defaultTaxes = [
    { code: 'PPN_11', name: 'PPN 11%', rate: 11, type: 'EXCLUSIVE' as const, isDefault: true, scope: 'BOTH' as const },
    { code: 'PPN_0', name: 'PPN 0% (Bebas Pajak)', rate: 0, type: 'EXCLUSIVE' as const, isDefault: false, scope: 'BOTH' as const },
    { code: 'PB1_10', name: 'PB1 10% (Pajak Daerah)', rate: 10, type: 'EXCLUSIVE' as const, isDefault: false, scope: 'SALES' as const },
  ];
  const taxMap = new Map<string, any>();
  for (const tax of defaultTaxes) {
    const t = await prisma.tax.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: tax.code } },
      update: { name: tax.name, rate: tax.rate, isDefault: tax.isDefault, scope: tax.scope },
      create: { organizationId: organization.id, ...tax },
    });
    taxMap.set(tax.code, t);
  }

  // 10. PAYMENT METHODS & TERMS & SALES CHANNELS
  const defaultPaymentMethods = [
    { code: 'CASH', name: 'Uang Tunai (Kas Laci POS)', type: 'CASH' as const, sortOrder: 1 },
    { code: 'QRIS', name: 'QRIS Dinamis / Statis (BCA / Gopay / OVO / ShopeePay / Dana)', type: 'EWALLET' as const, sortOrder: 2 },
    { code: 'DEBIT_BCA', name: 'EDC Debit BCA', type: 'CARD' as const, sortOrder: 3 },
    { code: 'DEBIT_MANDIRI', name: 'EDC Debit Mandiri', type: 'CARD' as const, sortOrder: 4 },
    { code: 'CC_VISA_MASTER', name: 'Kartu Kredit Visa / Mastercard (EDC)', type: 'CARD' as const, sortOrder: 5 },
    { code: 'TRANSFER_BCA', name: 'Transfer Bank BCA (Virtual Account)', type: 'TRANSFER' as const, sortOrder: 6 },
    { code: 'TRANSFER_MANDIRI', name: 'Transfer Bank Mandiri (Virtual Account)', type: 'TRANSFER' as const, sortOrder: 7 },
    { code: 'CREDIT_NOTE', name: 'Nota Kredit / Saldo Deposit Pelanggan', type: 'OTHER' as const, sortOrder: 8 },
  ];

  // Cleanup old payment methods
  try {
    await prisma.paymentMethod.deleteMany({
      where: {
        organizationId: organization.id,
        code: { notIn: defaultPaymentMethods.map((pm) => pm.code) },
      },
    });
  } catch (_) {}

  for (const pm of defaultPaymentMethods) {
    await prisma.paymentMethod.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: pm.code } },
      update: { name: pm.name, sortOrder: pm.sortOrder, type: pm.type, isActive: true },
      create: { organizationId: organization.id, ...pm, isActive: true },
    });
  }

  const defaultPaymentTerms = [
    { code: 'COD', name: 'COD (Tunai / Bayar Langsung - 0 Hari)', dueDays: 0, discountPercent: 0, discountDays: 0 },
    { code: 'NET7', name: 'Net 7 Hari', dueDays: 7, discountPercent: 0, discountDays: 0 },
    { code: 'NET14', name: 'Net 14 Hari', dueDays: 14, discountPercent: 0, discountDays: 0 },
    { code: 'NET30', name: 'Net 30 Hari (Standar Kredit B2B)', dueDays: 30, discountPercent: 0, discountDays: 0 },
    { code: 'NET45', name: 'Net 45 Hari', dueDays: 45, discountPercent: 0, discountDays: 0 },
    { code: 'NET60', name: 'Net 60 Hari', dueDays: 60, discountPercent: 0, discountDays: 0 },
    { code: 'EOM', name: 'End of Month (Jatuh Tempo Akhir Bulan)', dueDays: 30, discountPercent: 0, discountDays: 0 },
    { code: '2_10_NET30', name: '2/10 Net 30 (Diskon 2% bila lunas 10 hari)', dueDays: 30, discountPercent: 2, discountDays: 10 },
  ];

  // Cleanup old payment terms
  try {
    await prisma.paymentTerm.deleteMany({
      where: {
        organizationId: organization.id,
        code: { notIn: defaultPaymentTerms.map((t) => t.code) },
      },
    });
  } catch (_) {}

  for (const term of defaultPaymentTerms) {
    await prisma.paymentTerm.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: term.code } },
      update: { name: term.name, dueDays: term.dueDays, discountPercent: term.discountPercent, discountDays: term.discountDays },
      create: { organizationId: organization.id, ...term },
    });
  }

  const defaultSalesChannels = [
    { code: 'STORE', name: 'Toko Ritel Offline / POS Kasir', channelType: 'STORE' as const, markupPercent: 0, sortOrder: 1 },
    { code: 'GOMART', name: 'GoMart Delivery', channelType: 'OTHER' as const, markupPercent: 15, sortOrder: 2 },
    { code: 'GRABMART', name: 'GrabMart Delivery', channelType: 'OTHER' as const, markupPercent: 15, sortOrder: 3 },
    { code: 'SHOPEEFOOD', name: 'ShopeeFood Mart', channelType: 'OTHER' as const, markupPercent: 20, sortOrder: 4 },
    { code: 'SHOPEE', name: 'Shopee Official Store', channelType: 'MARKETPLACE' as const, markupPercent: 10, sortOrder: 5 },
    { code: 'TOKOPEDIA', name: 'Tokopedia Beauty Store', channelType: 'MARKETPLACE' as const, markupPercent: 10, sortOrder: 6 },
    { code: 'WHATSAPP', name: 'WhatsApp & Social Commerce', channelType: 'OTHER' as const, markupPercent: 0, sortOrder: 7 },
    { code: 'WHOLESALE', name: 'B2B Grosir / Reseller Toko', channelType: 'STORE' as const, markupPercent: -5, sortOrder: 8 },
  ];

  // Cleanup old sales channels
  try {
    await prisma.salesChannel.deleteMany({
      where: {
        organizationId: organization.id,
        code: { notIn: defaultSalesChannels.map((sc) => sc.code) },
      },
    });
  } catch (_) {}

  for (const sc of defaultSalesChannels) {
    await prisma.salesChannel.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: sc.code } },
      update: { name: sc.name, markupPercent: sc.markupPercent, sortOrder: sc.sortOrder },
      create: { organizationId: organization.id, ...sc, taxId: taxMap.get('PPN_11')?.id },
    });
  }

  // 10.1 CLEANUP OLD / UNUSED MEMBER LEVELS & CONFIGURE EXACTLY 5 TIERS
  const validTierCodes = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'];
  const oldTiers = await prisma.memberLevel.findMany({
    where: {
      organizationId: organization.id,
      code: { notIn: validTierCodes },
    },
    select: { id: true },
  });
  if (oldTiers.length > 0) {
    const oldTierIds = oldTiers.map((t) => t.id);
    try {
      await prisma.customer.updateMany({ where: { memberLevelId: { in: oldTierIds } }, data: { memberLevelId: null } });
      await prisma.memberLevel.deleteMany({ where: { id: { in: oldTierIds } } });
    } catch (_) {}
  }

  const memberLevelsConfig = [
    { code: 'BRONZE', name: 'Member Bronze (Reguler)', minPoint: 0, discountPercent: 0, pointMultiplier: 1.0, isDefault: true, tierOrder: 1, rewardDescription: 'Akses promo member reguler dan pengumpulan poin belanja standar 1x.' },
    { code: 'SILVER', name: 'Member Silver', minPoint: 250, discountPercent: 5, pointMultiplier: 1.2, isDefault: false, tierOrder: 2, rewardDescription: 'Diskon 5% setiap transaksi dan bonus poin 1.2x lipat.' },
    { code: 'GOLD', name: 'Member Gold (VIP)', minPoint: 1000, discountPercent: 10, pointMultiplier: 1.5, isDefault: false, tierOrder: 3, rewardDescription: 'Diskon 10% all-item, prioritas antrean kasir, dan bonus poin 1.5x.' },
    { code: 'PLATINUM', name: 'Member Platinum (VVIP Beauty Club)', minPoint: 2500, discountPercent: 15, pointMultiplier: 2.0, isDefault: false, tierOrder: 4, rewardDescription: 'Diskon 15% all-item, complimentary beauty sample bulanan, dan bonus poin 2x.' },
    { code: 'DIAMOND', name: 'Member Diamond (Royal Elite)', minPoint: 5000, discountPercent: 20, pointMultiplier: 2.5, isDefault: false, tierOrder: 5, rewardDescription: 'Diskon 20% all-item, personal beauty consultant, undangan eksklusif launch event, dan bonus poin 2.5x.' },
  ];

  const memberLevelMap = new Map<string, string>();
  for (const lvl of memberLevelsConfig) {
    const ml = await prisma.memberLevel.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: lvl.code } },
      update: { name: lvl.name, minPoint: lvl.minPoint, discountPercent: lvl.discountPercent, isDefault: lvl.isDefault, tierOrder: lvl.tierOrder, pointMultiplier: lvl.pointMultiplier, rewardDescription: lvl.rewardDescription },
      create: { organizationId: organization.id, ...lvl },
    });
    memberLevelMap.set(lvl.code, ml.id);
  }

  // 11. SUPPLIERS & CUSTOMERS (Kosmetik)
  const cosmeticSuppliers = [
    { code: 'SUP_PARAGON', name: 'PT Paragon Technology & Innovation', phone: '021-58301234', email: 'order@paragon-corp.com', address: 'Jl. Swadharma Raya No. 1, Jakarta Barat', taxId: '01.345.678.9-031.000' },
    { code: 'SUP_SKINTIFIC', name: 'PT Skintific Beauty Indonesia', phone: '021-29881122', email: 'supply@skintific.co.id', address: 'Centennial Tower Lt. 18, Jakarta Selatan', taxId: '02.456.789.0-042.000' },
    { code: 'SUP_ROYAL', name: 'PT Royal Pesona Indonesia (Somethinc)', phone: '021-39504567', email: 'b2b@somethinc.com', address: 'Gedung Beauty Haul, Gading Serpong, Tangerang', taxId: '03.567.890.1-053.000' },
    { code: 'SUP_AVO', name: 'PT Avo Innovation Technology', phone: '0274-889900', email: 'distribution@avoskinbeauty.com', address: 'Jl. Kaliurang KM 9, Sleman, Yogyakarta', taxId: '04.678.901.2-064.000' },
    { code: 'SUP_LOREAL', name: "PT L'Oreal Indonesia", phone: '021-29887000', email: 'commercial@loreal.com', address: 'DBS Bank Tower Lt. 29, Ciputra World 1, Jakarta Selatan', taxId: '01.234.567.8-071.000' },
    { code: 'SUP_COSMAX', name: 'PT Cosmax Indonesia', phone: '021-8971234', email: 'sales@cosmax.co.id', address: 'Kawasan Industri Jababeka VI, Cikarang, Bekasi', taxId: '01.999.888.7-081.000' },
    { code: 'SUP_BEIERSDORF', name: 'PT Beiersdorf Indonesia (Nivea)', phone: '021-5279090', email: 'order.id@beiersdorf.com', address: 'Wisma Pondok Indah 2 Lt. 15, Jakarta Selatan', taxId: '01.111.222.3-011.000' },
    { code: 'SUP_UNILEVER', name: 'PT Unilever Enterprise Indonesia', phone: '021-80827000', email: 'b2b.order@unilever.com', address: 'Grha Unilever, BSD Green Office Park, Tangerang', taxId: '01.222.333.4-022.000' },
    { code: 'SUP_ROHTO', name: 'PT Rohto Laboratories Indonesia', phone: '021-8710333', email: 'marketing@rohto.co.id', address: 'Jl. Raya Jakarta-Bogor KM 30, Depok', taxId: '01.444.555.6-044.000' },
    { code: 'SUP_MANDOM', name: 'PT Mandom Indonesia Tbk', phone: '021-89842888', email: 'corporate@mandom.co.id', address: 'Kawasan Industri MM2100, Cibitung, Bekasi', taxId: '01.555.666.7-055.000' },
    { code: 'SUP_VICTORIA', name: 'PT Victoria Care Indonesia Tbk', phone: '021-54366666', email: 'info@vci.co.id', address: 'Puri Indah Financial Tower Lt. 10, Jakarta Barat', taxId: '01.666.777.8-066.000' },
    { code: 'SUP_KAO', name: 'PT KAO Indonesia', phone: '021-8980001', email: 'customercare@kao.co.id', address: 'Kawasan Industri Jababeka 1, Cikarang, Bekasi', taxId: '01.777.888.9-077.000' },
  ];
  const supplierMap = new Map<string, string>();
  for (const s of cosmeticSuppliers) {
    const sup = await prisma.supplier.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: s.code } },
      update: { name: s.name, phone: s.phone, email: s.email, address: s.address, taxId: s.taxId },
      create: { organizationId: organization.id, ...s },
    });
    supplierMap.set(s.code, sup.id);
  }

  const cosmeticCustomers = [
    { code: 'CUST_WALKIN', name: 'Pelanggan Umum (Walk-in)', phone: '-', email: 'pos@glowglam.local', address: 'Transaksi Langsung di Kasir Outlet', levelCode: 'BRONZE', loyaltyPoints: 0, totalEarnedPoints: 0, redeemablePoints: 0, creditLimit: 0 },
    { code: 'CUST_001', name: 'Amanda Clarissa', phone: '081234567890', email: 'amanda.c@gmail.com', address: 'Jl. Teuku Umar No. 12, Menteng, Jakarta Pusat', levelCode: 'GOLD', loyaltyPoints: 1150, totalEarnedPoints: 2400, redeemablePoints: 1150, creditLimit: 5000000 },
    { code: 'CUST_002', name: 'Citra Kirana', phone: '081398765432', email: 'citra.kirana@gmail.com', address: 'Jl. Metro Pondok Indah Blok TB No. 5, Jakarta Selatan', levelCode: 'PLATINUM', loyaltyPoints: 2850, totalEarnedPoints: 4900, redeemablePoints: 2850, creditLimit: 15000000 },
    { code: 'CUST_003', name: 'Dian Sastrowardoyo', phone: '081122334455', email: 'dian.sastro@gmail.com', address: 'Jl. Senopati No. 88, Kebayoran Baru, Jakarta Selatan', levelCode: 'PLATINUM', loyaltyPoints: 3600, totalEarnedPoints: 6200, redeemablePoints: 3600, creditLimit: 20000000 },
    { code: 'CUST_004', name: 'Raisa Andriana', phone: '081288991122', email: 'raisa.a@gmail.com', address: 'Jl. Dharmawangsa X No. 14, Jakarta Selatan', levelCode: 'GOLD', loyaltyPoints: 1420, totalEarnedPoints: 2800, redeemablePoints: 1420, creditLimit: 7500000 },
    { code: 'CUST_005', name: 'Tasya Farasya', phone: '081700112233', email: 'tasya.f@beauty.id', address: 'Boulevard Raya Blok QA No. 1, Kelapa Gading, Jakarta Utara', levelCode: 'DIAMOND', loyaltyPoints: 5800, totalEarnedPoints: 9500, redeemablePoints: 5800, creditLimit: 25000000 },
    { code: 'CUST_006', name: 'Rachel Vennya', phone: '081822334455', email: 'rachel.v@gmail.com', address: 'Cluster Foresta, BSD City, Tangerang Selatan', levelCode: 'SILVER', loyaltyPoints: 450, totalEarnedPoints: 800, redeemablePoints: 450, creditLimit: 3000000 },
    { code: 'CUST_007', name: 'Nagita Slavina', phone: '081199887766', email: 'nagita.s@rans.id', address: 'Komp. Green Andara Residences Blok B3, Cinere, Depok', levelCode: 'DIAMOND', loyaltyPoints: 7500, totalEarnedPoints: 14000, redeemablePoints: 7500, creditLimit: 50000000 },
    { code: 'CUST_008', name: 'Abel Cantika', phone: '081255443322', email: 'abel.cantika@gmail.com', address: 'Pakuwon City San Antonio N1, Surabaya Barat', levelCode: 'SILVER', loyaltyPoints: 380, totalEarnedPoints: 650, redeemablePoints: 380, creditLimit: 2500000 },
    { code: 'CUST_009', name: 'Clarissa Putri', phone: '081277889900', email: 'clarissa.putri@gmail.com', address: 'Jl. Raya Darmo Permai II No. 15, Surabaya', levelCode: 'GOLD', loyaltyPoints: 1350, totalEarnedPoints: 2600, redeemablePoints: 1350, creditLimit: 8000000 },
    { code: 'CUST_010', name: 'Titan Tyra', phone: '081311223344', email: 'titan.tyra@beautyclub.id', address: 'Jl. Bukit Golf Utama PB No. 20, Pondok Indah, Jakarta Selatan', levelCode: 'GOLD', loyaltyPoints: 1890, totalEarnedPoints: 3400, redeemablePoints: 1890, creditLimit: 10000000 },
    { code: 'CUST_011', name: 'Suhay Salim', phone: '081900887766', email: 'suhay.salim@gmail.com', address: 'Jl. Cik Ditiro No. 45, Menteng, Jakarta Pusat', levelCode: 'PLATINUM', loyaltyPoints: 3900, totalEarnedPoints: 7100, redeemablePoints: 3900, creditLimit: 22000000 },
    { code: 'CUST_012', name: 'Sarah Ayu', phone: '081244556677', email: 'sarah.ayu@gmail.com', address: 'Kertajaya Indah Timur Blok G-12, Surabaya Timur', levelCode: 'SILVER', loyaltyPoints: 620, totalEarnedPoints: 1100, redeemablePoints: 620, creditLimit: 4000000 },
    { code: 'CUST_013', name: 'Nanda Arsyinta', phone: '081355667788', email: 'nanda.arsyinta@gmail.com', address: 'Taman Kebon Jeruk Blok AX No. 9, Jakarta Barat', levelCode: 'BRONZE', loyaltyPoints: 180, totalEarnedPoints: 180, redeemablePoints: 180, creditLimit: 1000000 },
    { code: 'CUST_014', name: 'Vinna Gracia', phone: '081299001122', email: 'vinna.gracia@makeupartist.com', address: 'Jl. Gunawarman No. 34, Kebayoran Baru, Jakarta Selatan', levelCode: 'GOLD', loyaltyPoints: 2100, totalEarnedPoints: 4200, redeemablePoints: 2100, creditLimit: 12000000 },
    { code: 'CUST_015', name: 'Agnes Monica', phone: '081112223334', email: 'agnes.monica@official.com', address: 'Apartemen Kempinski Grand Indonesia Lt. 35, Jakarta Pusat', levelCode: 'DIAMOND', loyaltyPoints: 8800, totalEarnedPoints: 16500, redeemablePoints: 8800, creditLimit: 75000000 },
  ];
  for (const c of cosmeticCustomers) {
    const memberLevelId = memberLevelMap.get(c.levelCode) || memberLevelMap.get('BRONZE');
    await prisma.customer.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: c.code } },
      update: {
        name: c.name,
        phone: c.phone,
        email: c.email,
        address: c.address,
        memberLevelId,
        loyaltyPoints: c.loyaltyPoints,
        totalEarnedPoints: c.totalEarnedPoints,
        redeemablePoints: c.redeemablePoints || c.loyaltyPoints,
        creditLimit: c.creditLimit,
      },
      create: {
        organizationId: organization.id,
        code: c.code,
        name: c.name,
        phone: c.phone,
        email: c.email,
        address: c.address,
        memberLevelId,
        loyaltyPoints: c.loyaltyPoints,
        totalEarnedPoints: c.totalEarnedPoints,
        redeemablePoints: c.redeemablePoints || c.loyaltyPoints,
        creditLimit: c.creditLimit,
      },
    });
  }

  // 12. COSMETIC PRODUCTS WITH MULTI-LOTS & STOCK BALANCES
  const ppn11Id = taxMap.get('PPN_11')?.id;

  const cosmeticProducts = [
    // 1. Skintific 5X Ceramide (3 Lots)
    {
      sku: 'SKT-CERAMIDE-30G',
      code: 'PRD-SKT-001',
      name: 'Skintific 5X Ceramide Barrier Moisture Gel 30g',
      barcode: '8991234560011',
      description: 'Pelembap wajah dengan 5 tipe Ceramide untuk memperbaiki dan menjaga skin barrier.',
      categoryCode: 'SKIN_MOIST',
      brandCode: 'SKINTIFIC',
      uomCode: 'JAR',
      baseSellingPrice: 139000,
      basePurchasePrice: 85000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-SKT-26A01',
          manufactureDate: new Date('2025-10-01'),
          expiryDate: new Date('2027-10-31'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whGIToko, qty: 35 },
            { warehouse: whCentral, qty: 80 },
            { warehouse: whPIM, qty: 15 },
          ],
        },
        {
          lotNumber: 'LOT-SKT-26B02',
          manufactureDate: new Date('2026-01-15'),
          expiryDate: new Date('2028-06-30'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whGIToko, qty: 25 },
            { warehouse: whCentral, qty: 100 },
            { warehouse: whTP, qty: 20 },
          ],
        },
        {
          lotNumber: 'LOT-SKT-26C03',
          manufactureDate: new Date('2026-03-20'),
          expiryDate: new Date('2028-12-31'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whCentral, qty: 120 },
            { warehouse: whPIM, qty: 30 },
            { warehouse: whTP, qty: 25 },
          ],
        },
      ],
    },
    // 2. Somethinc Niacinamide Serum (3 Lots)
    {
      sku: 'SMT-NIACIN-20ML',
      code: 'PRD-SMT-001',
      name: 'Somethinc 5% Niacinamide + Sabi Beet Serum 20ml',
      barcode: '8991234560028',
      description: 'Serum pencerah wajah dengan Sabiwhite dan Niacinamide untuk menyamarkan noda hitam.',
      categoryCode: 'SKIN_SERUM',
      brandCode: 'SOMETHINC',
      uomCode: 'BTL',
      baseSellingPrice: 119000,
      basePurchasePrice: 72000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-SMT-26A',
          manufactureDate: new Date('2025-08-01'),
          expiryDate: new Date('2027-08-31'),
          supplierCode: 'SUP_ROYAL',
          stockDist: [
            { warehouse: whGIToko, qty: 25 },
            { warehouse: whCentral, qty: 60 },
          ],
        },
        {
          lotNumber: 'LOT-SMT-26B',
          manufactureDate: new Date('2026-02-01'),
          expiryDate: new Date('2028-03-31'),
          supplierCode: 'SUP_ROYAL',
          stockDist: [
            { warehouse: whGIToko, qty: 20 },
            { warehouse: whCentral, qty: 75 },
            { warehouse: whTP, qty: 15 },
          ],
        },
        {
          lotNumber: 'LOT-SMT-26C',
          manufactureDate: new Date('2026-04-10'),
          expiryDate: new Date('2028-08-31'),
          supplierCode: 'SUP_ROYAL',
          stockDist: [
            { warehouse: whCentral, qty: 90 },
            { warehouse: whPIM, qty: 25 },
            { warehouse: whTP, qty: 20 },
          ],
        },
      ],
    },
    // 3. Avoskin Miraculous Toner (3 Lots)
    {
      sku: 'AVO-TONER-100',
      code: 'PRD-AVO-001',
      name: 'Avoskin Miraculous Refining Toner 100ml',
      barcode: '8991234560059',
      description: 'Exfoliating toner dengan AHA, BHA, PHA, dan Niacinamide untuk membersihkan pori-pori.',
      categoryCode: 'SKIN_TONER',
      brandCode: 'AVOSKIN',
      uomCode: 'BTL',
      baseSellingPrice: 189000,
      basePurchasePrice: 115000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-AVO-2601',
          manufactureDate: new Date('2025-11-01'),
          expiryDate: new Date('2027-12-15'),
          supplierCode: 'SUP_AVO',
          stockDist: [
            { warehouse: whCentral, qty: 70 },
            { warehouse: whPIM, qty: 15 },
          ],
        },
        {
          lotNumber: 'LOT-AVO-2702',
          manufactureDate: new Date('2026-03-10'),
          expiryDate: new Date('2028-08-20'),
          supplierCode: 'SUP_AVO',
          stockDist: [
            { warehouse: whGIToko, qty: 25 },
            { warehouse: whCentral, qty: 60 },
            { warehouse: whTP, qty: 15 },
          ],
        },
        {
          lotNumber: 'LOT-AVO-2703',
          manufactureDate: new Date('2026-05-01'),
          expiryDate: new Date('2028-11-30'),
          supplierCode: 'SUP_AVO',
          stockDist: [
            { warehouse: whGIToko, qty: 30 },
            { warehouse: whCentral, qty: 80 },
            { warehouse: whPIM, qty: 20 },
          ],
        },
      ],
    },
    // 4. Skintific Sunscreen Mist (2 Lots)
    {
      sku: 'SKT-SUNSCREEN-30',
      code: 'PRD-SKT-002',
      name: 'Skintific All Day Light Sunscreen Mist SPF 50 PA++++ 120ml',
      barcode: '8991234560073',
      description: 'Sunscreen mist praktis dengan partikel ultra-halus untuk perlindungan UV kapan saja.',
      categoryCode: 'SKIN_SUN',
      brandCode: 'SKINTIFIC',
      uomCode: 'BTL',
      baseSellingPrice: 115000,
      basePurchasePrice: 70000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-SUN-26A',
          manufactureDate: new Date('2025-09-01'),
          expiryDate: new Date('2027-09-30'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whCentral, qty: 85 },
            { warehouse: whGIToko, qty: 30 },
          ],
        },
        {
          lotNumber: 'LOT-SUN-27B',
          manufactureDate: new Date('2026-02-15'),
          expiryDate: new Date('2028-04-30'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whCentral, qty: 90 },
            { warehouse: whTP, qty: 25 },
            { warehouse: whPIM, qty: 20 },
          ],
        },
      ],
    },
    // 5. Skintific Mugwort Clay Mask (2 Lots)
    {
      sku: 'SKT-MUGWORT-40',
      code: 'PRD-SKT-003',
      name: 'Skintific Mugwort Anti Pores & Acne Clay Stick Mask 40g',
      barcode: '8991234560097',
      description: 'Masker stick praktis dengan ekstrak Mugwort dan Salicylic Acid untuk meredakan jerawat.',
      categoryCode: 'SKIN_MASK',
      brandCode: 'SKINTIFIC',
      uomCode: 'TUBE',
      baseSellingPrice: 99000,
      basePurchasePrice: 58000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-MUG-26A',
          manufactureDate: new Date('2025-10-15'),
          expiryDate: new Date('2027-11-30'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whGIToko, qty: 20 },
            { warehouse: whCentral, qty: 55 },
          ],
        },
        {
          lotNumber: 'LOT-MUG-27B',
          manufactureDate: new Date('2026-03-01'),
          expiryDate: new Date('2028-05-31'),
          supplierCode: 'SUP_SKINTIFIC',
          stockDist: [
            { warehouse: whCentral, qty: 65 },
            { warehouse: whPIM, qty: 20 },
            { warehouse: whTP, qty: 20 },
          ],
        },
      ],
    },
    // 6. Wardah Hydra Rose Dewy Aqua Gel (2 Lots)
    {
      sku: 'WRD-HYDRA-GEL',
      code: 'PRD-WRD-002',
      name: 'Wardah Hydra Rose Dewy Aqua Gel 40g',
      barcode: '8991234560103',
      description: 'Pelembap bertekstur gel dengan 72 Hours Hydrating Active dan Rose Oil.',
      categoryCode: 'SKIN_MOIST',
      brandCode: 'WARDAH',
      uomCode: 'JAR',
      baseSellingPrice: 112000,
      basePurchasePrice: 68000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-WRD-2601',
          manufactureDate: new Date('2025-12-01'),
          expiryDate: new Date('2027-12-31'),
          supplierCode: 'SUP_PARAGON',
          stockDist: [
            { warehouse: whCentral, qty: 50 },
            { warehouse: whGIToko, qty: 30 },
          ],
        },
        {
          lotNumber: 'LOT-WRD-2602',
          manufactureDate: new Date('2026-03-15'),
          expiryDate: new Date('2028-06-30'),
          supplierCode: 'SUP_PARAGON',
          stockDist: [
            { warehouse: whCentral, qty: 70 },
            { warehouse: whPIM, qty: 25 },
            { warehouse: whTP, qty: 20 },
          ],
        },
      ],
    },
    // 7. Wardah Colorfit Velvet Lip Mousse
    {
      sku: 'WRD-LIP-01',
      code: 'PRD-WRD-001',
      name: 'Wardah Colorfit Velvet Matte Lip Mousse 01 Brown Dreamer',
      barcode: '8991234560035',
      description: 'Lip mousse dengan tekstur velvet lembut dan hasil akhir matte yang nyaman di bibir.',
      categoryCode: 'MKP_LIP',
      brandCode: 'WARDAH',
      uomCode: 'PCS',
      baseSellingPrice: 75000,
      basePurchasePrice: 45000,
      isLotTracked: false,
      stockDist: [
        { warehouse: whGIToko, qty: 60 },
        { warehouse: whPIM, qty: 35 },
        { warehouse: whTP, qty: 25 },
      ],
    },
    // 8. Maybelline Superstay Matte Ink 117 (2 Lots)
    {
      sku: 'MAY-STAY-117',
      code: 'PRD-MAY-001',
      name: 'Maybelline Superstay Matte Ink Liquid Lipstick - 117 Groundbreaker',
      barcode: '8991234560042',
      description: 'Lip cream transferproof tahan lama hingga 16 jam dengan pigmentasi intens.',
      categoryCode: 'MKP_LIP',
      brandCode: 'MAYBELLINE',
      uomCode: 'PCS',
      baseSellingPrice: 125000,
      basePurchasePrice: 80000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-MAY-25K',
          manufactureDate: new Date('2025-11-10'),
          expiryDate: new Date('2028-05-31'),
          supplierCode: 'SUP_LOREAL',
          stockDist: [
            { warehouse: whGIToko, qty: 25 },
            { warehouse: whCentral, qty: 60 },
          ],
        },
        {
          lotNumber: 'LOT-MAY-26C',
          manufactureDate: new Date('2026-03-01'),
          expiryDate: new Date('2028-11-30'),
          supplierCode: 'SUP_LOREAL',
          stockDist: [
            { warehouse: whPIM, qty: 20 },
            { warehouse: whTP, qty: 25 },
            { warehouse: whCentral, qty: 50 },
          ],
        },
      ],
    },
    // 9. Maybelline Sky High Mascara (2 Lots)
    {
      sku: 'MAY-LASH-SEN',
      code: 'PRD-MAY-002',
      name: 'Maybelline Lash Sensational Sky High Waterproof Mascara',
      barcode: '8991234560110',
      description: 'Maskara waterproof yang melentikkan dan memanjangkan bulu mata ekstra hingga 24 jam.',
      categoryCode: 'MKP_EYE',
      brandCode: 'MAYBELLINE',
      uomCode: 'PCS',
      baseSellingPrice: 145000,
      basePurchasePrice: 92000,
      isLotTracked: true,
      lots: [
        {
          lotNumber: 'LOT-LASH-2601',
          manufactureDate: new Date('2026-01-10'),
          expiryDate: new Date('2028-08-31'),
          supplierCode: 'SUP_LOREAL',
          stockDist: [
            { warehouse: whGIToko, qty: 35 },
            { warehouse: whCentral, qty: 45 },
          ],
        },
        {
          lotNumber: 'LOT-LASH-2602',
          manufactureDate: new Date('2026-04-05'),
          expiryDate: new Date('2029-01-31'),
          supplierCode: 'SUP_LOREAL',
          stockDist: [
            { warehouse: whPIM, qty: 25 },
            { warehouse: whTP, qty: 20 },
            { warehouse: whCentral, qty: 60 },
          ],
        },
      ],
    },
    // 10. Somethinc Hooman UV Cushion
    {
      sku: 'SMT-CUSHION-02',
      code: 'PRD-SMT-002',
      name: 'Somethinc Hooman Breathable UV Cushion SPF 35 - 02 Sand',
      barcode: '8991234560066',
      description: 'Cushion breathable dengan coverage medium-to-high dan matte finish yang tahan seharian.',
      categoryCode: 'MKP_FACE',
      brandCode: 'SOMETHINC',
      uomCode: 'PCS',
      baseSellingPrice: 185000,
      basePurchasePrice: 110000,
      isLotTracked: false,
      stockDist: [
        { warehouse: whGIToko, qty: 20 },
        { warehouse: whPIM, qty: 15 },
        { warehouse: whTP, qty: 10 },
      ],
    },
    // 11. Beauty Blender Sponge Puff
    {
      sku: 'ACC-SPONGE-01',
      code: 'PRD-ACC-001',
      name: 'Beauty Blender Sponge Puff Premium Tear Drop',
      barcode: '8991234560080',
      description: 'Sponge aplikator foundation dan cushion lembut tanpa menyerap banyak produk.',
      categoryCode: 'TOOLS',
      brandCode: 'GENERIC',
      uomCode: 'PCS',
      baseSellingPrice: 25000,
      basePurchasePrice: 10000,
      isLotTracked: false,
      stockDist: [
        { warehouse: whGIToko, qty: 80 },
        { warehouse: whPIM, qty: 50 },
        { warehouse: whTP, qty: 40 },
      ],
    },
    // 12. Professional Makeup Brush Set
    {
      sku: 'ACC-BRUSH-SET',
      code: 'PRD-ACC-002',
      name: 'Professional Makeup Brush Set 5-in-1 with Pouch',
      barcode: '8991234560127',
      description: 'Set kuas makeup profesional lengkap dengan bulu sintetis halus premium.',
      categoryCode: 'TOOLS',
      brandCode: 'GENERIC',
      uomCode: 'BOX',
      baseSellingPrice: 175000,
      basePurchasePrice: 95000,
      isLotTracked: false,
      stockDist: [
        { warehouse: whCentral, qty: 40 },
        { warehouse: whGIToko, qty: 15 },
        { warehouse: whPIM, qty: 10 },
      ],
    },
    // 13. L'Oreal Elseve Hair Serum (TANPA STOK / 0 STOK)
    {
      sku: 'LOR-OIL-100',
      code: 'PRD-LOR-001',
      name: 'L\'Oreal Paris Elseve Extraordinary Oil Gold Hair Serum 100ml',
      barcode: '8991234560134',
      description: 'Serum perawatan rambut intensif untuk kilau berkilau dan melembutkan rambut kusut tanpa rasa lepek.',
      categoryCode: 'BODY_HAIR',
      brandCode: 'LOREAL',
      uomCode: 'BTL',
      baseSellingPrice: 165000,
      basePurchasePrice: 110000,
      isLotTracked: false,
      stockDist: [], // Kosong: Stok 0
    },
    // 14. Nivea Extra Bright Body Lotion (TANPA STOK / 0 STOK)
    {
      sku: 'NIV-BODY-180',
      code: 'PRD-NIV-001',
      name: 'Nivea Extra Bright C&E Vitamin Body Lotion 180ml',
      barcode: '8991234560141',
      description: 'Lotion tubuh dengan 50x Vitamin C dan konsentrat Vitamin E untuk kulit cerah dan bercahaya.',
      categoryCode: 'BODY_LOTION',
      brandCode: 'NIVEA',
      uomCode: 'TUBE',
      baseSellingPrice: 45000,
      basePurchasePrice: 28000,
      isLotTracked: false,
      stockDist: [], // Kosong: Stok 0
    },
    // 15. Biore UV Aqua Rich Sunscreen (TANPA STOK / 0 STOK)
    {
      sku: 'BIO-SUN-50G',
      code: 'PRD-BIO-001',
      name: 'Biore UV Aqua Rich Watery Essence SPF 50+ PA++++ 50g',
      barcode: '8991234560158',
      description: 'Sunscreen bertekstur watery yang sangat ringan dengan perlindungan micro defense menyeluruh.',
      categoryCode: 'SKIN_SUN',
      brandCode: 'BIORE',
      uomCode: 'TUBE',
      baseSellingPrice: 128000,
      basePurchasePrice: 82000,
      isLotTracked: false,
      stockDist: [], // Kosong: Stok 0
    },
    // 16. Hada Labo Gokujyun Premium Lotion (TANPA STOK / 0 STOK)
    {
      sku: 'HDL-LOTION-100',
      code: 'PRD-HDL-001',
      name: 'Hada Labo Gokujyun Premium Hyaluronic Acid Lotion 100ml',
      barcode: '8991234560165',
      description: 'Hydrating toner lotion dengan 7 tipe Hyaluronic Acid untuk kelembapan ekstra mendalam.',
      categoryCode: 'SKIN_TONER',
      brandCode: 'HADALABO',
      uomCode: 'BTL',
      baseSellingPrice: 105000,
      basePurchasePrice: 68000,
      isLotTracked: false,
      stockDist: [], // Kosong: Stok 0
    },
    // 17. Kahf Oil & Acne Care Face Wash (TANPA STOK / 0 STOK)
    {
      sku: 'KHF-WASH-100',
      code: 'PRD-KHF-001',
      name: 'Kahf Oil & Acne Care Face Wash 100ml',
      barcode: '8991234560172',
      description: 'Sabun cuci muka pria dengan HydroBalance dan Pure Cleanse untuk mengurangi minyak dan jerawat.',
      categoryCode: 'SKIN_CLEAN',
      brandCode: 'KAHF',
      uomCode: 'TUBE',
      baseSellingPrice: 39000,
      basePurchasePrice: 24000,
      isLotTracked: false,
      stockDist: [], // Kosong: Stok 0
    },
  ];

  for (const prodData of cosmeticProducts) {
    const categoryId = catMap.get(prodData.categoryCode);
    const brandId = brandMap.get(prodData.brandCode);
    const defaultUom = Array.from(uomMap.values())[0] || '';
    const baseUomId = uomMap.get(prodData.uomCode) || uomMap.get('PCS') || defaultUom;

    const product = await prisma.product.upsert({
      where: { organizationId_sku: { organizationId: organization.id, sku: prodData.sku } },
      update: {
        name: prodData.name,
        code: prodData.code,
        barcode: prodData.barcode,
        description: prodData.description,
        categoryId,
        brandId,
        baseUomId,
        baseSellingPrice: prodData.baseSellingPrice,
        basePurchasePrice: prodData.basePurchasePrice,
        salesTaxIds: ppn11Id ? [ppn11Id] : [],
        purchaseTaxIds: ppn11Id ? [ppn11Id] : [],
        isLotTracked: prodData.isLotTracked,
        isArchived: false,
        type: 'STORABLE',
      },
      create: {
        organizationId: organization.id,
        sku: prodData.sku,
        code: prodData.code,
        name: prodData.name,
        barcode: prodData.barcode,
        description: prodData.description,
        categoryId,
        brandId,
        baseUomId: baseUomId || '',
        baseSellingPrice: prodData.baseSellingPrice,
        basePurchasePrice: prodData.basePurchasePrice,
        salesTaxIds: ppn11Id ? [ppn11Id] : [],
        purchaseTaxIds: ppn11Id ? [ppn11Id] : [],
        isLotTracked: prodData.isLotTracked,
        isArchived: false,
        type: 'STORABLE',
      },
    });

    // Seed ProductOutletPrice for all 3 outlets
    for (const ot of activeOutlets) {
      await prisma.productOutletPrice.upsert({
        where: { productId_outletId: { productId: product.id, outletId: ot.id } },
        update: {
          purchasePrice: prodData.basePurchasePrice,
          sellingPrice: prodData.baseSellingPrice,
          valuationCost: prodData.basePurchasePrice,
          isActive: true,
        },
        create: {
          productId: product.id,
          outletId: ot.id,
          purchasePrice: prodData.basePurchasePrice,
          sellingPrice: prodData.baseSellingPrice,
          valuationCost: prodData.basePurchasePrice,
          isActive: true,
        },
      });
    }

    // Seed Lots & Stock Balances
    if (prodData.isLotTracked && (prodData as any).lots) {
      for (const lotInfo of (prodData as any).lots) {
        const supplierId = lotInfo.supplierCode ? supplierMap.get(lotInfo.supplierCode) : null;
        const lot = await prisma.productLot.upsert({
          where: {
            organizationId_productId_lotNumber: {
              organizationId: organization.id,
              productId: product.id,
              lotNumber: lotInfo.lotNumber,
            },
          },
          update: {
            expiryDate: lotInfo.expiryDate,
            manufactureDate: lotInfo.manufactureDate,
            supplierId,
          },
          create: {
            organizationId: organization.id,
            productId: product.id,
            lotNumber: lotInfo.lotNumber,
            manufactureDate: lotInfo.manufactureDate,
            expiryDate: lotInfo.expiryDate,
            supplierId,
          },
        });

        for (const dist of lotInfo.stockDist) {
          const existingBalance = await prisma.stockBalance.findFirst({
            where: {
              organizationId: organization.id,
              warehouseId: dist.warehouse.id,
              productId: product.id,
              lotId: lot.id,
            },
          });

          if (existingBalance) {
            await prisma.stockBalance.update({
              where: { id: existingBalance.id },
              data: {
                qtyOnHand: dist.qty,
                qtyAvailable: dist.qty,
                qtyReserved: 0,
                avgCost: prodData.basePurchasePrice,
              },
            });
          } else {
            await prisma.stockBalance.create({
              data: {
                organizationId: organization.id,
                warehouseId: dist.warehouse.id,
                productId: product.id,
                lotId: lot.id,
                qtyOnHand: dist.qty,
                qtyAvailable: dist.qty,
                qtyReserved: 0,
                avgCost: prodData.basePurchasePrice,
              },
            });
          }
        }
      }
    } else if ((prodData as any).stockDist) {
      // Non-lot tracked product
      for (const dist of (prodData as any).stockDist) {
        const existingBalance = await prisma.stockBalance.findFirst({
          where: {
            organizationId: organization.id,
            warehouseId: dist.warehouse.id,
            productId: product.id,
            lotId: null,
          },
        });

        if (existingBalance) {
          await prisma.stockBalance.update({
            where: { id: existingBalance.id },
            data: {
              qtyOnHand: dist.qty,
              qtyAvailable: dist.qty,
              qtyReserved: 0,
              avgCost: prodData.basePurchasePrice,
            },
          });
        } else {
          await prisma.stockBalance.create({
            data: {
              organizationId: organization.id,
              warehouseId: dist.warehouse.id,
              productId: product.id,
              lotId: null,
              qtyOnHand: dist.qty,
              qtyAvailable: dist.qty,
              qtyReserved: 0,
              avgCost: prodData.basePurchasePrice,
            },
          });
        }
      }
    }
  }

  // 13. RBAC ROLES & STAFF DEMO USERS
  const permissionDefinitions = [
    ['user.view', 'user', 'view'],
    ['user.manage', 'user', 'manage'],
    ['role.manage', 'role', 'manage'],
    ['audit.view', 'audit', 'view'],
    ['audit.purge', 'audit', 'purge'],
    ['company.view', 'company', 'view'],
    ['company.manage', 'company', 'manage'],
    ['outlet.manage', 'outlet', 'manage'],
    ['warehouse.manage', 'warehouse', 'manage'],
    ['register.manage', 'register', 'manage'],
    ['numbering.manage', 'numbering', 'manage'],
    ['product.view', 'product', 'view'],
    ['product.manage', 'product', 'manage'],
    ['category.manage', 'category', 'manage'],
    ['brand.manage', 'brand', 'manage'],
    ['uom.manage', 'uom', 'manage'],
    ['customer.view', 'customer', 'view'],
    ['customer.manage', 'customer', 'manage'],
    ['supplier.view', 'supplier', 'view'],
    ['supplier.manage', 'supplier', 'manage'],
    ['member-level.manage', 'member-level', 'manage'],
    ['payment-method.manage', 'payment-method', 'manage'],
    ['payment-term.manage', 'payment-term', 'manage'],
    ['tax.manage', 'tax', 'manage'],
    ['sales-channel.manage', 'sales-channel', 'manage'],
    ['customer.view_sensitive', 'customer', 'view_sensitive'],
    ['supplier.view_sensitive', 'supplier', 'view_sensitive'],
    ['sensitive_data.export', 'sensitive_data', 'export'],
    ['inventory.view', 'inventory', 'view'],
    ['inventory.manage', 'inventory', 'manage'],
    ['purchase.view', 'purchase', 'view'],
    ['purchase.manage', 'purchase', 'manage'],
    ['pos.view', 'pos', 'view'],
    ['pos.manage', 'pos', 'manage'],
    ['pos.session.open', 'pos', 'session.open'],
    ['pos.session.view', 'pos', 'session.view'],
    ['pos.session.close', 'pos', 'session.close'],
    ['pos.cash.adjust', 'pos', 'cash.adjust'],
    ['pos.cart.manage', 'pos', 'cart.manage'],
    ['pos.checkout', 'pos', 'checkout'],
    ['pos.void', 'pos', 'void'],
    ['pos.return', 'pos', 'return'],
    ['pos.reprint', 'pos', 'reprint'],
    ['pos.supervisor_override', 'pos', 'supervisor_override'],
    ['promotion.view', 'promotion', 'view'],
    ['promotion.manage', 'promotion', 'manage'],
    ['loyalty.view', 'loyalty', 'view'],
    ['loyalty.manage', 'loyalty', 'manage'],
    ['report.view', 'report', 'view'],
    ['finance.view', 'finance', 'view'],
    ['finance.manage', 'finance', 'manage'],
    ['reports.view', 'reports', 'view'],
    ['reports.export', 'reports', 'export'],
  ] as const;

  const permissionMap = new Map<string, string>();
  for (const [code, resource, action] of permissionDefinitions) {
    const permission = await prisma.permission.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: { resource, action },
      create: { organizationId: organization.id, code, resource, action },
    });
    permissionMap.set(code, permission.id);
  }

  const defaultRolesConfig = [
    { code: 'ADMIN', name: 'Administrator', permissions: permissionDefinitions.map(([code]) => code) },
    {
      code: 'ADMIN_HEAD',
      name: 'Admin Head (Kantor Pusat)',
      permissions: [
        'company.view', 'company.manage', 'outlet.manage', 'warehouse.manage', 'register.manage', 'numbering.manage',
        'product.view', 'product.manage', 'category.manage', 'brand.manage', 'uom.manage',
        'customer.view', 'customer.manage', 'supplier.view', 'supplier.manage', 'customer.view_sensitive', 'supplier.view_sensitive', 'sensitive_data.export',
        'member-level.manage', 'payment-method.manage', 'payment-term.manage', 'tax.manage', 'sales-channel.manage',
        'inventory.view', 'inventory.manage', 'purchase.view', 'purchase.manage',
        'promotion.view', 'promotion.manage', 'loyalty.view', 'loyalty.manage',
        'report.view', 'reports.view', 'reports.export', 'finance.view',
        'pos.view', 'pos.session.view', 'pos.reprint', 'user.view', 'audit.view',
      ],
    },
    {
      code: 'ADMIN_OUTLET',
      name: 'Admin Outlet (Kepala Toko)',
      permissions: [
        'company.view', 'outlet.manage', 'warehouse.manage', 'register.manage',
        'product.view', 'customer.view', 'customer.manage', 'supplier.view',
        'inventory.view', 'inventory.manage', 'purchase.view',
        'pos.view', 'pos.manage', 'pos.session.open', 'pos.session.view', 'pos.session.close', 'pos.cash.adjust', 'pos.cart.manage', 'pos.checkout', 'pos.void', 'pos.return', 'pos.reprint', 'pos.supervisor_override',
        'promotion.view', 'loyalty.view', 'report.view', 'reports.view',
      ],
    },
    {
      code: 'CASHIER',
      name: 'Kasir Toko (Beauty Advisor)',
      permissions: [
        'pos.view', 'pos.session.open', 'pos.session.view', 'pos.session.close', 'pos.cash.adjust', 'pos.cart.manage', 'pos.checkout', 'pos.return', 'pos.reprint',
        'product.view', 'customer.view', 'customer.manage', 'promotion.view', 'loyalty.view',
      ],
    },
    {
      code: 'WAREHOUSE',
      name: 'Staff Gudang & Logistik',
      permissions: [
        'inventory.view', 'inventory.manage', 'product.view', 'purchase.view', 'supplier.view', 'report.view', 'reports.view', 'reports.export',
      ],
    },
    {
      code: 'PROCUREMENT',
      name: 'Purchasing & Pengadaan Kosmetik',
      permissions: [
        'purchase.view', 'purchase.manage', 'supplier.view', 'supplier.manage', 'supplier.view_sensitive', 'product.view', 'product.manage', 'inventory.view', 'report.view', 'reports.view', 'reports.export',
      ],
    },
    {
      code: 'FINANCE',
      name: 'Finance & Pembayaran',
      permissions: [
        'finance.view', 'finance.manage', 'report.view', 'reports.view', 'reports.export', 'purchase.view', 'pos.view', 'pos.session.view', 'payment-method.manage', 'payment-term.manage', 'tax.manage', 'customer.view', 'supplier.view', 'customer.view_sensitive', 'supplier.view_sensitive', 'audit.view',
      ],
    },
    {
      code: 'ACCOUNTING',
      name: 'Accounting & Akuntansi',
      permissions: [
        'finance.view', 'finance.manage', 'report.view', 'reports.view', 'reports.export', 'product.view', 'inventory.view', 'tax.manage', 'purchase.view', 'audit.view',
      ],
    },
    {
      code: 'SUPERVISOR',
      name: 'Supervisor Outlet',
      permissions: [
        'pos.view', 'pos.manage', 'pos.session.open', 'pos.session.view', 'pos.session.close', 'pos.cash.adjust', 'pos.cart.manage', 'pos.checkout', 'pos.void', 'pos.return', 'pos.reprint', 'pos.supervisor_override', 'product.view', 'inventory.view', 'inventory.manage', 'customer.view', 'customer.manage', 'report.view', 'reports.view', 'promotion.view', 'promotion.manage', 'loyalty.view', 'loyalty.manage',
      ],
    },
  ];

  const roleMap = new Map<string, string>();
  for (const roleCfg of defaultRolesConfig) {
    const role = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: roleCfg.code } },
      update: { name: roleCfg.name },
      create: { organizationId: organization.id, code: roleCfg.code, name: roleCfg.name },
    });
    roleMap.set(roleCfg.code, role.id);

    for (const permCode of roleCfg.permissions) {
      const permId = permissionMap.get(permCode);
      if (permId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
          update: {},
          create: { roleId: role.id, permissionId: permId },
        });
      }
    }
  }

  // 14. STAFF DEMO ACCOUNTS (Clean 9 distinct roles)
  const defaultUsersConfig = [
    { email: process.env.SEED_ADMIN_EMAIL || 'admin@rjpos.local', displayName: 'Super Administrator', roleCode: 'ADMIN', password: process.env.SEED_ADMIN_PASSWORD || 'Admin123!' },
    { email: 'head@rjpos.local', displayName: 'Budi Santoso (Admin Head GI)', roleCode: 'ADMIN_HEAD', password: 'Staff123!' },
    { email: 'pim.admin@rjpos.local', displayName: 'Siti Rahma (Kepala Toko PIM 2)', roleCode: 'ADMIN_OUTLET', password: 'Staff123!' },
    { email: 'kasir@rjpos.local', displayName: 'Dewi Lestari (Kasir / BA)', roleCode: 'CASHIER', password: 'Staff123!' },
    { email: 'gudang@rjpos.local', displayName: 'Ahmad Fauzi (Logistik Pusat)', roleCode: 'WAREHOUSE', password: 'Staff123!' },
    { email: 'purchasing@rjpos.local', displayName: 'Rina Wijaya (Purchasing)', roleCode: 'PROCUREMENT', password: 'Staff123!' },
    { email: 'finance@rjpos.local', displayName: 'Hendra Setiawan (Finance)', roleCode: 'FINANCE', password: 'Staff123!' },
    { email: 'accounting@rjpos.local', displayName: 'Maya Putri (Accounting)', roleCode: 'ACCOUNTING', password: 'Staff123!' },
    { email: 'supervisor@rjpos.local', displayName: 'Doni Pratama (Supervisor)', roleCode: 'SUPERVISOR', password: 'Staff123!' },
  ];

  const validEmails = defaultUsersConfig.map((u) => u.email);
  const redundantUsers = await prisma.user.findMany({
    where: {
      organizationId: organization.id,
      email: { notIn: validEmails },
    },
    select: { id: true },
  });
  if (redundantUsers.length > 0) {
    const redundantUserIds = redundantUsers.map((u) => u.id);
    try {
      await prisma.userRole.deleteMany({ where: { userId: { in: redundantUserIds } } });
      await prisma.userOutletAccess.deleteMany({ where: { userId: { in: redundantUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: redundantUserIds } } });
    } catch (_) {}
  }

  const defaultSupervisorPin = process.env.SEED_SUPERVISOR_PIN || '123456';
  const defaultPinHash = await argon2.hash(defaultSupervisorPin);

  for (const userCfg of defaultUsersConfig) {
    const passwordHash = await argon2.hash(userCfg.password);
    const isSupervisorRole = ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR', 'MANAGER'].includes(userCfg.roleCode);
    const pinHash = isSupervisorRole ? defaultPinHash : null;

    const user = await prisma.user.upsert({
      where: { email: userCfg.email },
      update: { displayName: userCfg.displayName, passwordHash, pinHash, status: 'ACTIVE', organizationId: organization.id },
      create: { organizationId: organization.id, email: userCfg.email, displayName: userCfg.displayName, passwordHash, pinHash, status: 'ACTIVE' },
    });

    const roleId = roleMap.get(userCfg.roleCode);
    if (roleId) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId } },
        update: {},
        create: { userId: user.id, roleId },
      });
    }

    // Access to all 3 active outlets
    for (const ot of activeOutlets) {
      await prisma.userOutletAccess.upsert({
        where: { userId_outletId: { userId: user.id, outletId: ot.id } },
        update: {},
        create: { userId: user.id, outletId: ot.id },
      });
    }
  }

  // 15. DEMO PURCHASE ORDERS (PO)
  const adminUser = await prisma.user.findFirst({ where: { organizationId: organization.id } });
  const uomPcs = await prisma.uom.findFirst({ where: { organizationId: organization.id, code: 'PCS' } });
  const vat11Tax = await prisma.tax.findFirst({ where: { organizationId: organization.id, name: { contains: '11%' } } });

  const allSuppliers = await prisma.supplier.findMany({ where: { organizationId: organization.id } });
  const suppParagon = allSuppliers.find((s) => s.code === 'SUP_PARAGON') || allSuppliers[0];
  const suppSkintific = allSuppliers.find((s) => s.code === 'SUP_SKINTIFIC') || allSuppliers[1] || allSuppliers[0];
  const suppRoyal = allSuppliers.find((s) => s.code === 'SUP_ROYAL') || allSuppliers[2] || allSuppliers[0];
  const suppLoreal = allSuppliers.find((s) => s.code === 'SUP_LOREAL') || allSuppliers[3] || allSuppliers[0];

  const allProducts = await prisma.product.findMany({ where: { organizationId: organization.id } });
  const prodWardah = allProducts.find((p) => p.sku === 'WRD-LIP-01') || allProducts[0];
  const prodMakeOver = allProducts.find((p) => p.sku === 'MKO-POWDER-01') || allProducts[1] || allProducts[0];
  const prodSkintificGel = allProducts.find((p) => p.sku === 'SKT-CERAMIDE-30G') || allProducts[2] || allProducts[0];
  const prodSkintificSun = allProducts.find((p) => p.sku === 'SKT-SUNSCREEN-30') || allProducts[3] || allProducts[0];
  const prodSomethincSerum = allProducts.find((p) => p.sku === 'SMT-NIACIN-20ML') || allProducts[4] || allProducts[0];
  const prodSomethincClean = allProducts.find((p) => p.sku === 'SMT-CLEANSER-100') || allProducts[5] || allProducts[0];
  const prodLorealOil = allProducts.find((p) => p.sku === 'LOR-OIL-100') || allProducts[6] || allProducts[0];
  const prodBiore = allProducts.find((p) => p.sku === 'BIO-SUN-50G') || allProducts[7] || allProducts[0];
  const prodSponge = allProducts.find((p) => p.sku === 'ACC-SPONGE-01') || allProducts[8] || allProducts[0];

  if (adminUser && uomPcs && suppParagon && suppSkintific && suppRoyal && suppLoreal) {
    const demoPOs = [
      {
        poNumber: 'PO-202609-0001',
        supplierId: suppParagon.id,
        status: 'RECEIVED' as const,
        orderDate: new Date(Date.now() - 86400000 * 10),
        expectedDeliveryDate: new Date(Date.now() - 86400000 * 5),
        notes: 'Pesanan bulanan kosmetik Paragon Official (Wardah & Make Over). Sudah diterima lengkap di Gudang Pusat.',
        lines: [
          { product: prodWardah, qtyOrdered: 100, qtyReceived: 100, unitPrice: 45000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
          { product: prodMakeOver, qtyOrdered: 50, qtyReceived: 50, unitPrice: 80000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
        ],
      },
      {
        poNumber: 'PO-202609-0002',
        supplierId: suppSkintific.id,
        status: 'PARTIALLY_RECEIVED' as const,
        orderDate: new Date(Date.now() - 86400000 * 4),
        expectedDeliveryDate: new Date(Date.now() + 86400000 * 2),
        notes: 'Restock skincare viral Skintific. Pengiriman batch 1 sebagian sudah tiba di outlet Grand Indonesia.',
        lines: [
          { product: prodSkintificGel, qtyOrdered: 80, qtyReceived: 50, unitPrice: 85000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
          { product: prodSkintificSun, qtyOrdered: 50, qtyReceived: 30, unitPrice: 70000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
        ],
      },
      {
        poNumber: 'PO-202609-0003',
        supplierId: suppRoyal.id,
        status: 'SUBMITTED' as const,
        orderDate: new Date(Date.now() - 86400000 * 1),
        expectedDeliveryDate: new Date(Date.now() + 86400000 * 5),
        notes: 'PO Resmi Somethinc Serum & Cleanser. PO telah dikonfirmasi dan menunggu jadwal pengiriman vendor.',
        lines: [
          { product: prodSomethincSerum, qtyOrdered: 60, qtyReceived: 0, unitPrice: 72000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
          { product: prodSomethincClean, qtyOrdered: 40, qtyReceived: 0, unitPrice: 60000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
        ],
      },
      {
        poNumber: 'PO-202609-0004',
        supplierId: suppLoreal.id,
        status: 'DRAFT' as const,
        orderDate: new Date(),
        expectedDeliveryDate: new Date(Date.now() + 86400000 * 7),
        notes: 'Draft rencana pembelian produk perawatan rambut L\'Oreal & Biore UV Sunscreen.',
        lines: [
          { product: prodLorealOil, qtyOrdered: 30, qtyReceived: 0, unitPrice: 95000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
          { product: prodBiore, qtyOrdered: 50, qtyReceived: 0, unitPrice: 75000, taxRate: 11, taxIds: vat11Tax ? [vat11Tax.id] : [] },
        ],
      },
    ];

    for (const poItem of demoPOs) {
      let totalAmount = 0;
      const lineCreates = poItem.lines.map((l) => {
        const lineTax = (l.unitPrice * l.qtyOrdered * l.taxRate) / 100;
        const subtotal = l.unitPrice * l.qtyOrdered + lineTax;
        totalAmount += subtotal;
        return {
          productId: l.product.id,
          uomId: uomPcs.id,
          qtyOrdered: l.qtyOrdered,
          qtyReceived: l.qtyReceived,
          unitPrice: l.unitPrice,
          taxRate: l.taxRate,
          taxIds: l.taxIds,
          subtotal,
        };
      });

      const existingPO = await prisma.purchaseOrder.findFirst({
        where: { organizationId: organization.id, poNumber: poItem.poNumber },
      });

      if (existingPO) {
        await prisma.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: existingPO.id } });
        await prisma.purchaseOrder.update({
          where: { id: existingPO.id },
          data: {
            supplierId: poItem.supplierId,
            status: poItem.status,
            orderDate: poItem.orderDate,
            expectedDeliveryDate: poItem.expectedDeliveryDate,
            notes: poItem.notes,
            totalAmount,
            lines: {
              create: lineCreates,
            },
          },
        });
      } else {
        await prisma.purchaseOrder.create({
          data: {
            organizationId: organization.id,
            poNumber: poItem.poNumber,
            supplierId: poItem.supplierId,
            status: poItem.status,
            orderDate: poItem.orderDate,
            expectedDeliveryDate: poItem.expectedDeliveryDate,
            notes: poItem.notes,
            totalAmount,
            createdById: adminUser.id,
            lines: {
              create: lineCreates,
            },
          },
        });
      }
    }
  }

  // 16. PROMOTIONS & VOUCHERS SHOWCASE SEED (Clean & Comprehensive)
  try {
    await prisma.promotionUsage.deleteMany({ where: { organizationId: organization.id } });
    await prisma.promotionTier.deleteMany({ where: { promotion: { organizationId: organization.id } } });
    await prisma.promotionOutletScope.deleteMany({ where: { promotion: { organizationId: organization.id } } });
    await prisma.promotionChannelScope.deleteMany({ where: { promotion: { organizationId: organization.id } } });
    await prisma.promotion.deleteMany({ where: { organizationId: organization.id } });
  } catch (_) {}

  const catSkincareId = catMap.get('SKINCARE');
  const catMakeupId = catMap.get('MAKEUP');
  const catLipId = catMap.get('MKP_LIP');
  const storeChannel = await prisma.salesChannel.findFirst({ where: { organizationId: organization.id, code: 'STORE' } });

  // 1. All Catalog 10% Discount (Per Line Item — applies to each product line)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-HEBOH10',
      name: 'Diskon Heboh 10% Semua Produk',
      description: 'Diskon 10% untuk setiap item produk kosmetik dengan minimal belanja Rp 100.000 (Maks potongan Rp 25.000 per item).',
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      priority: 10,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      discountValue: 10,
      minSpendAmount: 100000,
      maxDiscountAmount: 25000,
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 86400000),
    },
  });

  // 2. Category Skincare Discount 15% (Line Item with excluded product)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-SKINCARE15',
      name: 'Promo Skincare Glowing 15%',
      description: 'Diskon 15% untuk seluruh kategori Skincare & turunannya (Moisturizer, Serum, Toner, Sunscreen). Kecuali produk tertentu.',
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      priority: 20,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      discountValue: 15,
      maxDiscountAmount: 50000,
      minSpendAmount: 50000,
      includedCategoryIds: catSkincareId ? [catSkincareId] : [],
      excludedProductIds: prodBiore ? [prodBiore.id] : [],
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 45 * 86400000),
    },
  });

  // 3. Specific Products Discount Rp 20.000 (Line Item)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-SERUM-DEAL',
      name: 'Super Deal Serum & Moisturizer Hemat Rp 20.000',
      description: 'Potongan langsung Rp 20.000 khusus pembelian Somethinc Niacinamide Serum dan Skintific 5X Ceramide Gel.',
      type: 'FIXED_AMOUNT',
      status: 'ACTIVE',
      priority: 30,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      discountValue: 20000,
      includedProductIds: [prodSkintificGel.id, prodSomethincSerum.id],
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
    },
  });

  // 4. Flash Sale 25% Category Makeup (Line Item)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-FLASH-25',
      name: 'Flash Sale Rias Cantik Makeup 25%',
      description: 'Diskon kilat 25% untuk seluruh produk kategori Makeup (Lip, Eye, Complexion).',
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      priority: 40,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      discountValue: 25,
      maxDiscountAmount: 75000,
      minSpendAmount: 30000,
      includedCategoryIds: catMakeupId ? [catMakeupId] : [],
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 14 * 86400000),
    },
  });

  // 5. Buy 2 Get 1 Free (Lip Makeup - Same Category Reward)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-B2G1-LIP',
      name: 'Beli 2 Gratis 1 Lip Cosmetics',
      description: 'Beli 2 item lipstik/lip tint apa saja di kategori Lip Makeup, gratis 1 item lipstik tambahan termurah (Diskon 100%).',
      type: 'BUY_X_GET_Y',
      rewardType: 'SAME_OR_CATEGORY',
      status: 'ACTIVE',
      priority: 25,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      buyQty: 2,
      getQty: 1,
      getDiscountPercent: 100,
      includedCategoryIds: catLipId ? [catLipId] : (catMakeupId ? [catMakeupId] : []),
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
    },
  });

  // 6. Buy 1 Skintific Gel Get 1 Free Gift (Specific Freebie SKU Reward)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-B1G1-GIFT',
      name: 'Beli 1 Skintific Gel Gratis 1 Beauty Sponge',
      description: 'Beli 1 pcs Skintific 5X Ceramide Gel 30g, dapatkan Gratis 1 pcs Beauty Sponge Premium (Diskon 100%).',
      type: 'BUY_X_GET_Y',
      rewardType: 'SPECIFIC_PRODUCT',
      rewardProductId: prodSponge ? prodSponge.id : null,
      status: 'ACTIVE',
      priority: 35,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      buyQty: 1,
      getQty: 1,
      getDiscountPercent: 100,
      includedProductIds: [prodSkintificGel.id],
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
    },
  });

  // 7. Tiered Discount (Grosir Kosmetik Berdasarkan Volume)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'PROMO-TIERED-QTY',
      name: 'Diskon Grosir Bertingkat',
      description: 'Beli 3+ diskon 5%, Beli 6+ diskon 10%, Beli 12+ diskon 15% per produk.',
      type: 'TIERED_DISCOUNT',
      status: 'ACTIVE',
      priority: 15,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      usageLimitGlobal: null,
      usageLimitPerCustomer: null,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 86400000),
      tiers: {
        create: [
          { tierNumber: 1, minThreshold: 3, discountValue: 5, tierType: 'QUANTITY' },
          { tierNumber: 2, minThreshold: 6, discountValue: 10, tierType: 'QUANTITY' },
          { tierNumber: 3, minThreshold: 12, discountValue: 15, tierType: 'QUANTITY' },
        ],
      },
    },
  });

  // 8. VIP Member Exclusive Voucher (20% Disc for Gold, Platinum, Diamond)
  const vipTierIds = [
    memberLevelMap.get('GOLD'),
    memberLevelMap.get('PLATINUM'),
    memberLevelMap.get('DIAMOND'),
  ].filter((id): id is string => typeof id === 'string');

  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'VCH-VIP-20',
      name: 'Voucher Eksklusif Member VIP 20%',
      description: 'Voucher diskon 20% khusus anggota keanggotaan Gold, Platinum, dan Diamond.',
      isVoucher: true,
      voucherCode: 'VIP20GLOW',
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      priority: 50,
      stackingMode: 'STACKABLE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 20,
      maxDiscountAmount: 100000,
      minSpendAmount: 150000,
      isCustomerTierExclusive: true,
      allowedCustomerTierIds: vipTierIds,
      usageLimitGlobal: 100,
      usageLimitPerCustomer: 2,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 86400000),
    },
  });

  // 9. Offline POS Store Exclusive Voucher
  const posPromo = await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'VCH-POS-KASIR',
      name: 'Voucher Belanja Kasir Toko Rp 15.000',
      description: 'Voucher potongan Rp 15.000 khusus transaksi langsung di kasir outlet offline (POS).',
      isVoucher: true,
      voucherCode: 'KASIR15K',
      type: 'FIXED_AMOUNT',
      status: 'ACTIVE',
      priority: 35,
      stackingMode: 'STACKABLE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 15000,
      minSpendAmount: 75000,
      isChannelExclusive: storeChannel ? true : false,
      usageLimitGlobal: 500,
      usageLimitPerCustomer: 1,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
    },
  });
  if (storeChannel) {
    await prisma.promotionChannelScope.create({
      data: {
        promotionId: posPromo.id,
        salesChannelId: storeChannel.id,
      },
    });
  }

  // 10. Voucher Bebas Ongkir Delivery Rp 10.000
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'VCH-ONGKIR',
      name: 'Voucher Potongan Ongkir Rp 10.000',
      description: 'Voucher potongan biaya kirim atau pesanan senilai Rp 10.000 untuk minimal belanja Rp 50.000.',
      isVoucher: true,
      voucherCode: 'ONGKIRGRATIS',
      type: 'FIXED_AMOUNT',
      status: 'ACTIVE',
      priority: 20,
      stackingMode: 'STACKABLE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 10000,
      minSpendAmount: 50000,
      usageLimitGlobal: 1000,
      usageLimitPerCustomer: 3,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 86400000),
    },
  });

  // 11. Exclusive Non-Stackable Super Voucher (Untuk uji coba aturan promo non-stackable)
  await prisma.promotion.create({
    data: {
      organizationId: organization.id,
      code: 'VCH-SUPER-50',
      name: 'Super Voucher Spesial Rp 50.000 (Non-Stackable)',
      description: 'Voucher diskon Rp 50.000 non-stackable (tidak dapat digabung dengan promo lain) dengan min belanja Rp 200.000.',
      isVoucher: true,
      voucherCode: 'EXCLUSIVE50K',
      type: 'FIXED_AMOUNT',
      status: 'ACTIVE',
      priority: 90,
      stackingMode: 'EXCLUSIVE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 50000,
      minSpendAmount: 200000,
      usageLimitGlobal: 50,
      usageLimitPerCustomer: 1,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
    },
  });

  // 12. Batch Vouchers Demo (5 unique single-use coupons)
  for (let i = 1; i <= 5; i++) {
    const couponCode = `WELCOME-${1000 + i}`;
    await prisma.promotion.create({
      data: {
        organizationId: organization.id,
        code: `VCH-${couponCode}`,
        name: `Voucher Kupon Selamat Datang (${couponCode})`,
        description: `Kupon voucher batch unik single-use (1x pakai) untuk pelanggan baru.`,
        isVoucher: true,
        voucherCode: couponCode,
        type: 'PERCENTAGE',
        status: 'ACTIVE',
        priority: 10,
        stackingMode: 'STACKABLE',
        applyTarget: 'ORDER_HEADER',
        discountValue: 10,
        maxDiscountAmount: 20000,
        minSpendAmount: 50000,
        usageLimitGlobal: 1,
        usageLimitPerCustomer: 1,
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 86400000),
      },
    });
  }

  // 17. SAMPLE TRANSACTIONS & MULTI-OUTLET HISTORICAL DATA
  console.log('📦 Seeding rich multi-outlet transactions (Sessions, Orders, Invoices, CN, PO, Stock Transfers)...');

  const whGISample = await prisma.warehouse.findFirst({ where: { organizationId: organization.id, code: 'WH_GI' } });
  const whCentralSample = await prisma.warehouse.findFirst({ where: { organizationId: organization.id, code: 'WH_CENTRAL' } }) || whGISample;
  const whPIMSample = await prisma.warehouse.findFirst({ where: { organizationId: organization.id, code: 'WH_PIM' } });
  const whTPSample = await prisma.warehouse.findFirst({ where: { organizationId: organization.id, code: 'WH_TP' } });

  const custGold = await prisma.customer.findFirst({ where: { organizationId: organization.id, phone: { contains: '081234567890' } } }) || (await prisma.customer.findFirst({ where: { organizationId: organization.id } }));
  const allCustomers = await prisma.customer.findMany({ where: { organizationId: organization.id } });
  const allWarehouses = await prisma.warehouse.findMany({ where: { organizationId: organization.id } });
  const allOutlets = await prisma.outlet.findMany({ where: { organizationId: organization.id } });
  const allChannels = await prisma.salesChannel.findMany({ where: { organizationId: organization.id } });
  const defaultChannel = allChannels[0];
  const defaultUom = uomPcs || { id: 'uom_pcs' };
  const adminUserObj = (await prisma.user.findFirst({ where: { organizationId: organization.id } }))!;
  const actorUserId: string = adminUserObj.id;

  // Clean old historical transaction data
  console.log('🧹 Cleaning old transaction records...');
  try {
    await prisma.stockMovement.deleteMany({ where: { organizationId: organization.id } });
    await prisma.stockBalance.deleteMany({ where: { organizationId: organization.id } });
    await prisma.salesPayment.deleteMany({ where: { salesOrder: { organizationId: organization.id } } });
    await prisma.salesReturnLine.deleteMany({});
    await prisma.salesReturn.deleteMany({ where: { organizationId: organization.id } });
    await prisma.creditNoteLine.deleteMany({});
    await prisma.creditNote.deleteMany({ where: { organizationId: organization.id } });
    await prisma.salesInvoiceLine.deleteMany({});
    await prisma.salesInvoice.deleteMany({ where: { organizationId: organization.id } });
    await prisma.salesOrderLine.deleteMany({});
    await prisma.salesOrder.deleteMany({ where: { organizationId: organization.id } });
    try {
      await prisma.posCartLine.deleteMany({});
      await prisma.posCart.deleteMany({});
    } catch (_) {}
    await prisma.posSession.deleteMany({ where: { organizationId: organization.id } });
    await prisma.purchaseInvoiceLine.deleteMany({});
    await prisma.purchaseInvoice.deleteMany({ where: { organizationId: organization.id } });
    await prisma.purchaseReceiptLine.deleteMany({});
    await prisma.purchaseReceipt.deleteMany({ where: { organizationId: organization.id } });
    await prisma.purchaseOrderLine.deleteMany({});
    await prisma.purchaseOrder.deleteMany({ where: { organizationId: organization.id } });
  } catch (err) {
    console.warn('Cleanup notice:', err);
  }

  // 17.1 Initial Stock Inflow (IN Movements) for ALL Warehouses to ensure realistic inventory
  console.log('📥 Seeding Initial Warehouse Stock Movements...');
  for (const prod of allProducts) {
    const cost = prod.basePurchasePrice || 50000;
    const prodLots = await prisma.productLot.findMany({ where: { organizationId: organization.id, productId: prod.id } });
    const defaultLotId = prodLots[0]?.id || null;

    // WH_CENTRAL: Hub Buffer (120 pcs)
    if (whCentralSample) {
      await prisma.stockMovement.create({
        data: {
          organizationId: organization.id,
          warehouseId: whCentralSample.id,
          productId: prod.id,
          lotId: defaultLotId,
          movementType: 'IN',
          quantity: 120,
          unitCost: cost,
          totalCost: 120 * cost,
          referenceType: 'INITIAL_STOCK',
          referenceId: 'INIT-CENTRAL-001',
          notes: `Stok Awal Gudang Pusat Hub - ${prod.name}`,
          actorUserId,
          createdAt: new Date(Date.now() - 86400000 * 30),
        },
      });
    }
    // WH_GI: Toko Flagship GI (50 pcs)
    if (whGISample) {
      await prisma.stockMovement.create({
        data: {
          organizationId: organization.id,
          warehouseId: whGISample.id,
          productId: prod.id,
          lotId: defaultLotId,
          movementType: 'IN',
          quantity: 50,
          unitCost: cost,
          totalCost: 50 * cost,
          referenceType: 'INITIAL_STOCK',
          referenceId: 'INIT-GI-001',
          notes: `Stok Awal Toko Grand Indonesia - ${prod.name}`,
          actorUserId,
          createdAt: new Date(Date.now() - 86400000 * 30),
        },
      });
    }
    // WH_PIM: Toko PIM 2 (35 pcs)
    if (whPIMSample) {
      await prisma.stockMovement.create({
        data: {
          organizationId: organization.id,
          warehouseId: whPIMSample.id,
          productId: prod.id,
          lotId: defaultLotId,
          movementType: 'IN',
          quantity: 35,
          unitCost: cost,
          totalCost: 35 * cost,
          referenceType: 'INITIAL_STOCK',
          referenceId: 'INIT-PIM-001',
          notes: `Stok Awal Toko PIM 2 Jakarta - ${prod.name}`,
          actorUserId,
          createdAt: new Date(Date.now() - 86400000 * 30),
        },
      });
    }
    // WH_TP: Toko TP Surabaya (40 pcs)
    if (whTPSample) {
      await prisma.stockMovement.create({
        data: {
          organizationId: organization.id,
          warehouseId: whTPSample.id,
          productId: prod.id,
          lotId: defaultLotId,
          movementType: 'IN',
          quantity: 40,
          unitCost: cost,
          totalCost: 40 * cost,
          referenceType: 'INITIAL_STOCK',
          referenceId: 'INIT-TP-001',
          notes: `Stok Awal Toko TP Surabaya - ${prod.name}`,
          actorUserId,
          createdAt: new Date(Date.now() - 86400000 * 30),
        },
      });
    }
  }

  // 17.2 Multi-Warehouse Purchase Orders (PO), GRNs & Vendor Bills
  console.log('📑 Seeding Multi-Warehouse POs, GRNs & Vendor Bills...');
  const poSuppliers = await prisma.supplier.findMany({ where: { organizationId: organization.id } });
  const poSuppParagon = poSuppliers.find((s) => s.code === 'SUP_PARAGON') || poSuppliers[0];
  const poSuppSkintific = poSuppliers.find((s) => s.code === 'SUP_SKINTIFIC') || poSuppliers[0];
  const poSuppMaybelline = poSuppliers.find((s) => s.code === 'SUP_MAYBELLINE') || poSuppliers[0];

  const poConfigs = [
    {
      poNumber: 'PO-202608-0001',
      supplier: poSuppParagon,
      wh: whCentralSample,
      status: 'RECEIVED' as const,
      daysAgo: 25,
      items: [
        { sku: 'WRD-LIP-01', qty: 100, cost: 45000 },
        { sku: 'WRD-HYDRA-GEL', qty: 50, cost: 35000 },
      ],
    },
    {
      poNumber: 'PO-202609-0002',
      supplier: poSuppSkintific,
      wh: whGISample,
      status: 'RECEIVED' as const,
      daysAgo: 18,
      items: [
        { sku: 'SKT-CERAMIDE-30G', qty: 60, cost: 95000 },
        { sku: 'SKT-SUNSCREEN-30', qty: 40, cost: 65000 },
      ],
    },
    {
      poNumber: 'PO-202609-0003',
      supplier: poSuppMaybelline,
      wh: whPIMSample,
      status: 'RECEIVED' as const,
      daysAgo: 12,
      items: [
        { sku: 'MAY-STAY-117', qty: 50, cost: 75000 },
        { sku: 'MAY-LASH-SEN', qty: 40, cost: 80000 },
      ],
    },
    {
      poNumber: 'PO-202609-0004',
      supplier: poSuppParagon,
      wh: whTPSample,
      status: 'SUBMITTED' as const,
      daysAgo: 3,
      items: [
        { sku: 'AVO-TONER-100', qty: 30, cost: 110000 },
        { sku: 'SKT-MUGWORT-40', qty: 25, cost: 70000 },
      ],
    },
  ];

  for (const poItem of poConfigs) {
    if (!poItem.supplier || !poItem.wh) continue;
    const orderDate = new Date(Date.now() - 86400000 * poItem.daysAgo);
    const poLinesData = poItem.items.map((item) => {
      const prod = allProducts.find((p) => p.sku === item.sku) || allProducts[0];
      const subtotal = item.qty * item.cost;
      return {
        productId: prod.id,
        uomId: defaultUom.id,
        qtyOrdered: item.qty,
        qtyReceived: poItem.status === 'RECEIVED' ? item.qty : 0,
        unitPrice: item.cost,
        taxRate: 11,
        subtotal: subtotal * 1.11,
      };
    });

    const totalSub = poLinesData.reduce((acc, l) => acc + (l.qtyOrdered * l.unitPrice), 0);
    const totalTax = totalSub * 0.11;
    const totalAmt = totalSub + totalTax;

    const createdPO = await prisma.purchaseOrder.create({
      data: {
        organizationId: organization.id,
        poNumber: poItem.poNumber,
        supplierId: poItem.supplier.id,
        createdById: adminUserObj!.id,
        orderDate,
        expectedDeliveryDate: new Date(orderDate.getTime() + 86400000 * 4),
        status: poItem.status,
        totalAmount: totalAmt,
        notes: `PO pembelian ke ${poItem.supplier.name} (${poItem.wh.name})`,
        lines: {
          create: poLinesData,
        },
      },
    });

    if (poItem.status === 'RECEIVED') {
      const grnNum = `GRN-${poItem.poNumber.substring(3)}`;
      const createdGRN = await prisma.purchaseReceipt.create({
        data: {
          organizationId: organization.id,
          receiptNumber: grnNum,
          purchaseOrderId: createdPO.id,
          supplierId: poItem.supplier.id,
          warehouseId: poItem.wh.id,
          receivedDate: new Date(orderDate.getTime() + 86400000 * 2),
          status: 'POSTED',
          notes: `Penerimaan barang PO ${poItem.poNumber} di ${poItem.wh.name}`,
          receivedById: actorUserId,
          lines: {
            create: poLinesData.map((l) => ({
              productId: l.productId,
              uomId: l.uomId,
              qtyReceived: l.qtyReceived,
              unitCost: l.unitPrice,
              subtotal: l.qtyReceived * l.unitPrice,
            })),
          },
        },
      });

      // Stock Movement IN for GRN
      for (const line of poLinesData) {
        await prisma.stockMovement.create({
          data: {
            organizationId: organization.id,
            warehouseId: poItem.wh.id,
            productId: line.productId,
            movementType: 'IN',
            quantity: line.qtyReceived,
            unitCost: line.unitPrice,
            totalCost: line.qtyReceived * line.unitPrice,
            referenceType: 'PURCHASE_RECEIPT',
            referenceId: createdGRN.id,
            notes: `Penerimaan Pembelian GRN ${grnNum} (${poItem.wh.name})`,
            actorUserId,
            createdAt: new Date(orderDate.getTime() + 86400000 * 2),
          },
        });
      }

      // Vendor Bill (AP)
      const billNum = `BILL-${poItem.poNumber.substring(3)}`;
      await prisma.purchaseInvoice.create({
        data: {
          organizationId: organization.id,
          invoiceNumber: billNum,
          supplierId: poItem.supplier.id,
          purchaseReceiptId: createdGRN.id,
          invoiceDate: new Date(orderDate.getTime() + 86400000 * 3),
          dueDate: new Date(orderDate.getTime() + 86400000 * 33),
          status: 'UNPAID',
          subtotal: totalSub,
          taxAmount: totalTax,
          totalAmount: totalAmt,
          outstandingAmount: totalAmt,
          lines: {
            create: poLinesData.map((l) => ({
              productId: l.productId,
              uomId: l.uomId,
              qty: l.qtyReceived,
              unitPrice: l.unitPrice,
              subtotal: l.qtyReceived * l.unitPrice,
            })),
          },
        },
      });
    }
  }

  // 17.3 Multi-Outlet POS Sessions Configuration (Closed & Open Sessions per Outlet)
  console.log('🖥️ Seeding POS Registers & Sessions per Outlet...');
  const outletSessionMap: Record<string, { closedSession: any; activeSession: any; register: any; warehouse: any }> = {};

  for (const ot of allOutlets) {
    const reg = await prisma.register.findFirst({ where: { outletId: ot.id } }) || (await prisma.register.findFirst());
    const wh = (ot.code === 'GI_STORE' ? whGISample : (ot.code === 'PIM_STORE' ? whPIMSample : whTPSample)) || whGISample;

    // Closed Session (Past Shift)
    const closedSession = await prisma.posSession.create({
      data: {
        organizationId: organization.id,
        outletId: ot.id,
        warehouseId: wh!.id,
        registerId: reg!.id,
        cashierUserId: adminUserObj!.id,
        sessionNumber: `SES-${ot.code}-202609-001`,
        status: 'CLOSED',
        openingCashFloat: 500000,
        openedAt: new Date(Date.now() - 86400000 * 2),
        closedAt: new Date(Date.now() - 86400000 * 2 + 28800000),
        closingCashExpected: ot.code === 'GI_STORE' ? 1250000 : (ot.code === 'PIM_STORE' ? 950000 : 800000),
        closingCashActual: ot.code === 'GI_STORE' ? 1250000 : (ot.code === 'PIM_STORE' ? 950000 : 800000),
        cashDifference: 0,
        closingNotes: `Shift kasir cabang ${ot.name} telah selesai & direkonsiliasi.`,
      },
    });

    // Active Session (Current Running Shift)
    const activeSession = await prisma.posSession.create({
      data: {
        organizationId: organization.id,
        outletId: ot.id,
        warehouseId: wh!.id,
        registerId: reg!.id,
        cashierUserId: adminUserObj!.id,
        sessionNumber: `SES-${ot.code}-202609-002`,
        status: 'OPEN',
        openingCashFloat: ot.code === 'GI_STORE' ? 500000 : (ot.code === 'PIM_STORE' ? 300000 : 400000),
        openedAt: new Date(Date.now() - 3600000 * 3), // opened 3 hours ago
      },
    });

    outletSessionMap[ot.code] = {
      closedSession,
      activeSession,
      register: reg,
      warehouse: wh,
    };
  }

  // 17.3 Distinct Multi-Outlet Sales Orders, Invoices, Payments, and Stock Movements
  console.log('🛍️ Seeding distinct sales transactions for GI, PIM, and TP...');

  const outletSalesProfiles = [
    // Outlet 1: GI Store (Flagship - Skincare & High Value Bundles)
    {
      outletCode: 'GI_STORE',
      orders: [
        { code: '0001', daysAgo: 14, cust: allCustomers[0], items: [{ sku: 'SKT-CERAMIDE-30G', qty: 2 }, { sku: 'SKT-SUNSCREEN-30', qty: 2 }], payMethod: 'QRIS', partial: false },
        { code: '0002', daysAgo: 11, cust: allCustomers[1] || allCustomers[0], items: [{ sku: 'SMT-NIACIN-20ML', qty: 3 }, { sku: 'SMT-CUSHION-02', qty: 1 }], payMethod: 'CASH', partial: false },
        { code: '0003', daysAgo: 8, cust: allCustomers[2] || allCustomers[0], items: [{ sku: 'AVO-TONER-100', qty: 2 }, { sku: 'SKT-MUGWORT-40', qty: 2 }], payMethod: 'CARD', partial: true },
        { code: '0004', daysAgo: 5, cust: allCustomers[0], items: [{ sku: 'MAY-STAY-117', qty: 2 }, { sku: 'MAY-LASH-SEN', qty: 2 }], payMethod: 'TRANSFER', partial: false },
        { code: '0005', daysAgo: 2, cust: allCustomers[1] || allCustomers[0], items: [{ sku: 'SKT-CERAMIDE-30G', qty: 1 }, { sku: 'WRD-HYDRA-GEL', qty: 2 }], payMethod: 'QRIS', partial: false },
        { code: '0006', daysAgo: 1, cust: allCustomers[2] || allCustomers[0], items: [{ sku: 'ACC-BRUSH-SET', qty: 1 }, { sku: 'SMT-CUSHION-02', qty: 1 }], payMethod: 'CASH', partial: false },
      ],
      creditNotes: [
        { cnCode: '0001', invCode: '0003', sku: 'AVO-TONER-100', qty: 1, reason: 'Retur 1 pcs Avoskin Toner (Kemasan Rusak)', daysAgo: 7 },
      ],
    },
    // Outlet 2: PIM Store (Pondok Indah Mall 2 - Makeup, Lip & Beauty Tools)
    {
      outletCode: 'PIM_STORE',
      orders: [
        { code: '0001', daysAgo: 12, cust: allCustomers[1] || allCustomers[0], items: [{ sku: 'WRD-LIP-01', qty: 3 }, { sku: 'MAY-STAY-117', qty: 2 }], payMethod: 'CASH', partial: false },
        { code: '0002', daysAgo: 9, cust: allCustomers[2] || allCustomers[0], items: [{ sku: 'ACC-SPONGE-01', qty: 4 }, { sku: 'ACC-BRUSH-SET', qty: 2 }], payMethod: 'QRIS', partial: false },
        { code: '0003', daysAgo: 6, cust: allCustomers[0], items: [{ sku: 'MAY-LASH-SEN', qty: 3 }, { sku: 'SMT-CUSHION-02', qty: 2 }], payMethod: 'CARD', partial: true },
        { code: '0004', daysAgo: 3, cust: allCustomers[1] || allCustomers[0], items: [{ sku: 'WRD-LIP-01', qty: 2 }, { sku: 'ACC-SPONGE-01', qty: 2 }], payMethod: 'CASH', partial: false },
        { code: '0005', daysAgo: 1, cust: allCustomers[2] || allCustomers[0], items: [{ sku: 'MAY-STAY-117', qty: 1 }, { sku: 'SKT-SUNSCREEN-30', qty: 1 }], payMethod: 'QRIS', partial: false },
      ],
      creditNotes: [
        { cnCode: '0001', invCode: '0001', sku: 'WRD-LIP-01', qty: 1, reason: 'Retur 1 pcs Wardah Lip Cream (Salah shade warna)', daysAgo: 10 },
      ],
    },
    // Outlet 3: TP Surabaya (Tunjungan Plaza - Sunscreen, Toner, Moisturizer & Daily Care)
    {
      outletCode: 'TP_STORE',
      orders: [
        { code: '0001', daysAgo: 13, cust: allCustomers[2] || allCustomers[0], items: [{ sku: 'SKT-SUNSCREEN-30', qty: 3 }, { sku: 'AVO-TONER-100', qty: 2 }], payMethod: 'QRIS', partial: false },
        { code: '0002', daysAgo: 10, cust: allCustomers[0], items: [{ sku: 'WRD-HYDRA-GEL', qty: 3 }, { sku: 'SKT-MUGWORT-40', qty: 2 }], payMethod: 'TRANSFER', partial: false },
        { code: '0003', daysAgo: 7, cust: allCustomers[1] || allCustomers[0], items: [{ sku: 'SMT-NIACIN-20ML', qty: 2 }, { sku: 'SKT-CERAMIDE-30G', qty: 2 }], payMethod: 'CARD', partial: false },
        { code: '0004', daysAgo: 4, cust: allCustomers[2] || allCustomers[0], items: [{ sku: 'SKT-SUNSCREEN-30', qty: 2 }, { sku: 'WRD-LIP-01', qty: 2 }], payMethod: 'CASH', partial: false },
        { code: '0005', daysAgo: 1, cust: allCustomers[0], items: [{ sku: 'AVO-TONER-100', qty: 1 }, { sku: 'SMT-CUSHION-02', qty: 1 }], payMethod: 'QRIS', partial: false },
      ],
      creditNotes: [
        { cnCode: '0001', invCode: '0002', sku: 'WRD-HYDRA-GEL', qty: 1, reason: 'Retur 1 pcs Wardah Hydra Gel (Salah beli tipe kulit)', daysAgo: 6 },
      ],
    },
  ];

  for (const prof of outletSalesProfiles) {
    const ot = allOutlets.find((o) => o.code === prof.outletCode) || allOutlets[0];
    const sessionConfig = outletSessionMap[prof.outletCode];
    const targetWh = sessionConfig?.warehouse || whGISample;
    const targetReg = sessionConfig?.register;
    const posSession = sessionConfig?.closedSession;

    for (const ord of prof.orders) {
      const orderDate = new Date(Date.now() - 86400000 * ord.daysAgo);
      const orderNum = `SO-${ot.code}-202609-${ord.code}`;
      const invNum = `INV-${ot.code}-202609-${ord.code}`;

      const linesData = ord.items.map((it) => {
        const prod = allProducts.find((p) => p.sku === it.sku) || allProducts[0];
        const price = prod.baseSellingPrice || 100000;
        const sub = it.qty * price;
        return {
          productId: prod.id,
          uomId: defaultUom.id,
          quantity: it.qty,
          unitPrice: price,
          taxAmount: sub * 0.11,
          subtotal: sub * 1.11,
        };
      });

      const subtotal = linesData.reduce((acc, l) => acc + (l.quantity * l.unitPrice), 0);
      const taxAmount = subtotal * 0.11;
      const totalAmount = subtotal + taxAmount;
      const paidAmount = ord.partial ? Math.round(totalAmount * 0.6) : totalAmount;
      const outstandingAmount = totalAmount - paidAmount;

      // Create Sales Order
      const createdSO = await prisma.salesOrder.create({
        data: {
          organizationId: organization.id,
          orderNumber: orderNum,
          outletId: ot.id,
          warehouseId: targetWh!.id,
          registerId: targetReg?.id || '',
          posSessionId: posSession?.id || '',
          cashierUserId: actorUserId,
          customerId: ord.cust?.id || custGold!.id,
          salesChannelId: defaultChannel.id,
          status: 'COMPLETED',
          paymentStatus: ord.partial ? 'PARTIALLY_PAID' : 'PAID',
          subtotal,
          taxAmount,
          totalAmount,
          paidAmount,
          createdAt: orderDate,
          lines: {
            create: linesData,
          },
        },
      });

      // Create Sales Invoice (AR)
      const createdInv = await prisma.salesInvoice.create({
        data: {
          organizationId: organization.id,
          outletId: ot.id,
          warehouseId: targetWh!.id,
          invoiceNumber: invNum,
          salesOrderId: createdSO.id,
          customerId: ord.cust?.id || custGold!.id,
          invoiceDate: orderDate,
          dueDate: new Date(orderDate.getTime() + 86400000 * 30),
          status: ord.partial ? 'PARTIALLY_PAID' : 'PAID',
          subtotal,
          taxAmount,
          totalAmount,
          paidAmount,
          outstandingAmount,
          createdAt: orderDate,
          lines: {
            create: linesData.map((l) => ({
              productId: l.productId,
              uomId: l.uomId,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              taxRate: 11,
              taxAmount: l.taxAmount,
              subtotal: l.subtotal,
            })),
          },
        },
      });

      // Create Sales Payment record
      const payNum = `PAY-${ot.code}-202609-${ord.code}`;
      const pmCode = ord.payMethod === 'CARD' ? 'DEBIT_BCA' : (ord.payMethod === 'TRANSFER' ? 'TRANSFER_BCA' : ord.payMethod);
      await prisma.salesPayment.create({
        data: {
          organization: { connect: { id: organization.id } },
          outlet: { connect: { id: ot.id } },
          posSession: { connect: { id: posSession!.id } },
          cashier: { connect: { id: actorUserId } },
          paymentMethod: {
            connect: {
              organizationId_code: {
                organizationId: organization.id,
                code: pmCode,
              },
            },
          },
          paymentNumber: payNum,
          salesOrder: { connect: { id: createdSO.id } },
          salesInvoice: { connect: { id: createdInv.id } },
          amount: paidAmount,
          status: 'COMPLETED',
          paymentDate: orderDate,
          notes: `Pembayaran kasir nota ${orderNum} (${ord.payMethod})`,
        },
      });

      // Stock Movement OUT for Sales Order
      for (const line of linesData) {
        await prisma.stockMovement.create({
          data: {
            organizationId: organization.id,
            warehouseId: targetWh!.id,
            productId: line.productId,
            movementType: 'OUT',
            quantity: -line.quantity,
            unitCost: line.unitPrice * 0.7,
            totalCost: -(line.quantity * line.unitPrice * 0.7),
            referenceType: 'SALES_ORDER',
            referenceId: createdSO.id,
            notes: `Penjualan Kasir ${ot.name} (${orderNum})`,
            actorUserId,
            createdAt: orderDate,
          },
        });
      }
    }

    // Process Credit Notes for this outlet
    for (const cnData of prof.creditNotes) {
      const returnProd = allProducts.find((p) => p.sku === cnData.sku) || allProducts[0];
      const returnPrice = returnProd.baseSellingPrice || 75000;
      const subtotal = returnPrice * cnData.qty;
      const taxAmount = subtotal * 0.11;
      const totalAmount = subtotal + taxAmount;
      const cnNumber = `CN-${ot.code}-202609-${cnData.cnCode}`;
      const cnDate = new Date(Date.now() - 86400000 * cnData.daysAgo);

      await prisma.creditNote.create({
        data: {
          organizationId: organization.id,
          outletId: ot.id,
          customerId: allCustomers[0].id,
          creditNoteNumber: cnNumber,
          creditDate: cnDate,
          reason: cnData.reason,
          subtotal,
          taxAmount,
          totalAmount,
          appliedAmount: totalAmount,
          remainingAmount: 0,
          status: 'APPROVED',
          notes: `Disetujui penggantian retur pelanggan cabang ${ot.name}`,
          createdAt: cnDate,
          lines: {
            create: [
              {
                productId: returnProd.id,
                description: `${returnProd.name} (Retur)`,
                quantity: cnData.qty,
                unitPrice: returnPrice,
                taxRate: 11,
                taxAmount,
                subtotal: totalAmount,
              },
            ],
          },
        },
      });

      // Stock Movement POS_RETURN for Sales Return
      await prisma.stockMovement.create({
        data: {
          organizationId: organization.id,
          warehouseId: targetWh!.id,
          productId: returnProd.id,
          movementType: 'POS_RETURN',
          quantity: cnData.qty,
          unitCost: returnPrice * 0.7,
          totalCost: cnData.qty * returnPrice * 0.7,
          referenceType: 'SALES_RETURN',
          referenceId: cnNumber,
          notes: `Retur Pelanggan Cabang ${ot.name} (${cnNumber})`,
          actorUserId,
          createdAt: cnDate,
        },
      });
    }
  }

  // 17.4 Inter-Outlet Stock Transfers (Hub Central Distribution to Outlets)
  console.log('🚚 Seeding inter-warehouse stock transfers...');
  const sktMoist = allProducts.find((p) => p.sku === 'SKT-CERAMIDE-30G') || allProducts[0];
  const mayStay = allProducts.find((p) => p.sku === 'MAY-STAY-117') || allProducts[0];
  const avoToner = allProducts.find((p) => p.sku === 'AVO-TONER-100') || allProducts[0];

  // Transfer 1: Central to GI (20 pcs Skintific)
  if (whCentralSample && whGISample && sktMoist) {
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whCentralSample.id,
        productId: sktMoist.id,
        movementType: 'TRANSFER_OUT',
        quantity: -20,
        unitCost: 95000,
        totalCost: -1900000,
        referenceType: 'STOCK_TRANSFER',
        referenceId: 'STR-202609-0001',
        notes: 'Transfer Stok keluar dari Gudang Pusat ke Toko GI',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 8),
      },
    });
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whGISample.id,
        productId: sktMoist.id,
        movementType: 'TRANSFER_IN',
        quantity: 20,
        unitCost: 95000,
        totalCost: 1900000,
        referenceType: 'STOCK_TRANSFER',
        referenceId: 'STR-202609-0001',
        notes: 'Transfer Stok masuk di Toko GI dari Gudang Pusat',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 8),
      },
    });
  }

  // Transfer 2: Central to PIM 2 (25 pcs Maybelline Lipstick)
  if (whCentralSample && whPIMSample && mayStay) {
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whCentralSample.id,
        productId: mayStay.id,
        movementType: 'TRANSFER_OUT',
        quantity: -25,
        unitCost: 75000,
        totalCost: -1875000,
        referenceType: 'STOCK_TRANSFER',
        referenceId: 'STR-202609-0002',
        notes: 'Transfer Stok keluar dari Gudang Pusat ke Toko PIM 2',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 6),
      },
    });
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whPIMSample.id,
        productId: mayStay.id,
        movementType: 'TRANSFER_IN',
        quantity: 25,
        unitCost: 75000,
        totalCost: 1875000,
        referenceType: 'STOCK_TRANSFER',
        referenceId: 'STR-202609-0002',
        notes: 'Transfer Stok masuk di Toko PIM 2 dari Gudang Pusat',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 6),
      },
    });
  }

  // Transfer 3: Central to TP Surabaya (20 pcs Avoskin Toner)
  if (whCentralSample && whTPSample && avoToner) {
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whCentralSample.id,
        productId: avoToner.id,
        movementType: 'TRANSFER_OUT',
        quantity: -20,
        unitCost: 110000,
        totalCost: -2200000,
        referenceType: 'STOCK_TRANSFER',
        referenceId: 'STR-202609-0003',
        notes: 'Transfer Stok keluar dari Gudang Pusat ke Toko TP Surabaya',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 5),
      },
    });
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whTPSample.id,
        productId: avoToner.id,
        movementType: 'TRANSFER_IN',
        quantity: 20,
        unitCost: 110000,
        totalCost: 2200000,
        referenceType: 'STOCK_TRANSFER',
        referenceId: 'STR-202609-0003',
        notes: 'Transfer Stok masuk di Toko TP Surabaya dari Gudang Pusat',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 5),
      },
    });
  }

  // 17.5 Stock Opname Physical Count Adjustments
  if (whGISample && mayStay) {
    await prisma.stockMovement.create({
      data: {
        organizationId: organization.id,
        warehouseId: whGISample.id,
        productId: mayStay.id,
        movementType: 'ADJUSTMENT_IN',
        quantity: 3,
        unitCost: 75000,
        totalCost: 225000,
        referenceType: 'STOCK_OPNAME',
        referenceId: 'SOP-GI-202609-001',
        notes: 'Stock Opname Fisik Toko GI: Temuan Fisik +3 pcs Lipstick',
        actorUserId,
        createdAt: new Date(Date.now() - 86400000 * 4),
      },
    });
  }

  // 18. RE-CALCULATE ACCURATE STOCK BALANCES FOR ALL PRODUCTS ACROSS ALL WAREHOUSES FROM IMMUTABLE LEDGER
  console.log('🔄 Re-calculating Stock Balance on hand for all products across all warehouses from immutable ledger...');
  await prisma.stockBalance.deleteMany({ where: { organizationId: organization.id } });

  const allSeedMovements = await prisma.stockMovement.findMany({
    where: { organizationId: organization.id },
    orderBy: { createdAt: 'asc' },
  });

  const seedBalanceMap = new Map<string, {
    warehouseId: string;
    productId: string;
    lotId: string | null;
    qtyOnHand: number;
    avgCost: number;
  }>();

  for (const m of allSeedMovements) {
    const key = `${m.warehouseId}_${m.productId}_${m.lotId || 'null'}`;
    let item = seedBalanceMap.get(key);
    if (!item) {
      item = {
        warehouseId: m.warehouseId,
        productId: m.productId,
        lotId: m.lotId,
        qtyOnHand: 0,
        avgCost: m.unitCost || 0,
      };
      seedBalanceMap.set(key, item);
    }

    const isOut = m.quantity < 0 || ['OUT', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'POS_SALE', 'PURCHASE_RETURN'].includes(m.movementType);
    const absQty = Math.abs(m.quantity);
    const delta = isOut ? -absQty : absQty;
    const unitCost = m.unitCost || 0;

    if (delta > 0) {
      const currentValuation = item.qtyOnHand > 0 ? item.qtyOnHand * item.avgCost : 0;
      const addedValuation = delta * unitCost;
      item.qtyOnHand += delta;
      item.avgCost = item.qtyOnHand > 0 ? (currentValuation + addedValuation) / item.qtyOnHand : unitCost;
    } else {
      item.qtyOnHand += delta;
      if (item.qtyOnHand <= 0 && item.avgCost === 0) {
        item.avgCost = unitCost;
      }
    }
  }

  for (const b of seedBalanceMap.values()) {
    if (b.qtyOnHand !== 0) {
      await prisma.stockBalance.create({
        data: {
          organizationId: organization.id,
          warehouseId: b.warehouseId,
          productId: b.productId,
          lotId: b.lotId,
          qtyOnHand: b.qtyOnHand,
          qtyReserved: 0,
          qtyAvailable: b.qtyOnHand,
          avgCost: b.avgCost,
        },
      });
    }
  }

  const [poCount, grnCount, billCount, soCount, invCount, cnCount, moveCount] = await Promise.all([
    prisma.purchaseOrder.count({ where: { organizationId: organization.id } }),
    prisma.purchaseReceipt.count({ where: { organizationId: organization.id } }),
    prisma.purchaseInvoice.count({ where: { organizationId: organization.id } }),
    prisma.salesOrder.count({ where: { organizationId: organization.id } }),
    prisma.salesInvoice.count({ where: { organizationId: organization.id } }),
    prisma.creditNote.count({ where: { organizationId: organization.id } }),
    prisma.stockMovement.count({ where: { organizationId: organization.id } }),
  ]);

  console.log(`✅ Database Seeding Complete!`);
  console.log(`🏬 3 Outlets: Grand Indonesia (2 Gudang), PIM 2 (1 Gudang), TP Surabaya (1 Gudang)`);
  console.log(`💄 13 Cosmetic Products with Barcodes, Lots, Expiry & Stock distribution.`);
  console.log(`📑 ${poCount} Purchase Orders (PO), ${grnCount} GRNs & ${billCount} Vendor Bills Seeded.`);
  console.log(`📋 ${soCount} Sales Orders (POS & Marketplaces) & ${invCount} Sales Invoices Seeded.`);
  console.log(`🧾 ${cnCount} Approved Customer Credit Notes (CN) & Sales Returns Seeded.`);
  console.log(`📦 ${moveCount} Audit Trail Stock Movements (IN, OUT, POS_RETURN, TRANSFER, ADJUSTMENT) Seeded for Stock Cards.`);
  console.log(`🎟️ 9 Sample Promotions & Vouchers Seeded.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
