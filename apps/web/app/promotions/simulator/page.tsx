'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useI18n } from '../../../lib/i18n';
import { api } from '@/lib/api';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';

interface CartLine {
  productId: string;
  productName: string;
  sku: string;
  categoryId?: string;
  categoryName?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

interface SimulationResult {
  subtotalGross?: number;
  totalLineDiscount?: number;
  totalHeaderDiscount?: number;
  totalDiscount: number;
  finalTotal?: number;
  headerDiscounts?: Array<{
    promotionId: string;
    promotionCode: string;
    promotionName: string;
    discountAmount: number;
  }>;
  lineDiscounts?: Array<{
    lineId?: string;
    productId: string;
    promotionId: string;
    promotionCode: string;
    promotionName: string;
    discountAmount: number;
  }>;
  appliedPromotions: Array<{
    id?: string;
    promotionId?: string;
    code: string;
    name: string;
    voucherCode?: string;
    discountAmount: number;
    type?: string;
    isVoucher?: boolean;
  }>;
  eligiblePromotions?: Array<{
    id: string;
    code: string;
    name: string;
    discountAmount: number;
    type: string;
    isVoucher?: boolean;
    voucherCode?: string | null;
  }>;
  disqualifiedPromotions: Array<{
    promotionId: string;
    promotionCode?: string;
    code?: string;
    promotionName?: string;
    name?: string;
    rejectionReason?: string;
    reason?: string;
  }>;
}

export default function PromotionSimulatorPage() {
  const { t, locale } = useI18n();

  // Master lists
  const [products, setProducts] = useState<any[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [salesChannels, setSalesChannels] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [memberTiers, setMemberTiers] = useState<any[]>([]);

  // Simulation Environment Parameters
  const [outletId, setOutletId] = useState('');
  const [salesChannelId, setSalesChannelId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [memberTierId, setMemberTierId] = useState('');
  const [voucherCode, setVoucherCode] = useState('');

  // Cart Lines
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [cartPage, setCartPage] = useState(1);
  const [cartPageSize, setCartPageSize] = useState(10);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [addItemQty, setAddItemQty] = useState(1);

  // Manual Cashier Override Controls
  const [dismissedPromoIds, setDismissedPromoIds] = useState<string[]>([]);
  const [manualOverridePromoId, setManualOverridePromoId] = useState<string | null>(null);

  // Simulation Results
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    const loadMasters = async () => {
      try {
        const [prodRes, outRes, chanRes, custRes, tierRes] = await Promise.all([
          api.get<any[]>('/catalog/products').catch(() => []),
          api.get<any[]>('/company/outlets').catch(() => []),
          api.get<any[]>('/company/sales-channels').catch(() => []),
          api.get<any[]>('/contacts/customers').catch(() => []),
          api.get<any[]>('/contacts/member-levels').catch(() => []),
        ]);

        const prodList = Array.isArray(prodRes) ? prodRes : (prodRes as any)?.items || (prodRes as any)?.data || [];
        const outList = Array.isArray(outRes) ? outRes : (outRes as any)?.items || (outRes as any)?.data || [];
        const chanList = Array.isArray(chanRes) ? chanRes : (chanRes as any)?.items || (chanRes as any)?.data || [];
        const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.items || (custRes as any)?.data || [];
        const tierList = Array.isArray(tierRes) ? tierRes : (tierRes as any)?.items || (tierRes as any)?.data || [];

        setProducts(prodList);
        setOutlets(outList);
        setSalesChannels(chanList);
        setCustomers(custList);
        setMemberTiers(tierList);

        if (outList.length > 0) setOutletId(outList[0].id);
        if (chanList.length > 0) setSalesChannelId(chanList[0].id);

        // Prepopulate with a sample test item if available
        if (prodList.length > 0) {
          const p = prodList[0];
          setCartLines([
            {
              productId: p.id,
              productName: p.name,
              sku: p.sku || p.code || 'SKU',
              categoryId: p.categoryId,
              categoryName: p.category?.name,
              quantity: 2,
              unitPrice: p.sellingPrice || 100000,
              subtotal: (p.sellingPrice || 100000) * 2,
            },
          ]);
        }
      } catch (e) {
        console.error('Failed to load simulator masters:', e);
      }
    };

    loadMasters();
  }, []);

  const handleAddProductToCart = () => {
    if (!selectedProductId) return;
    const p = products.find((prod) => prod.id === selectedProductId);
    if (!p) return;

    const existingIndex = cartLines.findIndex((l) => l.productId === p.id);
    if (existingIndex >= 0) {
      setCartLines(
        cartLines.map((line, idx) => {
          if (idx === existingIndex) {
            const newQty = line.quantity + addItemQty;
            return {
              ...line,
              quantity: newQty,
              subtotal: newQty * line.unitPrice,
            };
          }
          return line;
        })
      );
    } else {
      setCartLines([
        ...cartLines,
        {
          productId: p.id,
          productName: p.name,
          sku: p.sku || p.code || 'SKU',
          categoryId: p.categoryId,
          categoryName: p.category?.name,
          quantity: addItemQty,
          unitPrice: p.sellingPrice || 0,
          subtotal: (p.sellingPrice || 0) * addItemQty,
        },
      ]);
    }

    setSelectedProductId('');
    setAddItemQty(1);
  };

  const handleUpdateLine = (index: number, field: 'quantity' | 'unitPrice', val: number) => {
    setCartLines(
      cartLines.map((line, idx) => {
        if (idx === index) {
          const updatedLine = { ...line, [field]: val };
          updatedLine.subtotal = updatedLine.quantity * updatedLine.unitPrice;
          return updatedLine;
        }
        return line;
      })
    );
  };

  const handleRemoveLine = (index: number) => {
    setCartLines(cartLines.filter((_, i) => i !== index));
  };

  const handleRunSimulation = async () => {
    if (cartLines.length === 0) {
      setSimError((locale === 'id' ? 'Tambahkan minimal 1 item ke keranjang belanja uji coba.' : 'Add at least 1 item to the test cart.'));
      return;
    }

    setIsSimulating(true);
    setSimError(null);

    try {
      const payload = {
        outletId: outletId || undefined,
        salesChannelId: salesChannelId || undefined,
        customerId: customerId || undefined,
        memberLevelId: memberTierId || undefined,
        voucherCode: voucherCode.trim() || undefined,
        lines: cartLines.map((l) => ({
          productId: l.productId,
          categoryId: l.categoryId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
      };

      const data = await api.post<SimulationResult>('/promotions/simulate', payload);
      setSimResult(data);
      // Reset manual overrides on new simulation
      setDismissedPromoIds([]);
      setManualOverridePromoId(null);
    } catch (err: any) {
      setSimError(err.message || 'Terjadi kesalahan saat evaluasi.');
    } finally {
      setIsSimulating(false);
    }
  };

  const cartGrossTotal = cartLines.reduce((acc, l) => acc + l.subtotal, 0);

  // Filter applied promotions with manual dismissal / override
  const displayedAppliedPromotions = useMemo(() => {
    if (!simResult) return [];
    if (manualOverridePromoId) {
      const match = simResult.eligiblePromotions?.find((e) => e.id === manualOverridePromoId);
      if (match) {
        return [{
          id: match.id,
          promotionId: match.id,
          code: match.code,
          name: match.name,
          discountAmount: match.discountAmount,
          type: match.type,
          voucherCode: match.voucherCode || undefined,
        }];
      }
    }
    return simResult.appliedPromotions.filter((p) => {
      const promoId = p.id || p.promotionId || '';
      return !dismissedPromoIds.includes(promoId);
    });
  }, [simResult, dismissedPromoIds, manualOverridePromoId]);

  const activeTotalDiscount = displayedAppliedPromotions.reduce((sum: number, p: any) => sum + (p.discountAmount || 0), 0);
  const activeFinalTotal = Math.max(0, cartGrossTotal - activeTotalDiscount);

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Link href="/promotions" style={{ color: 'var(--text-muted)', fontSize: '13px', textDecoration: 'none' }}>
              ← {(locale === 'id' ? "Kembali ke Daftar Promosi" : "Back to Promotions")}
            </Link>
          </div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {t('simulator.title')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('simulator.subtitle')}
          </p>
        </div>
      </div>

      {simError && (
        <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
          {simError}
        </div>
      )}

      <div className="grid-2" style={{ gap: '20px', alignItems: 'flex-start' }}>
        {/* Left Column: Simulation Setup & Cart Lines */}
        <div>
          {/* 1. Environment Settings Card */}
          <div className="card" style={{ marginBottom: '16px', padding: '16px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--brand-ocean)' }}>
              {t('simulator.testSettings')}
            </h3>

            <div className="grid-2" style={{ gap: '12px', marginBottom: '12px' }}>
              <div className="form-group">
                <label className="form-label">{t('simulator.outlet')}</label>
                <SearchableSelect
                  options={outlets.map((o) => ({ value: o.id, label: `${o.name}` }))}
                  value={outletId}
                  onChange={(val) => setOutletId(val)}
                  placeholder={locale === 'id' ? "-- Pilih Outlet --" : "-- Select Outlet --"}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('simulator.channel')}</label>
                <SearchableSelect
                  options={salesChannels.map((c) => ({ value: c.id, label: `${c.name}` }))}
                  value={salesChannelId}
                  onChange={(val) => setSalesChannelId(val)}
                  placeholder={locale === 'id' ? "-- Pilih Channel --" : "-- Select Channel --"}
                />
              </div>
            </div>

            <div className="grid-2" style={{ gap: '12px', marginBottom: '12px' }}>
              <div className="form-group">
                <label className="form-label">{t('simulator.customer')}</label>
                <SearchableSelect
                  options={customers.map((c) => ({
                    value: c.id,
                    label: `${c.name}`,
                    subLabel: c.phone || c.email || undefined,
                  }))}
                  value={customerId}
                  onChange={(val) => {
                    setCustomerId(val);
                    const targetCust = customers.find((c) => c.id === val);
                    if (targetCust?.memberLevelId) {
                      setMemberTierId(targetCust.memberLevelId);
                    }
                  }}
                  placeholder={locale === 'id' ? "-- Pelanggan Walk-In / Tamu --" : "-- Walk-In Customer / Guest --"}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('simulator.memberTier')}</label>
                <SearchableSelect
                  options={[
                    { value: '', label: locale === 'id' ? 'Non-Member (Umum)' : 'Non-Member (Standard)' },
                    ...memberTiers.map((tier) => ({ value: tier.id, label: `${tier.name}` })),
                  ]}
                  value={memberTierId}
                  onChange={(val) => setMemberTierId(val)}
                  placeholder={locale === 'id' ? '-- Pilih Level Member --' : '-- Select Member Tier --'}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t('simulator.voucherCode')}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: GAJIANHEMAT / RJVIP2026' : 'Example: GAJIANHEMAT / RJVIP2026'}
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}
              />
            </div>
          </div>

