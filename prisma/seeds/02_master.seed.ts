import * as argon2 from 'argon2';
import { PrismaClient } from '../../apps/api/src/generated/prisma-rbac/client';

export async function seedMaster(prisma: PrismaClient, organizationId: string) {
  console.log('🏛️  [2/3] Seeding Master Data (Outlets, Warehouses, Users, Catalog, Contacts, Promos)...');

  // 1. OUTLETS
  const outletGI = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId, code: 'GI_STORE' } },
    update: { name: 'Outlet Grand Indonesia (Flagship Pusat)', timezone: 'Asia/Jakarta', isDefault: true },
    create: {
      organizationId,
      code: 'GI_STORE',
      name: 'Outlet Grand Indonesia (Flagship Pusat)',
      timezone: 'Asia/Jakarta',
      isDefault: true,
      address: 'Grand Indonesia Mall West Mall Lt. UG No. 12-14, Jl. M.H. Thamrin No. 1, Jakarta Pusat',
      phone: '021-23580001',
      email: 'gi.store@glowglam.id',
    },
  });

  const outletPIM = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId, code: 'PIM_STORE' } },
    update: { name: 'Outlet Pondok Indah Mall 2', timezone: 'Asia/Jakarta', isDefault: false },
    create: {
      organizationId,
      code: 'PIM_STORE',
      name: 'Outlet Pondok Indah Mall 2',
      timezone: 'Asia/Jakarta',
      isDefault: false,
      address: 'Pondok Indah Mall 2 Lt. 1 No. 108, Jl. Metro Pondok Indah, Jakarta Selatan',
      phone: '021-75920002',
      email: 'pim.store@glowglam.id',
    },
  });

  const outletTP = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId, code: 'TP_STORE' } },
    update: { name: 'Outlet Tunjungan Plaza Surabaya', timezone: 'Asia/Jakarta', isDefault: false },
    create: {
      organizationId,
      code: 'TP_STORE',
      name: 'Outlet Tunjungan Plaza Surabaya',
      timezone: 'Asia/Jakarta',
      isDefault: false,
      address: 'Tunjungan Plaza 6 Lt. 2 No. 204, Jl. Embong Malang No. 21-31, Surabaya',
      phone: '031-5310003',
      email: 'tp.store@glowglam.id',
    },
  });

  const activeOutlets = [outletGI, outletPIM, outletTP];

  // 2. WAREHOUSES
  const whGIToko = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId, code: 'WH_GI' } },
    update: { name: 'Gudang Toko Grand Indonesia', isDefault: true, isSalesWarehouse: true, status: 'ACTIVE', outletId: outletGI.id },
    create: {
      organizationId,
      outletId: outletGI.id,
      code: 'WH_GI',
      name: 'Gudang Toko Grand Indonesia',
      isDefault: true,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  const whCentral = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId, code: 'WH_CENTRAL' } },
    update: { name: 'Gudang Utama Distribusi Pusat', isDefault: false, isSalesWarehouse: false, isDistributionCenter: true, status: 'ACTIVE', outletId: outletGI.id },
    create: {
      organizationId,
      outletId: outletGI.id,
      code: 'WH_CENTRAL',
      name: 'Gudang Utama Distribusi Pusat',
      isDefault: false,
      isSalesWarehouse: false,
      isDistributionCenter: true,
      status: 'ACTIVE',
    },
  });

  const whPIM = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId, code: 'WH_PIM' } },
    update: { name: 'Gudang Toko PIM 2', isDefault: false, isSalesWarehouse: true, status: 'ACTIVE', outletId: outletPIM.id },
    create: {
      organizationId,
      outletId: outletPIM.id,
      code: 'WH_PIM',
      name: 'Gudang Toko PIM 2',
      isDefault: false,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  const whTP = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId, code: 'WH_TP' } },
    update: { name: 'Gudang Toko TP Surabaya', isDefault: false, isSalesWarehouse: true, status: 'ACTIVE', outletId: outletTP.id },
    create: {
      organizationId,
      outletId: outletTP.id,
      code: 'WH_TP',
      name: 'Gudang Toko TP Surabaya',
      isDefault: false,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  // 3. REGISTERS (POS)
  const registersConfig = [
    { outletId: outletGI.id, code: 'POS_GI_STORE', name: 'Kasir Utama Grand Indonesia (Reg 1)' },
    { outletId: outletGI.id, code: 'POS_GI_STORE_2', name: 'Kasir Express Grand Indonesia (Reg 2)' },
    { outletId: outletPIM.id, code: 'POS_PIM_STORE', name: 'Kasir Utama PIM 2' },
    { outletId: outletTP.id, code: 'POS_TP_STORE', name: 'Kasir Utama TP Surabaya' },
  ];
  for (const reg of registersConfig) {
    await prisma.register.upsert({
      where: { outletId_code: { outletId: reg.outletId, code: reg.code } },
      update: { name: reg.name, status: 'ACTIVE' },
      create: {
        outletId: reg.outletId,
        code: reg.code,
        name: reg.name,
        status: 'ACTIVE',
      },
    });
  }

  // 4. DOCUMENT SEQUENCES
  const defaultDocTypes = [
    'SALES_INVOICE', 'PURCHASE_ORDER', 'STOCK_TRANSFER', 'STOCK_ADJUSTMENT',
    'STOCK_RECEIPT', 'CREDIT_NOTE', 'STOCK_OPNAME', 'SALES_RETURN',
    'STOCK_REQUISITION', 'DELIVERY_BATCH',
  ];
  for (const ot of activeOutlets) {
    for (const docType of defaultDocTypes) {
      await prisma.documentSequence.upsert({
        where: {
          organizationId_outletId_docType: {
            organizationId,
            outletId: ot.id,
            docType,
          },
        },
        update: {},
        create: {
          organizationId,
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

  // 5. USERS & ROLES (ENVIRONMENT SPECIFIC PASSWORDS)
  const isProduction = process.env.NODE_ENV === 'production';
  const isStaging = process.env.NODE_ENV === 'staging';

  const defaultPassword = process.env.SEED_ADMIN_PASSWORD || (
    isProduction ? 'AdminProd2026!#Live' :
    isStaging ? 'StagingDemo2026!' :
    'DevPassword123!'
  );
  const defaultPasswordHash = await argon2.hash(defaultPassword);

  const defaultSupervisorPin = process.env.SEED_SUPERVISOR_PIN || (
    isProduction ? '889900' :
    isStaging ? '654321' :
    '123456'
  );
  const defaultPinHash = await argon2.hash(defaultSupervisorPin);

  const staffUsers = [
    { email: process.env.SEED_ADMIN_EMAIL || 'admin@rjpos.local', displayName: 'Super Administrator (Owner)', roleCode: 'ADMIN' },
    { email: 'head@rjpos.local', displayName: 'Budi Santoso (Admin Head GI)', roleCode: 'ADMIN_HEAD' },
    { email: 'pim.admin@rjpos.local', displayName: 'Siti Rahma (Kepala Toko PIM 2)', roleCode: 'ADMIN_OUTLET' },
    { email: 'kasir@rjpos.local', displayName: 'Dewi Lestari (Kasir / BA)', roleCode: 'CASHIER' },
    { email: 'kasir2@rjpos.local', displayName: 'Rian Saputra (Kasir Shift Siang)', roleCode: 'CASHIER' },
    { email: 'kasir3@rjpos.local', displayName: 'Putri Ayu (Kasir Shift Sore)', roleCode: 'CASHIER' },
    { email: 'gudang@rjpos.local', displayName: 'Ahmad Fauzi (Logistik Pusat)', roleCode: 'WAREHOUSE' },
    { email: 'purchasing@rjpos.local', displayName: 'Rina Wijaya (Purchasing)', roleCode: 'PROCUREMENT' },
    { email: 'finance@rjpos.local', displayName: 'Hendra Setiawan (Finance)', roleCode: 'FINANCE' },
    { email: 'accounting@rjpos.local', displayName: 'Maya Putri (Accounting)', roleCode: 'ACCOUNTING' },
    { email: 'supervisor@rjpos.local', displayName: 'Doni Pratama (Supervisor)', roleCode: 'SUPERVISOR' },
  ];

  const roleRecords = await prisma.role.findMany({ where: { organizationId } });
  const roleMap = new Map(roleRecords.map((r) => [r.code, r.id]));

  for (const sUser of staffUsers) {
    const isSupervisorRole = ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR', 'MANAGER'].includes(sUser.roleCode);
    const pinHash = isSupervisorRole ? defaultPinHash : null;

    const userRecord = await prisma.user.upsert({
      where: { email: sUser.email },
      update: {
        displayName: sUser.displayName,
        passwordHash: defaultPasswordHash,
        pinHash,
        status: 'ACTIVE',
        organizationId,
        defaultOutletId: activeOutlets[0]?.id || null,
      },
      create: {
        organizationId,
        email: sUser.email,
        displayName: sUser.displayName,
        passwordHash: defaultPasswordHash,
        pinHash,
        status: 'ACTIVE',
        defaultOutletId: activeOutlets[0]?.id || null,
      },
    });

    const roleId = roleMap.get(sUser.roleCode);
    if (roleId) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: userRecord.id, roleId } },
        update: {},
        create: { userId: userRecord.id, roleId },
      });
    }

    for (const ot of activeOutlets) {
      await prisma.userOutletAccess.upsert({
        where: { userId_outletId: { userId: userRecord.id, outletId: ot.id } },
        update: {},
        create: { userId: userRecord.id, outletId: ot.id },
      });
    }
  }

  // 6. UOMs
  const defaultUoms = [
    { code: 'PCS', name: 'Pieces / Satuan', symbol: 'pcs' },
    { code: 'BTL', name: 'Botol', symbol: 'btl' },
    { code: 'TUBE', name: 'Tube', symbol: 'tube' },
    { code: 'JAR', name: 'Jar / Pot', symbol: 'jar' },
    { code: 'BOX', name: 'Box / Kotak (12 Pcs)', symbol: 'box' },
    { code: 'PACK', name: 'Pack (6 Pcs)', symbol: 'pck' },
    { code: 'DUS', name: 'Kardus / Karton Besar (48 Pcs)', symbol: 'dus' },
    { code: 'LUSIN', name: 'Lusin (12 Pcs)', symbol: 'lsn' },
    { code: 'SET', name: 'Set / Paket', symbol: 'set' },
    { code: 'KG', name: 'Kilogram', symbol: 'kg' },
    { code: 'GRAM', name: 'Gram', symbol: 'g' },
    { code: 'LITER', name: 'Liter', symbol: 'L' },
    { code: 'ML', name: 'Mililiter', symbol: 'ml' },
  ];
  const uomMap = new Map<string, string>();
  for (const uom of defaultUoms) {
    const u = await prisma.uom.upsert({
      where: { organizationId_code: { organizationId, code: uom.code } },
      update: { name: uom.name, symbol: uom.symbol },
      create: { organizationId, ...uom },
    });
    uomMap.set(uom.code, u.id);
  }

  // 7. CATEGORIES
  const rootCategories = [
    { code: 'SKINCARE', name: 'Skincare & Perawatan Wajah' },
    { code: 'MAKEUP', name: 'Kosmetik & Rias Wajah' },
    { code: 'BODYCARE', name: 'Perawatan Tubuh & Rambut' },
    { code: 'TOOLS', name: 'Alat & Aksesoris Kecantikan' },
    { code: 'PARFUM', name: 'Parfum & Wewangian' },
    { code: 'GIFT_SET', name: 'Paket Hampers & Gift Set Kecantikan' },
  ];
  const catMap = new Map<string, string>();
  for (const c of rootCategories) {
    const cat = await prisma.category.upsert({
      where: { organizationId_code: { organizationId, code: c.code } },
      update: { name: c.name, parentId: null },
      create: { organizationId, code: c.code, name: c.name, parentId: null },
    });
    catMap.set(c.code, cat.id);
  }

  const subCategories = [
    { code: 'SKIN_MOIST', name: 'Moisturizer & Pelembap Wajah', parentCode: 'SKINCARE' },
    { code: 'SKIN_SERUM', name: 'Serum & Essence Wajah', parentCode: 'SKINCARE' },
    { code: 'SKIN_TONER', name: 'Toner & Exfoliator', parentCode: 'SKINCARE' },
    { code: 'SKIN_SUN', name: 'Sunscreen & UV Protection', parentCode: 'SKINCARE' },
    { code: 'SKIN_MASK', name: 'Masker Wajah & Clay Stick', parentCode: 'SKINCARE' },
    { code: 'SKIN_CLEAN', name: 'Cleanser & Sabun Cuci Muka', parentCode: 'SKINCARE' },
    { code: 'MKP_LIP', name: 'Lip Cosmetics (Lipstick, Mousse & Tint)', parentCode: 'MAKEUP' },
    { code: 'MKP_EYE', name: 'Eye Makeup (Mascara, Eyeliner & Brow)', parentCode: 'MAKEUP' },
    { code: 'MKP_FACE', name: 'Complexion (Cushion, Foundation & Powder)', parentCode: 'MAKEUP' },
    { code: 'BODY_LOTION', name: 'Body Lotion & Serum Tubuh', parentCode: 'BODYCARE' },
    { code: 'BODY_HAIR', name: 'Hair Care & Shampoo', parentCode: 'BODYCARE' },
  ];
  for (const sc of subCategories) {
    const parentId = catMap.get(sc.parentCode) || null;
    const subCat = await prisma.category.upsert({
      where: { organizationId_code: { organizationId, code: sc.code } },
      update: { name: sc.name, parentId },
      create: { organizationId, code: sc.code, name: sc.name, parentId },
    });
    catMap.set(sc.code, subCat.id);
  }

  // 8. BRANDS
  const cosmeticBrands = [
    { code: 'SKINTIFIC', name: 'Skintific' },
    { code: 'SOMETHINC', name: 'Somethinc' },
    { code: 'WARDAH', name: 'Wardah Beauty' },
    { code: 'AVOSKIN', name: 'Avoskin' },
    { code: 'MAYBELLINE', name: 'Maybelline New York' },
    { code: 'MAKEOVER', name: 'Make Over Cosmetics' },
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
      where: { organizationId_code: { organizationId, code: b.code } },
      update: { name: b.name },
      create: { organizationId, ...b },
    });
    brandMap.set(b.code, brand.id);
  }

  // 9. SUPPLIERS (With TOP Payment Terms)
  const net30Term = await prisma.paymentTerm.findFirst({ where: { organizationId, code: 'NET30' } });
  const net14Term = await prisma.paymentTerm.findFirst({ where: { organizationId, code: 'NET14' } });
  const net45Term = await prisma.paymentTerm.findFirst({ where: { organizationId, code: 'NET45' } });

  const cosmeticSuppliers = [
    { code: 'SUP_PARAGON', name: 'PT Paragon Technology & Innovation', phone: '021-58301234', email: 'order@paragon-corp.com', address: 'Jl. Swadharma Raya No. 1, Jakarta Barat', taxId: '01.345.678.9-031.000', paymentTermId: net30Term?.id },
    { code: 'SUP_SKINTIFIC', name: 'PT Skintific Beauty Indonesia', phone: '021-29881122', email: 'supply@skintific.co.id', address: 'Centennial Tower Lt. 18, Jakarta Selatan', taxId: '02.456.789.0-042.000', paymentTermId: net30Term?.id },
    { code: 'SUP_ROYAL', name: 'PT Royal Pesona Indonesia (Somethinc)', phone: '021-39504567', email: 'b2b@somethinc.com', address: 'Gedung Beauty Haul, Gading Serpong, Tangerang', taxId: '03.567.890.1-053.000', paymentTermId: net14Term?.id },
    { code: 'SUP_AVO', name: 'PT Avo Innovation Technology', phone: '0274-889900', email: 'distribution@avoskinbeauty.com', address: 'Jl. Kaliurang KM 9, Sleman, Yogyakarta', taxId: '04.678.901.2-064.000', paymentTermId: net30Term?.id },
    { code: 'SUP_LOREAL', name: "PT L'Oreal Indonesia", phone: '021-29887000', email: 'commercial@loreal.com', address: 'DBS Bank Tower Lt. 29, Ciputra World 1, Jakarta Selatan', taxId: '01.234.567.8-071.000', paymentTermId: net45Term?.id },
    { code: 'SUP_COSMAX', name: 'PT Cosmax Indonesia', phone: '021-8971234', email: 'sales@cosmax.co.id', address: 'Kawasan Industri Jababeka VI, Cikarang, Bekasi', taxId: '01.999.888.7-081.000', paymentTermId: net30Term?.id },
    { code: 'SUP_BEIERSDORF', name: 'PT Beiersdorf Indonesia (Nivea)', phone: '021-5279090', email: 'order.id@beiersdorf.com', address: 'Wisma Pondok Indah 2 Lt. 15, Jakarta Selatan', taxId: '01.111.222.3-011.000', paymentTermId: net30Term?.id },
    { code: 'SUP_UNILEVER', name: 'PT Unilever Enterprise Indonesia', phone: '021-80827000', email: 'b2b.order@unilever.com', address: 'Grha Unilever, BSD Green Office Park, Tangerang', taxId: '01.222.333.4-022.000', paymentTermId: net45Term?.id },
    { code: 'SUP_ROHTO', name: 'PT Rohto Laboratories Indonesia', phone: '021-8710333', email: 'marketing@rohto.co.id', address: 'Jl. Raya Jakarta-Bogor KM 30, Depok', taxId: '01.444.555.6-044.000', paymentTermId: net30Term?.id },
    { code: 'SUP_MANDOM', name: 'PT Mandom Indonesia Tbk', phone: '021-89842888', email: 'corporate@mandom.co.id', address: 'Kawasan Industri MM2100, Cibitung, Bekasi', taxId: '01.555.666.7-055.000', paymentTermId: net30Term?.id },
    { code: 'SUP_VICTORIA', name: 'PT Victoria Care Indonesia Tbk', phone: '021-54366666', email: 'info@vci.co.id', address: 'Puri Indah Financial Tower Lt. 10, Jakarta Barat', taxId: '01.666.777.8-066.000', paymentTermId: net30Term?.id },
    { code: 'SUP_KAO', name: 'PT KAO Indonesia', phone: '021-8980001', email: 'customercare@kao.co.id', address: 'Kawasan Industri Jababeka 1, Cikarang, Bekasi', taxId: '01.777.888.9-077.000', paymentTermId: net30Term?.id },
  ];
  const supplierMap = new Map<string, string>();
  for (const s of cosmeticSuppliers) {
    const sup = await prisma.supplier.upsert({
      where: { organizationId_code: { organizationId, code: s.code } },
      update: { name: s.name, phone: s.phone, email: s.email, address: s.address, taxId: s.taxId, paymentTermId: s.paymentTermId },
      create: { organizationId, ...s },
    });
    supplierMap.set(s.code, sup.id);
  }

  // 10. CUSTOMERS (B2C + B2B Wholesale with TOP / Credit Terms)
  const memberLevels = await prisma.memberLevel.findMany({ where: { organizationId } });
  const memberLevelMap = new Map(memberLevels.map((m) => [m.code, m.id]));

  const cosmeticCustomers = [
    { code: 'CUST_WALKIN', name: 'Pelanggan Umum (Walk-in)', phone: '-', email: 'pos@glowglam.local', address: 'Transaksi Langsung di Kasir Outlet', levelCode: 'BRONZE', loyaltyPoints: 0, totalEarnedPoints: 0, redeemablePoints: 0, creditLimit: 0, allowTop: false },
    { code: 'CUST_001', name: 'Amanda Clarissa', phone: '081234567890', email: 'amanda.c@gmail.com', address: 'Jl. Teuku Umar No. 12, Menteng, Jakarta Pusat', levelCode: 'GOLD', loyaltyPoints: 1150, totalEarnedPoints: 2400, redeemablePoints: 1150, creditLimit: 5000000, allowTop: false },
    { code: 'CUST_002', name: 'Citra Kirana', phone: '081398765432', email: 'citra.kirana@gmail.com', address: 'Jl. Metro Pondok Indah Blok TB No. 5, Jakarta Selatan', levelCode: 'PLATINUM', loyaltyPoints: 2850, totalEarnedPoints: 4900, redeemablePoints: 2850, creditLimit: 15000000, allowTop: true, paymentTermId: net14Term?.id },
    { code: 'CUST_003', name: 'Dian Sastrowardoyo', phone: '081122334455', email: 'dian.sastro@gmail.com', address: 'Jl. Senopati No. 88, Kebayoran Baru, Jakarta Selatan', levelCode: 'PLATINUM', loyaltyPoints: 3600, totalEarnedPoints: 6200, redeemablePoints: 3600, creditLimit: 20000000, allowTop: true, paymentTermId: net30Term?.id },
    { code: 'CUST_004', name: 'Raisa Andriana', phone: '081288991122', email: 'raisa.a@gmail.com', address: 'Jl. Dharmawangsa X No. 14, Jakarta Selatan', levelCode: 'GOLD', loyaltyPoints: 1420, totalEarnedPoints: 2800, redeemablePoints: 1420, creditLimit: 7500000, allowTop: false },
    { code: 'CUST_005', name: 'Tasya Farasya', phone: '081700112233', email: 'tasya.f@beauty.id', address: 'Boulevard Raya Blok QA No. 1, Kelapa Gading, Jakarta Utara', levelCode: 'DIAMOND', loyaltyPoints: 5800, totalEarnedPoints: 9500, redeemablePoints: 5800, creditLimit: 25000000, allowTop: true, paymentTermId: net30Term?.id },
    { code: 'CUST_006', name: 'Rachel Vennya', phone: '081822334455', email: 'rachel.v@gmail.com', address: 'Cluster Foresta, BSD City, Tangerang Selatan', levelCode: 'SILVER', loyaltyPoints: 450, totalEarnedPoints: 800, redeemablePoints: 450, creditLimit: 3000000, allowTop: false },
    { code: 'CUST_007', name: 'Nagita Slavina', phone: '081199887766', email: 'nagita.s@rans.id', address: 'Komp. Green Andara Residences Blok B3, Cinere, Depok', levelCode: 'DIAMOND', loyaltyPoints: 7500, totalEarnedPoints: 14000, redeemablePoints: 7500, creditLimit: 50000000, allowTop: true, paymentTermId: net30Term?.id },
    { code: 'CUST_008', name: 'Abel Cantika', phone: '081255443322', email: 'abel.cantika@gmail.com', address: 'Pakuwon City San Antonio N1, Surabaya Barat', levelCode: 'SILVER', loyaltyPoints: 380, totalEarnedPoints: 650, redeemablePoints: 380, creditLimit: 2500000, allowTop: false },
    { code: 'CUST_009', name: 'Clarissa Putri', phone: '081277889900', email: 'clarissa.putri@gmail.com', address: 'Jl. Raya Darmo Permai II No. 15, Surabaya', levelCode: 'GOLD', loyaltyPoints: 1350, totalEarnedPoints: 2600, redeemablePoints: 1350, creditLimit: 8000000, allowTop: false },
    { code: 'CUST_010', name: 'Titan Tyra', phone: '081311223344', email: 'titan.tyra@beautyclub.id', address: 'Jl. Bukit Golf Utama PB No. 20, Pondok Indah, Jakarta Selatan', levelCode: 'GOLD', loyaltyPoints: 1890, totalEarnedPoints: 3400, redeemablePoints: 1890, creditLimit: 10000000, allowTop: true, paymentTermId: net14Term?.id },
    { code: 'CUST_011', name: 'Suhay Salim', phone: '081900887766', email: 'suhay.salim@gmail.com', address: 'Jl. Cik Ditiro No. 45, Menteng, Jakarta Pusat', levelCode: 'PLATINUM', loyaltyPoints: 3900, totalEarnedPoints: 7100, redeemablePoints: 3900, creditLimit: 22000000, allowTop: true, paymentTermId: net30Term?.id },
    { code: 'CUST_012', name: 'Sarah Ayu', phone: '081244556677', email: 'sarah.ayu@gmail.com', address: 'Kertajaya Indah Timur Blok G-12, Surabaya Timur', levelCode: 'SILVER', loyaltyPoints: 620, totalEarnedPoints: 1100, redeemablePoints: 620, creditLimit: 4000000, allowTop: false },
    { code: 'CUST_013', name: 'Nanda Arsyinta', phone: '081355667788', email: 'nanda.arsyinta@gmail.com', address: 'Taman Kebon Jeruk Blok AX No. 9, Jakarta Barat', levelCode: 'BRONZE', loyaltyPoints: 180, totalEarnedPoints: 180, redeemablePoints: 180, creditLimit: 1000000, allowTop: false },
    { code: 'CUST_014', name: 'Vinna Gracia', phone: '081299001122', email: 'vinna.gracia@makeupartist.com', address: 'Jl. Gunawarman No. 34, Kebayoran Baru, Jakarta Selatan', levelCode: 'GOLD', loyaltyPoints: 2100, totalEarnedPoints: 4200, redeemablePoints: 2100, creditLimit: 12000000, allowTop: true, paymentTermId: net14Term?.id },
    { code: 'CUST_015', name: 'Agnes Monica', phone: '081112223334', email: 'agnes.monica@official.com', address: 'Apartemen Kempinski Grand Indonesia Lt. 35, Jakarta Pusat', levelCode: 'DIAMOND', loyaltyPoints: 8800, totalEarnedPoints: 16500, redeemablePoints: 8800, creditLimit: 75000000, allowTop: true, paymentTermId: net30Term?.id },
    // B2B Wholesale Customers with TOP
    { code: 'CUST_B2B_01', name: 'PT Cantika Retail Reseller Nusantara', phone: '021-55588899', email: 'purchasing@cantikagroup.co.id', address: 'Kawasan Niaga Roxy Mas Blok C4 No. 10, Jakarta Pusat', levelCode: 'DIAMOND', loyaltyPoints: 12000, totalEarnedPoints: 25000, redeemablePoints: 12000, creditLimit: 50000000, allowTop: true, paymentTermId: net30Term?.id },
    { code: 'CUST_B2B_02', name: 'Glow Salon & Spa Aesthetic Group', phone: '021-78901234', email: 'finance@glowsalon.id', address: 'Jl. Kemang Raya No. 45B, Jakarta Selatan', levelCode: 'PLATINUM', loyaltyPoints: 6500, totalEarnedPoints: 11000, redeemablePoints: 6500, creditLimit: 25000000, allowTop: true, paymentTermId: net14Term?.id },
    { code: 'CUST_B2B_03', name: 'Beauty Studio Harmoni Surabaya', phone: '031-88991122', email: 'order@beautystudioharmoni.com', address: 'Jl. Mayjen Sungkono No. 112, Surabaya Barat', levelCode: 'GOLD', loyaltyPoints: 4200, totalEarnedPoints: 8500, redeemablePoints: 4200, creditLimit: 30000000, allowTop: true, paymentTermId: net30Term?.id },
  ];

  for (const c of cosmeticCustomers) {
    const memberLevelId = memberLevelMap.get(c.levelCode) || memberLevelMap.get('BRONZE');
    await prisma.customer.upsert({
      where: { organizationId_code: { organizationId, code: c.code } },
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
        allowTop: c.allowTop,
        paymentTermId: (c as any).paymentTermId || null,
      },
      create: {
        organizationId,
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
        allowTop: c.allowTop,
        paymentTermId: (c as any).paymentTermId || null,
      },
    });
  }

  // 10.5. PRODUCT ATTRIBUTES & VALUES
  console.log('🎨 Seeding Master Product Attributes & Values (Shade, Size, Finish)...');
  const attributesData = [
    {
      code: 'ATTR_SHADE',
      name: 'Warna / Shade',
      displayType: 'COLOR',
      values: [
        { code: 'SHADE_01', name: '01 Brown Dreamer', colorHex: '#8B4513', sortOrder: 1 },
        { code: 'SHADE_02', name: '02 Joyful Orange', colorHex: '#FF8C00', sortOrder: 2 },
        { code: 'SHADE_03', name: '03 Rose Ballerina', colorHex: '#E06666', sortOrder: 3 },
        { code: 'SHADE_117', name: '117 Groundbreaker', colorHex: '#B22222', sortOrder: 4 },
        { code: 'SHADE_220', name: '220 Ambitious', colorHex: '#800000', sortOrder: 5 },
        { code: 'SHADE_130', name: '130 Self-Starter', colorHex: '#C04000', sortOrder: 6 },
        { code: 'SHADE_C01', name: '01 Perle (Fair Light)', colorHex: '#F5DEB3', sortOrder: 7 },
        { code: 'SHADE_C02', name: '02 Coco (Medium Warm)', colorHex: '#DEB887', sortOrder: 8 },
        { code: 'SHADE_C03', name: '03 Nina (Tan Warm)', colorHex: '#D2B48C', sortOrder: 9 },
      ],
    },
    {
      code: 'ATTR_SIZE',
      name: 'Ukuran Kemasan',
      displayType: 'BUTTON',
      values: [
        { code: 'SIZE_30G', name: '30g', colorHex: null, sortOrder: 1 },
        { code: 'SIZE_50G', name: '50g', colorHex: null, sortOrder: 2 },
        { code: 'SIZE_80G', name: '80g', colorHex: null, sortOrder: 3 },
        { code: 'SIZE_100ML', name: '100ml', colorHex: null, sortOrder: 4 },
      ],
    },
  ];

  const attrMap = new Map<string, string>();
  const attrValueMap = new Map<string, string>();

  for (const attr of attributesData) {
    const a = await prisma.productAttribute.upsert({
      where: { organizationId_code: { organizationId, code: attr.code } },
      update: { name: attr.name, displayType: attr.displayType },
      create: { organizationId, code: attr.code, name: attr.name, displayType: attr.displayType },
    });
    attrMap.set(attr.code, a.id);

    for (const val of attr.values) {
      const v = await prisma.productAttributeValue.upsert({
        where: { attributeId_code: { attributeId: a.id, code: val.code } },
        update: { name: val.name, colorHex: val.colorHex, sortOrder: val.sortOrder },
        create: { organizationId, attributeId: a.id, code: val.code, name: val.name, colorHex: val.colorHex, sortOrder: val.sortOrder },
      });
      attrValueMap.set(val.code, v.id);
    }
  }

  // 11. PRODUCTS CATALOG WITH VARIANTS, LOTS & OUTLET PRICING
  const cosmeticProducts = [
    // -------------------------------------------------------------
    // Product 1 (Multi-Variant): Skintific Ceramide Moisture Gel (Sizes)
    // -------------------------------------------------------------
    {
      sku: 'SKT-CERAMIDE-GEL',
      code: 'PRD-SKT-001',
      name: 'Skintific 5X Ceramide Barrier Moisture Gel',
      barcode: '8991234560010',
      description: 'Pelembap wajah dengan 5 tipe Ceramide untuk memperbaiki dan menjaga skin barrier.',
      categoryCode: 'SKIN_MOIST',
      brandCode: 'SKINTIFIC',
      uomCode: 'JAR',
      baseSellingPrice: 139000,
      basePurchasePrice: 85000,
      isLotTracked: true,
      hasVariants: true,
      attributeLines: [
        {
          attributeCode: 'ATTR_SIZE',
          valueCodes: [
            { code: 'SIZE_30G', priceExtra: 0 },
            { code: 'SIZE_80G', priceExtra: 110000 },
          ],
        },
      ],
      variants: [
        {
          sku: 'SKT-CERAMIDE-30G',
          variantName: '30g (Travel Size)',
          barcode: '8991234560011',
          priceExtraTotal: 0,
          finalPrice: 139000,
          costPrice: 85000,
          weight: 120,
          attributeValueCodes: ['SIZE_30G'],
          lots: [
            { lotNumber: 'LOT-SKT-30G-26A', manufactureDate: new Date('2025-10-01'), expiryDate: new Date('2027-10-31'), supplierCode: 'SUP_SKINTIFIC' },
            { lotNumber: 'LOT-SKT-30G-26B', manufactureDate: new Date('2026-01-15'), expiryDate: new Date('2028-06-30'), supplierCode: 'SUP_SKINTIFIC' },
          ],
          outletPrices: {
            TP_STORE: { purchasePrice: 87000, sellingPrice: 142000, valuationCost: 87000 },
          },
        },
        {
          sku: 'SKT-CERAMIDE-80G',
          variantName: '80g (Jumbo Jar)',
          barcode: '8991234560012',
          priceExtraTotal: 110000,
          finalPrice: 249000,
          costPrice: 155000,
          weight: 260,
          attributeValueCodes: ['SIZE_80G'],
          lots: [
            { lotNumber: 'LOT-SKT-80G-26A', manufactureDate: new Date('2026-03-20'), expiryDate: new Date('2028-12-31'), supplierCode: 'SUP_SKINTIFIC' },
          ],
        },
      ],
    },
    // -------------------------------------------------------------
    // Product 2 (Multi-Variant): Wardah Colorfit Velvet Matte Lip (Shades)
    // -------------------------------------------------------------
    {
      sku: 'WRD-COLORFIT-LIP',
      code: 'PRD-WRD-001',
      name: 'Wardah Colorfit Velvet Matte Lip Mousse',
      barcode: '8991234560030',
      description: 'Lip mousse nyaman dengan hasil powdery velvet transferproof dan pigmented.',
      categoryCode: 'MKP_LIP',
      brandCode: 'WARDAH',
      uomCode: 'TUBE',
      baseSellingPrice: 79000,
      basePurchasePrice: 45000,
      isLotTracked: true,
      hasVariants: true,
      attributeLines: [
        {
          attributeCode: 'ATTR_SHADE',
          valueCodes: [
            { code: 'SHADE_01', priceExtra: 0 },
            { code: 'SHADE_02', priceExtra: 0 },
            { code: 'SHADE_03', priceExtra: 3000 },
          ],
        },
      ],
      // Parent lot to demonstrate Saldo Induk Non-Varian branch
      lots: [
        { lotNumber: 'LOT-WRD-PARENT-26', manufactureDate: new Date('2025-07-01'), expiryDate: new Date('2027-08-31'), supplierCode: 'SUP_PARAGON' },
      ],
      variants: [
        {
          sku: 'WRD-LIP-01',
          variantName: '01 Brown Dreamer',
          barcode: '8991234560035',
          priceExtraTotal: 0,
          finalPrice: 79000,
          costPrice: 45000,
          weight: 50,
          attributeValueCodes: ['SHADE_01'],
          lots: [
            { lotNumber: 'LOT-WRD-01-26A', manufactureDate: new Date('2025-09-10'), expiryDate: new Date('2027-10-15'), supplierCode: 'SUP_PARAGON' },
            { lotNumber: 'LOT-WRD-01-26B', manufactureDate: new Date('2026-01-20'), expiryDate: new Date('2028-01-31'), supplierCode: 'SUP_PARAGON' },
          ],
        },
        {
          sku: 'WRD-LIP-02',
          variantName: '02 Joyful Orange',
          barcode: '8991234560036',
          priceExtraTotal: 0,
          finalPrice: 79000,
          costPrice: 45000,
          weight: 50,
          attributeValueCodes: ['SHADE_02'],
          lots: [
            { lotNumber: 'LOT-WRD-02-26A', manufactureDate: new Date('2025-10-01'), expiryDate: new Date('2027-11-15'), supplierCode: 'SUP_PARAGON' },
          ],
        },
        {
          sku: 'WRD-LIP-03',
          variantName: '03 Rose Ballerina',
          barcode: '8991234560037',
          priceExtraTotal: 3000,
          finalPrice: 82000,
          costPrice: 46000,
          weight: 50,
          attributeValueCodes: ['SHADE_03'],
          lots: [
            { lotNumber: 'LOT-WRD-03-26A', manufactureDate: new Date('2026-02-15'), expiryDate: new Date('2028-02-28'), supplierCode: 'SUP_PARAGON' },
          ],
        },
      ],
    },
    // -------------------------------------------------------------
    // Product 3 (Multi-Variant): Maybelline Superstay Matte Ink (Shades)
    // -------------------------------------------------------------
    {
      sku: 'MAY-STAY-INK',
      code: 'PRD-MAY-001',
      name: 'Maybelline Superstay Matte Ink Liquid Lipstick',
      barcode: '8991234560040',
      description: 'Lipstick cair tahan lama hingga 16 jam dengan formula transferproof dan waterproof.',
      categoryCode: 'MKP_LIP',
      brandCode: 'MAYBELLINE',
      uomCode: 'TUBE',
      baseSellingPrice: 135000,
      basePurchasePrice: 78000,
      isLotTracked: true,
      hasVariants: true,
      attributeLines: [
        {
          attributeCode: 'ATTR_SHADE',
          valueCodes: [
            { code: 'SHADE_117', priceExtra: 0 },
            { code: 'SHADE_220', priceExtra: 0 },
            { code: 'SHADE_130', priceExtra: 0 },
          ],
        },
      ],
      variants: [
        {
          sku: 'MAY-STAY-117',
          variantName: '117 Groundbreaker',
          barcode: '8991234560042',
          priceExtraTotal: 0,
          finalPrice: 135000,
          costPrice: 78000,
          weight: 60,
          attributeValueCodes: ['SHADE_117'],
          lots: [
            { lotNumber: 'LOT-MAY-117-26A', manufactureDate: new Date('2025-11-01'), expiryDate: new Date('2028-02-28'), supplierCode: 'SUP_LOREAL' },
          ],
        },
        {
          sku: 'MAY-STAY-220',
          variantName: '220 Ambitious',
          barcode: '8991234560043',
          priceExtraTotal: 0,
          finalPrice: 135000,
          costPrice: 78000,
          weight: 60,
          attributeValueCodes: ['SHADE_220'],
          lots: [
            { lotNumber: 'LOT-MAY-220-26A', manufactureDate: new Date('2026-02-10'), expiryDate: new Date('2028-07-31'), supplierCode: 'SUP_LOREAL' },
          ],
        },
        {
          sku: 'MAY-STAY-130',
          variantName: '130 Self-Starter',
          barcode: '8991234560044',
          priceExtraTotal: 0,
          finalPrice: 135000,
          costPrice: 78000,
          weight: 60,
          attributeValueCodes: ['SHADE_130'],
          lots: [
            { lotNumber: 'LOT-MAY-130-26A', manufactureDate: new Date('2026-03-01'), expiryDate: new Date('2028-09-30'), supplierCode: 'SUP_LOREAL' },
          ],
        },
      ],
    },
    // -------------------------------------------------------------
    // Product 4 (Multi-Variant): Somethinc Hooman Cushion (Shades)
    // -------------------------------------------------------------
    {
      sku: 'SMT-CUSHION-HOOMAN',
      code: 'PRD-SMT-002',
      name: 'Somethinc Hooman Breathable UV Cushion SPF 35 PA++++',
      barcode: '8991234560060',
      description: 'Mesh cushion dengan coverage tinggi, breathable finish, dan anti-bakteri.',
      categoryCode: 'MKP_FACE',
      brandCode: 'SOMETHINC',
      uomCode: 'JAR',
      baseSellingPrice: 185000,
      basePurchasePrice: 110000,
      isLotTracked: true,
      hasVariants: true,
      attributeLines: [
        {
          attributeCode: 'ATTR_SHADE',
          valueCodes: [
            { code: 'SHADE_C01', priceExtra: 0 },
            { code: 'SHADE_C02', priceExtra: 0 },
            { code: 'SHADE_C03', priceExtra: 0 },
          ],
        },
      ],
      variants: [
        {
          sku: 'SMT-CUSH-01',
          variantName: '01 Perle (Fair Light)',
          barcode: '8991234560065',
          priceExtraTotal: 0,
          finalPrice: 185000,
          costPrice: 110000,
          weight: 90,
          attributeValueCodes: ['SHADE_C01'],
          lots: [
            { lotNumber: 'LOT-SMT-CUSH-01-26', manufactureDate: new Date('2025-12-15'), expiryDate: new Date('2027-12-31'), supplierCode: 'SUP_ROYAL' },
          ],
        },
        {
          sku: 'SMT-CUSHION-02',
          variantName: '02 Coco (Medium Warm)',
          barcode: '8991234560066',
          priceExtraTotal: 0,
          finalPrice: 185000,
          costPrice: 110000,
          weight: 90,
          attributeValueCodes: ['SHADE_C02'],
          lots: [
            { lotNumber: 'LOT-SMT-CUSH-02-26', manufactureDate: new Date('2026-04-01'), expiryDate: new Date('2028-04-30'), supplierCode: 'SUP_ROYAL' },
          ],
        },
        {
          sku: 'SMT-CUSH-03',
          variantName: '03 Nina (Tan Warm)',
          barcode: '8991234560067',
          priceExtraTotal: 0,
          finalPrice: 185000,
          costPrice: 110000,
          weight: 90,
          attributeValueCodes: ['SHADE_C03'],
          lots: [
            { lotNumber: 'LOT-SMT-CUSH-03-26', manufactureDate: new Date('2026-05-10'), expiryDate: new Date('2028-08-31'), supplierCode: 'SUP_ROYAL' },
          ],
        },
      ],
    },
    // -------------------------------------------------------------
    // Single Non-Variant Products (Lot-Tracked & Direct)
    // -------------------------------------------------------------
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
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-SMT-26A', manufactureDate: new Date('2025-08-01'), expiryDate: new Date('2027-08-31'), supplierCode: 'SUP_ROYAL' },
        { lotNumber: 'LOT-SMT-26B', manufactureDate: new Date('2026-02-01'), expiryDate: new Date('2028-03-31'), supplierCode: 'SUP_ROYAL' },
        { lotNumber: 'LOT-SMT-26C', manufactureDate: new Date('2026-04-10'), expiryDate: new Date('2028-08-31'), supplierCode: 'SUP_ROYAL' },
      ],
    },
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
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-AVO-2601', manufactureDate: new Date('2025-11-01'), expiryDate: new Date('2027-12-15'), supplierCode: 'SUP_AVO' },
        { lotNumber: 'LOT-AVO-2702', manufactureDate: new Date('2026-03-10'), expiryDate: new Date('2028-08-20'), supplierCode: 'SUP_AVO' },
        { lotNumber: 'LOT-AVO-2703', manufactureDate: new Date('2026-05-01'), expiryDate: new Date('2028-11-30'), supplierCode: 'SUP_AVO' },
      ],
    },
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
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-SUN-26A', manufactureDate: new Date('2025-09-01'), expiryDate: new Date('2027-09-30'), supplierCode: 'SUP_SKINTIFIC' },
        { lotNumber: 'LOT-SUN-27B', manufactureDate: new Date('2026-02-15'), expiryDate: new Date('2028-04-30'), supplierCode: 'SUP_SKINTIFIC' },
      ],
    },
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
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-MUG-26A', manufactureDate: new Date('2025-10-15'), expiryDate: new Date('2027-11-30'), supplierCode: 'SUP_SKINTIFIC' },
        { lotNumber: 'LOT-MUG-27B', manufactureDate: new Date('2026-03-01'), expiryDate: new Date('2028-05-31'), supplierCode: 'SUP_SKINTIFIC' },
      ],
    },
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
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-WRD-2601', manufactureDate: new Date('2025-12-01'), expiryDate: new Date('2027-12-31'), supplierCode: 'SUP_PARAGON' },
        { lotNumber: 'LOT-WRD-2702', manufactureDate: new Date('2026-04-15'), expiryDate: new Date('2028-06-30'), supplierCode: 'SUP_PARAGON' },
      ],
    },
    {
      sku: 'MAY-LASH-SEN',
      code: 'PRD-MAY-002',
      name: 'Maybelline Lash Sensational Sky High Waterproof Mascara',
      barcode: '8991234560110',
      description: 'Maskara viral waterproof yang memberikan efek bulu mata ekstra panjang dan bervolume.',
      categoryCode: 'MKP_EYE',
      brandCode: 'MAYBELLINE',
      uomCode: 'TUBE',
      baseSellingPrice: 149000,
      basePurchasePrice: 89000,
      isLotTracked: true,
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-MAY-SKY-26', manufactureDate: new Date('2025-11-20'), expiryDate: new Date('2028-01-31'), supplierCode: 'SUP_LOREAL' },
        { lotNumber: 'LOT-MAY-SKY-27', manufactureDate: new Date('2026-03-25'), expiryDate: new Date('2028-08-31'), supplierCode: 'SUP_LOREAL' },
      ],
    },
    {
      sku: 'ACC-SPONGE-01',
      code: 'PRD-ACC-001',
      name: 'Beauty Essentials Teardrop Blending Sponge Pink',
      barcode: '8991234560127',
      description: 'Spons makeup bentuk teardrop lembut berkualitas tinggi untuk blending foundation halus tanpa garis.',
      categoryCode: 'TOOLS',
      brandCode: 'GENERIC',
      uomCode: 'PCS',
      baseSellingPrice: 39000,
      basePurchasePrice: 15000,
      isLotTracked: false,
      hasVariants: false,
    },
    {
      sku: 'ACC-BRUSH-SET',
      code: 'PRD-ACC-002',
      name: 'Beauty Essentials Professional Makeup Brush 8-Piece Set',
      barcode: '8991234560134',
      description: 'Set kuas makeup 8 pcs lengkap dengan pouch kulit sintetis elegan dan bulu sintetis vegan halus.',
      categoryCode: 'TOOLS',
      brandCode: 'GENERIC',
      uomCode: 'BOX',
      baseSellingPrice: 175000,
      basePurchasePrice: 85000,
      isLotTracked: false,
      hasVariants: false,
    },
    {
      sku: 'LOR-OIL-100',
      code: 'PRD-LOR-001',
      name: "L'Oreal Paris Elseve Extraordinary Hair Oil Gold 100ml",
      barcode: '8991234560141',
      description: 'Serum minyak rambut bernutrisi tinggi dengan 6 ekstrak bunga langka untuk kilau rambut berkilau.',
      categoryCode: 'BODY_HAIR',
      brandCode: 'LOREAL',
      uomCode: 'BTL',
      baseSellingPrice: 165000,
      basePurchasePrice: 98000,
      isLotTracked: true,
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-LOR-OIL-26', manufactureDate: new Date('2025-08-15'), expiryDate: new Date('2028-08-15'), supplierCode: 'SUP_LOREAL' },
      ],
    },
    {
      sku: 'NIV-BODY-180',
      code: 'PRD-NIV-001',
      name: 'Nivea Extra White Radiant & Smooth Body Serum 180ml',
      barcode: '8991234560158',
      description: 'Body serum dengan 50x Vitamin C untuk kulit tampak cerah bercahaya dan terlindungi dari UV.',
      categoryCode: 'BODY_LOTION',
      brandCode: 'NIVEA',
      uomCode: 'TUBE',
      baseSellingPrice: 52000,
      basePurchasePrice: 31000,
      isLotTracked: true,
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-NIV-BDY-26', manufactureDate: new Date('2025-09-01'), expiryDate: new Date('2027-09-30'), supplierCode: 'SUP_BEIERSDORF' },
      ],
    },
    {
      sku: 'BIO-SUN-50G',
      code: 'PRD-BIO-001',
      name: 'Biore UV Aqua Rich Watery Essence SPF 50+ PA++++ 50g',
      barcode: '8991234560165',
      description: 'Sunscreen gel bertekstur seringan air dengan formula Micro Defense dan Hyaluronic Acid.',
      categoryCode: 'SKIN_SUN',
      brandCode: 'BIORE',
      uomCode: 'TUBE',
      baseSellingPrice: 125000,
      basePurchasePrice: 75000,
      isLotTracked: true,
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-BIO-SUN-26', manufactureDate: new Date('2025-10-10'), expiryDate: new Date('2028-03-31'), supplierCode: 'SUP_KAO' },
      ],
    },
    {
      sku: 'HDL-LOTION-100',
      code: 'PRD-HDL-001',
      name: 'Hada Labo Gokujyun Ultimate Moisturizing Lotion 100ml',
      barcode: '8991234560172',
      description: 'Hydrating lotion dengan 3 tipe Hyaluronic Acid untuk melembapkan dan menjaga elastisitas kulit.',
      categoryCode: 'SKIN_TONER',
      brandCode: 'HADALABO',
      uomCode: 'BTL',
      baseSellingPrice: 58000,
      basePurchasePrice: 35000,
      isLotTracked: true,
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-HDL-LOT-26', manufactureDate: new Date('2025-10-01'), expiryDate: new Date('2028-05-31'), supplierCode: 'SUP_ROHTO' },
      ],
    },
    {
      sku: 'KHF-WASH-100',
      code: 'PRD-KHF-001',
      name: 'Kahf Oil and Acne Care Face Wash 100ml',
      barcode: '8991234560189',
      description: 'Sabun cuci muka pria dengan ekstrak Mediterranean Sage dan French Cypress untuk mengontrol minyak berlebih.',
      categoryCode: 'SKIN_CLEAN',
      brandCode: 'KAHF',
      uomCode: 'TUBE',
      baseSellingPrice: 42000,
      basePurchasePrice: 25000,
      isLotTracked: true,
      hasVariants: false,
      lots: [
        { lotNumber: 'LOT-KHF-WSH-26', manufactureDate: new Date('2025-11-15'), expiryDate: new Date('2028-04-30'), supplierCode: 'SUP_PARAGON' },
      ],
    },
  ];

  for (const prodData of cosmeticProducts) {
    const categoryId = catMap.get(prodData.categoryCode) || null;
    const brandId = brandMap.get(prodData.brandCode) || null;
    const uomId = uomMap.get(prodData.uomCode) || uomMap.get('PCS')!;

    const product = await prisma.product.upsert({
      where: { organizationId_sku: { organizationId, sku: prodData.sku } },
      update: {
        code: prodData.code,
        name: prodData.name,
        barcode: prodData.barcode,
        description: prodData.description,
        categoryId,
        brandId,
        baseUomId: uomId,
        baseSellingPrice: prodData.baseSellingPrice,
        basePurchasePrice: prodData.basePurchasePrice,
        isLotTracked: prodData.isLotTracked,
        isExpiryTracked: prodData.isLotTracked,
        hasVariants: Boolean(prodData.hasVariants),
        isArchived: false,
      },
      create: {
        organizationId,
        sku: prodData.sku,
        code: prodData.code,
        name: prodData.name,
        barcode: prodData.barcode,
        description: prodData.description,
        categoryId,
        brandId,
        baseUomId: uomId,
        baseSellingPrice: prodData.baseSellingPrice,
        basePurchasePrice: prodData.basePurchasePrice,
        isLotTracked: prodData.isLotTracked,
        isExpiryTracked: prodData.isLotTracked,
        hasVariants: Boolean(prodData.hasVariants),
        isArchived: false,
      },
    });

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

    // Attribute lines setup
    if ((prodData as any).attributeLines) {
      for (const al of (prodData as any).attributeLines) {
        const attributeId = attrMap.get(al.attributeCode);
        if (!attributeId) continue;
        const line = await prisma.productAttributeLine.upsert({
          where: { productId_attributeId: { productId: product.id, attributeId } },
          update: {},
          create: { productId: product.id, attributeId },
        });

        for (const vc of al.valueCodes) {
          const attributeValueId = attrValueMap.get(vc.code);
          if (!attributeValueId) continue;
          await prisma.productAttributeLineValue.upsert({
            where: {
              attributeLineId_attributeValueId: {
                attributeLineId: line.id,
                attributeValueId,
              },
            },
            update: { priceExtra: vc.priceExtra || 0 },
            create: {
              attributeLineId: line.id,
              attributeValueId,
              priceExtra: vc.priceExtra || 0,
            },
          });
        }
      }
    }

    // Variants setup
    if (prodData.hasVariants && (prodData as any).variants) {
      for (const varData of (prodData as any).variants) {
        const variant = await prisma.productVariant.upsert({
          where: { organizationId_sku: { organizationId, sku: varData.sku } },
          update: {
            variantName: varData.variantName,
            barcode: varData.barcode || null,
            priceExtraTotal: varData.priceExtraTotal || 0,
            finalPrice: varData.finalPrice,
            costPrice: varData.costPrice,
            weight: varData.weight || 0,
            isActive: true,
          },
          create: {
            organizationId,
            productId: product.id,
            sku: varData.sku,
            barcode: varData.barcode || null,
            variantName: varData.variantName,
            priceExtraTotal: varData.priceExtraTotal || 0,
            finalPrice: varData.finalPrice,
            costPrice: varData.costPrice,
            weight: varData.weight || 0,
            isActive: true,
          },
        });

        // Combinations
        for (const valCode of varData.attributeValueCodes) {
          const attributeValueId = attrValueMap.get(valCode);
          if (!attributeValueId) continue;
          await prisma.productVariantCombination.upsert({
            where: {
              variantId_attributeValueId: {
                variantId: variant.id,
                attributeValueId,
              },
            },
            update: {},
            create: {
              variantId: variant.id,
              attributeValueId,
            },
          });
        }

        // Variant Outlet Prices
        for (const ot of activeOutlets) {
          const customOp = varData.outletPrices?.[ot.code];
          const purPrice = customOp?.purchasePrice ?? varData.costPrice;
          const selPrice = customOp?.sellingPrice ?? varData.finalPrice;
          const valCost = customOp?.valuationCost ?? varData.costPrice;

          await prisma.productVariantOutletPrice.upsert({
            where: { variantId_outletId: { variantId: variant.id, outletId: ot.id } },
            update: {
              purchasePrice: purPrice,
              sellingPrice: selPrice,
              valuationCost: valCost,
              isActive: true,
            },
            create: {
              variantId: variant.id,
              outletId: ot.id,
              purchasePrice: purPrice,
              sellingPrice: selPrice,
              valuationCost: valCost,
              isActive: true,
            },
          });
        }

        // Variant Lots
        if (prodData.isLotTracked && varData.lots && varData.lots.length > 0) {
          for (const lotInfo of varData.lots) {
            const supplierId = lotInfo.supplierCode ? supplierMap.get(lotInfo.supplierCode) : null;
            await prisma.productLot.upsert({
              where: {
                organizationId_productId_lotNumber: {
                  organizationId,
                  productId: product.id,
                  lotNumber: lotInfo.lotNumber,
                },
              },
              update: {
                variantId: variant.id,
                expiryDate: lotInfo.expiryDate,
                manufactureDate: lotInfo.manufactureDate,
                supplierId,
              },
              create: {
                organizationId,
                productId: product.id,
                variantId: variant.id,
                lotNumber: lotInfo.lotNumber,
                manufactureDate: lotInfo.manufactureDate,
                expiryDate: lotInfo.expiryDate,
                supplierId,
              },
            });
          }
        }
      }
    }

    // Top-level lots (for products without variants OR parent stock lots for products with variants)
    if (prodData.isLotTracked && (prodData as any).lots) {
      for (const lotInfo of (prodData as any).lots) {
        const supplierId = lotInfo.supplierCode ? supplierMap.get(lotInfo.supplierCode) : null;
        await prisma.productLot.upsert({
          where: {
            organizationId_productId_lotNumber: {
              organizationId,
              productId: product.id,
              lotNumber: lotInfo.lotNumber,
            },
          },
          update: {
            variantId: null,
            expiryDate: lotInfo.expiryDate,
            manufactureDate: lotInfo.manufactureDate,
            supplierId,
          },
          create: {
            organizationId,
            productId: product.id,
            variantId: null,
            lotNumber: lotInfo.lotNumber,
            manufactureDate: lotInfo.manufactureDate,
            expiryDate: lotInfo.expiryDate,
            supplierId,
          },
        });
      }
    }

    // A. Product Warehouse Setup (Min / Max Stock & Bin/Rack Location)
    for (const wh of [whGIToko, whCentral, whPIM, whTP]) {
      await prisma.productWarehouse.upsert({
        where: { productId_warehouseId: { productId: product.id, warehouseId: wh.id } },
        update: {
          minStock: 10,
          maxStock: 500,
          rackLocation: `RACK-${wh.code.replace('WH_', '')}-01`,
        },
        create: {
          productId: product.id,
          warehouseId: wh.id,
          minStock: 10,
          maxStock: 500,
          rackLocation: `RACK-${wh.code.replace('WH_', '')}-01`,
        },
      });
    }

    // B. Product UOM Conversions (PCS -> BOX 12, PACK 6, DUS 48)
    const uomBox = uomMap.get('BOX');
    const uomPack = uomMap.get('PACK');
    const uomDus = uomMap.get('DUS');
    if (uomBox && uomId !== uomBox) {
      await prisma.productUomConversion.upsert({
        where: { productId_fromUomId_toUomId: { productId: product.id, fromUomId: uomBox, toUomId: uomId } },
        update: { conversionRatio: 12 },
        create: { productId: product.id, fromUomId: uomBox, toUomId: uomId, conversionRatio: 12 },
      });
    }
    if (uomPack && uomId !== uomPack) {
      await prisma.productUomConversion.upsert({
        where: { productId_fromUomId_toUomId: { productId: product.id, fromUomId: uomPack, toUomId: uomId } },
        update: { conversionRatio: 6 },
        create: { productId: product.id, fromUomId: uomPack, toUomId: uomId, conversionRatio: 6 },
      });
    }
    if (uomDus && uomId !== uomDus) {
      await prisma.productUomConversion.upsert({
        where: { productId_fromUomId_toUomId: { productId: product.id, fromUomId: uomDus, toUomId: uomId } },
        update: { conversionRatio: 48 },
        create: { productId: product.id, fromUomId: uomDus, toUomId: uomId, conversionRatio: 48 },
      });
    }
  }

  // C. COMBO & BUNDLE PRODUCTS
  const uomSet = uomMap.get('SET') || uomMap.get('PCS')!;
  const catSkincareIdVal = catMap.get('SKINCARE') || null;
  const brandSomethincVal = brandMap.get('SOMETHINC') || null;

  const comboGlow = await prisma.product.upsert({
    where: { organizationId_sku: { organizationId, sku: 'COMBO-GLOW-01' } },
    update: {
      code: 'PRD-CMB-001',
      name: 'Bundle Glowing Complete (Serum + Ceramide + Sunscreen)',
      description: 'Paket bundling skincare lengkap: Somethinc Niacinamide Serum, Skintific Ceramide Moisture Gel, dan Biore UV Sunscreen.',
      type: 'COMBO',
      categoryId: catSkincareIdVal,
      brandId: brandSomethincVal,
      baseUomId: uomSet,
      baseSellingPrice: 349000,
      basePurchasePrice: 215000,
      isLotTracked: false,
      isArchived: false,
    },
    create: {
      organizationId,
      sku: 'COMBO-GLOW-01',
      code: 'PRD-CMB-001',
      name: 'Bundle Glowing Complete (Serum + Ceramide + Sunscreen)',
      description: 'Paket bundling skincare lengkap: Somethinc Niacinamide Serum, Skintific Ceramide Moisture Gel, dan Biore UV Sunscreen.',
      type: 'COMBO',
      categoryId: catSkincareIdVal,
      brandId: brandSomethincVal,
      baseUomId: uomSet,
      baseSellingPrice: 349000,
      basePurchasePrice: 215000,
      isLotTracked: false,
      isArchived: false,
    },
  });

  for (const ot of activeOutlets) {
    await prisma.productOutletPrice.upsert({
      where: { productId_outletId: { productId: comboGlow.id, outletId: ot.id } },
      update: { purchasePrice: 215000, sellingPrice: 349000, valuationCost: 215000, isActive: true },
      create: { productId: comboGlow.id, outletId: ot.id, purchasePrice: 215000, sellingPrice: 349000, valuationCost: 215000, isActive: true },
    });
  }

  const pSerum = await prisma.product.findFirst({ where: { organizationId, sku: 'SMT-NIACIN-20ML' } });
  const pCeramide = await prisma.product.findFirst({ where: { organizationId, sku: 'SKT-CERAMIDE-30G' } });
  const pSunscreen = await prisma.product.findFirst({ where: { organizationId, sku: 'BIO-SUN-50G' } });

  if (pSerum && pCeramide && pSunscreen) {
    await prisma.productComboItem.upsert({
      where: { comboProductId_componentProductId: { comboProductId: comboGlow.id, componentProductId: pSerum.id } },
      update: { quantity: 1 },
      create: { comboProductId: comboGlow.id, componentProductId: pSerum.id, quantity: 1 },
    });
    await prisma.productComboItem.upsert({
      where: { comboProductId_componentProductId: { comboProductId: comboGlow.id, componentProductId: pCeramide.id } },
      update: { quantity: 1 },
      create: { comboProductId: comboGlow.id, componentProductId: pCeramide.id, quantity: 1 },
    });
    await prisma.productComboItem.upsert({
      where: { comboProductId_componentProductId: { comboProductId: comboGlow.id, componentProductId: pSunscreen.id } },
      update: { quantity: 1 },
      create: { comboProductId: comboGlow.id, componentProductId: pSunscreen.id, quantity: 1 },
    });
  }

  // D. RETAIL KiT PRODUCT (Bill of Material KiT - Explodes to Base UoM components in StockMovement)
  const kitProduct = await prisma.product.upsert({
    where: { organizationId_sku: { organizationId, sku: 'KIT-GLOW-SET' } },
    update: {
      code: 'PRD-KIT-001',
      name: 'Retail KiT: Skincare Daily Glow Set',
      description: 'Paket bundling Retail KiT dengan BoM otomatis potong stok komponen fisik (Serum + Ceramide).',
      type: 'STORABLE',
      categoryId: catSkincareIdVal,
      brandId: brandSomethincVal,
      baseUomId: uomSet,
      baseSellingPrice: 285000,
      basePurchasePrice: 165000,
      isLotTracked: false,
      isArchived: false,
    },
    create: {
      organizationId,
      sku: 'KIT-GLOW-SET',
      code: 'PRD-KIT-001',
      name: 'Retail KiT: Skincare Daily Glow Set',
      description: 'Paket bundling Retail KiT dengan BoM otomatis potong stok komponen fisik (Serum + Ceramide).',
      type: 'STORABLE',
      categoryId: catSkincareIdVal,
      brandId: brandSomethincVal,
      baseUomId: uomSet,
      baseSellingPrice: 285000,
      basePurchasePrice: 165000,
      isLotTracked: false,
      isArchived: false,
    },
  });

  for (const ot of activeOutlets) {
    await prisma.productOutletPrice.upsert({
      where: { productId_outletId: { productId: kitProduct.id, outletId: ot.id } },
      update: { purchasePrice: 165000, sellingPrice: 285000, valuationCost: 165000, isActive: true },
      create: { productId: kitProduct.id, outletId: ot.id, purchasePrice: 165000, sellingPrice: 285000, valuationCost: 165000, isActive: true },
    });
  }

  if (pSerum && pCeramide) {
    const bomKit = await prisma.billOfMaterial.upsert({
      where: { organizationId_code: { organizationId, code: 'BOM-KIT-GLOW-SET' } },
      update: {
        name: 'BoM KiT: Skincare Daily Glow Set',
        bomType: 'KIT',
        productId: kitProduct.id,
        yieldQuantity: 1,
        isActive: true,
      },
      create: {
        organizationId,
        code: 'BOM-KIT-GLOW-SET',
        name: 'BoM KiT: Skincare Daily Glow Set',
        bomType: 'KIT',
        productId: kitProduct.id,
        yieldQuantity: 1,
        isActive: true,
      },
    });

    await prisma.billOfMaterialItem.deleteMany({ where: { bomId: bomKit.id } });
    await prisma.billOfMaterialItem.createMany({
      data: [
        {
          bomId: bomKit.id,
          productId: pSerum.id,
          quantity: 1,
          uomId: pSerum.baseUomId,
          notes: 'Komponen Serum Glow 20ml',
        },
        {
          bomId: bomKit.id,
          productId: pCeramide.id,
          quantity: 1,
          uomId: pCeramide.baseUomId,
          notes: 'Komponen Ceramide Moisture Gel 30g',
        },
      ],
    });
  }

  // 12. PROMOTIONS & VOUCHERS
  try {
    await prisma.promotionUsage.deleteMany({ where: { organizationId } });
    await prisma.promotionVoucherCode.deleteMany({ where: { organizationId } });
    await prisma.promotionTier.deleteMany({ where: { promotion: { organizationId } } });
    await prisma.promotionOutletScope.deleteMany({ where: { promotion: { organizationId } } });
    await prisma.promotionChannelScope.deleteMany({ where: { promotion: { organizationId } } });
    await prisma.promotion.deleteMany({ where: { organizationId } });
  } catch (_) {}

  const catSkincareId = catMap.get('SKINCARE');
  const catMakeupId = catMap.get('MAKEUP');
  const catLipId = catMap.get('MKP_LIP');
  const storeChannel = await prisma.salesChannel.findFirst({ where: { organizationId, code: 'STORE' } });
  const prodSkintificGel = await prisma.product.findFirst({ where: { organizationId, sku: 'SKT-CERAMIDE-30G' } });
  const prodSomethincSerum = await prisma.product.findFirst({ where: { organizationId, sku: 'SMT-NIACIN-20ML' } });
  const prodBiore = await prisma.product.findFirst({ where: { organizationId, sku: 'BIO-SUN-50G' } });
  const prodSponge = await prisma.product.findFirst({ where: { organizationId, sku: 'ACC-SPONGE-01' } });

  // 1. All Catalog 10%
  await prisma.promotion.create({
    data: {
      organizationId,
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
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 86400000),
    },
  });

  // 2. Skincare 15%
  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'PROMO-SKINCARE15',
      name: 'Promo Skincare Glowing 15%',
      description: 'Diskon 15% untuk seluruh kategori Skincare & turunannya. Kecuali produk tertentu.',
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
      startDate: new Date(),
      endDate: new Date(Date.now() + 45 * 86400000),
    },
  });

  // 3. Deal Serum Rp 20.000
  if (prodSkintificGel && prodSomethincSerum) {
    await prisma.promotion.create({
      data: {
        organizationId,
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
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 86400000),
      },
    });
  }

  // 4. Flash Sale 25% Makeup
  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'PROMO-FLASH-25',
      name: 'Flash Sale Rias Cantik Makeup 25%',
      description: 'Diskon kilat 25% untuk seluruh produk kategori Makeup.',
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      priority: 40,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
      discountValue: 25,
      maxDiscountAmount: 75000,
      minSpendAmount: 30000,
      includedCategoryIds: catMakeupId ? [catMakeupId] : [],
      startDate: new Date(),
      endDate: new Date(Date.now() + 14 * 86400000),
    },
  });

  // 5. Buy 2 Get 1 Free (Lip Makeup)
  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'PROMO-B2G1-LIP',
      name: 'Beli 2 Gratis 1 Lip Cosmetics',
      description: 'Beli 2 item lipstik apa saja di kategori Lip Makeup, gratis 1 item lipstik tambahan.',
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
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
    },
  });

  // 6. Buy 1 Skintific Gel Get Sponge Free
  if (prodSkintificGel) {
    await prisma.promotion.create({
      data: {
        organizationId,
        code: 'PROMO-B1G1-GIFT',
        name: 'Beli 1 Skintific Gel Gratis 1 Beauty Sponge',
        description: 'Beli 1 pcs Skintific 5X Ceramide Gel 30g, dapatkan Gratis 1 pcs Beauty Sponge Premium.',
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
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 86400000),
      },
    });
  }

  // 7. Tiered Grosir Discount
  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'PROMO-TIERED-QTY',
      name: 'Diskon Grosir Bertingkat',
      description: 'Beli 3+ diskon 5%, Beli 6+ diskon 10%, Beli 12+ diskon 15% per produk.',
      type: 'TIERED_DISCOUNT',
      status: 'ACTIVE',
      priority: 15,
      stackingMode: 'STACKABLE',
      applyTarget: 'LINE_ITEM',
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

  // 8. VIP Member Exclusive Voucher (20%)
  const vipTierIds = [
    memberLevelMap.get('GOLD'),
    memberLevelMap.get('PLATINUM'),
    memberLevelMap.get('DIAMOND'),
  ].filter((id): id is string => typeof id === 'string');

  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'VCH-VIP-20',
      name: 'Voucher Eksklusif Member VIP 20%',
      description: 'Voucher diskon 20% khusus anggota keanggotaan Gold, Platinum, dan Diamond.',
      isVoucher: true,
      voucherMode: 'SINGLE_CODE',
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

  // 9. Offline POS Kasir Voucher Rp 15.000
  const posPromo = await prisma.promotion.create({
    data: {
      organizationId,
      code: 'VCH-POS-KASIR',
      name: 'Voucher Belanja Kasir Toko Rp 15.000',
      description: 'Voucher potongan Rp 15.000 khusus transaksi langsung di kasir outlet offline (POS).',
      isVoucher: true,
      voucherMode: 'SINGLE_CODE',
      voucherCode: 'KASIR15K',
      type: 'FIXED_AMOUNT',
      status: 'ACTIVE',
      priority: 35,
      stackingMode: 'STACKABLE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 15000,
      minSpendAmount: 75000,
      isChannelExclusive: !!storeChannel,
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

  for (const ot of activeOutlets) {
    await prisma.promotionOutletScope.create({
      data: {
        promotionId: posPromo.id,
        outletId: ot.id,
      },
    });
  }

  // 10. Voucher Bebas Ongkir Rp 10.000
  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'VCH-ONGKIR',
      name: 'Voucher Potongan Ongkir Rp 10.000',
      description: 'Voucher potongan biaya kirim atau pesanan senilai Rp 10.000 untuk minimal belanja Rp 50.000.',
      isVoucher: true,
      voucherMode: 'SINGLE_CODE',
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

  // 11. Exclusive Super Voucher Rp 50.000 (Non-Stackable)
  await prisma.promotion.create({
    data: {
      organizationId,
      code: 'VCH-SUPER-50',
      name: 'Super Voucher Spesial Rp 50.000 (Non-Stackable)',
      description: 'Voucher diskon Rp 50.000 non-stackable dengan min belanja Rp 200.000.',
      isVoucher: true,
      voucherMode: 'SINGLE_CODE',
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

  // 12. Voucher Nomor Seri Unik (Single-Use Serials - Anti Duplikasi Master)
  const welcomeUniquePromo = await prisma.promotion.create({
    data: {
      organizationId,
      code: 'VCH-WELCOME-SERI',
      name: 'Voucher Kupon Selamat Datang 10% (Nomor Seri Unik)',
      description: 'Voucher selamat datang untuk pelanggan baru dengan nomor seri unik (1 nomor kupon hanya berlaku 1 kali pakai).',
      isVoucher: true,
      voucherMode: 'UNIQUE_SERIALS',
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      priority: 25,
      stackingMode: 'STACKABLE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 10,
      maxDiscountAmount: 25000,
      minSpendAmount: 50000,
      usageLimitGlobal: 50,
      currentUsageCount: 2,
      usageLimitPerCustomer: 1,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 86400000),
    },
  });

  // Seed 10 unique serial codes (8 AVAILABLE, 2 REDEEMED)
  const sampleCustomer = await prisma.customer.findFirst({ where: { organizationId } });
  for (let i = 1; i <= 10; i++) {
    const isRedeemed = i <= 2;
    const serialCode = `WEL-${String(1000 + i)}`;
    await prisma.promotionVoucherCode.create({
      data: {
        organizationId,
        promotionId: welcomeUniquePromo.id,
        code: serialCode,
        status: isRedeemed ? 'REDEEMED' : 'AVAILABLE',
        redeemedAt: isRedeemed ? new Date(Date.now() - (3 - i) * 86400000) : null,
        redeemedByCustomerId: isRedeemed ? sampleCustomer?.id : null,
        notes: isRedeemed ? 'Digunakan saat transaksi kasir outlet' : null,
      },
    });
  }

  // 13. Gift Voucher Fisik Siap Cetak (Nomor Seri di Kiri Bawah)
  const giftCardPromo = await prisma.promotion.create({
    data: {
      organizationId,
      code: 'VCH-GIFT-EVENT',
      name: 'Gift Voucher Event Spesial Rp 25.000',
      description: 'Voucher hadiah belanja fisik cetak dengan nomor seri di pojok kiri bawah (1x pakai per kupon).',
      isVoucher: true,
      voucherMode: 'UNIQUE_SERIALS',
      type: 'FIXED_AMOUNT',
      status: 'ACTIVE',
      priority: 30,
      stackingMode: 'STACKABLE',
      applyTarget: 'ORDER_HEADER',
      discountValue: 25000,
      minSpendAmount: 100000,
      usageLimitGlobal: 100,
      currentUsageCount: 3,
      usageLimitPerCustomer: 1,
      startDate: new Date(),
      endDate: new Date(Date.now() + 90 * 86400000),
    },
  });

  // Seed 15 unique gift codes (11 AVAILABLE, 3 REDEEMED, 1 VOID)
  for (let i = 1; i <= 15; i++) {
    const isRedeemed = i <= 3;
    const isVoid = i === 4;
    const serialCode = `GIFT-2026-${String(i).padStart(4, '0')}`;
    await prisma.promotionVoucherCode.create({
      data: {
        organizationId,
        promotionId: giftCardPromo.id,
        code: serialCode,
        status: isVoid ? 'VOID' : isRedeemed ? 'REDEEMED' : 'AVAILABLE',
        redeemedAt: isRedeemed ? new Date(Date.now() - (4 - i) * 86400000) : null,
        redeemedByCustomerId: isRedeemed ? sampleCustomer?.id : null,
        notes: isVoid ? 'Kupon ditarik / rusak saat proses cetak' : isRedeemed ? 'Redeem kasir pameran' : null,
      },
    });
  }

  console.log('✅ Master Data successfully seeded.');
  return {
    activeOutlets,
    warehouses: [whGIToko, whCentral, whPIM, whTP],
  };
}
