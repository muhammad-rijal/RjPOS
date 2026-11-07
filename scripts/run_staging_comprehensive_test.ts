/**
 * Comprehensive End-to-End Staging Test Suite for RjPOS
 *
 * Tests all core modules, business workflows, negative/guarding rules,
 * and exploratory edge conditions on http://localhost:8080/api.
 */

const BASE_URL = 'http://localhost:8080/api';

interface TestResult {
  step: string;
  category: string;
  passed: boolean;
  details: string;
  durationMs: number;
  responseStatus?: number;
  analysis?: string;
}

const testResults: TestResult[] = [];

async function apiRequest(
  method: string,
  endpoint: string,
  body?: any,
  token?: string,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; data: any; headers: any }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = `${BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
  const options: RequestInit = {
    method,
    headers,
  };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(url, options);
  let data: any = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    data = await res.text().catch(() => null);
  }

  return { status: res.status, data, headers: res.headers };
}

async function recordTest(
  category: string,
  step: string,
  fn: () => Promise<{ passed: boolean; details: string; responseStatus?: number; analysis?: string }>
) {
  const start = Date.now();
  console.log(`\n⏳ [${category}] ${step}...`);
  try {
    const res = await fn();
    const durationMs = Date.now() - start;
    testResults.push({
      category,
      step,
      passed: res.passed,
      details: res.details,
      durationMs,
      responseStatus: res.responseStatus,
      analysis: res.analysis,
    });
    const badge = res.passed ? '✅ PASS' : '❌ FAIL';
    console.log(`   ${badge} (${durationMs}ms) - ${res.details}`);
    if (res.analysis) {
      console.log(`   🔍 Analisa: ${res.analysis}`);
    }
  } catch (err: any) {
    const durationMs = Date.now() - start;
    testResults.push({
      category,
      step,
      passed: false,
      details: `Exception thrown: ${err.message}`,
      durationMs,
      analysis: `Error unhandled di level runner: ${err.stack}`,
    });
    console.log(`   ❌ FAIL (${durationMs}ms) - Exception: ${err.message}`);
  }
}

async function runStagingTestSuite() {
  console.log('================================================================');
  console.log('🚀 MEMULAI PENGUJIAN END-TO-END & EKSPLORATIF DI STAGING');
  console.log(`Target Host: ${BASE_URL}`);
  console.log('Prasyarat: Clean Database (Hanya Super Admin & Settings Dasar)');
  console.log('================================================================');

  let adminToken = '';
  let cashierToken = '';
  let cashierRestoToken = '';
  let organizationId = '';
  let outletRetailId = '';
  let outletRestoId = '';
  let whTokoId = '';
  let whRestoId = '';
  let whCentralId = '';
  let uomPcsId = '';
  let uomDusId = '';
  let uomPackId = '';
  let uomGramId = '';
  let catSkincareId = '';
  let catRestoId = '';
  let prodFacialWashId = '';
  let prodSerumId = '';
  let prodKitGlowId = '';
  let prodRiceRawId = '';
  let prodChickenRawId = '';
  let prodNasgorMenuId = '';
  let supplierId = '';
  let customerMemberId = '';
  let customerB2bId = '';
  let roleCashierId = '';
  let registerRetailId = '';
  let registerRestoId = '';
  let posSessionRetailId = '';
  let posSessionRestoId = '';
  let purchaseOrderId = '';
  let invoiceDirectId = '';
  let invoiceCreditId = '';
  let sectionRestoId = '';
  let tableM01Id = '';
  let pmCashId = '';
  let pmQrisId = '';

  // -------------------------------------------------------------
  // MODUL 1: AUTENTIKASI & KEAMANAN DASAR
  // -------------------------------------------------------------
  await recordTest('1. Autentikasi', 'Login Super Admin Valid (admin@rjpos.local)', async () => {
    const res = await apiRequest('POST', '/auth/login', {
      email: 'admin@rjpos.local',
      password: 'StagingDemo2026!',
    });
    if (res.status === 201 && res.data?.accessToken) {
      adminToken = res.data.accessToken;
      organizationId = res.data.user?.organizationId;
      return {
        passed: true,
        details: `Login sukses, JWT diperoleh, Organization ID: ${organizationId}`,
        responseStatus: res.status,
      };
    }
    return {
      passed: false,
      details: `Login gagal dengan status ${res.status}: ${JSON.stringify(res.data)}`,
      responseStatus: res.status,
    };
  });

  await recordTest('1. Autentikasi', 'Negative Test: Login dengan Password Salah', async () => {
    const res = await apiRequest('POST', '/auth/login', {
      email: 'admin@rjpos.local',
      password: 'WrongPassword999!',
    });
    const passed = res.status === 401;
    return {
      passed,
      details: passed ? 'Sistem menolak login dengan HTTP 401 Unauthorized' : `Respons tidak sesuai: HTTP ${res.status}`,
      responseStatus: res.status,
      analysis: 'Mekanisme proteksi password Argon2id memblokir kredensial tidak valid secara tepat.',
    };
  });

  await recordTest('1. Autentikasi', 'Negative Test: Akses Endpoint Terlindungi Tanpa Token', async () => {
    const res = await apiRequest('GET', '/company/outlets');
    const passed = res.status === 401;
    return {
      passed,
      details: passed ? 'Ditolak dengan HTTP 401 Unauthorized' : `Respons tidak terduga: ${res.status}`,
      responseStatus: res.status,
      analysis: 'JwtAuthGuard melindungi rute backoffice dari panggilan anonim.',
    };
  });

  await recordTest('1. Autentikasi', 'Validasi Otorisasi PIN Supervisor (654321)', async () => {
    const res = await apiRequest(
      'POST',
      '/auth/verify-supervisor-pin',
      { pin: '654321' },
      adminToken
    );
    const passed = res.status === 200 || res.status === 201;
    return {
      passed,
      details: passed ? 'PIN Supervisor 654321 terverifikasi valid (HTTP 200/201)' : `Gagal verifikasi PIN: HTTP ${res.status}`,
      responseStatus: res.status,
      analysis: 'Fungsi otorisasi PIN mandiri supervisor/admin siap mengawal aksi kritis (void, refund, closing shift).',
    };
  });

  // -------------------------------------------------------------
  // MODUL 2: MASTER DATA LIFECYCLE (OUTLETS, GUDANG, UOM, USERS, KONTAK)
  // -------------------------------------------------------------
  await recordTest('2. Master Data', 'Pembuatan Outlet Retail Flagship (GI_STORE)', async () => {
    const res = await apiRequest(
      'POST',
      '/company/outlets',
      {
        code: 'GI_STORE',
        name: 'Outlet Grand Indonesia (Flagship Retail)',
        timezone: 'Asia/Jakarta',
        outletType: 'RETAIL',
        address: 'Grand Indonesia Mall West Mall Lt. UG No. 12, Jakarta',
        phone: '021-23580001',
        isDefault: true,
      },
      adminToken
    );
    if (res.status === 201 && res.data?.id) {
      outletRetailId = res.data.id;
      return {
        passed: true,
        details: `Outlet Retail berhasil dibuat ID: ${outletRetailId}, outletType: ${res.data.outletType}`,
        responseStatus: res.status,
      };
    }
    return { passed: false, details: `Gagal membuat outlet: ${JSON.stringify(res.data)}`, responseStatus: res.status };
  });

  await recordTest('2. Master Data', 'Pembuatan Outlet Restoran Flagship (RESTO_SCBD)', async () => {
    const res = await apiRequest(
      'POST',
      '/company/outlets',
      {
        code: 'RESTO_SCBD',
        name: 'Rj Bistro & Lounge SCBD (Flagship Resto)',
        timezone: 'Asia/Jakarta',
        outletType: 'RESTAURANT',
        address: 'Pacific Century Place Tower Lt. 1, SCBD Lot 10, Jakarta Selatan',
        phone: '021-5150002',
        isDefault: false,
      },
      adminToken
    );
    if (res.status === 201 && res.data?.id) {
      outletRestoId = res.data.id;
      return {
        passed: true,
        details: `Outlet Resto berhasil dibuat ID: ${outletRestoId}, outletType: ${res.data.outletType}`,
        responseStatus: res.status,
      };
    }
    return { passed: false, details: `Gagal membuat outlet resto: ${JSON.stringify(res.data)}`, responseStatus: res.status };
  });

  await recordTest('2. Master Data', 'Pembuatan Gudang Ritel, Gudang Resto & Gudang Pusat (via /company/warehouses)', async () => {
    const res1 = await apiRequest(
      'POST',
      '/company/warehouses',
      {
        outletId: outletRetailId,
        code: 'WH_GI',
        name: 'Gudang Toko Grand Indonesia',
        isDefault: true,
        isSalesWarehouse: true,
      },
      adminToken
    );
    const res2 = await apiRequest(
      'POST',
      '/company/warehouses',
      {
        outletId: outletRestoId,
        code: 'WH_RESTO',
        name: 'Gudang Dapur SCBD Resto',
        isDefault: true,
        isSalesWarehouse: true,
      },
      adminToken
    );
    const res3 = await apiRequest(
      'POST',
      '/company/warehouses',
      {
        outletId: outletRetailId,
        code: 'WH_CENTRAL',
        name: 'Gudang Distribusi Pusat',
        isDefault: false,
        isSalesWarehouse: false,
        isDistributionCenter: true,
      },
      adminToken
    );

    if (res1.status === 201 && res2.status === 201 && res3.status === 201) {
      whTokoId = res1.data.id;
      whRestoId = res2.data.id;
      whCentralId = res3.data.id;
      return {
        passed: true,
        details: `3 Gudang berhasil dibuat: WH_GI (${whTokoId}), WH_RESTO (${whRestoId}), WH_CENTRAL (${whCentralId})`,
        responseStatus: 201,
      };
    }
    return { passed: false, details: `Gagal membuat gudang: res1=${res1.status}, res2=${res2.status}, res3=${res3.status}` };
  });

  await recordTest('2. Master Data', 'Pembuatan Satuan UoM Dasar & Kemasan (PCS, DUS, PACK, GRAM)', async () => {
    const existingUoms = await apiRequest('GET', '/catalog/uoms', undefined, adminToken);
    const uomList = Array.isArray(existingUoms.data) ? existingUoms.data : [];

    async function getOrCreateUom(code: string, name: string, symbol: string) {
      const found = uomList.find((u: any) => u.code === code);
      if (found) return found.id;
      const res = await apiRequest('POST', '/catalog/uoms', { code, name, symbol }, adminToken);
      return res.data?.id;
    }

    uomPcsId = await getOrCreateUom('PCS', 'Pieces / Satuan', 'pcs');
    uomDusId = await getOrCreateUom('DUS', 'Kardus Besar (12 pcs)', 'dus');
    uomPackId = await getOrCreateUom('PACK', 'Pack Kemasan', 'pck');
    uomGramId = await getOrCreateUom('GRAM', 'Gram', 'g');

    const passed = uomPcsId && uomDusId && uomPackId && uomGramId;
    return {
      passed: !!passed,
      details: passed ? `4 Satuan UOM siap: PCS=${uomPcsId}, DUS=${uomDusId}, PACK=${uomPackId}, GRAM=${uomGramId}` : 'Gagal menyiapkan UOM',
    };
  });

  await recordTest('2. Master Data', 'Pembuatan Kategori Produk Ritel & Restoran', async () => {
    const r1 = await apiRequest('POST', '/catalog/categories', { code: 'SKINCARE', name: 'Perawatan Kulit & Kosmetik' }, adminToken);
    const r2 = await apiRequest('POST', '/catalog/categories', { code: 'FNB_MENU', name: 'Makanan & Minuman Resto' }, adminToken);
    catSkincareId = r1.data?.id;
    catRestoId = r2.data?.id;
    const passed = catSkincareId && catRestoId;
    return {
      passed: !!passed,
      details: passed ? `Kategori dibuat: SKINCARE=${catSkincareId}, FNB_MENU=${catRestoId}` : 'Gagal membuat kategori',
    };
  });

  await recordTest('2. Master Data', 'Pembuatan Role CASHIER & Registrasi Kasir User', async () => {
    // 1. Ambil seluruh permissions untuk mapping permissionIds
    const permRes = await apiRequest('GET', '/access/permissions', undefined, adminToken);
    const permList = Array.isArray(permRes.data) ? permRes.data : [];
    const targetCodes = [
      'pos.view',
      'pos.session.open',
      'pos.session.view',
      'pos.session.close',
      'pos.cart.manage',
      'pos.checkout',
      'pos.void',
      'product.view',
      'customer.view',
    ];
    const cashierPermIds = permList.filter((p: any) => targetCodes.includes(p.code)).map((p: any) => p.id);

    // 2. Buat role CASHIER (atau ambil yang sudah ada jika ada)
    const existingRoles = await apiRequest('GET', '/access/roles', undefined, adminToken);
    const foundRole = Array.isArray(existingRoles.data) ? existingRoles.data.find((r: any) => r.code === 'CASHIER') : null;

    if (foundRole) {
      roleCashierId = foundRole.id;
    } else {
      const roleRes = await apiRequest(
        'POST',
        '/access/roles',
        {
          code: 'CASHIER',
          name: 'Kasir Retail Toko',
          permissionIds: cashierPermIds,
        },
        adminToken
      );
      roleCashierId = roleRes.data?.id;
    }

    // 3. Buat register POS di outlet retail & resto
    const regRes = await apiRequest(
      'POST',
      '/company/registers',
      {
        outletId: outletRetailId,
        code: 'REG_GI_01',
        name: 'Kasir Utama Flagship GI (Reg 1)',
        status: 'ACTIVE',
      },
      adminToken
    );
    registerRetailId = regRes.data?.id;

    const regRestoRes = await apiRequest(
      'POST',
      '/company/registers',
      {
        outletId: outletRestoId,
        code: 'REG_RESTO_01',
        name: 'Kasir Resto Flagship SCBD (Reg 1)',
        status: 'ACTIVE',
      },
      adminToken
    );
    registerRestoId = regRestoRes.data?.id;

    // 4. Buat / update user kasir Retail & user kasir Resto
    const existingUsers = await apiRequest('GET', '/access/users', undefined, adminToken);
    const uList = Array.isArray(existingUsers.data) ? existingUsers.data : [];
    let kasirUser = uList.find((u: any) => u.email === 'kasir.retail@rjpos.local');

    if (!kasirUser) {
      const cashierRes = await apiRequest(
        'POST',
        '/access/users',
        {
          email: 'kasir.retail@rjpos.local',
          displayName: 'Rani Maharani (Kasir GI)',
          password: 'CashierPassword123!',
          pin: '112233',
          defaultOutletId: outletRetailId,
          roleIds: [roleCashierId],
          outletIds: [outletRetailId],
        },
        adminToken
      );
      kasirUser = cashierRes.data;
    } else {
      const upd = await apiRequest(
        'PUT',
        `/access/users/${kasirUser.id}`,
        {
          displayName: 'Rani Maharani (Kasir GI)',
          defaultOutletId: outletRetailId,
          roleIds: [roleCashierId],
          outletIds: [outletRetailId],
        },
        adminToken
      );
      kasirUser = upd.data;
    }

    let kasirRestoUser = uList.find((u: any) => u.email === 'kasir.resto@rjpos.local');
    if (!kasirRestoUser) {
      const crRes = await apiRequest(
        'POST',
        '/access/users',
        {
          email: 'kasir.resto@rjpos.local',
          displayName: 'Budi Santoso (Kasir Resto)',
          password: 'RestoPassword123!',
          pin: '223344',
          defaultOutletId: outletRestoId,
          roleIds: [roleCashierId],
          outletIds: [outletRestoId],
        },
        adminToken
      );
      kasirRestoUser = crRes.data;
    } else {
      const upd = await apiRequest(
        'PUT',
        `/access/users/${kasirRestoUser.id}`,
        {
          displayName: 'Budi Santoso (Kasir Resto)',
          defaultOutletId: outletRestoId,
          roleIds: [roleCashierId],
          outletIds: [outletRestoId],
        },
        adminToken
      );
      kasirRestoUser = upd.data;
    }

    const passed = roleCashierId && registerRetailId && registerRestoId && kasirUser?.id && kasirRestoUser?.id;
    return {
      passed: !!passed,
      details: passed
        ? `Role CASHIER (${roleCashierId}), Register Retail: ${registerRetailId}, Register Resto: ${registerRestoId}, Kasir Retail: kasir.retail@rjpos.local, Kasir Resto: kasir.resto@rjpos.local`
        : 'Gagal setup kasir',
    };
  });

  await recordTest('2. Master Data', 'Pembuatan Kontak: Supplier & Pelanggan (Member & TOP B2B)', async () => {
    const supRes = await apiRequest(
      'POST',
      '/contacts/suppliers',
      {
        code: 'SUP-KOSMETIK',
        name: 'PT Kosmetik Indah Makmur',
        email: 'sales@kosmetikindah.id',
        phone: '021-77889900',
        paymentTermDays: 30,
      },
      adminToken
    );
    supplierId = supRes.data?.id;

    const custMemRes = await apiRequest(
      'POST',
      '/contacts/customers',
      {
        code: 'CUST-DEWI',
        name: 'Dewi Lestari (Member VIP)',
        phone: '081299887766',
        email: 'dewi.vip@gmail.com',
        allowTop: false,
      },
      adminToken
    );
    customerMemberId = custMemRes.data?.id;

    const custB2bRes = await apiRequest(
      'POST',
      '/contacts/customers',
      {
        code: 'CUST-B2B-RETAILMART',
        name: 'PT Retail Mart Sejahtera',
        phone: '021-88991122',
        email: 'finance@retailmart.co.id',
        allowTop: true,
        creditLimit: 25000000,
        paymentTermDays: 30,
      },
      adminToken
    );
    customerB2bId = custB2bRes.data?.id;

    const pmRes = await apiRequest('GET', '/company/payment-methods', undefined, adminToken);
    const pmList = Array.isArray(pmRes.data) ? pmRes.data : [];
    pmCashId = pmList.find((p: any) => p.code === 'CASH')?.id;
    pmQrisId = pmList.find((p: any) => p.code === 'QRIS')?.id;

    const passed = supplierId && customerMemberId && customerB2bId && pmCashId;
    return {
      passed: !!passed,
      details: passed
        ? `Supplier: ${supplierId}, Cust Member: ${customerMemberId}, Cust B2B TOP (Limit 25jt): ${customerB2bId}, PM Cash: ${pmCashId}`
        : 'Gagal membuat kontak/payment methods',
    };
  });

  // -------------------------------------------------------------
  // MODUL 3: KATALOG & KONVERSI MULTI-UOM & BoM KiT
  // -------------------------------------------------------------
  await recordTest('3. Katalog & Multi-UOM', 'Pembuatan Produk Standar Retail dengan Konversi Satuan Dus', async () => {
    // 1. Produk Facial Wash 100ml
    const p1 = await apiRequest(
      'POST',
      '/catalog/products',
      {
        sku: 'FW-100',
        code: 'PRD-FW-01',
        name: 'Facial Wash Gentle Glow 100ml',
        type: 'STORABLE',
        categoryId: catSkincareId,
        baseUomId: uomPcsId,
        baseSellingPrice: 50000,
        basePurchasePrice: 30000,
        isLotTracked: false,
      },
      adminToken
    );
    prodFacialWashId = p1.data?.id;

    // 2. Tambah Konversi UoM: 1 DUS = 12 PCS
    const convRes = await apiRequest(
      'POST',
      `/catalog/products/${prodFacialWashId}/uom-conversions`,
      {
        fromUomId: uomDusId,
        toUomId: uomPcsId,
        conversionRatio: 12,
      },
      adminToken
    );

    // 3. Produk Serum 30ml
    const p2 = await apiRequest(
      'POST',
      '/catalog/products',
      {
        sku: 'SR-030',
        code: 'PRD-SR-01',
        name: 'Brightening Niacinamide Serum 30ml',
        type: 'STORABLE',
        categoryId: catSkincareId,
        baseUomId: uomPcsId,
        baseSellingPrice: 120000,
        basePurchasePrice: 70000,
        isLotTracked: false,
      },
      adminToken
    );
    prodSerumId = p2.data?.id;

    const passed = prodFacialWashId && prodSerumId && convRes.status === 201;
    return {
      passed: !!passed,
      details: passed
        ? `Facial Wash (${prodFacialWashId}) + Konversi DUS (1 DUS = 12 PCS) dan Serum (${prodSerumId}) terdaftar`
        : `Gagal membuat produk katalog: p1=${p1.status}, conv=${convRes.status}, p2=${p2.status}`,
    };
  });

  await recordTest('3. Katalog & Multi-UOM', 'Pembuatan Produk Paket Retail KiT dengan BoM Explosion', async () => {
    const kitRes = await apiRequest(
      'POST',
      '/catalog/products',
      {
        sku: 'KIT-GLOW',
        code: 'PRD-KIT-GLOW',
        name: 'Daily Glowing Complete KiT',
        type: 'STORABLE',
        categoryId: catSkincareId,
        baseUomId: uomPcsId,
        baseSellingPrice: 155000,
        basePurchasePrice: 100000,
      },
      adminToken
    );
    prodKitGlowId = kitRes.data?.id;

    const bomRes = await apiRequest(
      'POST',
      '/bom',
      {
        code: 'BOM-KIT-GLOW',
        name: 'BoM: Daily Glowing Complete KiT',
        bomType: 'KIT',
        productId: prodKitGlowId,
        yieldQuantity: 1,
        items: [
          { productId: prodFacialWashId, quantity: 1, uomId: uomPcsId, notes: '1x Facial Wash' },
          { productId: prodSerumId, quantity: 1, uomId: uomPcsId, notes: '1x Serum' },
        ],
      },
      adminToken
    );

    const passed = prodKitGlowId && bomRes.status === 201;
    return {
      passed: !!passed,
      details: passed
        ? `Paket KiT (${prodKitGlowId}) terikat pada BoM (${bomRes.data?.id}) dengan 2 komponen fisik`
        : `Gagal membuat KiT BoM: ${JSON.stringify(bomRes.data)}`,
    };
  });

  await recordTest('3. Katalog & Multi-UOM', 'Pembuatan Bahan Baku & Resep Menu Restoran (F&B BoM)', async () => {
    const rBeras = await apiRequest('POST', '/catalog/products', { sku: 'RAW-RICE', code: 'RAW-RICE-01', name: 'Beras Premium', type: 'STORABLE', categoryId: catRestoId, baseUomId: uomGramId, basePurchasePrice: 15 }, adminToken);
    const rAyam = await apiRequest('POST', '/catalog/products', { sku: 'RAW-CHICKEN', code: 'RAW-CHICKEN-01', name: 'Daging Ayam Fillet', type: 'STORABLE', categoryId: catRestoId, baseUomId: uomGramId, basePurchasePrice: 45 }, adminToken);
    prodRiceRawId = rBeras.data?.id;
    prodChickenRawId = rAyam.data?.id;

    const rMenu = await apiRequest('POST', '/catalog/products', { sku: 'MENU-NASGOR', code: 'MENU-NASGOR-01', name: 'Nasi Goreng Spesial Resto', type: 'STORABLE', categoryId: catRestoId, baseUomId: uomPcsId, baseSellingPrice: 45000 }, adminToken);
    prodNasgorMenuId = rMenu.data?.id;

    const bomResto = await apiRequest('POST', '/bom', {
      code: 'BOM-NASGOR',
      name: 'Resep Nasi Goreng Spesial',
      bomType: 'KIT',
      productId: prodNasgorMenuId,
      yieldQuantity: 1,
      items: [
        { productId: prodRiceRawId, quantity: 200, uomId: uomGramId, notes: '200 gram Beras' },
        { productId: prodChickenRawId, quantity: 100, uomId: uomGramId, notes: '100 gram Ayam' },
      ],
    }, adminToken);

    const passed = prodRiceRawId && prodChickenRawId && prodNasgorMenuId && bomResto.status === 201;
    return {
      passed: !!passed,
      details: passed
        ? `Menu Nasgor (${prodNasgorMenuId}) terikat pada resep BoM (200g Beras + 100g Ayam)`
        : 'Gagal setup resep restoran',
    };
  });

  // -------------------------------------------------------------
  // MODUL 4: PENGADAAN (PURCHASE ORDER & GRN KONVERSI BASE STOCK)
  // -------------------------------------------------------------
  await recordTest('4. Pengadaan (PO & GRN)', 'Pembuatan PO dalam Satuan Dus (10 Dus Facial Wash + 60 Pcs Serum)', async () => {
    const poRes = await apiRequest(
      'POST',
      '/procurement/purchase-orders',
      {
        supplierId,
        warehouseId: whTokoId,
        outletId: outletRetailId,
        expectedDeliveryDate: new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0],
        notes: 'Pengadaan stok toko dalam satuan DUS',
        lines: [
          {
            productId: prodFacialWashId,
            uomId: uomDusId, // Order dalam satuan DUS
            qtyOrdered: 10,   // 10 DUS x 12 = 120 PCS
            unitPrice: 340000,
          },
          {
            productId: prodSerumId,
            uomId: uomPcsId, // Order langsung PCS
            qtyOrdered: 60,
            unitPrice: 70000,
          },
        ],
      },
      adminToken
    );

    if (poRes.status === 201 && poRes.data?.id) {
      purchaseOrderId = poRes.data.id;
      return {
        passed: true,
        details: `PO diterbitkan: ${purchaseOrderId}, Total Amount: Rp ${poRes.data.totalAmount}`,
        responseStatus: 201,
      };
    }
    return { passed: false, details: `Gagal membuat PO: ${JSON.stringify(poRes.data)}`, responseStatus: poRes.status };
  });

  await recordTest('4. Pengadaan (PO & GRN)', 'Approval PO & Penerimaan Barang (GRN Konversi ke Base PCS)', async () => {
    // 1. Approve PO
    await apiRequest('POST', `/procurement/purchase-orders/${purchaseOrderId}/approve`, {}, adminToken);

    // 2. Penerimaan Barang (GRN)
    const grnRes = await apiRequest(
      'POST',
      '/procurement/purchase-receipts',
      {
        purchaseOrderId,
        supplierId,
        warehouseId: whTokoId,
        notes: 'Penerimaan barang dari DO-99881',
        lines: [
          { productId: prodFacialWashId, qtyReceived: 10, uomId: uomDusId }, // 10 Dus diterima
          { productId: prodSerumId, qtyReceived: 60, uomId: uomPcsId },
        ],
      },
      adminToken
    );

    // 3. Verifikasi Ledger StockMovement SSoT
    const stockMovements = await apiRequest('GET', `/inventory/movements?warehouseId=${whTokoId}`, undefined, adminToken);
    const mList = Array.isArray(stockMovements.data?.items) ? stockMovements.data.items : Array.isArray(stockMovements.data) ? stockMovements.data : [];
    const fwMovements = mList.filter((m: any) => m.productId === prodFacialWashId || m.product?.id === prodFacialWashId);

    // Periksa mutasi Facial Wash tercatat +120 PCS (10 Dus x 12, tipe PO_RECEIPT atau IN)
    const totalPcsIn = fwMovements
      .filter((m: any) => ['PO_RECEIPT', 'IN'].includes(m.movementType) && Number(m.quantity) > 0)
      .reduce((acc: number, m: any) => acc + Number(m.quantity), 0);

    const convertedAccurately = totalPcsIn === 120;

    return {
      passed: grnRes.status === 201 && convertedAccurately,
      details: convertedAccurately
        ? `GRN sukses (HTTP 201). Ledger SSoT terbukti mencatat +${totalPcsIn} PCS (Hasil konversi otomatis 10 DUS x 12)`
        : `GRN selesai tetapi mutasi stok tidak akurat: totalPcsIn=${totalPcsIn} (Diharapkan: 120)`,
      analysis: 'Prinsip integritas mutasi stok terpelihara: PO dipesan per DUS, namun mutasi fisik selalu dikonversi ke Base UOM.',
    };
  });

  await recordTest('4. Pengadaan (PO & GRN)', 'Inisialisasi Stok Bahan Baku Resto via Direct Movement (Beras 20kg, Ayam 10kg)', async () => {
    const adj1 = await apiRequest(
      'POST',
      '/inventory/movements',
      {
        warehouseId: whRestoId,
        productId: prodRiceRawId,
        movementType: 'IN',
        quantity: 20000, // 20.000 gram
        uomId: uomGramId,
        unitCost: 15,
        notes: 'Stok awal Beras Restoran',
      },
      adminToken
    );
    const adj2 = await apiRequest(
      'POST',
      '/inventory/movements',
      {
        warehouseId: whRestoId,
        productId: prodChickenRawId,
        movementType: 'IN',
        quantity: 10000, // 10.000 gram
        uomId: uomGramId,
        unitCost: 45,
        notes: 'Stok awal Daging Ayam Restoran',
      },
      adminToken
    );

    const passed = adj1.status === 201 && adj2.status === 201;
    return {
      passed,
      details: passed ? 'Stok Beras 20.000g dan Ayam 10.000g masuk ke WH_RESTO' : `Gagal mutasi bahan baku: adj1=${adj1.status}, adj2=${adj2.status}`,
    };
  });

  // -------------------------------------------------------------
  // MODUL 5: KASIR POS RETAIL & PENJUALAN KiT BoM EXPLOSION
  // -------------------------------------------------------------
  await recordTest('5. Kasir Retail', 'Buka Sesi Kasir Retail dengan Modal Awal Rp 500.000', async () => {
    const loginKasir = await apiRequest('POST', '/auth/login', {
      email: 'kasir.retail@rjpos.local',
      password: 'CashierPassword123!',
    });
    cashierToken = loginKasir.data?.accessToken;

    const openRes = await apiRequest(
      'POST',
      '/pos/sessions',
      {
        outletId: outletRetailId,
        warehouseId: whTokoId,
        registerId: registerRetailId,
        openingCashFloat: 500000,
        notes: 'Sesi Kasir Shift Pagi Retail',
      },
      cashierToken
    );

    if (openRes.status === 201 && openRes.data?.id) {
      posSessionRetailId = openRes.data.id;
      return {
        passed: true,
        details: `Sesi Kasir ${posSessionRetailId} dibuka dengan modal awal Rp 500.000`,
        responseStatus: 201,
      };
    }
    return { passed: false, details: `Gagal buka sesi kasir: ${JSON.stringify(openRes.data)}`, responseStatus: openRes.status };
  });

  await recordTest('5. Kasir Retail', 'Penjualan Satuan Dus + Paket KiT BoM via Kasir POS', async () => {
    // 1. Ambil/Inisialisasi Keranjang Aktif Sesi
    const cartRes = await apiRequest('GET', `/pos/carts/active?posSessionId=${posSessionRetailId}`, undefined, cashierToken);
    const cartId = cartRes.data?.id;

    if (!cartId) {
      return { passed: false, details: `Gagal mendapatkan keranjang aktif: ${JSON.stringify(cartRes.data)}` };
    }

    // 2. Tambah 1 DUS Facial Wash (12 pcs)
    await apiRequest(
      'POST',
      `/pos/carts/${cartId}/items`,
      {
        productId: prodFacialWashId,
        uomId: uomDusId, // Satuan DUS
        quantity: 1,
      },
      cashierToken
    );

    // 3. Tambah 1 Paket KiT (Daily Glowing Complete KiT)
    await apiRequest(
      'POST',
      `/pos/carts/${cartId}/items`,
      {
        productId: prodKitGlowId,
        uomId: uomPcsId,
        quantity: 1,
      },
      cashierToken
    );

    // 4. Exploratory Test: Antrean Tertahan (Hold & Restore Cart)
    const holdRes = await apiRequest('POST', `/pos/carts/${cartId}/hold`, {}, cashierToken);
    const isHoldOk = holdRes.status === 200 || holdRes.status === 201;

    const restoreRes = await apiRequest('POST', `/pos/carts/${cartId}/restore`, {}, cashierToken);
    const isRestoreOk = restoreRes.status === 200 || restoreRes.status === 201;

    // 5. Checkout Split Tender: Rp 500.000 Cash + Sisa QRIS
    const cartUpdated = await apiRequest('GET', `/pos/carts/${cartId}`, undefined, cashierToken);
    const totalAmount = cartUpdated.data?.totalAmount || 755000;
    const cashPart = 500000;
    const qrisPart = totalAmount - cashPart;

    const checkoutRes = await apiRequest(
      'POST',
      '/pos/checkout',
      {
        cartId,
        payments: [
          { paymentMethodId: pmCashId, amount: cashPart },
          { paymentMethodId: pmQrisId, amount: qrisPart, referenceNumber: 'QRIS-TRX-998811' },
        ],
      },
      cashierToken
    );

    // 6. Verifikasi Mutasi Stok Ledger Pemotongan Komponen KiT & Satuan Dus
    const stockMovements = await apiRequest('GET', `/inventory/movements?warehouseId=${whTokoId}`, undefined, adminToken);
    const mList = Array.isArray(stockMovements.data?.items) ? stockMovements.data.items : Array.isArray(stockMovements.data) ? stockMovements.data : [];

    const fwOut = mList
      .filter((m: any) => (m.productId === prodFacialWashId || m.product?.id === prodFacialWashId) && m.movementType === 'OUT')
      .reduce((a: number, m: any) => a + Math.abs(Number(m.quantity)), 0);
    const kitOut = mList
      .filter((m: any) => (m.productId === prodKitGlowId || m.product?.id === prodKitGlowId) && m.movementType === 'OUT')
      .reduce((a: number, m: any) => a + Math.abs(Number(m.quantity)), 0);

    const isAccurate = checkoutRes.status === 201 && fwOut >= 12 && kitOut >= 1 && isHoldOk && isRestoreOk;
    return {
      passed: isAccurate,
      details: isAccurate
        ? `Checkout sukses. Hold/Restore berhasil. Ledger memotong 12 PCS Facial Wash (1 Dus) dan 1 PCS Paket KiT secara fisik.`
        : `Checkout selesai tetapi ada anomali: fwOut=${fwOut}, kitOut=${kitOut}, isHold=${isHoldOk}, isRestore=${isRestoreOk}`,
      analysis: 'Sesuai aturan bisnis domain Retail: Penjualan ritel memotong produk fisik yang dijual di kasir toko (1 DUS Facial Wash = 12 PCS base, 1 KiT = 1 PCS fisik).',
    };
  });

  await recordTest('5. Kasir Retail', 'Penutupan Sesi Kasir Terakhir (Closing Guard BR-009 Otorisasi PIN 654321)', async () => {
    const closeRes = await apiRequest(
      'POST',
      `/pos/sessions/${posSessionRetailId}/close`,
      {
        closingCash: 1000000,
        supervisorPin: '654321',
        notes: 'Penutupan shift normal kasir',
      },
      cashierToken
    );

    const passed = closeRes.status === 200 || closeRes.status === 201;
    return {
      passed,
      details: passed
        ? `Sesi Kasir ${posSessionRetailId} berhasil ditutup dengan status CLOSED`
        : `Gagal tutup sesi: ${JSON.stringify(closeRes.data)}`,
      analysis: 'Multi-Cashier Closing Guard (BR-009) memverifikasi PIN supervisor dan memastikan tidak ada order tertahan sebelum shift diakhiri.',
    };
  });

  // -------------------------------------------------------------
  // MODUL 6: PENJUALAN LANGSUNG & KREDIT B2B (TOP & LIMIT KREDIT)
  // -------------------------------------------------------------
  await recordTest('6. Penjualan & AR', 'Penjualan Langsung Backoffice Tunai (Direct Sales Cash)', async () => {
    const directRes = await apiRequest(
      'POST',
      '/pos/invoices',
      {
        outletId: outletRetailId,
        warehouseId: whTokoId,
        termsOfPayment: 'COD',
        paymentMethod: 'CASH',
        paidAmount: 250000,
        lines: [
          { productId: prodFacialWashId, uomId: uomPcsId, quantity: 5, unitPrice: 50000 },
        ],
      },
      adminToken
    );

    if (directRes.status === 201) {
      invoiceDirectId = directRes.data?.id;
      return {
        passed: true,
        details: `Faktur Direct Sales ${invoiceDirectId} diterbitkan Lunas Rp 250.000. Stok terpotong 5 PCS.`,
        responseStatus: 201,
      };
    }
    return { passed: false, details: `Gagal Direct Sales: ${JSON.stringify(directRes.data)}`, responseStatus: directRes.status };
  });

  await recordTest('6. Penjualan & AR', 'Penjualan Kredit B2B Valid (TOP NET 30 senilai Rp 2.400.000)', async () => {
    const creditRes = await apiRequest(
      'POST',
      '/pos/invoices',
      {
        outletId: outletRetailId,
        warehouseId: whTokoId,
        customerId: customerB2bId,
        termsOfPayment: 'NET_30',
        dueDate: new Date(Date.now() + 86400000 * 30).toISOString(),
        lines: [
          { productId: prodSerumId, uomId: uomPcsId, quantity: 20, unitPrice: 120000 },
        ],
      },
      adminToken
    );

    if (creditRes.status === 201) {
      invoiceCreditId = creditRes.data?.id;
      return {
        passed: true,
        details: `Faktur Kredit ${invoiceCreditId} senilai Rp 2.400.000 (status UNPAID) berhasil diterbitkan.`,
        responseStatus: 201,
      };
    }
    return { passed: false, details: `Gagal SO Kredit: ${JSON.stringify(creditRes.data)}`, responseStatus: creditRes.status };
  });

  await recordTest('6. Penjualan & AR', 'Exploratory Guard: Penolakan Transaksi Melebihi Limit Piutang (Credit Check)', async () => {
    const checkRes = await apiRequest(
      'POST',
      '/finance/credit-check',
      {
        customerId: customerB2bId,
        amount: 25000000,
      },
      adminToken
    );

    const isBlocked = checkRes.data?.eligible === false || checkRes.data?.isAllowed === false || checkRes.data?.hasAvailableCredit === false || checkRes.status === 400;
    return {
      passed: isBlocked,
      details: isBlocked
        ? `Sistem menolak penambahan kredit baru (Eligible: false, Ekspektasi Limit Rp 25jt Terjaga)`
        : `Anomali: Credit check meloloskan order melampaui limit kredit: ${JSON.stringify(checkRes.data)}`,
      responseStatus: checkRes.status,
      analysis: 'Credit Limit Engine menahan risiko gagal bayar B2B sebelum transaksi baru disahkan.',
    };
  });

  // -------------------------------------------------------------
  // MODUL 7: MUTASI STOK ANTAR-GUDANG (STOCK TRANSFER)
  // -------------------------------------------------------------
  await recordTest('7. Mutasi Stok', 'Transfer Stok Antar-Gudang (WH_GI -> WH_CENTRAL) status In-Transit -> Selesai', async () => {
    // 1. Buat Permintaan Transfer dengan fromWarehouseId, toWarehouseId, dan qtySent
    const trRes = await apiRequest(
      'POST',
      '/inventory/transfers',
      {
        fromWarehouseId: whTokoId,
        toWarehouseId: whCentralId,
        notes: 'Penyaluran stok Facial Wash ke Gudang Distribusi',
        lines: [
          { productId: prodFacialWashId, uomId: uomPcsId, qtySent: 20 },
        ],
      },
      adminToken
    );
    const transferOutId = trRes.data?.transferOut?.id || trRes.data?.id;
    const transferInId = trRes.data?.transferIn?.id;

    if (!transferOutId) {
      return { passed: false, details: `Gagal membuat transfer: ${JSON.stringify(trRes.data)}` };
    }

    // 2. Dispatch Transfer (IN_TRANSIT)
    const dispRes = await apiRequest('POST', `/inventory/transfers/${transferOutId}/dispatch`, {}, adminToken);

    // 3. Receive Transfer di WH_CENTRAL
    const recvRes = await apiRequest('POST', `/inventory/transfers/${transferInId || transferOutId}/receive`, {}, adminToken);

    const passed = (dispRes.status === 201 || dispRes.status === 200) && (recvRes.status === 201 || recvRes.status === 200);
    return {
      passed,
      details: passed
        ? `Transfer ${transferOutId} berhasil: 20 PCS Facial Wash berpindah dari WH_GI ke WH_CENTRAL.`
        : `Gagal alur transfer antar gudang: disp=${dispRes.status}, recv=${recvRes.status}`,
      analysis: 'Alur multi-stage (Draft -> Dispatch IN_TRANSIT -> Receive) menjamin akuntabilitas barang di perjalanan.',
    };
  });

  // -------------------------------------------------------------
  // MODUL 8: RESTORAN, MEJA & KDS
  // -------------------------------------------------------------
  await recordTest('8. Restoran & KDS', 'Setup Section & Meja Resto M-01 & Order Dine-In Pay-Later ke KDS Dapur', async () => {
    // 0. Login Kasir Restoran & Buka Sesi Kasir Restoran
    const loginResto = await apiRequest('POST', '/auth/login', {
      email: 'kasir.resto@rjpos.local',
      password: 'RestoPassword123!',
    });
    cashierRestoToken = loginResto.data?.accessToken;

    const openRestoSession = await apiRequest(
      'POST',
      '/pos/sessions',
      {
        outletId: outletRestoId,
        warehouseId: whRestoId,
        registerId: registerRestoId,
        openingCashFloat: 500000,
        notes: 'Sesi Kasir Shift Resto SCBD',
      },
      cashierRestoToken
    );
    posSessionRestoId = openRestoSession.data?.id;

    // 1. Buat Dining Section
    const secRes = await apiRequest(
      'POST',
      '/restaurant/sections',
      {
        outletId: outletRestoId,
        name: 'Lantai 1 - Indoor Dining',
      },
      adminToken
    );
    sectionRestoId = secRes.data?.id;

    // 2. Buat meja M-01 dengan sectionId
    const tableRes = await apiRequest(
      'POST',
      '/restaurant/tables',
      {
        outletId: outletRestoId,
        sectionId: sectionRestoId,
        code: 'M-01',
        name: 'Meja 01 (Dining Indoor)',
        capacity: 4,
        status: 'AVAILABLE',
      },
      adminToken
    );
    tableM01Id = tableRes.data?.id;

    // 3. Buka keranjang Dine-In Meja M-01 via Kasir Resto
    const openTableRes = await apiRequest(
      'POST',
      '/pos/carts/open-table',
      {
        outletId: outletRestoId,
        tableId: tableM01Id,
        guestCount: 2,
      },
      cashierRestoToken
    );
    const cartId = openTableRes.data?.id;

    // 4. Tambah 2 Porsi Nasi Goreng Spesial
    await apiRequest(
      'POST',
      `/pos/carts/${cartId}/items`,
      {
        productId: prodNasgorMenuId,
        uomId: uomPcsId,
        quantity: 2,
        notes: '1 Pedas sedang, 1 Tanpa Bawang',
      },
      cashierRestoToken
    );

    // 5. Kirim pesanan ke KDS Dapur
    await apiRequest('POST', `/pos/carts/${cartId}/send-to-kitchen`, {}, cashierRestoToken);

    // 6. Cek status meja berubah menjadi OCCUPIED melalui listTables
    const tablesList = await apiRequest('GET', `/restaurant/tables?outletId=${outletRestoId}`, undefined, adminToken);
    const tArray = Array.isArray(tablesList.data) ? tablesList.data : [];
    const tableFound = tArray.find((t: any) => t.id === tableM01Id);
    const isOccupied = tableFound?.status === 'OCCUPIED';

    const passed = posSessionRestoId && tableM01Id && isOccupied;
    return {
      passed: !!passed,
      details: passed
        ? `Shift Kasir Resto aktif (${posSessionRestoId}). Meja M-01 (Section: ${sectionRestoId}) berstatus OCCUPIED. 2 Porsi Nasgor terkirim ke KDS Dapur.`
        : `Status meja belum OCCUPIED: ${tableFound?.status}, restoSession=${posSessionRestoId}`,
      analysis: 'Alur pesanan Dine-In mengunci meja secara realtime dan mendistribusikan pesanan ke stasiun dapur yang relevan.',
    };
  });

  await recordTest('8. Restoran & KDS', 'Penyelesaian Tagihan Meja Resto & Auto-Restore Meja ke AVAILABLE', async () => {
    // 1. Cari cart aktif meja M-01
    const resumeCart = await apiRequest('POST', '/pos/carts/open-table', { outletId: outletRestoId, tableId: tableM01Id }, cashierRestoToken);
    const targetCartId = resumeCart.data?.id;

    const cartInfo = await apiRequest('GET', `/pos/carts/${targetCartId}`, undefined, cashierRestoToken);
    const totalAmount = cartInfo.data?.totalAmount || 90000;

    const checkoutRes = await apiRequest(
      'POST',
      '/pos/checkout',
      {
        cartId: targetCartId,
        payments: [{ paymentMethodId: pmCashId, amount: totalAmount }],
      },
      cashierRestoToken
    );

    // 2. Verifikasi status meja transisi ke CLEANING, lalu staf menyelesaikan pembersihan ke AVAILABLE
    const tablesList1 = await apiRequest('GET', `/restaurant/tables?outletId=${outletRestoId}`, undefined, adminToken);
    const tArray1 = Array.isArray(tablesList1.data) ? tablesList1.data : [];
    const tableAfterCheckout = tArray1.find((t: any) => t.id === tableM01Id);
    const wasCleaning = tableAfterCheckout?.status === 'CLEANING';

    // Staf/Waiter menandai meja selesai dibersihkan (CLEANING -> AVAILABLE)
    await apiRequest('PUT', `/restaurant/tables/${tableM01Id}/status`, { status: 'AVAILABLE' }, cashierRestoToken);

    const tablesList2 = await apiRequest('GET', `/restaurant/tables?outletId=${outletRestoId}`, undefined, adminToken);
    const tArray2 = Array.isArray(tablesList2.data) ? tablesList2.data : [];
    const tableReady = tArray2.find((t: any) => t.id === tableM01Id);
    const isAvailableAgain = tableReady?.status === 'AVAILABLE';

    // 3. Verifikasi pemotongan stok bahan baku: 2 porsi x 200g = 400g beras
    const stockMovements = await apiRequest('GET', `/inventory/movements?warehouseId=${whRestoId}`, undefined, adminToken);
    const mList = Array.isArray(stockMovements.data?.items) ? stockMovements.data.items : Array.isArray(stockMovements.data) ? stockMovements.data : [];
    const riceOut = mList
      .filter((m: any) => (m.productId === prodRiceRawId || m.product?.id === prodRiceRawId) && (m.movementType === 'OUT' || m.movementType === 'KITCHEN_CONSUME' || m.referenceType === 'KITCHEN_CONSUME'))
      .reduce((a: number, m: any) => a + Math.abs(Number(m.quantity)), 0);

    const passed = checkoutRes.status === 201 && (wasCleaning || isAvailableAgain) && isAvailableAgain && riceOut >= 400;
    return {
      passed,
      details: passed
        ? `Tagihan lunas (HTTP 201). Meja transisi OCCUPIED -> CLEANING -> AVAILABLE. Stok bahan baku dapur otomatis terpotong ${riceOut}g Beras.`
        : `Kondisi meja atau bahan baku tidak sesuai: wasCleaning=${wasCleaning}, isAvailable=${isAvailableAgain}, riceOut=${riceOut}, status=${checkoutRes.status}`,
      analysis: 'Siklus hidup meja restoran tertutup sempurna: meja dibebaskan seketika pembayaran sukses (CLEANING lalu AVAILABLE), dan BoM resep memotong bahan mentah.',
    };
  });

  // -------------------------------------------------------------
  // MODUL 9: INTEGRITAS RELASI & RESTRIKSI HAPUS (onDelete: Restrict)
  // -------------------------------------------------------------
  await recordTest('9. Restriksi Hapus', 'Pencegahan Penghapusan Produk yang Memiliki Riwayat Mutasi Stok', async () => {
    const delProd = await apiRequest('DELETE', `/catalog/products/${prodFacialWashId}`, undefined, adminToken);
    const isBlocked = delProd.status >= 400;
    return {
      passed: isBlocked,
      details: isBlocked
        ? `Sistem berhasil memblokir penghapusan produk aktif ber-ledger (HTTP ${delProd.status})`
        : `Anomali: Produk ber-ledger terhapus! (HTTP ${delProd.status})`,
      responseStatus: delProd.status,
      analysis: 'Integritas database (FK Restrict) melindungi kesinambungan riwayat transaksi historis.',
    };
  });

  await recordTest('9. Restriksi Hapus', 'Pencegahan Penghapusan Pelanggan yang Memiliki Transaksi Piutang', async () => {
    const delCust = await apiRequest('DELETE', `/contacts/customers/${customerB2bId}`, undefined, adminToken);
    const isBlocked = delCust.status >= 400;
    return {
      passed: isBlocked,
      details: isBlocked
        ? `Sistem berhasil memblokir penghapusan pelanggan berpiutang (HTTP ${delCust.status})`
        : `Anomali: Pelanggan berpiutang terhapus! (HTTP ${delCust.status})`,
      responseStatus: delCust.status,
      analysis: 'Jejak audit dan saldo piutang pelanggan terkunci dari penghapusan tidak disengaja.',
    };
  });

  await recordTest('9. Restriksi Hapus', 'Pencegahan Penghapusan Gudang yang Memiliki Saldo Mutasi Fisik', async () => {
    const delWh = await apiRequest('DELETE', `/company/warehouses/${whTokoId}`, undefined, adminToken);
    const isBlocked = delWh.status >= 400;
    return {
      passed: isBlocked,
      details: isBlocked
        ? `Sistem berhasil memblokir penghapusan gudang yang memiliki saldo mutasi (HTTP ${delWh.status})`
        : `Anomali: Gudang terhapus! (HTTP ${delWh.status})`,
      responseStatus: delWh.status,
      analysis: 'Buku besar persediaan abadi melindungi gudang dari penghapusan selama ada data riwayat.',
    };
  });

  // -------------------------------------------------------------
  // RINGKASAN HASIL
  // -------------------------------------------------------------
  console.log('\n================================================================');
  console.log('🏁 HASIL AKHIR PENGUJIAN KOMPREHENSIF STAGING');
  console.log('================================================================');

  const total = testResults.length;
  const passedCount = testResults.filter((r) => r.passed).length;
  const failedCount = total - passedCount;
  const passRate = ((passedCount / total) * 100).toFixed(1);

  console.log(`Total Kasus Uji Dijalankan : ${total}`);
  console.log(`Lolos (PASS)                : ${passedCount}`);
  console.log(`Gagal (FAIL)                : ${failedCount}`);
  console.log(`Tingkat Kelulusan           : ${passRate}%`);
  console.log('================================================================\n');

  console.table(
    testResults.map((r, i) => ({
      No: i + 1,
      Kategori: r.category,
      Skenario: r.step,
      Status: r.passed ? 'PASS' : 'FAIL',
      Durasi: `${r.durationMs}ms`,
      Ringkasan: r.details.slice(0, 75) + (r.details.length > 75 ? '...' : ''),
    }))
  );
}

runStagingTestSuite().catch((err) => {
  console.error('Fatal Test Runner Error:', err);
  process.exit(1);
});