          {/* 2. Test Shopping Cart Items Card */}
          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--brand-ocean)' }}>
                {t('simulator.cartItems')}
              </h3>
              <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                {cartLines.length} {locale === 'id' ? 'Item' : 'Items'}
              </span>
            </div>

            {/* Add Item Bar */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 240px' }}>
                <label className="form-label" style={{ fontSize: '11px' }}>{locale === 'id' ? 'Pilih Produk' : 'Select Product'}</label>
                <SearchableSelect
                  options={products.map((p) => ({
                    value: p.id,
                    label: p.name,
                    subLabel: `${p.sku || p.code} • Rp ${(p.sellingPrice || 0).toLocaleString('id-ID')}`,
                  }))}
                  value={selectedProductId}
                  onChange={(val) => setSelectedProductId(val)}
                  placeholder={locale === 'id' ? '-- Cari Produk --' : '-- Search Product --'}
                />
              </div>
              <div style={{ width: '80px' }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Qty</label>
                <input
                  type="number"
                  min="1"
                  className="form-input"
                  value={addItemQty}
                  onChange={(e) => setAddItemQty(parseInt(e.target.value) || 1)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddProductToCart}
                disabled={!selectedProductId}
                style={{ height: '36px' }}
              >
                {locale === 'id' ? '+ Tambah' : '+ Add'}
              </button>
            </div>

            {/* Cart Table */}
            <div className="table-responsive" style={{ maxHeight: '340px', overflowY: 'auto' }}>
              <table className="data-table" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk & Promo Item' : 'Product & Promo Item'}</th>
                    <th style={{ width: '70px' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                    <th style={{ width: '100px' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                    <th style={{ width: '120px' }}>{locale === 'id' ? 'Subtotal Bersih' : 'Net Subtotal'}</th>
                    <th style={{ width: '36px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {cartLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Keranjang uji coba kosong. Silakan tambahkan produk di atas.' : 'Test cart is empty. Please add products above.'}
                      </td>
                    </tr>
                  ) : (
                    cartLines
                      .slice((cartPage - 1) * cartPageSize, cartPage * cartPageSize)
                      .map((line, idx) => {
                        const actualIdx = (cartPage - 1) * cartPageSize + idx;
                        // Match winning line discount for this product from simResult
                        const matchingLineDisc = simResult?.lineDiscounts?.find(
                          (ld) => (ld.lineId && ld.lineId === `sim-line-${actualIdx + 1}`) || ld.productId === line.productId,
                        );
                        const lineDiscount = matchingLineDisc ? matchingLineDisc.discountAmount : 0;
                        const netLineSubtotal = Math.max(0, line.subtotal - lineDiscount);

                        return (
                          <tr key={`${line.productId}-${actualIdx}`}>
                            <td>
                              <strong>{line.productName}</strong>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                {line.sku} {line.categoryName ? `• ${line.categoryName}` : ''}
                              </div>
                              {matchingLineDisc && lineDiscount > 0 && (
                                <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <span className="badge badge-success" style={{ fontSize: '10px', padding: '2px 6px' }}>
                                    {matchingLineDisc.promotionCode}: {matchingLineDisc.promotionName}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td>
                              <input
                                type="number"
                                min="1"
                                className="form-input form-input-sm"
                                style={{ width: '55px' }}
                                value={line.quantity}
                                onChange={(e) => handleUpdateLine(actualIdx, 'quantity', parseInt(e.target.value) || 1)}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                className="form-input form-input-sm"
                                style={{ width: '90px' }}
                                value={line.unitPrice}
                                onChange={(e) => handleUpdateLine(actualIdx, 'unitPrice', parseFloat(e.target.value) || 0)}
                              />
                            </td>
                            <td>
                              {lineDiscount > 0 ? (
                                <div>
                                  <span style={{ textDecoration: 'line-line-through', textDecorationLine: 'line-through', color: 'var(--text-muted)', fontSize: '11px', marginRight: '4px' }}>
                                    Rp {line.subtotal.toLocaleString('id-ID')}
                                  </span>
                                  <strong style={{ color: 'var(--color-success)', display: 'block' }}>
                                    Rp {netLineSubtotal.toLocaleString('id-ID')}
                                  </strong>
                                  <span style={{ fontSize: '10px', color: 'var(--color-success)' }}>
                                    ({locale === 'id' ? 'Hemat' : 'Save'} Rp {lineDiscount.toLocaleString('id-ID')})
                                  </span>
                                </div>
                              ) : (
                                <strong>Rp {line.subtotal.toLocaleString('id-ID')}</strong>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-xs"
                                onClick={() => handleRemoveLine(actualIdx)}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>

            {cartLines.length > 0 && (
              <div style={{ marginTop: '8px' }}>
                <Pagination
                  currentPage={cartPage}
                  totalItems={cartLines.length}
                  pageSize={cartPageSize}
                  onPageChange={setCartPage}
                  onPageSizeChange={setCartPageSize}
                  itemLabel={locale === 'id' ? 'item' : 'items'}
                />
              </div>
            )}

            {/* Cart Gross Subtotal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>{locale === 'id' ? 'Subtotal Kotor Keranjang:' : 'Gross Cart Subtotal:'}</span>
              <span style={{ fontSize: '16px', fontWeight: 700 }}>Rp {cartGrossTotal.toLocaleString('id-ID')}</span>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRunSimulation}
              disabled={isSimulating || cartLines.length === 0}
              style={{ width: '100%', marginTop: '14px', height: '42px', fontSize: '14px', fontWeight: 700 }}
            >
              {isSimulating ? (locale === 'id' ? 'Sedang Mengevaluasi Aturan...' : 'Evaluating Rules...') : '' + t('simulator.runSimulation')}
            </button>
          </div>
        </div>

        {/* Right Column: Simulation Results Breakdown */}
        <div>
          <div className="card" style={{ padding: '16px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--brand-ocean)' }}>
              {t('simulator.results')}
            </h3>

            {!simResult ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>🧪</div>
                <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Belum Ada Simulasi Berjalan' : 'No Simulation Run Yet'}</div>
                <p style={{ fontSize: '12px', marginTop: '4px' }}>
                  {locale === 'id'
                    ? 'Atur parameter lingkungan dan item keranjang di sebelah kiri, lalu klik tombol "Evaluasi Keranjang" untuk melihat rincian promosi yang aktif.'
                    : 'Configure parameters and cart items on the left, then click "Evaluate Cart" to see active promotion details.'}
                </p>
              </div>
            ) : (
              <div>
                {/* Structured Bill Breakdown Box */}
                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '10px' }}>
                    {locale === 'id' ? 'Rincian Perhitungan Nota' : 'Receipt Calculation Breakdown'}
                  </div>

                  {/* 1. Subtotal Kotor */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{t('bill.grossSubtotal')}:</span>
                    <span style={{ fontWeight: 600 }}>Rp {cartGrossTotal.toLocaleString('id-ID')}</span>
                  </div>

                  {/* 2. Total Diskon Item Produk */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: 'var(--color-success)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {t('bill.itemDiscounts')} ({simResult.lineDiscounts?.length || 0} {locale === 'id' ? 'item' : 'items'}):
                    </span>
                    <span style={{ fontWeight: 700 }}>
                      - Rp {(simResult.totalLineDiscount || (simResult.lineDiscounts?.reduce((s, l) => s + l.discountAmount, 0) || 0)).toLocaleString('id-ID')}
                    </span>
                  </div>

                  {/* 3. Potongan Voucher Transaksi (Header) */}
                  {(simResult.totalHeaderDiscount || (simResult.headerDiscounts && simResult.headerDiscounts.length > 0)) ? (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', color: 'var(--brand-ocean)' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {t('bill.voucherDiscount')}:
                      </span>
                      <span style={{ fontWeight: 700 }}>
                        - Rp {(simResult.totalHeaderDiscount || (simResult.headerDiscounts?.reduce((s, h) => s + h.discountAmount, 0) || 0)).toLocaleString('id-ID')}
                      </span>
                    </div>
                  ) : null}

                  {/* 4. Total Semua Potongan Hemat */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--color-primary-subtle)', borderRadius: 'var(--radius-sm)', margin: '10px 0', fontSize: '13px', color: 'var(--color-success)', fontWeight: 700 }}>
                    <span>✓ {t('bill.totalSavings')}:</span>
                    <span>- Rp {activeTotalDiscount.toLocaleString('id-ID')}</span>
                  </div>

                  {/* 5. Grand Total Akhir */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', borderTop: '2px dashed var(--border-subtle)', fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    <span>{t('bill.grandTotal')}:</span>
                    <span>Rp {activeFinalTotal.toLocaleString('id-ID')}</span>
                  </div>
                </div>

                {/* 1. Applied Promotions */}
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>✓</span> {t('simulator.appliedPromos')} ({displayedAppliedPromotions.length})
                    </div>
                    {(dismissedPromoIds.length > 0 || manualOverridePromoId) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => {
                          setDismissedPromoIds([]);
                          setManualOverridePromoId(null);
                        }}
                      >
                        {locale === 'id' ? 'Reset ke Otomatis' : 'Reset to Automatic'}
                      </button>
                    )}
                  </div>

                  {displayedAppliedPromotions.length === 0 ? (
                    <div style={{ padding: '12px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: '12px' }}>
                      {locale === 'id' ? 'Tidak ada promosi aktif yang diterapkan pada keranjang ini.' : 'No active promotions applied to this cart.'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {displayedAppliedPromotions.map((promo: any, idx: number) => {
                        const promoId = promo.id || promo.promotionId || '';
                        return (
                          <div
                            key={`${promoId}-${idx}`}
                            style={{
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--color-success)',
                              borderRadius: 'var(--radius-md)',
                              padding: '12px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>
                                {promo.name}
                              </div>
                              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '2px' }}>
                                <span className="badge badge-sand" style={{ fontFamily: 'var(--font-mono)', fontSize: '10px' }}>
                                  {promo.code}
                                </span>
                                {promo.voucherCode && (
                                  <span className="badge badge-primary" style={{ fontFamily: 'var(--font-mono)', fontSize: '10px' }}>
                                    {promo.voucherCode}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '12px' }}>
                              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-success)' }}>
                                - Rp {promo.discountAmount.toLocaleString('id-ID')}
                              </div>
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-xs"
                                title={locale === 'id' ? 'Batalkan promo ini dari keranjang (Kontrol Kasir)' : 'Dismiss this promo from cart (Cashier override)'}
                                onClick={() => {
                                  if (promoId) {
                                    setDismissedPromoIds((prev) => [...prev, promoId]);
                                    if (manualOverridePromoId === promoId) {
                                      setManualOverridePromoId(null);
                                    }
                                  }
                                }}
                              >
                                ✕ {locale === 'id' ? 'Batalkan' : 'Dismiss'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Eligible Alternative Candidates (Manual Switcher / Override) */}
                {simResult.eligiblePromotions && simResult.eligiblePromotions.length > 0 && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--brand-ocean)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {locale === 'id' ? 'Kandidat Promo Memenuhi Syarat' : 'Eligible Candidate Promotions'} ({simResult.eligiblePromotions.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {simResult.eligiblePromotions.map((cand: any) => {
                        const isCurrentlyApplied = displayedAppliedPromotions.some((a: any) => (a.id || a.promotionId) === cand.id);
                        return (
                          <div
                            key={cand.id}
                            style={{
                              background: isCurrentlyApplied ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                              border: isCurrentlyApplied ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '8px 12px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '12px',
                            }}
                          >
                            <div>
                              <strong>{cand.name}</strong> ({cand.code})
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? 'Potensi Diskon:' : 'Potential Discount:'} Rp {cand.discountAmount.toLocaleString('id-ID')}
                              </div>
                            </div>
                            <div>
                              {isCurrentlyApplied ? (
                                <span className="badge badge-success" style={{ fontSize: '10px' }}>✓ {locale === 'id' ? 'Sedang Dipakai' : 'Currently Applied'}</span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-xs"
                                  onClick={() => {
                                    setManualOverridePromoId(cand.id);
                                    setDismissedPromoIds([]);
                                  }}
                                >
                                  {locale === 'id' ? 'Pilih Promo Ini' : 'Apply This Promo'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Disqualified Promotions & Reasons */}
                <div>
                  <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--color-danger)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>✕</span> {t('simulator.disqualifiedPromos')} ({simResult.disqualifiedPromotions?.length || 0})
                  </div>

                  {!simResult.disqualifiedPromotions || simResult.disqualifiedPromotions.length === 0 ? (
                    <div style={{ padding: '12px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: '12px' }}>
                      {locale === 'id' ? 'Seluruh promosi yang diuji memenuhi syarat.' : 'All evaluated promotions met the qualification criteria.'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
                      {simResult.disqualifiedPromotions.map((promo: any, idx: number) => {
                        const code = promo.code || promo.promotionCode || '';
                        const name = promo.name || promo.promotionName || '';
                        const reason = promo.reason || promo.rejectionReason || '';
                        return (
                          <div
                            key={`${promo.promotionId}-${idx}`}
                            style={{
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: 'var(--radius-md)',
                              padding: '10px 12px',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <strong style={{ fontSize: '12px' }}>{name}</strong>
                              <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)', fontSize: '10px' }}>
                                {code}
                              </span>
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '4px' }}>
                              <em>{reason}</em>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
