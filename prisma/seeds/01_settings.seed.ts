import * as argon2 from 'argon2';
import { PrismaClient } from '../../apps/api/src/generated/prisma-rbac/client';

export async function seedSettings(prisma: PrismaClient, organizationId: string) {
  console.log('⚙️  [1/3] Seeding Settings & Configurations...');

  // 1. SYSTEM PERMISSIONS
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
    ['attribute.view', 'attribute', 'view'],
    ['attribute.manage', 'attribute', 'manage'],
    ['variant.view', 'variant', 'view'],
    ['variant.manage', 'variant', 'manage'],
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
    ['inventory.bom.view', 'inventory', 'bom.view'],
    ['inventory.bom.manage', 'inventory', 'bom.manage'],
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
    ['pos.waiter.order', 'pos', 'waiter.order'],
    ['pos.table_order.manage', 'pos', 'table_order.manage'],
    ['restaurant.tables.view', 'restaurant', 'tables.view'],
    ['restaurant.tables.manage', 'restaurant', 'tables.manage'],
    ['restaurant.stations.manage', 'restaurant', 'stations.manage'],
    ['restaurant.table.view', 'restaurant', 'table.view'],
    ['restaurant.table.manage', 'restaurant', 'table.manage'],
    ['restaurant.station.manage', 'restaurant', 'station.manage'],
    ['restaurant.kds.view', 'restaurant', 'kds.view'],
    ['restaurant.kds.manage', 'restaurant', 'kds.manage'],
    ['restaurant.reservations.view', 'restaurant', 'reservations.view'],
    ['restaurant.reservations.manage', 'restaurant', 'reservations.manage'],
    ['restaurant.waste.view', 'restaurant', 'waste.view'],
    ['restaurant.waste.manage', 'restaurant', 'waste.manage'],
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
      where: { organizationId_code: { organizationId, code } },
      update: { resource, action },
      create: { organizationId, code, resource, action },
    });
    permissionMap.set(code, permission.id);
  }

  // 2. RBAC ROLES & PERMISSIONS MAPPING
  const defaultRolesConfig = [
    { code: 'ADMIN', name: 'Administrator (Super Owner)', permissions: permissionDefinitions.map(([code]) => code) },
    {
      code: 'ADMIN_HEAD',
      name: 'Admin Head (Kantor Pusat)',
      permissions: [
        'company.view', 'company.manage', 'outlet.manage', 'warehouse.manage', 'register.manage', 'numbering.manage',
        'product.view', 'product.manage', 'category.manage', 'brand.manage', 'uom.manage',
        'attribute.view', 'attribute.manage', 'variant.view', 'variant.manage',
        'customer.view', 'customer.manage', 'supplier.view', 'supplier.manage', 'customer.view_sensitive', 'supplier.view_sensitive', 'sensitive_data.export',
        'member-level.manage', 'payment-method.manage', 'payment-term.manage', 'tax.manage', 'sales-channel.manage',
        'inventory.view', 'inventory.manage', 'inventory.bom.view', 'inventory.bom.manage', 'purchase.view', 'purchase.manage',
        'promotion.view', 'promotion.manage', 'loyalty.view', 'loyalty.manage',
        'report.view', 'reports.view', 'reports.export', 'finance.view',
        'pos.view', 'pos.session.view', 'pos.reprint', 'user.view', 'audit.view',
        'restaurant.tables.view', 'restaurant.tables.manage', 'restaurant.stations.manage', 'restaurant.table.view', 'restaurant.table.manage', 'restaurant.station.manage', 'restaurant.kds.view', 'restaurant.kds.manage', 'restaurant.reservations.view', 'restaurant.reservations.manage', 'restaurant.waste.view', 'restaurant.waste.manage',
      ],
    },
    {
      code: 'ADMIN_OUTLET',
      name: 'Admin Outlet (Kepala Cabang)',
      permissions: [
        'company.view', 'outlet.manage', 'warehouse.manage', 'register.manage',
        'product.view', 'variant.view', 'attribute.view', 'customer.view', 'customer.manage', 'supplier.view',
        'inventory.view', 'inventory.manage', 'inventory.bom.view', 'purchase.view',
        'pos.view', 'pos.manage', 'pos.session.open', 'pos.session.view', 'pos.session.close', 'pos.cash.adjust', 'pos.cart.manage', 'pos.checkout', 'pos.void', 'pos.return', 'pos.reprint', 'pos.supervisor_override',
        'restaurant.tables.view', 'restaurant.tables.manage', 'restaurant.stations.manage', 'restaurant.table.view', 'restaurant.table.manage', 'restaurant.station.manage', 'restaurant.kds.view', 'restaurant.kds.manage', 'restaurant.reservations.view', 'restaurant.reservations.manage', 'restaurant.waste.view', 'restaurant.waste.manage',
        'promotion.view', 'loyalty.view', 'report.view', 'reports.view',
      ],
    },
    {
      code: 'SUPERVISOR',
      name: 'Supervisor Outlet (Floor Manager)',
      permissions: [
        'pos.view', 'pos.manage', 'pos.session.open', 'pos.session.view', 'pos.session.close', 'pos.cash.adjust', 'pos.cart.manage', 'pos.checkout', 'pos.void', 'pos.return', 'pos.reprint', 'pos.supervisor_override', 'pos.waiter.order', 'pos.table_order.manage',
        'restaurant.tables.view', 'restaurant.tables.manage', 'restaurant.table.view', 'restaurant.table.manage', 'restaurant.station.manage', 'restaurant.kds.view', 'restaurant.kds.manage', 'restaurant.reservations.view', 'restaurant.reservations.manage', 'restaurant.waste.view', 'restaurant.waste.manage',
        'product.view', 'variant.view', 'inventory.view', 'inventory.manage', 'inventory.bom.view', 'customer.view', 'customer.manage', 'report.view', 'reports.view', 'promotion.view', 'promotion.manage', 'loyalty.view', 'loyalty.manage',
      ],
    },
    {
      code: 'CASHIER',
      name: 'Kasir POS (Retail & Resto)',
      permissions: [
        'pos.view', 'pos.session.open', 'pos.session.view', 'pos.session.close', 'pos.cash.adjust', 'pos.cart.manage', 'pos.checkout', 'pos.return', 'pos.reprint',
        'restaurant.reservations.view', 'restaurant.reservations.manage',
        'product.view', 'customer.view', 'customer.manage', 'promotion.view', 'loyalty.view',
      ],
    },
    {
      code: 'WAITER',
      name: 'Pramusaji / Waiter Restoran',
      permissions: [
        'pos.view', 'pos.session.view', 'pos.cart.manage', 'pos.waiter.order', 'pos.table_order.manage',
        'restaurant.tables.view', 'restaurant.tables.manage', 'restaurant.table.view', 'restaurant.table.manage',
        'restaurant.kds.view', 'restaurant.reservations.view', 'restaurant.reservations.manage',
        'product.view', 'customer.view', 'promotion.view',
      ],
    },
    {
      code: 'KITCHEN_STAFF',
      name: 'Staff KDS Dapur & Bar (Line Cook)',
      permissions: [
        'restaurant.kds.view', 'restaurant.kds.manage', 'restaurant.table.view',
        'inventory.bom.view', 'restaurant.waste.view', 'restaurant.waste.manage',
        'product.view',
      ],
    },
    {
      code: 'KITCHEN_PRODUCTION',
      name: 'Staff Produksi Dapur / Manufaktur',
      permissions: [
        'inventory.view', 'inventory.manage', 'inventory.bom.view', 'inventory.bom.manage',
        'restaurant.waste.view', 'restaurant.waste.manage',
        'product.view',
      ],
    },
    {
      code: 'KITCHEN_SUPERVISOR',
      name: 'Supervisor Dapur / Head Chef',
      permissions: [
        'restaurant.kds.view', 'restaurant.kds.manage', 'restaurant.stations.manage', 'restaurant.station.manage',
        'restaurant.table.view', 'restaurant.tables.view',
        'inventory.view', 'inventory.manage', 'inventory.bom.view', 'inventory.bom.manage',
        'restaurant.waste.view', 'restaurant.waste.manage',
        'product.view', 'reports.view',
      ],
    },
    {
      code: 'WAREHOUSE',
      name: 'Staff Gudang & Logistik',
      permissions: [
        'inventory.view', 'inventory.manage', 'inventory.bom.view', 'inventory.bom.manage',
        'product.view', 'variant.view', 'purchase.view', 'purchase.manage', 'supplier.view',
        'report.view', 'reports.view', 'reports.export', 'restaurant.waste.view',
      ],
    },
    {
      code: 'PROCUREMENT',
      name: 'Purchasing & Pengadaan',
      permissions: [
        'purchase.view', 'purchase.manage', 'supplier.view', 'supplier.manage', 'supplier.view_sensitive',
        'product.view', 'product.manage', 'variant.view', 'inventory.view',
        'report.view', 'reports.view', 'reports.export', 'finance.view',
      ],
    },
    {
      code: 'FINANCE',
      name: 'Finance & Pembayaran',
      permissions: [
        'finance.view', 'finance.manage', 'report.view', 'reports.view', 'reports.export',
        'purchase.view', 'pos.view', 'pos.session.view', 'payment-method.manage', 'payment-term.manage', 'tax.manage',
        'customer.view', 'supplier.view', 'customer.view_sensitive', 'supplier.view_sensitive', 'audit.view',
        'restaurant.waste.view',
      ],
    },
    {
      code: 'ACCOUNTING',
      name: 'Accounting & Perpajakan',
      permissions: [
        'finance.view', 'finance.manage', 'report.view', 'reports.view', 'reports.export',
        'product.view', 'inventory.view', 'tax.manage', 'purchase.view', 'audit.view',
        'restaurant.waste.view',
      ],
    },
  ];

  const roleMap = new Map<string, string>();
  for (const roleCfg of defaultRolesConfig) {
    const role = await prisma.role.upsert({
      where: { organizationId_code: { organizationId, code: roleCfg.code } },
      update: { name: roleCfg.name },
      create: { organizationId, code: roleCfg.code, name: roleCfg.name },
    });
    roleMap.set(roleCfg.code, role.id);

    const currentPermIds = Array.from(roleCfg.permissions)
      .map((p) => permissionMap.get(p))
      .filter((id): id is string => Boolean(id));

    // Sync: Remove obsolete permissions for this role
    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permissionId: { notIn: currentPermIds },
      },
    });

    for (const permId of currentPermIds) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
        update: {},
        create: { roleId: role.id, permissionId: permId },
      });
    }
  }

  // 3. TAXES (PPN 11%, PPN 0%, PB1 10%)
  const defaultTaxes = [
    { code: 'PPN_11', name: 'PPN 11%', rate: 11, type: 'EXCLUSIVE' as const, isDefault: true, scope: 'BOTH' as const },
    { code: 'PPN_0', name: 'PPN 0% (Bebas Pajak)', rate: 0, type: 'EXCLUSIVE' as const, isDefault: false, scope: 'BOTH' as const },
    { code: 'PB1_10', name: 'PB1 10% (Pajak Daerah)', rate: 10, type: 'EXCLUSIVE' as const, isDefault: false, scope: 'SALES' as const },
  ];
  const taxMap = new Map<string, any>();
  for (const tax of defaultTaxes) {
    const t = await prisma.tax.upsert({
      where: { organizationId_code: { organizationId, code: tax.code } },
      update: { name: tax.name, rate: tax.rate, isDefault: tax.isDefault, scope: tax.scope },
      create: { organizationId, ...tax },
    });
    taxMap.set(tax.code, t);
  }

  // 4. PAYMENT METHODS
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

  for (const pm of defaultPaymentMethods) {
    await prisma.paymentMethod.upsert({
      where: { organizationId_code: { organizationId, code: pm.code } },
      update: { name: pm.name, sortOrder: pm.sortOrder, type: pm.type, isActive: true },
      create: { organizationId, ...pm, isActive: true },
    });
  }

  // 5. PAYMENT TERMS (TOP / TERMS OF PAYMENT)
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

  const paymentTermMap = new Map<string, string>();
  for (const term of defaultPaymentTerms) {
    const pt = await prisma.paymentTerm.upsert({
      where: { organizationId_code: { organizationId, code: term.code } },
      update: { name: term.name, dueDays: term.dueDays, discountPercent: term.discountPercent, discountDays: term.discountDays },
      create: { organizationId, ...term },
    });
    paymentTermMap.set(term.code, pt.id);
  }

  // 6. SALES CHANNELS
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

  for (const sc of defaultSalesChannels) {
    await prisma.salesChannel.upsert({
      where: { organizationId_code: { organizationId, code: sc.code } },
      update: { name: sc.name, markupPercent: sc.markupPercent, sortOrder: sc.sortOrder },
      create: { organizationId, ...sc, taxId: taxMap.get('PPN_11')?.id },
    });
  }

  // 7. MEMBER LEVELS (5 TIERS)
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
      where: { organizationId_code: { organizationId, code: lvl.code } },
      update: { name: lvl.name, minPoint: lvl.minPoint, discountPercent: lvl.discountPercent, isDefault: lvl.isDefault, tierOrder: lvl.tierOrder, pointMultiplier: lvl.pointMultiplier, rewardDescription: lvl.rewardDescription },
      create: { organizationId, ...lvl },
    });
    memberLevelMap.set(lvl.code, ml.id);
  }

  // 8. LOYALTY PROGRAM CONFIG
  await prisma.loyaltyProgramConfig.upsert({
    where: { organizationId },
    update: {
      isActive: true,
      earnRateAmount: 10000, // Rp 10.000 = 1 Poin
      earnPoints: 1,
      redeemRateValue: 100, // 1 Poin = Rp 100
      minRedeemPoints: 10,
      maxRedeemPercent: 100,
      evaluationPeriodType: 'YEARLY_CALENDAR',
      periodEndMonth: 12,
      periodEndDay: 31,
    },
    create: {
      organizationId,
      isActive: true,
      earnRateAmount: 10000,
      earnPoints: 1,
      redeemRateValue: 100,
      minRedeemPoints: 10,
      maxRedeemPercent: 100,
      evaluationPeriodType: 'YEARLY_CALENDAR',
      periodEndMonth: 12,
      periodEndDay: 31,
    },
  });

  // 9. SMTP CONFIG
  await prisma.smtpConfig.upsert({
    where: { organizationId },
    update: {
      host: 'smtp.mailtrap.io',
      port: 587,
      secure: false,
      fromName: 'Glow & Glam Cosmetics Notification',
      fromEmail: 'notification@glowglam.id',
      twoFactorMode: 'DISABLED',
      topOtpEnabled: false,
      otpExpiryMinutes: 5,
      trustedDeviceDays: 30,
    },
    create: {
      organizationId,
      host: 'smtp.mailtrap.io',
      port: 587,
      secure: false,
      fromName: 'Glow & Glam Cosmetics Notification',
      fromEmail: 'notification@glowglam.id',
      twoFactorMode: 'DISABLED',
      topOtpEnabled: false,
      otpExpiryMinutes: 5,
      trustedDeviceDays: 30,
    },
  });

  // 10. INITIAL SUPERADMIN ACCOUNT (ENVIRONMENT SPECIFIC PASSWORDS)
  const isProduction = process.env.NODE_ENV === 'production';
  const isStaging = process.env.NODE_ENV === 'staging';

  const defaultPassword = process.env.SEED_ADMIN_PASSWORD || (
    isProduction ? 'AdminProd2026!#Live' :
    isStaging ? 'StagingDemo2026!' :
    'DevPassword123!'
  );
  const defaultPasswordHash = await argon2.hash(defaultPassword);

  const defaultPin = process.env.SEED_SUPERVISOR_PIN || (
    isProduction ? '889900' :
    isStaging ? '654321' :
    '123456'
  );
  const defaultPinHash = await argon2.hash(defaultPin);

  const adminUsers = [
    { email: 'admin@rjpos.com', displayName: 'Super Administrator' },
    { email: 'admin@rjpos.local', displayName: 'Super Administrator' },
  ];

  const adminRole = await prisma.role.findFirst({
    where: { organizationId, code: 'ADMIN' },
  });

  for (const u of adminUsers) {
    const adminUser = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        organizationId,
        displayName: u.displayName,
        passwordHash: defaultPasswordHash,
        pinHash: defaultPinHash,
        status: 'ACTIVE',
      },
      create: {
        organizationId,
        email: u.email,
        displayName: u.displayName,
        passwordHash: defaultPasswordHash,
        pinHash: defaultPinHash,
        status: 'ACTIVE',
      },
    });

    if (adminRole) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId: adminUser.id, roleId: adminRole.id } },
        update: {},
        create: { userId: adminUser.id, roleId: adminRole.id },
      });
    }
  }

  console.log('✅ Settings, Roles & Initial Superadmin Account successfully seeded.');
  return {
    permissionMap,
    roleMap,
    taxMap,
    paymentTermMap,
    memberLevelMap,
  };
}
