import { PrismaClient } from '../../apps/api/src/generated/prisma-rbac/client';
import { wipeTransactionsOnly } from './00_wipe.seed';

export async function seedTransactions(prisma: PrismaClient, organizationId: string) {
  console.log('💳 [3/3] Seeding 2-Month Multi-Shift Transactions (>100 tx/day, Max 2 shifts/day, 15+ POs, TOP/AR/AP, Opnames)...');

  // 1. THOROUGH CLEANUP OF TRANSACTION RECORDS ONLY (Leaves Master Data intact)
  await wipeTransactionsOnly(prisma, organizationId);

  // 2. FETCH MASTER REFERENCES
  const adminUser = (await prisma.user.findFirst({ where: { organizationId, email: { contains: 'admin' } } })) || (await prisma.user.findFirst({ where: { organizationId } }))!;
  const cashierUsers = await prisma.user.findMany({ where: { organizationId, email: { contains: 'kasir' } } });
  const cashierShift1 = cashierUsers[0] || adminUser;
  const cashierShift2 = cashierUsers[1] || cashierUsers[0] || adminUser;
  const cashierPIM = cashierUsers[2] || cashierShift1;
  const supervisorUser = (await prisma.user.findFirst({ where: { organizationId, email: { contains: 'supervisor' } } })) || adminUser;

  const outlets = await prisma.outlet.findMany({ where: { organizationId } });
  const outletGI = (outlets.find((o) => o.code === 'GI_STORE') || outlets[0])!;
  const outletPIM = (outlets.find((o) => o.code === 'PIM_STORE') || outlets[1] || outlets[0])!;
  const outletTP = (outlets.find((o) => o.code === 'TP_STORE') || outlets[2] || outlets[0])!;

  const warehouses = await prisma.warehouse.findMany({ where: { organizationId } });
  const whCentral = (warehouses.find((w) => w.code === 'WH_CENTRAL') || warehouses[0])!;
  const whGI = (warehouses.find((w) => w.code === 'WH_GI') || warehouses[0])!;
  const whPIM = (warehouses.find((w) => w.code === 'WH_PIM') || warehouses[0])!;
  const whTP = (warehouses.find((w) => w.code === 'WH_TP') || warehouses[0])!;

  const registers = await prisma.register.findMany({ where: { outlet: { organizationId } } });
  const regGI1 = (registers.find((r) => r.code === 'POS_GI_STORE') || registers[0])!;
  const regPIM = (registers.find((r) => r.code === 'POS_PIM_STORE') || registers[0])!;
  const regTP = (registers.find((r) => r.code === 'POS_TP_STORE') || registers[0])!;

  const uoms = await prisma.uom.findMany({ where: { organizationId } });
  const uomPcs = (uoms.find((u) => u.code === 'PCS') || uoms[0])!;

  const products = await prisma.product.findMany({
    where: { organizationId },
    include: {
      lots: true,
      variants: {
        include: { lots: true },
      },
    },
  });

  function findProductAndVariant(sku: string) {
    for (const p of products) {
      if (p.sku === sku) {
        return { product: p, variant: null };
      }
      if (p.variants && p.variants.length > 0) {
        const v = p.variants.find((vItem) => vItem.sku === sku);
        if (v) {
          return { product: p, variant: v };
        }
      }
    }
    return { product: products[0]!, variant: null };
  }

  function getTargetLot(product: any, variant: any) {
    if (variant && variant.lots && variant.lots.length > 0) {
      return variant.lots[0];
    }
    if (product && product.lots && product.lots.length > 0) {
      return product.lots[0];
    }
    return null;
  }

  const suppliers = await prisma.supplier.findMany({ where: { organizationId } });
  const customers = await prisma.customer.findMany({
    where: { organizationId },
    include: { memberLevel: true },
  });
  const custWalkin = (customers.find((c) => c.code === 'CUST_WALKIN') || customers[0])!;
  const b2bCustomers = customers.filter((c) => c.allowTop);
  const memberCustomers = customers.filter((c) => c.code !== 'CUST_WALKIN' && !c.code.startsWith('CUST_B2B'));

  const channels = await prisma.salesChannel.findMany({ where: { organizationId } });
  const chStore = (channels.find((c) => c.code === 'STORE') || channels[0])!;
  const chGoMart = (channels.find((c) => c.code === 'GOMART') || chStore)!;
  const chGrabMart = (channels.find((c) => c.code === 'GRABMART') || chStore)!;
  const _chShopee = (channels.find((c) => c.code === 'SHOPEE') || chStore)!;
  const chWholesale = (channels.find((c) => c.code === 'WHOLESALE') || chStore)!;
  void _chShopee;

  const paymentMethods = await prisma.paymentMethod.findMany({ where: { organizationId } });
  const pmCash = (paymentMethods.find((p) => p.code === 'CASH') || paymentMethods[0])!;
  const pmQris = (paymentMethods.find((p) => p.code === 'QRIS') || paymentMethods[0])!;
  const pmDebitBca = (paymentMethods.find((p) => p.code === 'DEBIT_BCA') || paymentMethods[0])!;
  const pmCc = (paymentMethods.find((p) => p.code === 'CC_VISA_MASTER') || paymentMethods[0])!;
  const pmTransfer = (paymentMethods.find((p) => p.code === 'TRANSFER_BCA') || paymentMethods[0])!;

  const promotions = await prisma.promotion.findMany({ where: { organizationId } });
  const promoHeboh10 = promotions.find((p) => p.code === 'PROMO-HEBOH10');
  const _promoSkincare15 = promotions.find((p) => p.code === 'PROMO-SKINCARE15');
  const vchVip20 = promotions.find((p) => p.code === 'VCH-VIP-20');
  const vchKasir15k = promotions.find((p) => p.code === 'VCH-POS-KASIR');
  void _promoSkincare15;

  // 3. PERIODIC PURCHASE ORDERS (15+ POs ACROSS 60 DAYS - 30,000+ UNITS REPLENISHMENT)
  console.log('📦 Seeding 15+ Purchase Orders & Vendor Bills with massive 30,000+ stock replenishment...');
  const poSchedule = [
    { num: 'PO-202608-0001', suppCode: 'SUP_PARAGON', wh: whCentral, daysAgo: 58, status: 'RECEIVED' as const, items: [{ sku: 'WRD-LIP-01', qty: 2500, cost: 45000 }, { sku: 'WRD-HYDRA-GEL', qty: 1800, cost: 68000 }, { sku: 'KHF-WASH-100', qty: 1500, cost: 25000 }] },
    { num: 'PO-202608-0002', suppCode: 'SUP_SKINTIFIC', wh: whCentral, daysAgo: 56, status: 'RECEIVED' as const, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 3500, cost: 85000 }, { sku: 'SKT-SUNSCREEN-30', qty: 2500, cost: 70000 }, { sku: 'SKT-MUGWORT-40', qty: 2000, cost: 58000 }] },
    { num: 'PO-202608-0003', suppCode: 'SUP_ROYAL', wh: whCentral, daysAgo: 52, status: 'RECEIVED' as const, items: [{ sku: 'SMT-NIACIN-20ML', qty: 3000, cost: 72000 }, { sku: 'SMT-CUSHION-02', qty: 2000, cost: 110000 }] },
    { num: 'PO-202608-0004', suppCode: 'SUP_AVO', wh: whCentral, daysAgo: 48, status: 'RECEIVED' as const, items: [{ sku: 'AVO-TONER-100', qty: 2000, cost: 115000 }] },
    { num: 'PO-202608-0005', suppCode: 'SUP_LOREAL', wh: whCentral, daysAgo: 45, status: 'RECEIVED' as const, items: [{ sku: 'MAY-STAY-117', qty: 2500, cost: 78000 }, { sku: 'MAY-LASH-SEN', qty: 2000, cost: 89000 }, { sku: 'LOR-OIL-100', qty: 1200, cost: 98000 }] },
    { num: 'PO-202608-0006', suppCode: 'SUP_COSMAX', wh: whCentral, daysAgo: 42, status: 'RECEIVED' as const, items: [{ sku: 'ACC-SPONGE-01', qty: 5000, cost: 15000 }, { sku: 'ACC-BRUSH-SET', qty: 1500, cost: 85000 }] },
    { num: 'PO-202608-0007', suppCode: 'SUP_BEIERSDORF', wh: whCentral, daysAgo: 38, status: 'RECEIVED' as const, items: [{ sku: 'NIV-BODY-180', qty: 2000, cost: 31000 }] },
    { num: 'PO-202609-0008', suppCode: 'SUP_KAO', wh: whCentral, daysAgo: 32, status: 'RECEIVED' as const, items: [{ sku: 'BIO-SUN-50G', qty: 2500, cost: 75000 }] },
    { num: 'PO-202609-0009', suppCode: 'SUP_ROHTO', wh: whCentral, daysAgo: 28, status: 'RECEIVED' as const, items: [{ sku: 'HDL-LOTION-100', qty: 1800, cost: 35000 }] },
    // Month 2 Restock to Outlets & Hub
    { num: 'PO-202609-0010', suppCode: 'SUP_SKINTIFIC', wh: whGI, daysAgo: 22, status: 'RECEIVED' as const, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 1500, cost: 85000 }, { sku: 'SKT-SUNSCREEN-30', qty: 1200, cost: 70000 }] },
    { num: 'PO-202609-0011', suppCode: 'SUP_PARAGON', wh: whGI, daysAgo: 18, status: 'RECEIVED' as const, items: [{ sku: 'WRD-LIP-01', qty: 1500, cost: 45000 }, { sku: 'WRD-HYDRA-GEL', qty: 1000, cost: 68000 }] },
    { num: 'PO-202609-0012', suppCode: 'SUP_ROYAL', wh: whPIM, daysAgo: 14, status: 'RECEIVED' as const, items: [{ sku: 'SMT-NIACIN-20ML', qty: 800, cost: 72000 }, { sku: 'SMT-CUSHION-02', qty: 600, cost: 110000 }] },
    { num: 'PO-202609-0013', suppCode: 'SUP_LOREAL', wh: whTP, daysAgo: 10, status: 'RECEIVED' as const, items: [{ sku: 'MAY-STAY-117', qty: 800, cost: 78000 }, { sku: 'MAY-LASH-SEN', qty: 600, cost: 89000 }] },
    // Partially Received & Submitted
    { num: 'PO-202609-0014', suppCode: 'SUP_SKINTIFIC', wh: whCentral, daysAgo: 4, status: 'PARTIALLY_RECEIVED' as const, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 2000, cost: 85000, qtyReceived: 1000 }, { sku: 'SKT-MUGWORT-40', qty: 1500, cost: 58000, qtyReceived: 750 }] },
    { num: 'PO-202609-0015', suppCode: 'SUP_AVO', wh: whCentral, daysAgo: 2, status: 'SUBMITTED' as const, items: [{ sku: 'AVO-TONER-100', qty: 1000, cost: 115000 }] },
    { num: 'PO-202609-0016', suppCode: 'SUP_PARAGON', wh: whGI, daysAgo: 1, status: 'DRAFT' as const, items: [{ sku: 'WRD-LIP-01', qty: 800, cost: 45000 }] },
  ];

  for (const poItem of poSchedule) {
    const supp = (suppliers.find((s) => s.code === poItem.suppCode) || suppliers[0])!;
    const orderDate = new Date(Date.now() - 86400000 * poItem.daysAgo);

    const poLinesData = poItem.items.map((item) => {
      const { product, variant } = findProductAndVariant(item.sku);
      const targetLot = getTargetLot(product, variant);
      const qtyRec = (item as any).qtyReceived !== undefined ? (item as any).qtyReceived : (poItem.status === 'RECEIVED' ? item.qty : 0);
      const subtotal = item.qty * item.cost;
      return {
        productId: product.id,
        variantId: variant?.id || null,
        lotId: targetLot?.id || null,
        uomId: product.baseUomId || uomPcs.id,
        qtyOrdered: item.qty,
        qtyReceived: qtyRec,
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
        organizationId,
        poNumber: poItem.num,
        supplierId: supp.id,
        warehouseId: poItem.wh.id,
        createdById: adminUser.id,
        orderDate,
        expectedDeliveryDate: new Date(orderDate.getTime() + 86400000 * 4),
        status: poItem.status,
        totalAmount: totalAmt,
        lines: {
          create: poLinesData.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            uomId: l.uomId,
            qtyOrdered: l.qtyOrdered,
            qtyReceived: l.qtyReceived,
            unitPrice: l.unitPrice,
            taxRate: l.taxRate,
            subtotal: l.subtotal,
          })),
        },
      },
    });

    if (poItem.status === 'RECEIVED' || poItem.status === 'PARTIALLY_RECEIVED') {
      const grnNum = `GRN-${poItem.num.substring(3)}`;
      const receivedDate = new Date(orderDate.getTime() + 86400000 * 2);
      const receivedLines = poLinesData.filter((l) => l.qtyReceived > 0);

      if (receivedLines.length > 0) {
        const createdGRN = await prisma.purchaseReceipt.create({
          data: {
            organizationId,
            receiptNumber: grnNum,
            purchaseOrderId: createdPO.id,
            supplierId: supp.id,
            warehouseId: poItem.wh.id,
            receivedDate,
            status: 'POSTED',
            receivedById: adminUser.id,
            lines: {
              create: receivedLines.map((l) => ({
                productId: l.productId,
                variantId: l.variantId,
                lotId: l.lotId,
                uomId: l.uomId,
                qtyReceived: l.qtyReceived,
                unitCost: l.unitPrice,
                subtotal: l.qtyReceived * l.unitPrice,
              })),
            },
          },
        });

        // Stock Movement IN
        for (const line of receivedLines) {
          await prisma.stockMovement.create({
            data: {
              organizationId,
              warehouseId: poItem.wh.id,
              productId: line.productId,
              variantId: line.variantId,
              lotId: line.lotId,
              movementType: 'PO_RECEIPT',
              quantity: line.qtyReceived,
              unitCost: line.unitPrice,
              totalCost: line.qtyReceived * line.unitPrice,
              referenceType: 'PURCHASE_RECEIPT',
              referenceId: grnNum,
              notes: `Penerimaan Pembelian GRN ${grnNum}`,
              actorUserId: adminUser.id,
              createdAt: receivedDate,
            },
          });
        }

        // Vendor Bill (AP)
        const billNum = `BILL-${poItem.num.substring(3)}`;
        const billSub = receivedLines.reduce((acc, l) => acc + (l.qtyReceived * l.unitPrice), 0);
        const billTax = billSub * 0.11;
        const billTotal = billSub + billTax;
        const isPaid = poItem.daysAgo > 25;
        const isPartiallyPaid = poItem.daysAgo > 12 && !isPaid;
        const paidAmt = isPaid ? billTotal : (isPartiallyPaid ? Math.round(billTotal * 0.5) : 0);
        const outstandingAmt = billTotal - paidAmt;
        const billStatus = isPaid ? 'PAID' : (isPartiallyPaid ? 'PARTIALLY_PAID' : 'UNPAID');

        const createdBill = await prisma.purchaseInvoice.create({
          data: {
            organizationId,
            invoiceNumber: billNum,
            supplierId: supp.id,
            purchaseReceiptId: createdGRN.id,
            invoiceDate: new Date(receivedDate.getTime() + 86400000 * 1),
            dueDate: new Date(receivedDate.getTime() + 86400000 * 30),
            status: billStatus,
            subtotal: billSub,
            taxAmount: billTax,
            totalAmount: billTotal,
            outstandingAmount: outstandingAmt,
            lines: {
              create: receivedLines.map((l) => ({
                productId: l.productId,
                uomId: l.uomId,
                qty: l.qtyReceived,
                unitPrice: l.unitPrice,
                subtotal: l.qtyReceived * l.unitPrice,
              })),
            },
          },
        });

        const createdDebt = await prisma.supplierDebt.create({
          data: {
            organizationId,
            supplierId: supp.id,
            purchaseInvoiceId: createdBill.id,
            invoiceNumber: billNum,
            totalAmount: billTotal,
            paidAmount: paidAmt,
            remainingAmount: outstandingAmt,
            dueDate: new Date(receivedDate.getTime() + 86400000 * 30),
            status: isPaid ? 'PAID' : (isPartiallyPaid ? 'PARTIALLY_PAID' : 'OPEN'),
            notes: `Hutang dagang pembelian barang ${supp.name}`,
          },
        });

        if (paidAmt > 0) {
          await prisma.apPaymentAllocation.create({
            data: {
              organizationId,
              supplierDebtId: createdDebt.id,
              purchaseInvoiceId: createdBill.id,
              paymentMethodId: pmTransfer.id,
              referenceNumber: `TRX-AP-${billNum}`,
              allocationType: 'INVOICE_PAYMENT',
              amount: paidAmt,
              allocatedAt: new Date(receivedDate.getTime() + 86400000 * 10),
              notes: `Pelunasan faktur vendor ${supp.name} via Transfer Bank`,
            },
          });
        }
      }
    }
  }

  // 4. STOCK OPNAME & ADJUSTMENTS
  console.log('📋 Seeding Stock Opnames & Physical Adjustments...');
  for (const wh of [whCentral, whGI, whPIM, whTP]) {
    const opnameDate = new Date(Date.now() - 86400000 * 30);
    const opnameNum = `SOP-${wh.code}-202609-001`;

    const opnameLines: any[] = [];
    for (const prod of products.slice(0, 10)) {
      if (prod.hasVariants && prod.variants && prod.variants.length > 0) {
        for (const v of prod.variants) {
          const vLot = v.lots?.[0] || prod.lots?.[0] || null;
          opnameLines.push({
            productId: prod.id,
            variantId: v.id,
            lotId: vLot?.id || null,
            expectedQty: 250,
            actualQty: 252,
            varianceQty: 2,
            unitCost: v.costPrice || prod.basePurchasePrice || 50000,
          });
        }
      } else {
        opnameLines.push({
          productId: prod.id,
          variantId: null,
          lotId: prod.lots?.[0]?.id || null,
          expectedQty: 500,
          actualQty: 505,
          varianceQty: 5,
          unitCost: prod.basePurchasePrice || 50000,
        });
      }
    }

    await prisma.stockOpname.create({
      data: {
        organizationId,
        opnameNumber: opnameNum,
        warehouseId: wh.id,
        opnameDate,
        status: 'COMPLETED',
        notes: `Stock Opname Fisik ${wh.name}`,
        createdById: adminUser.id,
        lines: {
          create: opnameLines.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
            expectedQty: l.expectedQty,
            actualQty: l.actualQty,
            varianceQty: l.varianceQty,
            unitCost: l.unitCost,
          })),
        },
      },
    });

    const createdAdj = await prisma.stockAdjustment.create({
      data: {
        organizationId,
        adjNumber: `ADJ-${wh.code}-202609-001`,
        warehouseId: wh.id,
        reason: `Penyesuaian Fisik Hasil Opname ${opnameNum}`,
        status: 'POSTED',
        createdById: adminUser.id,
        approvedById: supervisorUser.id,
        lines: {
          create: opnameLines.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
            qtyBefore: l.expectedQty,
            qtyAdjustment: l.varianceQty,
            qtyAfter: l.actualQty,
            unitCost: l.unitCost,
          })),
        },
      },
    });

    for (const l of opnameLines) {
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: wh.id,
          productId: l.productId,
          variantId: l.variantId,
          lotId: l.lotId,
          movementType: 'OPNAME_ADJUSTMENT',
          quantity: l.varianceQty,
          unitCost: l.unitCost,
          totalCost: l.varianceQty * l.unitCost,
          referenceType: 'STOCK_ADJUSTMENT',
          referenceId: createdAdj.adjNumber,
          notes: `Penyesuaian Opname Fisik (+${l.varianceQty} pcs)`,
          actorUserId: adminUser.id,
          createdAt: opnameDate,
        },
      });
    }
  }

  // 5. INTER-WAREHOUSE STOCK TRANSFERS (Central Hub to Retail Outlets)
  console.log('🚚 Seeding Stock Transfers from Hub to Outlets...');
  const transferSchedule = [
    { toWh: whGI, daysAgo: 50, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 1000 }, { sku: 'SMT-NIACIN-20ML', qty: 1000 }, { sku: 'WRD-LIP-01', qty: 1000 }] },
    { toWh: whGI, daysAgo: 25, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 1000 }, { sku: 'MAY-STAY-117', qty: 1000 }, { sku: 'ACC-SPONGE-01', qty: 1500 }] },
    { toWh: whPIM, daysAgo: 45, items: [{ sku: 'MAY-STAY-117', qty: 800 }, { sku: 'ACC-SPONGE-01', qty: 1000 }, { sku: 'AVO-TONER-100', qty: 600 }] },
    { toWh: whPIM, daysAgo: 20, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 600 }, { sku: 'WRD-LIP-01', qty: 600 }] },
    { toWh: whTP, daysAgo: 40, items: [{ sku: 'SKT-SUNSCREEN-30', qty: 800 }, { sku: 'SKT-MUGWORT-40', qty: 600 }, { sku: 'WRD-HYDRA-GEL', qty: 600 }] },
    { toWh: whTP, daysAgo: 18, items: [{ sku: 'SMT-NIACIN-20ML', qty: 600 }, { sku: 'SMT-CUSHION-02', qty: 600 }] },
  ];

  for (const [idx, tCfg] of transferSchedule.entries()) {
    const transferNum = `STR-202609-${String(idx + 1).padStart(4, '0')}`;
    const transferDate = new Date(Date.now() - 86400000 * tCfg.daysAgo);

    const tLines = tCfg.items.map((it) => {
      const { product, variant } = findProductAndVariant(it.sku);
      const targetLot = getTargetLot(product, variant);
      return {
        productId: product.id,
        variantId: variant?.id || null,
        lotId: targetLot?.id || null,
        uomId: product.baseUomId || uomPcs.id,
        qtySent: it.qty,
        qtyReceived: it.qty,
        unitCost: variant?.costPrice || product.basePurchasePrice || 50000,
      };
    });

    await prisma.stockTransfer.create({
      data: {
        organizationId,
        transferNumber: transferNum,
        fromWarehouseId: whCentral.id,
        toWarehouseId: tCfg.toWh.id,
        status: 'RECEIVED',
        dispatchDate: transferDate,
        receiveDate: new Date(transferDate.getTime() + 86400000 * 1),
        createdById: adminUser.id,
        lines: { create: tLines },
      },
    });

    for (const tl of tLines) {
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: whCentral.id,
          productId: tl.productId,
          variantId: tl.variantId,
          lotId: tl.lotId,
          movementType: 'TRANSFER_OUT',
          quantity: -tl.qtySent,
          unitCost: tl.unitCost,
          totalCost: -(tl.qtySent * tl.unitCost),
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferNum,
          notes: `Transfer keluar ke ${tCfg.toWh.name}`,
          actorUserId: adminUser.id,
          createdAt: transferDate,
        },
      });

      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: tCfg.toWh.id,
          productId: tl.productId,
          variantId: tl.variantId,
          lotId: tl.lotId,
          movementType: 'TRANSFER_IN',
          quantity: tl.qtyReceived,
          unitCost: tl.unitCost,
          totalCost: tl.qtyReceived * tl.unitCost,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferNum,
          notes: `Transfer masuk dari Gudang Hub`,
          actorUserId: adminUser.id,
          createdAt: new Date(transferDate.getTime() + 86400000 * 1),
        },
      });
    }
  }

  // 6. B2B WHOLESALE & TOP / CUSTOMER CREDIT TRANSACTIONS
  console.log('📑 Seeding B2B Wholesale TOP / Customer Debts / AR Invoices...');
  const b2bSession = await prisma.posSession.create({
    data: {
      organizationId,
      outletId: outletGI.id,
      warehouseId: whGI.id,
      registerId: regGI1.id,
      cashierUserId: adminUser.id,
      sessionNumber: 'SES-GI-B2B-CREDIT',
      status: 'CLOSED',
      openingCashFloat: 0,
      openedAt: new Date(Date.now() - 86400000 * 60),
      closedAt: new Date(),
      closingCashExpected: 0,
      closingCashActual: 0,
      cashDifference: 0,
      closingNotes: 'Sesi Backoffice Penjualan B2B & Wholesale Kredit',
    },
  });

  const b2bOrders = [
    { cust: b2bCustomers[0] || customers[1] || custWalkin, daysAgo: 52, termDays: 30, isPaid: true, partial: false, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 100 }, { sku: 'SMT-NIACIN-20ML', qty: 80 }, { sku: 'WRD-LIP-01', qty: 100 }] },
    { cust: b2bCustomers[1] || customers[2] || custWalkin, daysAgo: 28, termDays: 14, isPaid: true, partial: false, items: [{ sku: 'AVO-TONER-100', qty: 60 }, { sku: 'SKT-SUNSCREEN-30', qty: 80 }] },
    { cust: b2bCustomers[2] || customers[3] || custWalkin, daysAgo: 14, termDays: 30, isPaid: false, partial: true, items: [{ sku: 'SMT-CUSHION-02', qty: 60 }, { sku: 'MAY-STAY-117', qty: 80 }] },
    { cust: b2bCustomers[0] || customers[1] || custWalkin, daysAgo: 5, termDays: 30, isPaid: false, partial: false, items: [{ sku: 'SKT-CERAMIDE-30G', qty: 80 }, { sku: 'WRD-HYDRA-GEL', qty: 60 }] },
  ];

  for (const [idx, bCfg] of b2bOrders.entries()) {
    const orderDate = new Date(Date.now() - 86400000 * bCfg.daysAgo);
    const dueDate = new Date(orderDate.getTime() + 86400000 * bCfg.termDays);
    const soNum = `SO-B2B-202609-${String(idx + 1).padStart(4, '0')}`;
    const invNum = `INV-B2B-202609-${String(idx + 1).padStart(4, '0')}`;

    const linesData = bCfg.items.map((it) => {
      const { product, variant } = findProductAndVariant(it.sku);
      const targetLot = getTargetLot(product, variant);
      const price = ((variant?.finalPrice || product.baseSellingPrice) || 100000) * 0.9;
      const cost = variant?.costPrice || product.basePurchasePrice || 50000;
      const sub = it.qty * price;
      return {
        productId: product.id,
        variantId: variant?.id || null,
        lotId: targetLot?.id || null,
        uomId: uomPcs.id,
        quantity: it.qty,
        unitPrice: price,
        unitCost: cost,
        discountAmount: ((variant?.finalPrice || product.baseSellingPrice) || 100000) * 0.1 * it.qty,
        taxRate: 11,
        taxAmount: sub * 0.11,
        subtotal: sub * 1.11,
      };
    });

    const subtotal = linesData.reduce((acc, l) => acc + (l.quantity * l.unitPrice), 0);
    const taxAmount = subtotal * 0.11;
    const totalAmount = subtotal + taxAmount;
    const paidAmount = bCfg.isPaid ? totalAmount : (bCfg.partial ? Math.round(totalAmount * 0.4) : 0);
    const outstandingAmount = totalAmount - paidAmount;
    const paymentStatus = bCfg.isPaid ? 'PAID' : (bCfg.partial ? 'PARTIALLY_PAID' : 'UNPAID');

    const createdSO = await prisma.salesOrder.create({
      data: {
        organizationId,
        orderNumber: soNum,
        outletId: outletGI.id,
        warehouseId: whGI.id,
        registerId: regGI1.id,
        posSessionId: b2bSession.id,
        cashierUserId: adminUser.id,
        customerId: bCfg.cust.id,
        salesChannelId: chWholesale.id,
        status: 'COMPLETED',
        orderType: 'TOP_CREDIT',
        paymentStatus: paymentStatus as any,
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount,
        createdAt: orderDate,
        lines: {
          create: linesData.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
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

    const createdInv = await prisma.salesInvoice.create({
      data: {
        organizationId,
        outletId: outletGI.id,
        warehouseId: whGI.id,
        invoiceNumber: invNum,
        salesOrderId: createdSO.id,
        customerId: bCfg.cust.id,
        invoiceDate: orderDate,
        dueDate,
        status: paymentStatus as any,
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount,
        outstandingAmount,
        createdAt: orderDate,
        lines: {
          create: linesData.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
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

    const createdDebt = await prisma.customerDebt.create({
      data: {
        organizationId,
        customerId: bCfg.cust.id,
        salesInvoiceId: createdInv.id,
        invoiceNumber: invNum,
        totalAmount,
        paidAmount,
        remainingAmount: outstandingAmount,
        dueDate,
        status: bCfg.isPaid ? 'PAID' : (bCfg.partial ? 'PARTIALLY_PAID' : 'OPEN'),
        notes: `Piutang B2B Term of Payment (${bCfg.cust.name})`,
        createdAt: orderDate,
      },
    });

    if (paidAmount > 0) {
      const payRecord = await prisma.salesPayment.create({
        data: {
          organizationId,
          outletId: outletGI.id,
          salesInvoiceId: createdInv.id,
          salesOrderId: createdSO.id,
          paymentMethodId: pmTransfer.id,
          posSessionId: b2bSession.id,
          cashierUserId: adminUser.id,
          paymentNumber: `PAY-B2B-202609-${String(idx + 1).padStart(4, '0')}`,
          amount: paidAmount,
          paymentDate: new Date(orderDate.getTime() + 86400000 * 7),
        },
      });

      await prisma.arPaymentAllocation.create({
        data: {
          organizationId,
          customerDebtId: createdDebt.id,
          salesInvoiceId: createdInv.id,
          salesPaymentId: payRecord.id,
          allocationType: 'INVOICE_PAYMENT',
          amount: paidAmount,
          allocatedAt: new Date(orderDate.getTime() + 86400000 * 7),
        },
      });
    }

    for (const l of linesData) {
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: whGI.id,
          productId: l.productId,
          variantId: l.variantId,
          lotId: l.lotId,
          movementType: 'OUT',
          quantity: -l.quantity,
          unitCost: l.unitCost,
          totalCost: -(l.quantity * l.unitCost),
          referenceType: 'SALES_ORDER',
          referenceId: soNum,
          notes: `Penjualan B2B Grosir ${soNum}`,
          actorUserId: adminUser.id,
          createdAt: orderDate,
        },
      });
    }
  }

  // 7. 60-DAY MULTI-SHIFT POS SESSIONS (>100 TRANSACTIONS PER DAY, MAX 2 SESSIONS/DAY)
  console.log('🚀 Generating 60 Days of Shift-based POS Transactions (>100 tx/day for Grand Indonesia)...');

  const popularBaskets = [
    ['SKT-CERAMIDE-30G', 'SMT-NIACIN-20ML'],
    ['WRD-LIP-01', 'MAY-LASH-SEN'],
    ['BIO-SUN-50G', 'AVO-TONER-100'],
    ['SKT-CERAMIDE-30G', 'SKT-SUNSCREEN-30', 'ACC-SPONGE-01'],
    ['SMT-CUSHION-02', 'MAY-STAY-117'],
    ['LOR-OIL-100', 'NIV-BODY-180'],
    ['SKT-CERAMIDE-30G'],
    ['WRD-LIP-01'],
    ['SMT-NIACIN-20ML'],
    ['MAY-STAY-117'],
  ];

  let globalOrderSeq = 1;

  const custPointsMap = new Map<string, { current: number; totalEarned: number }>();
  for (const c of customers) {
    custPointsMap.set(c.id, {
      current: c.loyaltyPoints || 0,
      totalEarned: c.totalEarnedPoints || 0,
    });
  }

  // We simulate past 60 days (day 59 down to day 0 / today)
  for (let daysAgo = 59; daysAgo >= 0; daysAgo--) {
    const isToday = daysAgo === 0;
    const currentDate = new Date(Date.now() - 86400000 * daysAgo);
    const now = new Date();

    // ==========================================
    // SHIFT 1 (Pagi - Siang: 08:00 - 15:00)
    // ==========================================
    const s1OpenedAt = new Date(currentDate);
    s1OpenedAt.setHours(8, 0, 0, 0);
    const s1ClosedAt = new Date(currentDate);
    s1ClosedAt.setHours(15, 0, 0, 0);

    const s1TxCount = 52 + (daysAgo % 8); // 52 - 59 transactions
    const s1Number = `SES-GI-${currentDate.toISOString().slice(0, 10).replace(/-/g, '')}-S1`;

    const isS1Past = now >= s1ClosedAt;
    const isS1Ongoing = isToday && now >= s1OpenedAt && now < s1ClosedAt;
    const s1ShouldRun = !isToday || isS1Past || isS1Ongoing;

    let session1: any = null;
    let s1EffectiveEnd = s1ClosedAt;
    let s1ActualCount = s1TxCount;

    if (s1ShouldRun) {
      if (isS1Ongoing) {
        s1EffectiveEnd = new Date(now.getTime() - 60000);
        const ratio = Math.max(0.1, (s1EffectiveEnd.getTime() - s1OpenedAt.getTime()) / (s1ClosedAt.getTime() - s1OpenedAt.getTime()));
        s1ActualCount = Math.max(3, Math.round(s1TxCount * ratio));
      }

      session1 = await prisma.posSession.create({
        data: {
          organizationId,
          outletId: outletGI.id,
          warehouseId: whGI.id,
          registerId: regGI1.id,
          cashierUserId: cashierShift1.id,
          sessionNumber: s1Number,
          status: isS1Ongoing ? 'OPEN' : 'CLOSED',
          openingCashFloat: 500000,
          openedAt: s1OpenedAt,
          closedAt: isS1Ongoing ? null : s1ClosedAt,
          closingNotes: isS1Ongoing ? null : `Shift 1 Pagi kasir ${cashierShift1.displayName} selesai & direkonsiliasi.`,
        },
      });
    }

    // ==========================================
    // SHIFT 2 (Sore - Malam: 15:00 - 22:00)
    // ==========================================
    const s2OpenedAt = new Date(currentDate);
    s2OpenedAt.setHours(15, 0, 0, 0);
    const s2ClosedAt = new Date(currentDate);
    s2ClosedAt.setHours(22, 0, 0, 0);

    const s2TxCount = 54 + (daysAgo % 10); // 54 - 63 transactions (Daily total > 106 - 122 tx/day!)
    const s2Number = `SES-GI-${currentDate.toISOString().slice(0, 10).replace(/-/g, '')}-S2`;

    const isS2Past = now >= s2ClosedAt;
    const isS2Ongoing = isToday && now >= s2OpenedAt && now < s2ClosedAt;
    const s2ShouldRun = !isToday || isS2Past || isS2Ongoing;

    let session2: any = null;
    let s2EffectiveEnd = s2ClosedAt;
    let s2ActualCount = s2TxCount;

    if (s2ShouldRun) {
      if (isS2Ongoing) {
        s2EffectiveEnd = new Date(now.getTime() - 60000);
        const ratio = Math.max(0.1, (s2EffectiveEnd.getTime() - s2OpenedAt.getTime()) / (s2ClosedAt.getTime() - s2OpenedAt.getTime()));
        s2ActualCount = Math.max(3, Math.round(s2TxCount * ratio));
      }

      session2 = await prisma.posSession.create({
        data: {
          organizationId,
          outletId: outletGI.id,
          warehouseId: whGI.id,
          registerId: regGI1.id,
          cashierUserId: cashierShift2.id,
          sessionNumber: s2Number,
          status: isS2Ongoing ? 'OPEN' : 'CLOSED',
          openingCashFloat: 500000,
          openedAt: s2OpenedAt,
          closedAt: isS2Ongoing ? null : s2ClosedAt,
          closingNotes: isS2Ongoing ? null : `Shift 2 Malam kasir ${cashierShift2.displayName} selesai & direkonsiliasi.`,
        },
      });
    }

    const shifts: any[] = [];
    if (session1) {
      shifts.push({ session: session1, cashier: cashierShift1, count: s1ActualCount, openTime: s1OpenedAt, closeTime: s1EffectiveEnd, isClosed: !isS1Ongoing });
    }
    if (session2) {
      shifts.push({ session: session2, cashier: cashierShift2, count: s2ActualCount, openTime: s2OpenedAt, closeTime: s2EffectiveEnd, isClosed: !isS2Ongoing });
    }

    for (const sh of shifts) {
      let shiftCashSales = 0;
      let shiftQrisSales = 0;
      let shiftDebitSales = 0;
      let shiftCcSales = 0;

      for (let txIdx = 1; txIdx <= sh.count; txIdx++) {
        const orderNum = `SO-GI-${String(globalOrderSeq).padStart(6, '0')}`;
        const invNum = `INV-GI-${String(globalOrderSeq).padStart(6, '0')}`;
        const payNum = `PAY-GI-${String(globalOrderSeq).padStart(6, '0')}`;

        const durMs = Math.max(60000, sh.closeTime.getTime() - sh.openTime.getTime());
        const txTime = new Date(sh.openTime.getTime() + Math.round((txIdx / (sh.count + 1)) * durMs));
        if (txTime > now) continue;

        const isWalkin = txIdx % 3 === 0;
        const cust = isWalkin ? custWalkin : memberCustomers[txIdx % memberCustomers.length] || custWalkin;
        const ch = txIdx % 12 === 0 ? chGoMart : (txIdx % 16 === 0 ? chGrabMart : chStore);

        const basketSkus = (popularBaskets[(daysAgo + txIdx) % popularBaskets.length] || popularBaskets[0])!;
        let orderSubtotal = 0;
        let orderDiscount = 0;

        let appliedPromo = null;
        let appliedVoucherCode: string | null = null;
        if (!isWalkin && txIdx % 7 === 0 && promoHeboh10) {
          appliedPromo = promoHeboh10;
        } else if (!isWalkin && txIdx % 11 === 0 && vchVip20 && cust.memberLevel && ['GOLD', 'PLATINUM', 'DIAMOND'].includes(cust.memberLevel.code)) {
          appliedPromo = vchVip20;
          appliedVoucherCode = 'VIP20GLOW';
        } else if (txIdx % 13 === 0 && vchKasir15k) {
          appliedPromo = vchKasir15k;
          appliedVoucherCode = 'KASIR15K';
        }

        const linesData = basketSkus.map((sku) => {
          const { product, variant } = findProductAndVariant(sku);
          const targetLot = getTargetLot(product, variant);
          const qty = sku === 'ACC-SPONGE-01' ? 2 : 1;
          const price = variant?.finalPrice || product.baseSellingPrice || 100000;
          const cost = variant?.costPrice || product.basePurchasePrice || 50000;
          const lineSub = price * qty;
          let lineDisc = 0;

          if (appliedPromo?.code === 'PROMO-HEBOH10') {
            lineDisc = Math.min(lineSub * 0.1, 25000);
          } else if (appliedPromo?.code === 'PROMO-SKINCARE15' && product.categoryId) {
            lineDisc = Math.min(lineSub * 0.15, 50000);
          }

          orderSubtotal += lineSub;
          orderDiscount += lineDisc;

          const lineNet = lineSub - lineDisc;
          const lineTax = lineNet * 0.11;

          return {
            productId: product.id,
            variantId: variant?.id || null,
            lotId: targetLot?.id || null,
            uomId: uomPcs.id,
            quantity: qty,
            unitPrice: price,
            unitCost: cost,
            discountAmount: lineDisc,
            taxRate: 11,
            taxAmount: lineTax,
            subtotal: lineNet + lineTax,
          };
        });

        if (appliedPromo?.code === 'VCH-VIP-20') {
          orderDiscount += Math.min(orderSubtotal * 0.2, 100000);
        } else if (appliedPromo?.code === 'VCH-POS-KASIR') {
          orderDiscount += 15000;
        }

        const netTaxable = Math.max(0, orderSubtotal - orderDiscount);
        const taxAmount = netTaxable * 0.11;
        const totalAmount = netTaxable + taxAmount;

        const randPm = txIdx % 4 === 0 ? pmCash : (txIdx % 4 === 1 ? pmQris : (txIdx % 4 === 2 ? pmDebitBca : pmCc));
        if (randPm.type === 'CASH') shiftCashSales += totalAmount;
        else if (randPm.type === 'EWALLET') shiftQrisSales += totalAmount;
        else if (randPm.id === pmDebitBca.id) shiftDebitSales += totalAmount;
        else shiftCcSales += totalAmount;

        const pointsEarned = !isWalkin ? Math.floor(netTaxable / 10000) : 0;

        const createdSO = await prisma.salesOrder.create({
          data: {
            organizationId,
            orderNumber: orderNum,
            outletId: outletGI.id,
            warehouseId: whGI.id,
            registerId: regGI1.id,
            posSessionId: sh.session.id,
            cashierUserId: sh.cashier.id,
            customerId: cust.id,
            salesChannelId: ch.id,
            status: 'COMPLETED',
            paymentStatus: 'PAID',
            subtotal: orderSubtotal,
            discountAmount: orderDiscount,
            taxAmount,
            totalAmount,
            paidAmount: totalAmount,
            voucherCode: appliedVoucherCode,
            loyaltyPointsEarned: pointsEarned,
            createdAt: txTime,
            lines: { create: linesData },
          },
        });

        const createdInv = await prisma.salesInvoice.create({
          data: {
            organizationId,
            outletId: outletGI.id,
            warehouseId: whGI.id,
            salesOrderId: createdSO.id,
            customerId: cust.id,
            invoiceNumber: invNum,
            invoiceDate: txTime,
            dueDate: txTime,
            status: 'PAID',
            subtotal: orderSubtotal,
            discountAmount: orderDiscount,
            taxAmount,
            totalAmount,
            paidAmount: totalAmount,
            outstandingAmount: 0,
            createdAt: txTime,
            lines: {
              create: linesData.map((l) => ({
                productId: l.productId,
                variantId: l.variantId,
                lotId: l.lotId,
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

        await prisma.salesPayment.create({
          data: {
            organizationId,
            outletId: outletGI.id,
            salesOrderId: createdSO.id,
            salesInvoiceId: createdInv.id,
            paymentMethodId: randPm.id,
            posSessionId: sh.session.id,
            cashierUserId: sh.cashier.id,
            paymentNumber: payNum,
            amount: totalAmount,
            paymentDate: txTime,
            notes: `Pembayaran kasir ${randPm.name}`,
          },
        });

        if (appliedPromo) {
          await prisma.promotionUsage.create({
            data: {
              organizationId,
              promotionId: appliedPromo.id,
              salesOrderId: createdSO.id,
              customerId: cust.id,
              discountAmount: orderDiscount,
              usedAt: txTime,
            },
          });
        }

        if (pointsEarned > 0) {
          const pt = custPointsMap.get(cust.id) || { current: cust.loyaltyPoints || 0, totalEarned: cust.totalEarnedPoints || 0 };
          pt.current += pointsEarned;
          pt.totalEarned += pointsEarned;
          custPointsMap.set(cust.id, pt);

          await prisma.loyaltyPointLedger.create({
            data: {
              organizationId,
              customerId: cust.id,
              salesOrderId: createdSO.id,
              type: 'EARN',
              points: pointsEarned,
              pointBalanceAfter: pt.current,
              tierPeriodBalanceAfter: pt.totalEarned,
              referenceDocNumber: orderNum,
              createdAt: txTime,
            },
          });
        }

        for (const line of linesData) {
          await prisma.stockMovement.create({
            data: {
              organizationId,
              warehouseId: whGI.id,
              productId: line.productId,
              variantId: line.variantId,
              lotId: line.lotId,
              movementType: 'POS_SALE',
              quantity: -line.quantity,
              unitCost: line.unitCost,
              totalCost: -(line.quantity * line.unitCost),
              referenceType: 'SALES_ORDER',
              referenceId: orderNum,
              notes: `Penjualan Kasir POS (${orderNum})`,
              actorUserId: sh.cashier.id,
              createdAt: txTime,
            },
          });
        }

        globalOrderSeq++;
      }

      if (sh.isClosed) {
        const expectedCash = 500000 + shiftCashSales;
        await prisma.posSession.update({
          where: { id: sh.session.id },
          data: {
            closingCashExpected: expectedCash,
            closingCashActual: expectedCash,
            cashDifference: 0,
          },
        });

        await prisma.posSessionPaymentSummary.createMany({
          data: [
            { posSessionId: sh.session.id, paymentMethodId: pmCash.id, expectedAmount: shiftCashSales, actualAmount: shiftCashSales, differenceAmount: 0 },
            { posSessionId: sh.session.id, paymentMethodId: pmQris.id, expectedAmount: shiftQrisSales, actualAmount: shiftQrisSales, differenceAmount: 0 },
            { posSessionId: sh.session.id, paymentMethodId: pmDebitBca.id, expectedAmount: shiftDebitSales, actualAmount: shiftDebitSales, differenceAmount: 0 },
            { posSessionId: sh.session.id, paymentMethodId: pmCc.id, expectedAmount: shiftCcSales, actualAmount: shiftCcSales, differenceAmount: 0 },
          ],
        });
      }
    }
  }

  // 7.1 PONDOK INDAH MALL 2 & TUNJUNGAN PLAZA SURABAYA (30 DAYS, 2 SHIFTS/DAY)
  console.log('🛍️ Generating 30 Days of Shift-based POS Transactions for PIM 2 and TP Surabaya (2 Shifts/day)...');
  const branchOutlets = [
    { ot: outletPIM, wh: whPIM, reg: regPIM, prefix: 'PIM', cashier1: cashierPIM, cashier2: cashierShift1, s1Base: 22, s2Base: 26 },
    { ot: outletTP, wh: whTP, reg: regTP, prefix: 'TP', cashier1: cashierShift2, cashier2: cashierShift1, s1Base: 18, s2Base: 22 },
  ];

  for (const branch of branchOutlets) {
    for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
      const isToday = daysAgo === 0;
      const currentDate = new Date(Date.now() - 86400000 * daysAgo);
      const now = new Date();

      // Shift 1 (09:00 - 15:00)
      const s1Open = new Date(currentDate);
      s1Open.setHours(9, 0, 0, 0);
      const s1Close = new Date(currentDate);
      s1Close.setHours(15, 0, 0, 0);
      const s1Tx = branch.s1Base + (daysAgo % 5);

      const isS1Past = now >= s1Close;
      const isS1Ongoing = isToday && now >= s1Open && now < s1Close;
      const s1ShouldRun = !isToday || isS1Past || isS1Ongoing;

      let ses1: any = null;
      let s1EffectiveEnd = s1Close;
      let s1ActualCount = s1Tx;

      if (s1ShouldRun) {
        if (isS1Ongoing) {
          s1EffectiveEnd = new Date(now.getTime() - 60000);
          const ratio = Math.max(0.1, (s1EffectiveEnd.getTime() - s1Open.getTime()) / (s1Close.getTime() - s1Open.getTime()));
          s1ActualCount = Math.max(2, Math.round(s1Tx * ratio));
        }

        ses1 = await prisma.posSession.create({
          data: {
            organizationId,
            outletId: branch.ot.id,
            warehouseId: branch.wh.id,
            registerId: branch.reg.id,
            cashierUserId: branch.cashier1.id,
            sessionNumber: `SES-${branch.prefix}-${currentDate.toISOString().slice(0, 10).replace(/-/g, '')}-S1`,
            status: isS1Ongoing ? 'OPEN' : 'CLOSED',
            openingCashFloat: 300000,
            openedAt: s1Open,
            closedAt: isS1Ongoing ? null : s1Close,
            closingNotes: isS1Ongoing ? null : `Shift 1 ${branch.ot.name} selesai & direkonsiliasi.`,
          },
        });
      }

      // Shift 2 (15:00 - 21:30)
      const s2Open = new Date(currentDate);
      s2Open.setHours(15, 0, 0, 0);
      const s2Close = new Date(currentDate);
      s2Close.setHours(21, 30, 0, 0);
      const s2Tx = branch.s2Base + (daysAgo % 6);

      const isS2Past = now >= s2Close;
      const isS2Ongoing = isToday && now >= s2Open && now < s2Close;
      const s2ShouldRun = !isToday || isS2Past || isS2Ongoing;

      let ses2: any = null;
      let s2EffectiveEnd = s2Close;
      let s2ActualCount = s2Tx;

      if (s2ShouldRun) {
        if (isS2Ongoing) {
          s2EffectiveEnd = new Date(now.getTime() - 60000);
          const ratio = Math.max(0.1, (s2EffectiveEnd.getTime() - s2Open.getTime()) / (s2Close.getTime() - s2Open.getTime()));
          s2ActualCount = Math.max(2, Math.round(s2Tx * ratio));
        }

        ses2 = await prisma.posSession.create({
          data: {
            organizationId,
            outletId: branch.ot.id,
            warehouseId: branch.wh.id,
            registerId: branch.reg.id,
            cashierUserId: branch.cashier2.id,
            sessionNumber: `SES-${branch.prefix}-${currentDate.toISOString().slice(0, 10).replace(/-/g, '')}-S2`,
            status: isS2Ongoing ? 'OPEN' : 'CLOSED',
            openingCashFloat: 300000,
            openedAt: s2Open,
            closedAt: isS2Ongoing ? null : s2Close,
            closingNotes: isS2Ongoing ? null : `Shift 2 ${branch.ot.name} selesai & direkonsiliasi.`,
          },
        });
      }

      const branchShifts: any[] = [];
      if (ses1) {
        branchShifts.push({ session: ses1, cashier: branch.cashier1, count: s1ActualCount, openTime: s1Open, closeTime: s1EffectiveEnd, isClosed: !isS1Ongoing });
      }
      if (ses2) {
        branchShifts.push({ session: ses2, cashier: branch.cashier2, count: s2ActualCount, openTime: s2Open, closeTime: s2EffectiveEnd, isClosed: !isS2Ongoing });
      }

      for (const sh of branchShifts) {
        let shiftCashSales = 0;
        let shiftQrisSales = 0;
        let shiftCardSales = 0;

        for (let txIdx = 1; txIdx <= sh.count; txIdx++) {
          const orderNum = `SO-${branch.prefix}-${String(globalOrderSeq).padStart(6, '0')}`;
          const invNum = `INV-${branch.prefix}-${String(globalOrderSeq).padStart(6, '0')}`;
          const payNum = `PAY-${branch.prefix}-${String(globalOrderSeq).padStart(6, '0')}`;

          const durMs = Math.max(60000, sh.closeTime.getTime() - sh.openTime.getTime());
          const txTime = new Date(sh.openTime.getTime() + Math.round((txIdx / (sh.count + 1)) * durMs));
          if (txTime > now) continue;

          const isWalkin = txIdx % 3 === 0;
          const cust = isWalkin ? custWalkin : memberCustomers[txIdx % memberCustomers.length] || custWalkin;

          const basketSkus = (popularBaskets[(daysAgo + txIdx) % popularBaskets.length] || popularBaskets[0])!;
          let orderSubtotal = 0;
          let orderDiscount = 0;

          const linesData = basketSkus.map((sku) => {
            const { product, variant } = findProductAndVariant(sku);
            const targetLot = getTargetLot(product, variant);
            const qty = 1;
            const price = variant?.finalPrice || product.baseSellingPrice || 100000;
            const cost = variant?.costPrice || product.basePurchasePrice || 50000;
            const lineSub = price * qty;
            orderSubtotal += lineSub;
            const lineTax = lineSub * 0.11;

            return {
              productId: product.id,
              variantId: variant?.id || null,
              lotId: targetLot?.id || null,
              uomId: uomPcs.id,
              quantity: qty,
              unitPrice: price,
              unitCost: cost,
              discountAmount: 0,
              taxRate: 11,
              taxAmount: lineTax,
              subtotal: lineSub + lineTax,
            };
          });

          const netTaxable = Math.max(0, orderSubtotal - orderDiscount);
          const taxAmount = netTaxable * 0.11;
          const totalAmount = netTaxable + taxAmount;

          const randPm = txIdx % 3 === 0 ? pmQris : (txIdx % 3 === 1 ? pmDebitBca : pmCash);
          if (randPm.type === 'CASH') shiftCashSales += totalAmount;
          else if (randPm.type === 'EWALLET') shiftQrisSales += totalAmount;
          else shiftCardSales += totalAmount;

          const pointsEarned = !isWalkin ? Math.floor(netTaxable / 10000) : 0;

          const createdSO = await prisma.salesOrder.create({
            data: {
              organizationId,
              orderNumber: orderNum,
              outletId: branch.ot.id,
              warehouseId: branch.wh.id,
              registerId: branch.reg.id,
              posSessionId: sh.session.id,
              cashierUserId: sh.cashier.id,
              customerId: cust.id,
              salesChannelId: chStore.id,
              orderType: 'POS_DIRECT',
              status: 'COMPLETED',
              paymentStatus: 'PAID',
              subtotal: orderSubtotal,
              discountAmount: orderDiscount,
              taxAmount,
              totalAmount,
              paidAmount: totalAmount,
              loyaltyPointsEarned: pointsEarned,
              createdAt: txTime,
              lines: { create: linesData },
            },
          });

          const createdInv = await prisma.salesInvoice.create({
            data: {
              organizationId,
              outletId: branch.ot.id,
              warehouseId: branch.wh.id,
              salesOrderId: createdSO.id,
              customerId: cust.id,
              invoiceNumber: invNum,
              invoiceDate: txTime,
              dueDate: txTime,
              status: 'PAID',
              subtotal: orderSubtotal,
              discountAmount: orderDiscount,
              taxAmount,
              totalAmount,
              paidAmount: totalAmount,
              outstandingAmount: 0,
              createdAt: txTime,
              lines: {
                create: linesData.map((l) => ({
                  productId: l.productId,
                  variantId: l.variantId,
                  lotId: l.lotId,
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

          await prisma.salesPayment.create({
            data: {
              organizationId,
              outletId: branch.ot.id,
              salesOrderId: createdSO.id,
              salesInvoiceId: createdInv.id,
              paymentMethodId: randPm.id,
              posSessionId: sh.session.id,
              cashierUserId: sh.cashier.id,
              paymentNumber: payNum,
              amount: totalAmount,
              paymentDate: txTime,
              notes: `Pembayaran ${branch.ot.name} (${randPm.name})`,
            },
          });

          if (pointsEarned > 0) {
            const pt = custPointsMap.get(cust.id) || { current: cust.loyaltyPoints || 0, totalEarned: cust.totalEarnedPoints || 0 };
            pt.current += pointsEarned;
            pt.totalEarned += pointsEarned;
            custPointsMap.set(cust.id, pt);

            await prisma.loyaltyPointLedger.create({
              data: {
                organizationId,
                customerId: cust.id,
                salesOrderId: createdSO.id,
                type: 'EARN',
                points: pointsEarned,
                pointBalanceAfter: pt.current,
                tierPeriodBalanceAfter: pt.totalEarned,
                referenceDocNumber: orderNum,
                createdAt: txTime,
              },
            });
          }

          for (const line of linesData) {
            await prisma.stockMovement.create({
              data: {
                organizationId,
                warehouseId: branch.wh.id,
                productId: line.productId,
                variantId: line.variantId,
                lotId: line.lotId,
                movementType: 'POS_SALE',
                quantity: -line.quantity,
                unitCost: line.unitCost,
                totalCost: -(line.quantity * line.unitCost),
                referenceType: 'SALES_ORDER',
                referenceId: orderNum,
                notes: `Penjualan Kasir ${branch.ot.name}`,
                actorUserId: sh.cashier.id,
                createdAt: txTime,
              },
            });
          }

          globalOrderSeq++;
        }

        if (sh.isClosed) {
          const expectedCash = 300000 + shiftCashSales;
          await prisma.posSession.update({
            where: { id: sh.session.id },
            data: {
              closingCashExpected: expectedCash,
              closingCashActual: expectedCash,
              cashDifference: 0,
            },
          });

          await prisma.posSessionPaymentSummary.createMany({
            data: [
              { posSessionId: sh.session.id, paymentMethodId: pmCash.id, expectedAmount: shiftCashSales, actualAmount: shiftCashSales, differenceAmount: 0 },
              { posSessionId: sh.session.id, paymentMethodId: pmQris.id, expectedAmount: shiftQrisSales, actualAmount: shiftQrisSales, differenceAmount: 0 },
              { posSessionId: sh.session.id, paymentMethodId: pmDebitBca.id, expectedAmount: shiftCardSales, actualAmount: shiftCardSales, differenceAmount: 0 },
            ],
          });
        }
      }
    }
  }

  // Synchronize customer cumulative loyalty points balance
  console.log('💎 Synchronizing Customer Loyalty Points with Transaction Ledger...');
  for (const [custId, pts] of custPointsMap.entries()) {
    await prisma.customer.update({
      where: { id: custId },
      data: {
        loyaltyPoints: pts.current,
        totalEarnedPoints: pts.totalEarned,
        redeemablePoints: pts.current,
      },
    });
  }

  // 8. REFUNDS, RETURNS & VOIDED ORDERS (FULL REFUND & PARTIAL REFUND SHOWCASE)
  console.log('🔄 Seeding POS Full Refund, Partial Refund & Voided Order Demonstrations...');

  // 8.1 FULL REFUND EXAMPLES (Status: REFUNDED, 100% SalesReturn + CreditNote + POS_RETURN Restock)
  const fullRefundCases = [
    {
      ot: outletGI,
      wh: whGI,
      reg: regGI1,
      cashier: cashierShift1,
      cust: memberCustomers[0] || custWalkin,
      daysAgo: 4,
      reason: 'Pelanggan membatalkan pesanan (Full Refund - Produk masih segel utuh)',
      items: [{ sku: 'SKT-CERAMIDE-30G', qty: 2 }, { sku: 'SMT-NIACIN-20ML', qty: 1 }],
      pm: pmCash,
    },
    {
      ot: outletPIM,
      wh: whPIM,
      reg: regPIM,
      cashier: cashierPIM,
      cust: memberCustomers[1] || custWalkin,
      daysAgo: 8,
      reason: 'Kemasan rusak saat serah terima barang (Full Refund oleh Supervisor)',
      items: [{ sku: 'MAY-STAY-117', qty: 2 }, { sku: 'MAY-LASH-SEN', qty: 1 }],
      pm: pmQris,
    },
    {
      ot: outletTP,
      wh: whTP,
      reg: regTP,
      cashier: cashierShift2,
      cust: memberCustomers[2] || custWalkin,
      daysAgo: 12,
      reason: 'Salah beli seluruh item varian paket kado (Full Refund)',
      items: [{ sku: 'SKT-SUNSCREEN-30', qty: 2 }, { sku: 'ACC-BRUSH-SET', qty: 1 }],
      pm: pmDebitBca,
    },
  ];

  for (const [fIdx, fr] of fullRefundCases.entries()) {
    const txDate = new Date(Date.now() - 86400000 * fr.daysAgo);
    const returnDate = new Date(Date.now() - 86400000 * (fr.daysAgo - 1));
    const orderNum = `SO-${fr.ot.code}-REFUND-FULL-${String(fIdx + 1).padStart(3, '0')}`;
    const invNum = `INV-${fr.ot.code}-REFUND-FULL-${String(fIdx + 1).padStart(3, '0')}`;
    const retNum = `RET-${fr.ot.code}-FULL-${String(fIdx + 1).padStart(3, '0')}`;
    const cnNum = `CN-${fr.ot.code}-FULL-${String(fIdx + 1).padStart(3, '0')}`;

    let subtotal = 0;
    const orderLines = fr.items.map((it) => {
      const { product, variant } = findProductAndVariant(it.sku);
      const targetLot = getTargetLot(product, variant);
      const price = variant?.finalPrice || product.baseSellingPrice || 100000;
      const cost = variant?.costPrice || product.basePurchasePrice || 50000;
      const lineSub = price * it.qty;
      subtotal += lineSub;
      const tax = lineSub * 0.11;
      return {
        productId: product.id,
        variantId: variant?.id || null,
        lotId: targetLot?.id || null,
        uomId: uomPcs.id,
        quantity: it.qty,
        unitPrice: price,
        unitCost: cost,
        taxRate: 11,
        taxAmount: tax,
        subtotal: lineSub + tax,
      };
    });

    const taxAmount = subtotal * 0.11;
    const totalAmount = subtotal + taxAmount;

    // Create Initial Sales Order (Marked as REFUNDED)
    const refundSO = await prisma.salesOrder.create({
      data: {
        organizationId,
        orderNumber: orderNum,
        outletId: fr.ot.id,
        warehouseId: fr.wh.id,
        registerId: fr.reg.id,
        posSessionId: b2bSession.id,
        cashierUserId: fr.cashier.id,
        customerId: fr.cust.id,
        salesChannelId: chStore.id,
        orderType: 'POS_DIRECT',
        status: 'REFUNDED',
        paymentStatus: 'PAID',
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount: totalAmount,
        createdAt: txDate,
        lines: { create: orderLines },
      },
      include: { lines: true },
    });

    // Create Sales Invoice (Paid)
    const createdInv = await prisma.salesInvoice.create({
      data: {
        organizationId,
        outletId: fr.ot.id,
        warehouseId: fr.wh.id,
        salesOrderId: refundSO.id,
        customerId: fr.cust.id,
        invoiceNumber: invNum,
        invoiceDate: txDate,
        dueDate: txDate,
        status: 'PAID',
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount: totalAmount,
        outstandingAmount: 0,
        createdAt: txDate,
        lines: {
          create: orderLines.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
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

    await prisma.salesPayment.create({
      data: {
        organizationId,
        outletId: fr.ot.id,
        salesOrderId: refundSO.id,
        salesInvoiceId: createdInv.id,
        paymentMethodId: fr.pm.id,
        posSessionId: b2bSession.id,
        cashierUserId: fr.cashier.id,
        paymentNumber: `PAY-RET-ORIG-${String(fIdx + 1).padStart(4, '0')}`,
        amount: totalAmount,
        paymentDate: txDate,
        notes: `Pembayaran awal transaksi kasir (${fr.pm.name})`,
      },
    });

    // Initial Stock Movement OUT
    for (const line of orderLines) {
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: fr.wh.id,
          productId: line.productId,
          variantId: line.variantId,
          lotId: line.lotId,
          movementType: 'POS_SALE',
          quantity: -line.quantity,
          unitCost: line.unitCost,
          totalCost: -(line.quantity * line.unitCost),
          referenceType: 'SALES_ORDER',
          referenceId: orderNum,
          notes: `Penjualan Kasir POS (${orderNum})`,
          actorUserId: fr.cashier.id,
          createdAt: txDate,
        },
      });
    }

    // Process Full Sales Return (100% refund amount)
    await prisma.salesReturn.create({
      data: {
        organizationId,
        outletId: fr.ot.id,
        warehouseId: fr.wh.id,
        salesOrderId: refundSO.id,
        posSessionId: b2bSession.id,
        cashierUserId: fr.cashier.id,
        returnNumber: retNum,
        returnDate,
        reason: fr.reason,
        refundAmount: totalAmount,
        refundPaymentMethodId: fr.pm.id,
        authorizedBySupervisorId: supervisorUser.id,
        status: 'COMPLETED',
        notes: `Full refund 100% disetujui supervisor (${fr.pm.name})`,
        createdAt: returnDate,
        lines: {
          create: refundSO.lines.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
            uomId: l.uomId,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            subtotal: l.subtotal,
          })),
        },
      },
    });

    // Credit Note for Full Refund
    await prisma.creditNote.create({
      data: {
        organizationId,
        outletId: fr.ot.id,
        customerId: fr.cust.id,
        creditNoteNumber: cnNum,
        creditDate: returnDate,
        reason: fr.reason,
        subtotal,
        taxAmount,
        totalAmount,
        appliedAmount: totalAmount,
        remainingAmount: 0,
        status: 'REFUNDED',
        approvedBySupervisorId: supervisorUser.id,
        notes: `Nota Kredit Full Refund ${orderNum}`,
        createdAt: returnDate,
        lines: {
          create: refundSO.lines.map((l) => ({
            productId: l.productId,
            description: `Full Refund: Produk Dikembalikan`,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            taxRate: 11,
            taxAmount: l.taxAmount,
            subtotal: l.subtotal,
          })),
        },
      },
    });

    // Restock Movement (POS_RETURN)
    for (const l of refundSO.lines) {
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: fr.wh.id,
          productId: l.productId,
          variantId: l.variantId,
          lotId: l.lotId,
          movementType: 'POS_RETURN',
          quantity: l.quantity,
          unitCost: l.unitCost,
          totalCost: l.quantity * l.unitCost,
          referenceType: 'SALES_RETURN',
          referenceId: retNum,
          notes: `Restock Full Refund POS (${retNum})`,
          actorUserId: supervisorUser.id,
          createdAt: returnDate,
        },
      });
    }
  }

  // 8.2 PARTIAL REFUND EXAMPLES (Order remains COMPLETED, SalesReturn only for returned items)
  const partialRefundCases = [
    {
      ot: outletGI,
      wh: whGI,
      reg: regGI1,
      cashier: cashierShift1,
      cust: memberCustomers[3] || custWalkin,
      daysAgo: 6,
      reason: 'Retur 1 pcs Avoskin Toner karena alergi tipe kulit (Partial Refund 1 item)',
      allPurchased: [{ sku: 'AVO-TONER-100', qty: 2 }, { sku: 'SKT-CERAMIDE-30G', qty: 1 }],
      returnedSku: 'AVO-TONER-100',
      returnedQty: 1,
      pm: pmCash,
    },
    {
      ot: outletGI,
      wh: whGI,
      reg: regGI1,
      cashier: cashierShift2,
      cust: memberCustomers[4] || custWalkin,
      daysAgo: 10,
      reason: 'Retur 1 pcs Wardah Lipstick salah shade warna (Partial Refund 1 item)',
      allPurchased: [{ sku: 'WRD-LIP-01', qty: 3 }, { sku: 'SMT-CUSHION-02', qty: 1 }],
      returnedSku: 'WRD-LIP-01',
      returnedQty: 1,
      pm: pmQris,
    },
    {
      ot: outletPIM,
      wh: whPIM,
      reg: regPIM,
      cashier: cashierPIM,
      cust: memberCustomers[5] || custWalkin,
      daysAgo: 14,
      reason: 'Retur 1 pcs Maybelline Mascara kemasan cacat pabrik (Partial Refund)',
      allPurchased: [{ sku: 'MAY-LASH-SEN', qty: 2 }, { sku: 'ACC-SPONGE-01', qty: 2 }],
      returnedSku: 'MAY-LASH-SEN',
      returnedQty: 1,
      pm: pmCash,
    },
    {
      ot: outletTP,
      wh: whTP,
      reg: regTP,
      cashier: cashierShift2,
      cust: memberCustomers[6] || custWalkin,
      daysAgo: 18,
      reason: 'Retur 1 pcs Wardah Hydra Gel kelebihan beli (Partial Refund)',
      allPurchased: [{ sku: 'WRD-HYDRA-GEL', qty: 2 }, { sku: 'BIO-SUN-50G', qty: 1 }],
      returnedSku: 'WRD-HYDRA-GEL',
      returnedQty: 1,
      pm: pmDebitBca,
    },
  ];

  for (const [pIdx, pr] of partialRefundCases.entries()) {
    const txDate = new Date(Date.now() - 86400000 * pr.daysAgo);
    const returnDate = new Date(Date.now() - 86400000 * (pr.daysAgo - 1));
    const orderNum = `SO-${pr.ot.code}-REFUND-PARTIAL-${String(pIdx + 1).padStart(3, '0')}`;
    const invNum = `INV-${pr.ot.code}-REFUND-PARTIAL-${String(pIdx + 1).padStart(3, '0')}`;
    const retNum = `RET-${pr.ot.code}-PARTIAL-${String(pIdx + 1).padStart(3, '0')}`;
    const cnNum = `CN-${pr.ot.code}-PARTIAL-${String(pIdx + 1).padStart(3, '0')}`;

    let totalSub = 0;
    const orderLines = pr.allPurchased.map((it) => {
      const { product, variant } = findProductAndVariant(it.sku);
      const targetLot = getTargetLot(product, variant);
      const price = variant?.finalPrice || product.baseSellingPrice || 100000;
      const cost = variant?.costPrice || product.basePurchasePrice || 50000;
      const lineSub = price * it.qty;
      totalSub += lineSub;
      const tax = lineSub * 0.11;
      return {
        productId: product.id,
        variantId: variant?.id || null,
        lotId: targetLot?.id || null,
        uomId: uomPcs.id,
        quantity: it.qty,
        unitPrice: price,
        unitCost: cost,
        taxRate: 11,
        taxAmount: tax,
        subtotal: lineSub + tax,
      };
    });

    const taxAmount = totalSub * 0.11;
    const totalAmount = totalSub + taxAmount;

    // Create Initial Sales Order (COMPLETED)
    const partialSO = await prisma.salesOrder.create({
      data: {
        organizationId,
        orderNumber: orderNum,
        outletId: pr.ot.id,
        warehouseId: pr.wh.id,
        registerId: pr.reg.id,
        posSessionId: b2bSession.id,
        cashierUserId: pr.cashier.id,
        customerId: pr.cust.id,
        salesChannelId: chStore.id,
        orderType: 'POS_DIRECT',
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        subtotal: totalSub,
        taxAmount,
        totalAmount,
        paidAmount: totalAmount,
        createdAt: txDate,
        lines: { create: orderLines },
      },
      include: { lines: true },
    });

    // Create Sales Invoice (PAID)
    const createdInv = await prisma.salesInvoice.create({
      data: {
        organizationId,
        outletId: pr.ot.id,
        warehouseId: pr.wh.id,
        salesOrderId: partialSO.id,
        customerId: pr.cust.id,
        invoiceNumber: invNum,
        invoiceDate: txDate,
        dueDate: txDate,
        status: 'PAID',
        subtotal: totalSub,
        taxAmount,
        totalAmount,
        paidAmount: totalAmount,
        outstandingAmount: 0,
        createdAt: txDate,
        lines: {
          create: orderLines.map((l) => ({
            productId: l.productId,
            variantId: l.variantId,
            lotId: l.lotId,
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

    await prisma.salesPayment.create({
      data: {
        organizationId,
        outletId: pr.ot.id,
        salesOrderId: partialSO.id,
        salesInvoiceId: createdInv.id,
        paymentMethodId: pr.pm.id,
        posSessionId: b2bSession.id,
        cashierUserId: pr.cashier.id,
        paymentNumber: `PAY-PARTIAL-ORIG-${String(pIdx + 1).padStart(4, '0')}`,
        amount: totalAmount,
        paymentDate: txDate,
        notes: `Pembayaran kasir awal partial return (${pr.pm.name})`,
      },
    });

    // Stock Movement OUT
    for (const line of orderLines) {
      await prisma.stockMovement.create({
        data: {
          organizationId,
          warehouseId: pr.wh.id,
          productId: line.productId,
          variantId: line.variantId,
          lotId: line.lotId,
          movementType: 'POS_SALE',
          quantity: -line.quantity,
          unitCost: line.unitCost,
          totalCost: -(line.quantity * line.unitCost),
          referenceType: 'SALES_ORDER',
          referenceId: orderNum,
          notes: `Penjualan Kasir POS (${orderNum})`,
          actorUserId: pr.cashier.id,
          createdAt: txDate,
        },
      });
    }

    // Calculate Partial Refund Amount
    const { product: retProd, variant: retVariant } = findProductAndVariant(pr.returnedSku);
    const retLine = partialSO.lines.find((l) => l.productId === retProd.id && (!retVariant || l.variantId === retVariant.id)) || partialSO.lines[0];
    const retUnitPrice = retVariant?.finalPrice || retProd.baseSellingPrice || 75000;
    const retCostPrice = retVariant?.costPrice || retProd.basePurchasePrice || 50000;
    const retSubtotal = retUnitPrice * pr.returnedQty;
    const retTax = retSubtotal * 0.11;
    const partialRefundAmount = retSubtotal + retTax;

    // Process Partial Sales Return
    await prisma.salesReturn.create({
      data: {
        organizationId,
        outletId: pr.ot.id,
        warehouseId: pr.wh.id,
        salesOrderId: partialSO.id,
        posSessionId: b2bSession.id,
        cashierUserId: pr.cashier.id,
        returnNumber: retNum,
        returnDate,
        reason: pr.reason,
        refundAmount: partialRefundAmount,
        refundPaymentMethodId: pr.pm.id,
        authorizedBySupervisorId: supervisorUser.id,
        status: 'COMPLETED',
        notes: `Partial refund disetujui supervisor (${pr.returnedQty}x ${retProd.name})`,
        createdAt: returnDate,
        lines: {
          create: [
            {
              productId: retProd.id,
              variantId: retVariant?.id || null,
              lotId: retLine?.lotId || null,
              uomId: uomPcs.id,
              quantity: pr.returnedQty,
              unitPrice: retUnitPrice,
              subtotal: partialRefundAmount,
            },
          ],
        },
      },
    });

    // Partial Credit Note
    await prisma.creditNote.create({
      data: {
        organizationId,
        outletId: pr.ot.id,
        customerId: pr.cust.id,
        creditNoteNumber: cnNum,
        creditDate: returnDate,
        reason: pr.reason,
        subtotal: retSubtotal,
        taxAmount: retTax,
        totalAmount: partialRefundAmount,
        appliedAmount: partialRefundAmount,
        remainingAmount: 0,
        status: 'REFUNDED',
        approvedBySupervisorId: supervisorUser.id,
        notes: `Nota Kredit Partial Refund ${orderNum}`,
        createdAt: returnDate,
        lines: {
          create: [
            {
              productId: retProd.id,
              description: `Partial Refund (${pr.returnedQty}x ${retProd.name})`,
              quantity: pr.returnedQty,
              unitPrice: retUnitPrice,
              taxRate: 11,
              taxAmount: retTax,
              subtotal: partialRefundAmount,
            },
          ],
        },
      },
    });

    // Partial Restock Movement (POS_RETURN)
    await prisma.stockMovement.create({
      data: {
        organizationId,
        warehouseId: pr.wh.id,
        productId: retProd.id,
        variantId: retVariant?.id || null,
        lotId: retLine?.lotId || null,
        movementType: 'POS_RETURN',
        quantity: pr.returnedQty,
        unitCost: retCostPrice,
        totalCost: pr.returnedQty * retCostPrice,
        referenceType: 'SALES_RETURN',
        referenceId: retNum,
        notes: `Restock Partial Refund POS (${retNum})`,
        actorUserId: supervisorUser.id,
        createdAt: returnDate,
      },
    });
  }

  // 8.3 VOIDED SALES SHOWCASE (Status: VOIDED with Supervisor Override)
  const voidCases = [
    { ot: outletGI, wh: whGI, reg: regGI1, cashier: cashierShift1, daysAgo: 3, reason: 'Salah input metode pembayaran oleh kasir, dibatalkan supervisor' },
    { ot: outletPIM, wh: whPIM, reg: regPIM, cashier: cashierPIM, daysAgo: 7, reason: 'Pelanggan lupa bawa dompet & kartu, transaksi di-void kasir' },
  ];

  for (const [vIdx, vc] of voidCases.entries()) {
    const txDate = new Date(Date.now() - 86400000 * vc.daysAgo);
    const orderNum = `SO-${vc.ot.code}-VOID-${String(vIdx + 1).padStart(3, '0')}`;
    const invNum = `INV-${vc.ot.code}-VOID-${String(vIdx + 1).padStart(3, '0')}`;
    const prod = (products[vIdx % products.length] || products[0])!;
    const v = prod.variants?.[0];
    const targetLot = v?.lots?.[0] || prod.lots?.[0];
    const price = v?.finalPrice || prod.baseSellingPrice || 100000;
    const cost = v?.costPrice || prod.basePurchasePrice || 50000;

    const createdSO = await prisma.salesOrder.create({
      data: {
        organizationId,
        orderNumber: orderNum,
        outletId: vc.ot.id,
        warehouseId: vc.wh.id,
        registerId: vc.reg.id,
        posSessionId: b2bSession.id,
        cashierUserId: vc.cashier.id,
        customerId: custWalkin.id,
        salesChannelId: chStore.id,
        orderType: 'POS_DIRECT',
        status: 'VOIDED',
        paymentStatus: 'UNPAID',
        subtotal: price,
        taxAmount: price * 0.11,
        totalAmount: price * 1.11,
        paidAmount: 0,
        voidReason: vc.reason,
        voidedById: supervisorUser.id,
        createdAt: txDate,
        lines: {
          create: [
            {
              productId: prod.id,
              variantId: v?.id || null,
              lotId: targetLot?.id || null,
              uomId: uomPcs.id,
              quantity: 1,
              unitPrice: price,
              unitCost: cost,
              taxRate: 11,
              taxAmount: price * 0.11,
              subtotal: price * 1.11,
            },
          ],
        },
      },
    });

    await prisma.salesInvoice.create({
      data: {
        organizationId,
        outletId: vc.ot.id,
        warehouseId: vc.wh.id,
        salesOrderId: createdSO.id,
        customerId: custWalkin.id,
        invoiceNumber: invNum,
        invoiceDate: txDate,
        dueDate: txDate,
        status: 'VOIDED',
        subtotal: price,
        taxAmount: price * 0.11,
        totalAmount: price * 1.11,
        paidAmount: 0,
        outstandingAmount: 0,
        createdAt: txDate,
        lines: {
          create: [
            {
              productId: prod.id,
              variantId: v?.id || null,
              lotId: targetLot?.id || null,
              uomId: uomPcs.id,
              quantity: 1,
              unitPrice: price,
              taxRate: 11,
              taxAmount: price * 0.11,
              subtotal: price * 1.11,
            },
          ],
        },
      },
    });
  }

  // 9. RE-CALCULATE ACCURATE STOCK BALANCES FROM IMMUTABLE MOVEMENTS LEDGER
  console.log('🔄 Re-calculating Stock Balance on hand from immutable ledger...');
  await prisma.stockBalance.deleteMany({ where: { organizationId } });

  const allSeedMovements = await prisma.stockMovement.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'asc' },
  });

  const seedBalanceMap = new Map<string, {
    warehouseId: string;
    productId: string;
    variantId: string | null;
    lotId: string | null;
    qtyOnHand: number;
    avgCost: number;
  }>();

  for (const m of allSeedMovements) {
    const key = `${m.warehouseId}_${m.productId}_${m.variantId || 'null'}_${m.lotId || 'null'}`;
    let item = seedBalanceMap.get(key);
    if (!item) {
      item = {
        warehouseId: m.warehouseId,
        productId: m.productId,
        variantId: m.variantId || null,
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
          organizationId,
          warehouseId: b.warehouseId,
          productId: b.productId,
          variantId: b.variantId,
          lotId: b.lotId,
          qtyOnHand: b.qtyOnHand,
          qtyReserved: 0,
          qtyAvailable: b.qtyOnHand,
          avgCost: b.avgCost,
        },
      });
    }
  }

  // 10. SEED DEMO POS CARTS & STOCK RESERVATIONS (Held and active carts)
  console.log('🛒 Seeding Active & Held POS Carts & Stock Reservations...');
  const latestSession = (await prisma.posSession.findFirst({
    where: { organizationId, outletId: outletGI.id },
    orderBy: { createdAt: 'desc' },
  })) || b2bSession;

  const cartProd1 = products.find((p) => p.sku === 'SKT-CERAMIDE-GEL') || products[0]!;
  const cartVar1 = cartProd1.variants?.[0];
  const cartLot1 = cartVar1?.lots?.[0] || cartProd1.lots?.[0];
  const cartPrice1 = cartVar1?.finalPrice || cartProd1.baseSellingPrice || 139000;

  const cartProd2 = products.find((p) => p.sku === 'SMT-NIACIN-20ML') || (products[1] || products[0])!;
  const cartVar2 = cartProd2.variants?.[0];
  const cartLot2 = cartVar2?.lots?.[0] || cartProd2.lots?.[0];
  const cartPrice2 = cartVar2?.finalPrice || cartProd2.baseSellingPrice || 119000;

  const demoCart = await prisma.posCart.create({
    data: {
      organizationId,
      outletId: outletGI.id,
      warehouseId: whGI.id,
      registerId: regGI1.id,
      cashierUserId: cashierShift1.id,
      posSessionId: latestSession.id,
      customerId: custWalkin.id,
      salesChannelId: chStore.id,
      cartNumber: 'CART-GI-HOLD-001',
      status: 'HOLD',
      notes: 'Customer hold cart for additional item pickup',
      lines: {
        create: [
          {
            productId: cartProd1.id,
            variantId: cartVar1?.id || null,
            lotId: cartLot1?.id || null,
            uomId: uomPcs.id,
            quantity: 1,
            unitPrice: cartPrice1,
            taxRate: 11,
            taxAmount: cartPrice1 * 0.11,
            subtotal: cartPrice1 * 1.11,
          },
          {
            productId: cartProd2.id,
            variantId: cartVar2?.id || null,
            lotId: cartLot2?.id || null,
            uomId: uomPcs.id,
            quantity: 1,
            unitPrice: cartPrice2,
            taxRate: 11,
            taxAmount: cartPrice2 * 0.11,
            subtotal: cartPrice2 * 1.11,
          },
        ],
      },
    },
  });

  await prisma.stockReservation.create({
    data: {
      organizationId,
      warehouseId: whGI.id,
      productId: cartProd1.id,
      variantId: cartVar1?.id || null,
      lotId: cartLot1?.id || null,
      cartId: demoCart.id,
      cashierUserId: cashierShift1.id,
      qtyReserved: 1,
      expiresAt: new Date(Date.now() + 3600000),
      status: 'ACTIVE',
    },
  });

  const reservedSb = await prisma.stockBalance.findFirst({
    where: {
      organizationId,
      warehouseId: whGI.id,
      productId: cartProd1.id,
      variantId: cartVar1?.id || null,
      lotId: cartLot1?.id || null,
    },
  });
  if (reservedSb) {
    await prisma.stockBalance.update({
      where: { id: reservedSb.id },
      data: {
        qtyReserved: reservedSb.qtyReserved + 1,
        qtyAvailable: Math.max(0, reservedSb.qtyOnHand - (reservedSb.qtyReserved + 1)),
      },
    });
  }

  // 11. SEED SALES RETURNS & CREDIT NOTES (With supervisor approval)
  console.log('🔄 Seeding Sales Returns & Customer Credit Notes...');
  const sampleOrderForReturn = await prisma.salesOrder.findFirst({
    where: { organizationId, outletId: outletGI.id },
    include: { lines: true },
  });

  if (sampleOrderForReturn && sampleOrderForReturn.lines.length > 0) {
    const retLine = sampleOrderForReturn.lines[0]!;
    await prisma.salesReturn.create({
      data: {
        organizationId,
        outletId: outletGI.id,
        warehouseId: whGI.id,
        salesOrderId: sampleOrderForReturn.id,
        posSessionId: sampleOrderForReturn.posSessionId,
        cashierUserId: sampleOrderForReturn.cashierUserId,
        returnNumber: 'RET-202609-0001',
        returnDate: new Date(),
        reason: 'Barang tidak cocok shade warna (Kemasan masih utuh segel pabrik)',
        refundAmount: retLine.subtotal,
        status: 'COMPLETED',
        refundPaymentMethodId: pmCash.id,
        authorizedBySupervisorId: supervisorUser.id,
        lines: {
          create: [
            {
              productId: retLine.productId,
              variantId: retLine.variantId || null,
              lotId: retLine.lotId,
              uomId: retLine.uomId,
              quantity: 1,
              unitPrice: retLine.unitPrice,
              subtotal: retLine.subtotal,
            },
          ],
        },
      },
    });

    // Stock masuk kembali ke gudang akibat retur penjualan
    const returnedProd = products.find((p) => p.id === retLine.productId);
    const returnedVariant = returnedProd?.variants?.find((v) => v.id === retLine.variantId);
    const returnUnitCost = returnedVariant?.costPrice || returnedProd?.basePurchasePrice || retLine.unitPrice * 0.6;
    await prisma.stockMovement.create({
      data: {
        organizationId,
        warehouseId: whGI.id,
        productId: retLine.productId,
        variantId: retLine.variantId || null,
        lotId: retLine.lotId,
        movementType: 'POS_RETURN',
        quantity: 1,
        unitCost: returnUnitCost,
        totalCost: returnUnitCost,
        referenceType: 'SALES_RETURN',
        referenceId: 'RET-202609-0001',
        notes: 'Pengembalian barang dari pelanggan (retur kasir)',
        actorUserId: supervisorUser.id,
        createdAt: new Date(),
      },
    });

    // Update StockBalance untuk produk yang diretur
    const existingBalance = await prisma.stockBalance.findFirst({
      where: {
        organizationId,
        warehouseId: whGI.id,
        productId: retLine.productId,
        variantId: retLine.variantId || null,
        lotId: retLine.lotId,
      },
    });
    if (existingBalance) {
      await prisma.stockBalance.update({
        where: { id: existingBalance.id },
        data: {
          qtyOnHand: existingBalance.qtyOnHand + 1,
          qtyAvailable: existingBalance.qtyAvailable + 1,
        },
      });
    } else {
      await prisma.stockBalance.create({
        data: {
          organizationId,
          warehouseId: whGI.id,
          productId: retLine.productId,
          variantId: retLine.variantId || null,
          lotId: retLine.lotId,
          qtyOnHand: 1,
          qtyReserved: 0,
          qtyAvailable: 1,
          avgCost: returnUnitCost,
        },
      });
    }

    const b2bCust = (b2bCustomers[0] || customers[0])!;
    const sampleB2bInvoice = await prisma.salesInvoice.findFirst({
      where: { organizationId, customerId: b2bCust.id },
    });

    await prisma.creditNote.create({
      data: {
        organizationId,
        outletId: outletGI.id,
        customerId: b2bCust.id,
        salesInvoiceId: sampleB2bInvoice?.id || null,
        creditNoteNumber: 'CN-202609-0001',
        creditDate: new Date(),
        reason: 'Kompensasi return barang B2B batch cacat kemasan distributor',
        subtotal: 500000,
        taxAmount: 0,
        totalAmount: 500000,
        appliedAmount: 500000,
        remainingAmount: 0,
        status: 'APPLIED',
        approvedBySupervisorId: supervisorUser.id,
        notes: 'Nota Kredit kompensasi return B2B batch cosmetics',
        lines: {
          create: [
            {
              productId: retLine.productId,
              description: 'Kompensasi return barang B2B',
              quantity: 1,
              unitPrice: 500000,
              taxRate: 0,
              taxAmount: 0,
              subtotal: 500000,
            },
          ],
        },
      },
    });

    // 12. SEED CONSOLIDATED BILLING FOR B2B CLIENT
    console.log('📑 Seeding Corporate Consolidated Billing Statements...');
    const b2bInvoices = await prisma.salesInvoice.findMany({
      where: { organizationId, customerId: b2bCust.id },
      take: 2,
    });

    if (b2bInvoices.length > 0) {
      const totalConsolidated = b2bInvoices.reduce((acc, inv) => acc + inv.totalAmount, 0);
      await prisma.consolidatedBilling.create({
        data: {
          organizationId,
          outletId: outletGI.id,
          customerId: b2bCust.id,
          billingNumber: 'CB-202609-0001',
          billingDate: new Date(),
          dueDate: new Date(Date.now() + 30 * 86400000),
          subtotal: totalConsolidated / 1.11,
          taxAmount: totalConsolidated - (totalConsolidated / 1.11),
          totalAmount: totalConsolidated,
          paidAmount: 0,
          status: 'ISSUED',
          notes: 'Tagihan konsolidasi bulanan pesanan grosir B2B',
          lines: {
            create: b2bInvoices.map((inv) => ({
              salesInvoiceId: inv.id,
              amount: inv.totalAmount,
            })),
          },
        },
      });
    }
  }

  // 13. SEED AUDIT LOGS
  console.log('🛡️  Seeding System Audit Logs...');
  const auditEntries = [
    { action: 'USER_LOGIN', entityType: 'User', entityId: adminUser.id, metadata: { ip: '127.0.0.1', device: 'POS Terminal 01', userAgent: 'Chrome/128' } },
    { action: 'POS_SESSION_OPEN', entityType: 'PosSession', entityId: latestSession.id, metadata: { openingCash: 500000, cashier: cashierShift1.displayName } },
    { action: 'STOCK_OPNAME_APPROVED', entityType: 'StockOpname', entityId: null, metadata: { varianceValue: 0, approvedBy: supervisorUser.displayName } },
    { action: 'RETURN_AUTHORIZED', entityType: 'SalesReturn', entityId: null, metadata: { reason: 'Supervisor override refund authorized' } },
    { action: 'PROMOTION_CREATED', entityType: 'Promotion', entityId: null, metadata: { promoCode: 'PROMO-HEBOH10', discount: '10%' } },
  ];

  for (const entry of auditEntries) {
    await prisma.auditLog.create({
      data: {
        organizationId,
        actorUserId: adminUser.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        metadata: entry.metadata,
      },
    });
  }

  const [poCount, grnCount, billCount, sessionCount, soCount, invCount, moveCount, balCount, cartCount, retCount, cnCount, cbCount, auditCount] = await Promise.all([
    prisma.purchaseOrder.count({ where: { organizationId } }),
    prisma.purchaseReceipt.count({ where: { organizationId } }),
    prisma.purchaseInvoice.count({ where: { organizationId } }),
    prisma.posSession.count({ where: { organizationId } }),
    prisma.salesOrder.count({ where: { organizationId } }),
    prisma.salesInvoice.count({ where: { organizationId } }),
    prisma.stockMovement.count({ where: { organizationId } }),
    prisma.stockBalance.count({ where: { organizationId } }),
    prisma.posCart.count({ where: { organizationId } }),
    prisma.salesReturn.count({ where: { organizationId } }),
    prisma.creditNote.count({ where: { organizationId } }),
    prisma.consolidatedBilling.count({ where: { organizationId } }),
    prisma.auditLog.count({ where: { organizationId } }),
  ]);

  console.log(`\n🎉 Transaction Seeding Complete!`);
  console.log(`   - 🖥️  POS Sessions: ${sessionCount} (2 Shifts/day across 60 days)`);
  console.log(`   - 🛍️  Sales Orders: ${soCount} (>100 tx/day for 2 months) | Invoices: ${invCount}`);
  console.log(`   - 📑 Purchase Orders: ${poCount} | GRNs: ${grnCount} | Vendor Bills: ${billCount}`);
  console.log(`   - 📦 Stock Movements: ${moveCount} | Stock Balances: ${balCount}`);
  console.log(`   - 🛒 POS Carts: ${cartCount} | 🔄 Returns: ${retCount} | 💳 Credit Notes: ${cnCount} | 📑 Consolidated: ${cbCount}`);
  console.log(`   - 🛡️  Audit Logs: ${auditCount}`);
}
