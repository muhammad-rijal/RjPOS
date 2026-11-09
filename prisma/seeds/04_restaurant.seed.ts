import * as argon2 from 'argon2';
import { PrismaClient } from '../../apps/api/src/generated/prisma-rbac/client';

export async function seedRestaurant(prisma: PrismaClient, organizationId: string): Promise<void> {
  console.log('🍽️  [4/4] Seeding Restaurant & F&B Mode Data (Outlet, Stations, Tables, BoM Recipes, Stock & Operations)...');

  // ==========================================
  // 1. DEDICATED RESTAURANT OUTLET
  // ==========================================
  const bistroOutlet = await prisma.outlet.upsert({
    where: { organizationId_code: { organizationId, code: 'BISTRO_GI' } },
    update: {
      name: 'Glow & Glam Cafe & Bistro',
      outletType: 'RESTAURANT',
      restaurantPaymentTiming: 'PAY_LATER',
      enableServiceCharge: true,
      serviceChargeRate: 5,
      serviceChargeScope: 'DINE_IN_ONLY',
      taxCalculationBase: 'AFTER_SERVICE_CHARGE',
      timezone: 'Asia/Jakarta',
      address: 'Grand Indonesia Skybridge Lt. 3 Unit 15-18, Jl. M.H. Thamrin No. 1, Jakarta Pusat',
      phone: '021-23580005',
      email: 'bistro.gi@glowglam.id',
      receiptHeaderNotes: 'Glow & Glam Cafe & Bistro\nGrand Indonesia Skybridge Lt. 3',
      receiptFooter: 'Terima kasih atas kunjungan Anda di Glow & Glam Bistro!',
      printTableRunnerSlip: true,
      tableRunnerPrinterInterface: 'NETWORK_WIFI',
      tableRunnerPrinterIp: '192.168.1.203',
      tableRunnerPrinterPort: 9100,
      tableRunnerPaperWidth: 80,
      tableRunnerAutoCut: true,
      tableRunnerFeedLines: 2,
    },
    create: {
      organizationId,
      code: 'BISTRO_GI',
      name: 'Glow & Glam Cafe & Bistro',
      outletType: 'RESTAURANT',
      restaurantPaymentTiming: 'PAY_LATER',
      enableServiceCharge: true,
      serviceChargeRate: 5,
      serviceChargeScope: 'DINE_IN_ONLY',
      taxCalculationBase: 'AFTER_SERVICE_CHARGE',
      timezone: 'Asia/Jakarta',
      isDefault: false,
      address: 'Grand Indonesia Skybridge Lt. 3 Unit 15-18, Jl. M.H. Thamrin No. 1, Jakarta Pusat',
      phone: '021-23580005',
      email: 'bistro.gi@glowglam.id',
      receiptHeaderNotes: 'Glow & Glam Cafe & Bistro\nGrand Indonesia Skybridge Lt. 3',
      receiptFooter: 'Terima kasih atas kunjungan Anda di Glow & Glam Bistro!',
      printTableRunnerSlip: true,
      tableRunnerPrinterInterface: 'NETWORK_WIFI',
      tableRunnerPrinterIp: '192.168.1.203',
      tableRunnerPrinterPort: 9100,
      tableRunnerPaperWidth: 80,
      tableRunnerAutoCut: true,
      tableRunnerFeedLines: 2,
    },
  });

  // ==========================================
  // 2. WAREHOUSE & REGISTER FOR RESTAURANT
  // ==========================================
  const bistroWarehouse = await prisma.warehouse.upsert({
    where: { organizationId_code: { organizationId, code: 'WH_BISTRO' } },
    update: {
      name: 'Gudang Dapur & Bar Bistro',
      outletId: bistroOutlet.id,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
    create: {
      organizationId,
      outletId: bistroOutlet.id,
      code: 'WH_BISTRO',
      name: 'Gudang Dapur & Bar Bistro',
      isDefault: false,
      isSalesWarehouse: true,
      status: 'ACTIVE',
    },
  });

  const bistroRegister = await prisma.register.upsert({
    where: { outletId_code: { outletId: bistroOutlet.id, code: 'REG_BISTRO_01' } },
    update: {
      name: 'Kasir Utama Bistro 01',
      status: 'ACTIVE',
    },
    create: {
      outletId: bistroOutlet.id,
      code: 'REG_BISTRO_01',
      name: 'Kasir Utama Bistro 01',
      status: 'ACTIVE',
    },
  });

  const bistroRegister2 = await prisma.register.upsert({
    where: { outletId_code: { outletId: bistroOutlet.id, code: 'REG_BISTRO_02' } },
    update: {
      name: 'Kasir Bar / Register 02',
      status: 'ACTIVE',
    },
    create: {
      outletId: bistroOutlet.id,
      code: 'REG_BISTRO_02',
      name: 'Kasir Bar / Register 02',
      status: 'ACTIVE',
    },
  });

  // Document sequences for bistro
  const defaultDocTypes = [
    'SALES_INVOICE', 'PURCHASE_ORDER', 'STOCK_TRANSFER', 'STOCK_ADJUSTMENT',
    'STOCK_RECEIPT', 'CREDIT_NOTE', 'STOCK_OPNAME', 'SALES_RETURN',
    'STOCK_REQUISITION', 'DELIVERY_BATCH',
  ];
  for (const docType of defaultDocTypes) {
    await prisma.documentSequence.upsert({
      where: {
        organizationId_outletId_docType: {
          organizationId,
          outletId: bistroOutlet.id,
          docType,
        },
      },
      update: {},
      create: {
        organizationId,
        outletId: bistroOutlet.id,
        docType,
        prefix: `{docType}/BISTRO/{YYYY}{MM}/`,
        currentSeq: 0,
        seqLength: 5,
        resetCycle: 'MONTHLY',
      },
    });
  }

  // ==========================================
  // 3. RESTAURANT USERS & ACCESS
  // ==========================================
  const defaultPassword = 'DevPassword123!';
  const defaultPasswordHash = await argon2.hash(defaultPassword);
  const defaultPinHash = await argon2.hash('123456');

  const roleRecords = await prisma.role.findMany({ where: { organizationId } });
  const roleMap = new Map(roleRecords.map((r) => [r.code, r.id]));

  const restaurantStaff = [
    { email: 'waiter@rjpos.local', displayName: 'Dimas Anggara (Waiter Bistro)', roleCode: 'WAITER' },
    { email: 'chef@rjpos.local', displayName: 'Chef Junaidi (Head Chef / SPV Dapur)', roleCode: 'KITCHEN_SUPERVISOR' },
    { email: 'linecook@rjpos.local', displayName: 'Bambang Sudrajat (Line Cook KDS)', roleCode: 'KITCHEN_STAFF' },
    { email: 'barista@rjpos.local', displayName: 'Fajar Nugraha (Barista / KDS Bar)', roleCode: 'KITCHEN_STAFF' },
    { email: 'prep.kitchen@rjpos.local', displayName: 'Agus Santoso (Staff Produksi BoM)', roleCode: 'KITCHEN_PRODUCTION' },
    { email: 'kasir.bistro@rjpos.local', displayName: 'Maya Sandrina (Kasir Bistro)', roleCode: 'CASHIER' },
  ];

  const createdStaffUsers: any[] = [];
  for (const staff of restaurantStaff) {
    const userRecord = await prisma.user.upsert({
      where: { email: staff.email },
      update: {
        displayName: staff.displayName,
        passwordHash: defaultPasswordHash,
        pinHash: defaultPinHash,
        status: 'ACTIVE',
        organizationId,
        defaultOutletId: bistroOutlet.id,
      },
      create: {
        organizationId,
        email: staff.email,
        displayName: staff.displayName,
        passwordHash: defaultPasswordHash,
        pinHash: defaultPinHash,
        status: 'ACTIVE',
        defaultOutletId: bistroOutlet.id,
      },
    });
    createdStaffUsers.push(userRecord);

    const targetRoleId = roleMap.get(staff.roleCode);
    if (targetRoleId) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: userRecord.id, roleId: targetRoleId } },
        update: {},
        create: { userId: userRecord.id, roleId: targetRoleId },
      });
    }

    await prisma.userOutletAccess.upsert({
      where: { userId_outletId: { userId: userRecord.id, outletId: bistroOutlet.id } },
      update: {},
      create: { userId: userRecord.id, outletId: bistroOutlet.id },
    });
  }

  // Also grant admin & supervisor access to BISTRO_GI
  const adminAndSupervisors = await prisma.user.findMany({
    where: {
      organizationId,
      email: { in: ['admin@rjpos.local', 'supervisor@rjpos.local', 'kasir@rjpos.local'] },
    },
  });
  for (const u of adminAndSupervisors) {
    await prisma.userOutletAccess.upsert({
      where: { userId_outletId: { userId: u.id, outletId: bistroOutlet.id } },
      update: {},
      create: { userId: u.id, outletId: bistroOutlet.id },
    });
  }

  // ==========================================
  // 4. F&B UOMs & CATEGORIES
  // ==========================================
  const fnbUoms = [
    { code: 'PORTION', name: 'Porsi Makanan', symbol: 'por' },
    { code: 'CUP', name: 'Gelas / Cup', symbol: 'cup' },
    { code: 'GRAM', name: 'Gram', symbol: 'g' },
    { code: 'ML', name: 'Mililiter', symbol: 'ml' },
    { code: 'KG', name: 'Kilogram', symbol: 'kg' },
    { code: 'LITER', name: 'Liter', symbol: 'L' },
    { code: 'PACK', name: 'Pack', symbol: 'pck' },
    { code: 'DUS', name: 'Kardus / Karton', symbol: 'dus' },
    { code: 'KARUNG', name: 'Karung', symbol: 'krg' },
    { code: 'BTL', name: 'Botol', symbol: 'btl' },
  ];
  const uomMap = new Map<string, string>();
  for (const u of fnbUoms) {
    const rec = await prisma.uom.upsert({
      where: { organizationId_code: { organizationId, code: u.code } },
      update: { name: u.name, symbol: u.symbol },
      create: { organizationId, ...u },
    });
    uomMap.set(u.code, rec.id);
  }

  // Fetch or upsert standard PCS
  const pcsUom = await prisma.uom.findFirst({
    where: { organizationId, code: 'PCS' },
  });
  if (pcsUom) uomMap.set('PCS', pcsUom.id);

  const fnbCategories = [
    { code: 'FNB_FOOD', name: 'Makanan & Main Course' },
    { code: 'FNB_BEV', name: 'Minuman Kopi & Teh' },
    { code: 'FNB_SNACK', name: 'Snack & Appetizer' },
    { code: 'FNB_RAW', name: 'Bahan Baku Dapur & Bar' },
    { code: 'FNB_ADDON', name: 'Add-on & Extra Topping' },
  ];
  const catMap = new Map<string, string>();
  for (const c of fnbCategories) {
    const rec = await prisma.category.upsert({
      where: { organizationId_code: { organizationId, code: c.code } },
      update: { name: c.name },
      create: { organizationId, code: c.code, name: c.name },
    });
    catMap.set(c.code, rec.id);
  }

  // ==========================================
  // 5. KITCHEN STATIONS (KDS & CHECKER)
  // ==========================================
  const barStation = await prisma.kitchenStation.upsert({
    where: {
      outletId_code: {
        outletId: bistroOutlet.id,
        code: 'BAR_STATION',
      },
    },
    update: {
      name: 'Barista & Minuman (KDS Bar)',
      stationType: 'KITCHEN',
      deductTrigger: 'ON_START_COOKING',
      warehouseId: bistroWarehouse.id,
      includedCategoryIds: [catMap.get('FNB_BEV')!, catMap.get('FNB_SNACK')!].filter(Boolean),
      printerInterface: 'NETWORK_WIFI',
      printerIp: '192.168.1.201',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 2,
      isActive: true,
    },
    create: {
      organizationId,
      outletId: bistroOutlet.id,
      code: 'BAR_STATION',
      name: 'Barista & Minuman (KDS Bar)',
      stationType: 'KITCHEN',
      deductTrigger: 'ON_START_COOKING',
      warehouseId: bistroWarehouse.id,
      includedCategoryIds: [catMap.get('FNB_BEV')!, catMap.get('FNB_SNACK')!].filter(Boolean),
      printerInterface: 'NETWORK_WIFI',
      printerIp: '192.168.1.201',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 2,
      isActive: true,
    },
  });

  const hotKitchen = await prisma.kitchenStation.upsert({
    where: {
      outletId_code: {
        outletId: bistroOutlet.id,
        code: 'HOT_KITCHEN',
      },
    },
    update: {
      name: 'Dapur Panas (KDS Hot Kitchen)',
      stationType: 'KITCHEN',
      deductTrigger: 'ON_START_COOKING',
      warehouseId: bistroWarehouse.id,
      includedCategoryIds: [catMap.get('FNB_FOOD')!].filter(Boolean),
      printerInterface: 'NETWORK_WIFI',
      printerIp: '192.168.1.202',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 2,
      isActive: true,
    },
    create: {
      organizationId,
      outletId: bistroOutlet.id,
      code: 'HOT_KITCHEN',
      name: 'Dapur Panas (KDS Hot Kitchen)',
      stationType: 'KITCHEN',
      deductTrigger: 'ON_START_COOKING',
      warehouseId: bistroWarehouse.id,
      includedCategoryIds: [catMap.get('FNB_FOOD')!].filter(Boolean),
      printerInterface: 'NETWORK_WIFI',
      printerIp: '192.168.1.202',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 2,
      isActive: true,
    },
  });

  const checkerStation = await prisma.kitchenStation.upsert({
    where: {
      outletId_code: {
        outletId: bistroOutlet.id,
        code: 'CHECKER_PRINT',
      },
    },
    update: {
      name: 'Station Checker & Kasir Ekspedisi',
      stationType: 'PRINT',
      isChecker: true,
      deductTrigger: 'ON_START_COOKING',
      warehouseId: bistroWarehouse.id,
      printerInterface: 'NETWORK_WIFI',
      printerIp: '192.168.1.200',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 3,
      isActive: true,
    },
    create: {
      organizationId,
      outletId: bistroOutlet.id,
      code: 'CHECKER_PRINT',
      name: 'Station Checker & Kasir Ekspedisi',
      stationType: 'PRINT',
      isChecker: true,
      deductTrigger: 'ON_START_COOKING',
      warehouseId: bistroWarehouse.id,
      printerInterface: 'NETWORK_WIFI',
      printerIp: '192.168.1.200',
      printerPort: 9100,
      printerPaperWidth: 80,
      printerAutoCut: true,
      printerBeep: true,
      printerFeedLines: 3,
      isActive: true,
    },
  });

  // ==========================================
  // 6. SECTIONS & TABLES
  // ==========================================
  const indoorSection = await prisma.restaurantSection.upsert({
    where: { id: 'sec-bistro-indoor' },
    update: {
      name: 'Indoor Dining & Coffee Bar',
      sortOrder: 1,
      isActive: true,
      outletId: bistroOutlet.id,
      organizationId,
    },
    create: {
      id: 'sec-bistro-indoor',
      organizationId,
      outletId: bistroOutlet.id,
      name: 'Indoor Dining & Coffee Bar',
      sortOrder: 1,
      isActive: true,
    },
  });

  const outdoorSection = await prisma.restaurantSection.upsert({
    where: { id: 'sec-bistro-outdoor' },
    update: {
      name: 'Teras Skybridge Outdoor',
      sortOrder: 2,
      isActive: true,
      outletId: bistroOutlet.id,
      organizationId,
    },
    create: {
      id: 'sec-bistro-outdoor',
      organizationId,
      outletId: bistroOutlet.id,
      name: 'Teras Skybridge Outdoor',
      sortOrder: 2,
      isActive: true,
    },
  });

  const tableDefinitions = [
    // Indoor Tables
    { code: 'M-01', name: 'Meja 01 (Indoor Window)', sectionId: indoorSection.id, capacity: 4, shape: 'SQUARE' as const, posX: 50, posY: 50, width: 80, height: 80, status: 'AVAILABLE' as const },
    { code: 'M-02', name: 'Meja 02 (Indoor)', sectionId: indoorSection.id, capacity: 4, shape: 'SQUARE' as const, posX: 180, posY: 50, width: 80, height: 80, status: 'AVAILABLE' as const },
    { code: 'M-03', name: 'Meja 03 (Indoor)', sectionId: indoorSection.id, capacity: 4, shape: 'SQUARE' as const, posX: 310, posY: 50, width: 80, height: 80, status: 'AVAILABLE' as const },
    { code: 'VIP-01', name: 'Sofa VIP Lounge 01', sectionId: indoorSection.id, capacity: 6, shape: 'ROUND' as const, posX: 460, posY: 40, width: 110, height: 110, status: 'RESERVED' as const },

    // Outdoor Tables
    { code: 'OUT-01', name: 'Teras Out 01', sectionId: outdoorSection.id, capacity: 4, shape: 'RECTANGLE' as const, posX: 50, posY: 220, width: 110, height: 75, status: 'AVAILABLE' as const },
    { code: 'OUT-02', name: 'Teras Out 02', sectionId: outdoorSection.id, capacity: 4, shape: 'RECTANGLE' as const, posX: 200, posY: 220, width: 110, height: 75, status: 'AVAILABLE' as const },
    { code: 'OUT-03', name: 'Teras Out 03 (Family)', sectionId: outdoorSection.id, capacity: 6, shape: 'RECTANGLE' as const, posX: 350, posY: 220, width: 130, height: 80, status: 'AVAILABLE' as const },
    { code: 'OUT-04', name: 'Teras Out 04', sectionId: outdoorSection.id, capacity: 4, shape: 'SQUARE' as const, posX: 520, posY: 220, width: 80, height: 80, status: 'CLEANING' as const },
  ];

  const tableMap = new Map<string, any>();
  for (const tDef of tableDefinitions) {
    const t = await prisma.restaurantTable.upsert({
      where: {
        outletId_code: {
          outletId: bistroOutlet.id,
          code: tDef.code,
        },
      },
      update: {
        name: tDef.name,
        sectionId: tDef.sectionId,
        capacity: tDef.capacity,
        shape: tDef.shape,
        posX: tDef.posX,
        posY: tDef.posY,
        width: tDef.width,
        height: tDef.height,
        status: tDef.status,
        isActive: true,
      },
      create: {
        organizationId,
        outletId: bistroOutlet.id,
        sectionId: tDef.sectionId,
        code: tDef.code,
        name: tDef.name,
        capacity: tDef.capacity,
        shape: tDef.shape,
        posX: tDef.posX,
        posY: tDef.posY,
        width: tDef.width,
        height: tDef.height,
        status: tDef.status,
        isActive: true,
      },
    });
    tableMap.set(tDef.code, t);
  }

  // ==========================================
  // 7. F&B CATALOG, RAW MATERIALS & BOMs
  // ==========================================
  const rawIngredients = [
    { code: 'RAW_ESPRESSO_BEANS', sku: 'RAW-COF-001', name: 'Biji Kopi Arabica House Blend', uomCode: 'GRAM', cost: 200, initialStock: 10000 },
    { code: 'RAW_MILK_UHT', sku: 'RAW-MLK-001', name: 'Fresh Milk UHT Full Cream Pasteurized', uomCode: 'ML', cost: 25, initialStock: 40000 },
    { code: 'RAW_VANILLA_SYRUP', sku: 'RAW-SYR-001', name: 'Artisan Vanilla Bean Syrup', uomCode: 'ML', cost: 100, initialStock: 8000 },
    { code: 'RAW_CHICKEN_FILLET', sku: 'RAW-CKN-001', name: 'Dada Ayam Fillet Segar', uomCode: 'GRAM', cost: 65, initialStock: 15000 },
    { code: 'RAW_RICE_PREMIUM', sku: 'RAW-RCE-001', name: 'Beras Pandan Wangi Premium', uomCode: 'GRAM', cost: 18, initialStock: 25000 },
    { code: 'RAW_TERIYAKI_SAUCE', sku: 'RAW-SAU-001', name: 'Saus Teriyaki Spesial House-Blend', uomCode: 'ML', cost: 40, initialStock: 10000 },
    { code: 'RAW_EGG', sku: 'RAW-EGG-001', name: 'Telur Ayam Omega Segar', uomCode: 'PCS', cost: 2500, initialStock: 200 },
    { code: 'RAW_FRIES_FROZEN', sku: 'RAW-POT-001', name: 'Shoestring Potato Fries Frozen', uomCode: 'GRAM', cost: 50, initialStock: 20000 },
    { code: 'RAW_TRUFFLE_OIL', sku: 'RAW-OIL-001', name: 'White Truffle Infused Olive Oil', uomCode: 'ML', cost: 350, initialStock: 2000 },
  ];

  const productMap = new Map<string, any>();
  for (const raw of rawIngredients) {
    const pUomId = uomMap.get(raw.uomCode) || pcsUom!.id;
    const prod = await prisma.product.upsert({
      where: { organizationId_code: { organizationId, code: raw.code } },
      update: {
        name: raw.name,
        sku: raw.sku,
        type: 'STORABLE',
        categoryId: catMap.get('FNB_RAW')!,
        baseUomId: pUomId,
        basePurchasePrice: raw.cost,
        baseSellingPrice: 0,
      },
      create: {
        organizationId,
        code: raw.code,
        sku: raw.sku,
        name: raw.name,
        type: 'STORABLE',
        categoryId: catMap.get('FNB_RAW')!,
        baseUomId: pUomId,
        basePurchasePrice: raw.cost,
        baseSellingPrice: 0,
      },
    });
    productMap.set(raw.code, prod);

    await prisma.productWarehouse.upsert({
      where: { id: `pw-${prod.id}-${bistroWarehouse.id}` },
      update: { valuationCost: raw.cost, purchasePrice: raw.cost },
      create: {
        id: `pw-${prod.id}-${bistroWarehouse.id}`,
        productId: prod.id,
        warehouseId: bistroWarehouse.id,
        valuationCost: raw.cost,
        purchasePrice: raw.cost,
      },
    });

    // Seed multi-satuan conversion for raw materials
    if (raw.code === 'RAW_ESPRESSO_BEANS') {
      const uomKg = uomMap.get('KG');
      const uomPack = uomMap.get('PACK');
      if (uomKg) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomKg, toUomId: pUomId } },
          update: { conversionRatio: 1000 },
          create: { productId: prod.id, fromUomId: uomKg, toUomId: pUomId, conversionRatio: 1000 },
        });
      }
      if (uomPack) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomPack, toUomId: pUomId } },
          update: { conversionRatio: 250 },
          create: { productId: prod.id, fromUomId: uomPack, toUomId: pUomId, conversionRatio: 250 },
        });
      }
    } else if (raw.code === 'RAW_MILK_UHT') {
      const uomLiter = uomMap.get('LITER');
      const uomDus = uomMap.get('DUS');
      if (uomLiter) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomLiter, toUomId: pUomId } },
          update: { conversionRatio: 1000 },
          create: { productId: prod.id, fromUomId: uomLiter, toUomId: pUomId, conversionRatio: 1000 },
        });
      }
      if (uomDus) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomDus, toUomId: pUomId } },
          update: { conversionRatio: 12000 },
          create: { productId: prod.id, fromUomId: uomDus, toUomId: pUomId, conversionRatio: 12000 },
        });
      }
    } else if (raw.code === 'RAW_VANILLA_SYRUP') {
      const uomBtl = uomMap.get('BTL');
      if (uomBtl) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomBtl, toUomId: pUomId } },
          update: { conversionRatio: 750 },
          create: { productId: prod.id, fromUomId: uomBtl, toUomId: pUomId, conversionRatio: 750 },
        });
      }
    } else if (raw.code === 'RAW_CHICKEN_FILLET' || raw.code === 'RAW_FRIES_FROZEN') {
      const uomKg = uomMap.get('KG');
      const uomPack = uomMap.get('PACK');
      if (uomKg) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomKg, toUomId: pUomId } },
          update: { conversionRatio: 1000 },
          create: { productId: prod.id, fromUomId: uomKg, toUomId: pUomId, conversionRatio: 1000 },
        });
      }
      if (uomPack) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomPack, toUomId: pUomId } },
          update: { conversionRatio: 500 },
          create: { productId: prod.id, fromUomId: uomPack, toUomId: pUomId, conversionRatio: 500 },
        });
      }
    } else if (raw.code === 'RAW_RICE_PREMIUM') {
      const uomKg = uomMap.get('KG');
      const uomKarung = uomMap.get('KARUNG');
      if (uomKg) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomKg, toUomId: pUomId } },
          update: { conversionRatio: 1000 },
          create: { productId: prod.id, fromUomId: uomKg, toUomId: pUomId, conversionRatio: 1000 },
        });
      }
      if (uomKarung) {
        await prisma.productUomConversion.upsert({
          where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomKarung, toUomId: pUomId } },
          update: { conversionRatio: 25000 },
          create: { productId: prod.id, fromUomId: uomKarung, toUomId: pUomId, conversionRatio: 25000 },
        });
      }
    }
  }

  // Finished Goods (KiT Menus)
  const kitMenus = [
    {
      code: 'FNB_LATTE_VANILLA',
      sku: 'FNB-BEV-001',
      name: 'Artisan Vanilla Latte',
      catCode: 'FNB_BEV',
      uomCode: 'CUP',
      sellingPrice: 38000,
      packagingFee: 2000,
      recipe: [
        { rawCode: 'RAW_ESPRESSO_BEANS', qty: 18, uomCode: 'GRAM' },
        { rawCode: 'RAW_MILK_UHT', qty: 180, uomCode: 'ML' },
        { rawCode: 'RAW_VANILLA_SYRUP', qty: 25, uomCode: 'ML' },
      ],
    },
    {
      code: 'FNB_RICE_TERIYAKI',
      sku: 'FNB-FD-001',
      name: 'Chicken Teriyaki Rice Bowl with Egg',
      catCode: 'FNB_FOOD',
      uomCode: 'PORTION',
      sellingPrice: 55000,
      packagingFee: 3000,
      recipe: [
        { rawCode: 'RAW_CHICKEN_FILLET', qty: 150, uomCode: 'GRAM' },
        { rawCode: 'RAW_RICE_PREMIUM', qty: 120, uomCode: 'GRAM' },
        { rawCode: 'RAW_TERIYAKI_SAUCE', qty: 40, uomCode: 'ML' },
        { rawCode: 'RAW_EGG', qty: 1, uomCode: 'PCS' },
      ],
    },
    {
      code: 'FNB_TRUFFLE_FRIES',
      sku: 'FNB-SNK-001',
      name: 'Crispy Truffle Fries',
      catCode: 'FNB_SNACK',
      uomCode: 'PORTION',
      sellingPrice: 35000,
      packagingFee: 2000,
      recipe: [
        { rawCode: 'RAW_FRIES_FROZEN', qty: 200, uomCode: 'GRAM' },
        { rawCode: 'RAW_TRUFFLE_OIL', qty: 10, uomCode: 'ML' },
      ],
    },
  ];

  for (const menu of kitMenus) {
    const mUomId = uomMap.get(menu.uomCode) || pcsUom!.id;
    const prod = await prisma.product.upsert({
      where: { organizationId_code: { organizationId, code: menu.code } },
      update: {
        name: menu.name,
        sku: menu.sku,
        type: 'STORABLE',
        categoryId: catMap.get(menu.catCode)!,
        baseUomId: mUomId,
        baseSellingPrice: menu.sellingPrice,
        takeawayPackagingFee: menu.packagingFee,
      },
      create: {
        organizationId,
        code: menu.code,
        sku: menu.sku,
        name: menu.name,
        type: 'STORABLE',
        categoryId: catMap.get(menu.catCode)!,
        baseUomId: mUomId,
        baseSellingPrice: menu.sellingPrice,
        takeawayPackagingFee: menu.packagingFee,
      },
    });
    productMap.set(menu.code, prod);

    // Outlet Price
    await prisma.productOutletPrice.upsert({
      where: { id: `pop-${prod.id}-${bistroOutlet.id}` },
      update: { sellingPrice: menu.sellingPrice, isActive: true },
      create: {
        id: `pop-${prod.id}-${bistroOutlet.id}`,
        productId: prod.id,
        outletId: bistroOutlet.id,
        sellingPrice: menu.sellingPrice,
        isActive: true,
      },
    });

    // Product Warehouse
    await prisma.productWarehouse.upsert({
      where: { id: `pw-${prod.id}-${bistroWarehouse.id}` },
      update: { sellingPrice: menu.sellingPrice },
      create: {
        id: `pw-${prod.id}-${bistroWarehouse.id}`,
        productId: prod.id,
        warehouseId: bistroWarehouse.id,
        sellingPrice: menu.sellingPrice,
      },
    });

    // Multi-satuan conversion for Menu Items (e.g. DUS = 24 CUP or 10 PORTION)
    const uomDus = uomMap.get('DUS');
    if (uomDus && mUomId !== uomDus) {
      const ratio = menu.uomCode === 'CUP' ? 24 : 10;
      await prisma.productUomConversion.upsert({
        where: { productId_fromUomId_toUomId: { productId: prod.id, fromUomId: uomDus, toUomId: mUomId } },
        update: { conversionRatio: ratio },
        create: { productId: prod.id, fromUomId: uomDus, toUomId: mUomId, conversionRatio: ratio },
      });
    }

    // BoM Recipe (KiT)
    const bomCode = `BOM-${menu.code}`;
    const bom = await prisma.billOfMaterial.upsert({
      where: { organizationId_code: { organizationId, code: bomCode } },
      update: {
        name: `Resep KiT: ${menu.name}`,
        bomType: 'KIT',
        productId: prod.id,
        yieldQuantity: 1,
        isActive: true,
      },
      create: {
        organizationId,
        code: bomCode,
        name: `Resep KiT: ${menu.name}`,
        bomType: 'KIT',
        productId: prod.id,
        yieldQuantity: 1,
        isActive: true,
      },
    });

    // Recreate recipe lines
    await prisma.billOfMaterialItem.deleteMany({ where: { bomId: bom.id } });
    for (const rItem of menu.recipe) {
      const compProd = productMap.get(rItem.rawCode);
      const rUomId = uomMap.get(rItem.uomCode) || pcsUom!.id;
      if (compProd) {
        await prisma.billOfMaterialItem.create({
          data: {
            bomId: bom.id,
            productId: compProd.id,
            quantity: rItem.qty,
            uomId: rUomId,
            notes: `Komposisi standar per porsi`,
          },
        });
      }
    }
  }

  // Add-ons
  const addons = [
    { code: 'ADDON_ESPRESSO_SHOT', sku: 'ADD-COF-001', name: 'Extra Espresso Shot', price: 8000, uomCode: 'CUP' },
    { code: 'ADDON_ONSEN_EGG', sku: 'ADD-EGG-001', name: 'Extra Onsen Tamago Egg', price: 7000, uomCode: 'PCS' },
  ];
  for (const add of addons) {
    const aUomId = uomMap.get(add.uomCode) || pcsUom!.id;
    const prod = await prisma.product.upsert({
      where: { organizationId_code: { organizationId, code: add.code } },
      update: {
        name: add.name,
        sku: add.sku,
        isAddon: true,
        type: 'STORABLE',
        categoryId: catMap.get('FNB_ADDON')!,
        baseUomId: aUomId,
        baseSellingPrice: add.price,
      },
      create: {
        organizationId,
        code: add.code,
        sku: add.sku,
        name: add.name,
        isAddon: true,
        type: 'STORABLE',
        categoryId: catMap.get('FNB_ADDON')!,
        baseUomId: aUomId,
        baseSellingPrice: add.price,
      },
    });
    productMap.set(add.code, prod);

    await prisma.productOutletPrice.upsert({
      where: { id: `pop-${prod.id}-${bistroOutlet.id}` },
      update: { sellingPrice: add.price, isActive: true },
      create: {
        id: `pop-${prod.id}-${bistroOutlet.id}`,
        productId: prod.id,
        outletId: bistroOutlet.id,
        sellingPrice: add.price,
        isActive: true,
      },
    });
  }

  // 7b. MANUFACTURE BoMs (Batch Cooking / Central Kitchen WIP)
  console.log('🏭 Upserting standard MANUFACTURE BoMs...');
  const mfgBoms = [
    {
      code: 'BOM-MFG-TERIYAKI-BATCH',
      name: 'Produksi Batch: Saus Teriyaki House-Blend (5 Liter)',
      outputCode: 'RAW_TERIYAKI_SAUCE',
      yieldQty: 5000,
      notes: 'Resep masak batch saus teriyaki di Dapur Pusat (Central Kitchen) untuk stok operasional outlet',
      items: [
        { rawCode: 'RAW_TERIYAKI_SAUCE', qty: 1000, uomCode: 'ML', notes: 'Saus konsentrat dasar' },
      ],
    },
    {
      code: 'BOM-MFG-COLDBREW-BATCH',
      name: 'Produksi Batch: Konsentrat Cold Brew Kopi (5 Liter)',
      outputCode: 'RAW_COFFEE_BEANS',
      yieldQty: 5000,
      notes: 'Steeping konsentrat cold brew 18 jam di chiller dapur untuk base minuman es kopi',
      items: [
        { rawCode: 'RAW_COFFEE_BEANS', qty: 500, uomCode: 'GRAM', notes: 'Biji kopi giling coarse' },
      ],
    },
  ];

  for (const mfg of mfgBoms) {
    const outProd = productMap.get(mfg.outputCode);
    if (!outProd) continue;

    const mfgBom = await prisma.billOfMaterial.upsert({
      where: { organizationId_code: { organizationId, code: mfg.code } },
      update: {
        name: mfg.name,
        bomType: 'MANUFACTURE',
        yieldQuantity: mfg.yieldQty,
        isActive: true,
        notes: mfg.notes,
      },
      create: {
        organizationId,
        code: mfg.code,
        name: mfg.name,
        bomType: 'MANUFACTURE',
        yieldQuantity: mfg.yieldQty,
        isActive: true,
        notes: mfg.notes,
      },
    });

    await prisma.billOfMaterialItem.deleteMany({ where: { bomId: mfgBom.id } });
    for (const item of mfg.items) {
      const ingProd = productMap.get(item.rawCode);
      const ingUomId = uomMap.get(item.uomCode) || pcsUom!.id;
      if (ingProd) {
        await prisma.billOfMaterialItem.create({
          data: {
            bomId: mfgBom.id,
            productId: ingProd.id,
            quantity: item.qty,
            uomId: ingUomId,
            notes: item.notes,
          },
        });
      }
    }

    await prisma.billOfMaterialOutput.deleteMany({ where: { bomId: mfgBom.id } });
    await prisma.billOfMaterialOutput.create({
      data: {
        bomId: mfgBom.id,
        productId: outProd.id,
        targetQuantity: mfg.yieldQty,
        costAllocationPercent: 100,
        isByProduct: false,
        uomId: outProd.baseUomId,
      },
    });
  }

  // ==========================================
  // 8. INITIAL STOCK IN WH_BISTRO
  // ==========================================
  console.log('📦 Inward initial raw materials stock balances into WH_BISTRO...');
  for (const raw of rawIngredients) {
    const prod = productMap.get(raw.code);
    if (!prod) continue;

    const existingStockMove = await prisma.stockMovement.findFirst({
      where: {
        organizationId,
        warehouseId: bistroWarehouse.id,
        productId: prod.id,
        movementType: 'IN',
      },
    });

    if (!existingStockMove) {
      // Create Stock Movement IN
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: bistroWarehouse.id,
          productId: prod.id,
          movementType: 'IN',
          quantity: raw.initialStock,
          unitCost: raw.cost,
          totalCost: raw.initialStock * raw.cost,
          referenceType: 'INITIAL_STOCK',
          actorUserId: createdStaffUsers[0].id,
          notes: 'Saldo stok awal inventaris Bistro F&B',
        },
      });

      // Upsert Stock Balance
      const existingBal = await prisma.stockBalance.findFirst({
        where: {
          organizationId,
          warehouseId: bistroWarehouse.id,
          productId: prod.id,
          variantId: null,
          lotId: null,
        },
      });

      if (existingBal) {
        await prisma.stockBalance.update({
          where: { id: existingBal.id },
          data: {
            qtyOnHand: existingBal.qtyOnHand + raw.initialStock,
            qtyAvailable: existingBal.qtyAvailable + raw.initialStock,
            avgCost: raw.cost,
          },
        });
      } else {
        await prisma.stockBalance.create({
          data: {
            organizationId,
            warehouseId: bistroWarehouse.id,
            productId: prod.id,
            variantId: null,
            lotId: null,
            qtyOnHand: raw.initialStock,
            qtyAvailable: raw.initialStock,
            avgCost: raw.cost,
          },
        });
      }
    }
  }

  // ==========================================
  // 9. ACTIVE RESTAURANT OPERATIONS SIMULATION
  // ==========================================
  console.log('🎟️ Generating live restaurant operations (Shift, Table Reservations, Open Bill & KDS Tickets)...');

  // 9.1 Active Cashier Session
  const cashierUser = createdStaffUsers.find((u) => u.email === 'kasir.bistro@rjpos.local') || createdStaffUsers[0];
  const waiterUser = createdStaffUsers.find((u) => u.email === 'waiter@rjpos.local') || createdStaffUsers[0];
  const chefUser = createdStaffUsers.find((u) => u.email === 'chef@rjpos.local') || createdStaffUsers[0];

  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const activeSessionNumber = `SES-BISTRO-${todayStr}-S1`;

  let activeSession = await prisma.posSession.findFirst({
    where: { organizationId, outletId: bistroOutlet.id, status: 'OPEN' },
  });

  if (!activeSession) {
    activeSession = await prisma.posSession.create({
      data: {
        organizationId,
        outletId: bistroOutlet.id,
        warehouseId: bistroWarehouse.id,
        registerId: bistroRegister.id,
        cashierUserId: cashierUser.id,
        sessionNumber: activeSessionNumber,
        status: 'OPEN',
        openingCashFloat: 500000,
        openedAt: new Date(),
      },
    });
  }

  // 9.2 Realistic Table Reservations
  const today19PM = new Date();
  today19PM.setHours(19, 0, 0, 0);

  const tableVip = tableMap.get('VIP-01');
  const tableM01 = tableMap.get('M-01');

  // Customer for reservation
  const resCustomer = await prisma.customer.upsert({
    where: { organizationId_code: { organizationId, code: 'CUST-BISTRO-001' } },
    update: { name: 'Ibu Ratna Paramita', email: 'ratna.paramita@example.com' },
    create: {
      organizationId,
      code: 'CUST-BISTRO-001',
      name: 'Ibu Ratna Paramita',
      phone: '081298765432',
      email: 'ratna.paramita@example.com',
    },
  });

  // Reservation 1: CONFIRMED with Down Payment
  await prisma.restaurantReservation.upsert({
    where: { id: 'res-bistro-vip01' },
    update: {
      reservationNo: `RSV-${todayStr}-001`,
      customerName: 'Ibu Ratna Paramita',
      customerPhone: '081298765432',
      customerEmail: 'ratna.paramita@example.com',
      reservationTime: today19PM,
      guestCount: 6,
      status: 'CONFIRMED',
      depositAmount: 100000,
      depositPaid: true,
      notes: 'Acara Ulang Tahun Keluarga, minta disiapkan baby chair 1 pcs.',
      specialRequests: 'Disiapkan lilin angka 35 dan dessert plate khusus',
      tableId: tableVip?.id,
      customerId: resCustomer.id,
      createdById: cashierUser.id,
    },
    create: {
      id: 'res-bistro-vip01',
      organizationId,
      outletId: bistroOutlet.id,
      reservationNo: `RSV-${todayStr}-001`,
      customerName: 'Ibu Ratna Paramita',
      customerPhone: '081298765432',
      customerEmail: 'ratna.paramita@example.com',
      reservationTime: today19PM,
      guestCount: 6,
      status: 'CONFIRMED',
      depositAmount: 100000,
      depositPaid: true,
      notes: 'Acara Ulang Tahun Keluarga, minta disiapkan baby chair 1 pcs.',
      specialRequests: 'Disiapkan lilin angka 35 dan dessert plate khusus',
      tableId: tableVip?.id,
      customerId: resCustomer.id,
      createdById: cashierUser.id,
    },
  });

  // Reservation 2: SEATED on Table M-01
  const today12PM = new Date();
  today12PM.setHours(12, 30, 0, 0);

  await prisma.restaurantReservation.upsert({
    where: { id: 'res-bistro-m01' },
    update: {
      reservationNo: `RSV-${todayStr}-002`,
      customerName: 'Pak Budi Hartono',
      customerPhone: '081122334455',
      reservationTime: today12PM,
      guestCount: 2,
      status: 'SEATED',
      depositAmount: 0,
      depositPaid: false,
      notes: 'Business lunch',
      tableId: tableM01?.id,
      createdById: cashierUser.id,
    },
    create: {
      id: 'res-bistro-m01',
      organizationId,
      outletId: bistroOutlet.id,
      reservationNo: `RSV-${todayStr}-002`,
      customerName: 'Pak Budi Hartono',
      customerPhone: '081122334455',
      reservationTime: today12PM,
      guestCount: 2,
      status: 'SEATED',
      depositAmount: 0,
      depositPaid: false,
      notes: 'Business lunch',
      tableId: tableM01?.id,
      createdById: cashierUser.id,
    },
  });

  // Reservation 3: PENDING Non-Member on Outdoor Table
  const tonight20PM = new Date();
  tonight20PM.setHours(20, 0, 0, 0);
  const tableOut01 = tableMap.get('OUT-01');

  await prisma.restaurantReservation.upsert({
    where: { id: 'res-bistro-out01' },
    update: {
      reservationNo: `RSV-${todayStr}-003`,
      customerName: 'Bpk. Hendra Gunawan (Non-Member)',
      customerPhone: '085712345678',
      reservationTime: tonight20PM,
      guestCount: 4,
      status: 'PENDING',
      depositAmount: 50000,
      depositPaid: false,
      notes: 'Reservasi via telepon, meja outdoor area bebas rokok.',
      tableId: tableOut01?.id,
      customerId: null,
      createdById: cashierUser.id,
    },
    create: {
      id: 'res-bistro-out01',
      organizationId,
      outletId: bistroOutlet.id,
      reservationNo: `RSV-${todayStr}-003`,
      customerName: 'Bpk. Hendra Gunawan (Non-Member)',
      customerPhone: '085712345678',
      reservationTime: tonight20PM,
      guestCount: 4,
      status: 'PENDING',
      depositAmount: 50000,
      depositPaid: false,
      notes: 'Reservasi via telepon, meja outdoor area bebas rokok.',
      tableId: tableOut01?.id,
      customerId: null,
      createdById: cashierUser.id,
    },
  });

  // 9.3 Active Open Bill on Table M-01
  const foodProd = productMap.get('FNB_RICE_TERIYAKI')!;
  const bevProd = productMap.get('FNB_LATTE_VANILLA')!;
  const portionUomId = uomMap.get('PORTION') || pcsUom!.id;
  const cupUomId = uomMap.get('CUP') || pcsUom!.id;

  const orderNumber = `ORD-BISTRO-${todayStr}-001`;
  const existingOrder = await prisma.salesOrder.findFirst({
    where: { organizationId, orderNumber },
  });

  let openOrder = existingOrder;
  if (!openOrder) {
    const line1Subtotal = 55000 * 2; // 110.000
    const line2Subtotal = 38000 * 2; // 76.000
    const subtotal = line1Subtotal + line2Subtotal; // 186.000
    const serviceCharge = Math.round(subtotal * 0.05); // 9.300
    const tax = Math.round((subtotal + serviceCharge) * 0.10); // PB1 10% = 19.530
    const total = subtotal + serviceCharge + tax; // 214.830

    openOrder = await prisma.salesOrder.create({
      data: {
        organizationId,
        outletId: bistroOutlet.id,
        warehouseId: bistroWarehouse.id,
        registerId: bistroRegister.id,
        posSessionId: activeSession.id,
        cashierUserId: cashierUser.id,
        waiterUserId: waiterUser.id,
        tableId: tableM01.id,
        orderNumber,
        status: 'DRAFT',
        orderType: 'POS_DIRECT',
        diningType: 'DINE_IN',
        tableOrderStatus: 'ORDERED',
        customerName: 'Pak Budi Hartono',
        guestCount: 2,
        subtotal,
        serviceChargeAmount: serviceCharge,
        taxAmount: tax,
        totalAmount: total,
        paidAmount: 0,
        paymentStatus: 'UNPAID',
        notes: 'Dine-in pesanan meja M-01',
        lines: {
          create: [
            {
              productId: foodProd.id,
              uomId: portionUomId,
              quantity: 2,
              unitPrice: 55000,
              subtotal: 110000,
              notes: 'Tingkat pedas sedang, 1 telur setengah matang',
            },
            {
              productId: bevProd.id,
              uomId: cupUomId,
              quantity: 2,
              unitPrice: 38000,
              subtotal: 76000,
              notes: 'Less sweet & less ice',
            },
          ],
        },
      },
      include: { lines: true },
    });
  }

  // Update Table M-01 to OCCUPIED and linked to openOrder
  if (tableM01 && openOrder) {
    await prisma.restaurantTable.update({
      where: { id: tableM01.id },
      data: {
        status: 'OCCUPIED',
        currentOrderId: openOrder.id,
        occupiedSince: new Date(),
      },
    });

    // Create KDS Tickets for Open Bill
    const orderLines = await prisma.salesOrderLine.findMany({
      where: { salesOrderId: openOrder.id },
    });

    const foodLine = orderLines.find((l) => l.productId === foodProd.id);
    const bevLine = orderLines.find((l) => l.productId === bevProd.id);

    // Ticket for Hot Kitchen
    if (foodLine) {
      const existingTicket = await prisma.kitchenTicket.findFirst({
        where: { salesOrderId: openOrder.id, stationId: hotKitchen.id },
      });
      if (!existingTicket) {
        await prisma.kitchenTicket.create({
          data: {
            salesOrderId: openOrder.id,
            stationId: hotKitchen.id,
            ticketNumber: `KDS-HK-${todayStr}-001`,
            roundNumber: 1,
            items: {
              create: [
                {
                  salesOrderLineId: foodLine.id,
                  productId: foodProd.id,
                  quantity: foodLine.quantity,
                  status: 'COOKING',
                  notes: foodLine.notes,
                  cookingStartedAt: new Date(),
                },
              ],
            },
          },
        });
      }
    }

    // Ticket for Bar Station
    if (bevLine) {
      const existingBarTicket = await prisma.kitchenTicket.findFirst({
        where: { salesOrderId: openOrder.id, stationId: barStation.id },
      });
      if (!existingBarTicket) {
        await prisma.kitchenTicket.create({
          data: {
            salesOrderId: openOrder.id,
            stationId: barStation.id,
            ticketNumber: `KDS-BAR-${todayStr}-001`,
            roundNumber: 1,
            items: {
              create: [
                {
                  salesOrderLineId: bevLine.id,
                  productId: bevProd.id,
                  quantity: bevLine.quantity,
                  status: 'NEW',
                  notes: bevLine.notes,
                },
              ],
            },
          },
        });
      }
    }
  }

  // ==========================================
  // 10. REALISTIC FOOD WASTE LOG
  // ==========================================
  console.log('🗑️ Logging sample food waste audit record...');
  const milkProd = productMap.get('RAW_MILK_UHT')!;
  const existingWaste = await prisma.foodWasteLog.findFirst({
    where: {
      organizationId,
      outletId: bistroOutlet.id,
      productId: milkProd.id,
    },
  });

  if (!existingWaste) {
    await prisma.foodWasteLog.create({
      data: {
        organizationId,
        outletId: bistroOutlet.id,
        warehouseId: bistroWarehouse.id,
        productId: milkProd.id,
        quantity: 1000, // 1 Liter
        unitCost: 25,
        totalCost: 25000,
        reason: 'Kemasan tetra pak bocor saat unboxing karton dari supplier',
        loggedByUserId: chefUser.id,
      },
    });

    // Record stock movement for food waste
    await prisma.stockMovement.create({
      data: {
        organizationId,
        warehouseId: bistroWarehouse.id,
        productId: milkProd.id,
        movementType: 'FOOD_WASTE',
        quantity: -1000,
        unitCost: 25,
        totalCost: -25000,
        referenceType: 'FOOD_WASTE',
        actorUserId: chefUser.id,
        notes: 'Pencatatan Food Waste: Kemasan tetra pak bocor',
      },
    });
  }

  // 10. SEED PROMOTIONS FOR RESTAURANT & DELIVERY
  const deliveryChannels = await prisma.salesChannel.findMany({
    where: {
      organizationId,
      code: { in: ['GOMART', 'GRABMART', 'SHOPEEFOOD'] },
    },
  });
  const deliveryChannelIds = deliveryChannels.map((c) => c.id);

  await prisma.promotion.upsert({
    where: { organizationId_code: { organizationId, code: 'RESTO-DINEIN-10' } },
    update: {
      restaurantOrderType: 'DINE_IN',
      applicableForDelivery: false,
      isDeliveryOnly: false,
    },
    create: {
      organizationId,
      code: 'RESTO-DINEIN-10',
      name: 'Diskon 10% Khusus Makan di Tempat (Dine-In)',
      description: 'Promo eksklusif pelanggan makan di meja restoran Grand Indonesia Bistro.',
      type: 'PERCENTAGE',
      discountValue: 10,
      applyTarget: 'ORDER_HEADER',
      minSpendAmount: 50000,
      status: 'ACTIVE',
      restaurantOrderType: 'DINE_IN',
      applicableForDelivery: false,
      isDeliveryOnly: false,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
    },
  });

  await prisma.promotion.upsert({
    where: { organizationId_code: { organizationId, code: 'RESTO-TAKEAWAY-15' } },
    update: {
      restaurantOrderType: 'TAKE_AWAY',
      applicableForDelivery: false,
      isDeliveryOnly: false,
    },
    create: {
      organizationId,
      code: 'RESTO-TAKEAWAY-15',
      name: 'Diskon 15% Khusus Bungkus (Take-Away)',
      description: 'Hemat 15% untuk setiap pesanan bawa pulang makanan & minuman bistro.',
      type: 'PERCENTAGE',
      discountValue: 15,
      applyTarget: 'ORDER_HEADER',
      minSpendAmount: 75000,
      status: 'ACTIVE',
      restaurantOrderType: 'TAKE_AWAY',
      applicableForDelivery: false,
      isDeliveryOnly: false,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
    },
  });

  await prisma.promotion.upsert({
    where: { organizationId_code: { organizationId, code: 'RESTO-DELIVERY-OJOL' } },
    update: {
      applicableForDelivery: true,
      isDeliveryOnly: true,
      deliveryChannelIds,
    },
    create: {
      organizationId,
      code: 'RESTO-DELIVERY-OJOL',
      name: 'Potongan Rp 15.000 Khusus Online Delivery Ojol',
      description: 'Potongan spesial pesanan antar online via GoMart, GrabMart, & ShopeeFood.',
      type: 'FIXED_AMOUNT',
      discountValue: 15000,
      applyTarget: 'ORDER_HEADER',
      minSpendAmount: 100000,
      status: 'ACTIVE',
      applicableForDelivery: true,
      isDeliveryOnly: true,
      deliveryChannelIds,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
    },
  });

  // 11. RESTAURANT UNIQUE SERIAL VOUCHER
  const restoVoucher = await prisma.promotion.upsert({
    where: { organizationId_code: { organizationId, code: 'VCH-BISTRO-CHEF' } },
    update: {
      name: 'Voucher Traktiran Chef Bistro 20%',
      description: 'Voucher nomor seri unik khusus santap kuliner di Glow & Glam Cafe & Bistro (Dine-in & Takeaway).',
      isVoucher: true,
      voucherMode: 'UNIQUE_SERIALS',
      type: 'PERCENTAGE',
      discountValue: 20,
      maxDiscountAmount: 50000,
      minSpendAmount: 100000,
      restaurantOrderType: 'ALL',
      status: 'ACTIVE',
      usageLimitGlobal: 30,
      currentUsageCount: 1,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
    },
    create: {
      organizationId,
      code: 'VCH-BISTRO-CHEF',
      name: 'Voucher Traktiran Chef Bistro 20%',
      description: 'Voucher nomor seri unik khusus santap kuliner di Glow & Glam Cafe & Bistro (Dine-in & Takeaway).',
      isVoucher: true,
      voucherMode: 'UNIQUE_SERIALS',
      type: 'PERCENTAGE',
      discountValue: 20,
      maxDiscountAmount: 50000,
      minSpendAmount: 100000,
      restaurantOrderType: 'ALL',
      status: 'ACTIVE',
      usageLimitGlobal: 30,
      currentUsageCount: 1,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
    },
  });

  // Link promo to Bistro Outlet
  await prisma.promotionOutletScope.deleteMany({ where: { promotionId: restoVoucher.id } });
  await prisma.promotionOutletScope.create({
    data: {
      promotionId: restoVoucher.id,
      outletId: bistroOutlet.id,
    },
  });

  // Seed 10 unique serial codes for Bistro (9 AVAILABLE, 1 REDEEMED)
  await prisma.promotionVoucherCode.deleteMany({ where: { promotionId: restoVoucher.id } });
  for (let i = 1; i <= 10; i++) {
    const isRedeemed = i === 1;
    const serialCode = `CHEF-VIP-${String(i).padStart(3, '0')}`;
    await prisma.promotionVoucherCode.create({
      data: {
        organizationId,
        promotionId: restoVoucher.id,
        code: serialCode,
        status: isRedeemed ? 'REDEEMED' : 'AVAILABLE',
        redeemedAt: isRedeemed ? new Date(Date.now() - 86400000) : null,
        notes: isRedeemed ? 'Redeem dine-in meja VIP' : null,
      },
    });
  }

  console.log('✅ Restaurant & F&B Mode Seeding completed successfully!');
  console.log(`   - 🏬 Outlet: ${bistroOutlet.name} (${bistroOutlet.code}) [RESTAURANT]`);
  console.log(`   - 🍳 Stations: ${barStation.name}, ${hotKitchen.name}, ${checkerStation.name}`);
  console.log(`   - 🪑 Sections & Tables: ${tableDefinitions.length} tables seeded across 2 sections`);
  console.log(`   - 🍲 BoM Recipes: ${kitMenus.length} KiT menus + ${addons.length} Add-ons with live BOMs`);
  console.log(`   - 📅 Reservations: 2 active reservations (VIP-01 CONFIRMED, M-01 SEATED)`);
  console.log(`   - 🛎️ Open Bill & KDS: Order ${orderNumber} on Table M-01 with live kitchen tickets`);
  console.log(`   - 📉 Food Waste: 1 sample waste log recorded for audit & P&L testing`);
  console.log(`   - 🏷️ Promo Resto: RESTO-DINEIN-10, RESTO-TAKEAWAY-15, RESTO-DELIVERY-OJOL`);
}

