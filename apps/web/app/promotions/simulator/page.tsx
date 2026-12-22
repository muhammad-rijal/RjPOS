'use client';

/**
 * Simulator Promosi Interaktif
 * Menguji promo/voucher aktif terhadap keranjang contoh memakai mesin promo yang SAMA dengan keranjang POS
 * (POST /promotions/simulate). Aturan yang disamakan dengan kasir:
 *  - harga produk = harga jual outlet (seperti katalog POS), tidak diketik manual;
 *  - level member mengikuti pelanggan terdaftar; level manual hanya untuk walk-in;
 *  - tipe pesanan (Dine-In/Take-Away/Delivery) hanya muncul untuk outlet RESTAURANT;
 *  - voucher diterapkan lewat tombol "Terapkan" seperti di POS;
 *  - "Kecualikan" / "Paksa Pakai" promo dihitung ulang di server (sama dengan tombol ✕ dan pilih promo di POS).
 * Hasil dihitung otomatis setiap kali skenario atau keranjang berubah.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '../../../lib/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency } from '@/lib/currency';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';

interface SimProduct {
  id: string;
  name: string;
  sku?: string;
  price?: number;
  baseSellingPrice?: number;
  categoryId?: string;
  category?: { name?: string };
}

interface CartLine {
  productId: string;
  productName: string;
  sku: string;
  categoryId?: string;
  categoryName?: string;
  quantity: number;
  unitPrice: number;
}

interface AvailablePromo {
  id: string;
  code: string;
  name: string;
  isVoucher?: boolean;
  voucherCode?: string | null;
  stackingMode?: string;
  calculatedDiscount: number;
  status: 'APPLIED' | 'EXCLUDED' | 'OVERRIDDEN' | 'AVAILABLE';
  isForced?: boolean;
  overriddenBy?: { promotionId: string; promotionName: string; promotionCode: string; productName?: string } | null;
}

interface SimulationResult {
  subtotalGross: number;
  totalLineDiscount: number;
  totalHeaderDiscount: number;
  totalDiscount: number;
  finalTotal: number;
  headerDiscounts: Array<{ promotionId: string; promotionCode: string; promotionName: string; discountAmount: number }>;
  lineDiscounts: Array<{ lineId?: string; productId: string; promotionId: string; promotionCode: string; promotionName: string; discountAmount: number }>;
  appliedPromotions: Array<{ id: string; code: string; name: string; discountAmount: number; isVoucher?: boolean; voucherCode?: string | null }>;
  disqualifiedPromotions: Array<{ promotionId: string; promotionCode: string; promotionName: string; rejectionReason: string }>;
  availablePromotions: AvailablePromo[];
  context: { outletType: string; diningType: string | null; isDelivery: boolean; memberLevelId: string | null; voucherCode: string | null };
}

const toList = (res: any): any[] => (Array.isArray(res) ? res : res?.items || res?.data || []);
const productPrice = (p: SimProduct) => Number(p.price ?? p.baseSellingPrice ?? 0) || 0;

/** Terjemahkan kode alasan penolakan dari mesin promo menjadi kalimat yang mudah dipahami. */
function describeReason(raw: string, isId: boolean): string {
  const r = raw || '';
  const detail = r.match(/\((.*)\)/)?.[1];
  const m = (id: string, en: string) => (isId ? id : en);
  if (r.startsWith('MIN_SPEND_NOT_MET')) {
    const nums = r.match(/Rp\s*([\d.,]+)/g) || [];
    const need = nums[0] ? formatCurrency(Number(nums[0].replace(/[^\d.]/g, ''))) : '';
    return m(`Minimal belanja ${need} belum terpenuhi`, `Minimum spend ${need} not met`);
  }
  if (r.startsWith('MIN_QUANTITY_NOT_MET')) {
    const n = r.match(/min (\d+)/)?.[1] || '';
    return m(`Minimal ${n} item belum terpenuhi`, `Minimum ${n} items not met`);
  }
  if (r.startsWith('OVERRIDDEN_BY_EXCLUSIVE_PROMO')) return m(`Dikalahkan promo eksklusif ${detail || ''}`, `Overridden by exclusive promo ${detail || ''}`);
  if (r.startsWith('LOWER_BENEFIT_ON_PRODUCT')) return m(`Kalah di produk yang sama: ${detail || ''}`, `Lower benefit on the same product: ${detail || ''}`);
  const map: Record<string, [string, string]> = {
    MANUALLY_EXCLUDED_BY_CASHIER: ['Dikecualikan manual (seperti tombol ✕ kasir)', 'Manually excluded (like the cashier ✕ button)'],
    VOUCHER_CODE_MISMATCH: ['Voucher: kode belum diterapkan / tidak cocok', 'Voucher: code not applied / does not match'],
    VOUCHER_ALREADY_REDEEMED: ['Nomor seri voucher sudah dipakai', 'Voucher serial already redeemed'],
    OUTLET_NOT_IN_SCOPE: ['Tidak berlaku di outlet ini', 'Not valid at this outlet'],
    SALES_CHANNEL_NOT_IN_SCOPE: ['Tidak berlaku di channel penjualan ini', 'Not valid for this sales channel'],
    MEMBER_TIER_NOT_ELIGIBLE: ['Khusus level member tertentu', 'Restricted to specific member tiers'],
    DELIVERY_NOT_ELIGIBLE: ['Tidak berlaku untuk pesanan delivery', 'Not valid for delivery orders'],
    DELIVERY_CHANNEL_NOT_IN_SCOPE: ['Tidak berlaku di channel delivery ini', 'Not valid for this delivery channel'],
    RESTAURANT_DINE_IN_NOT_ELIGIBLE: ['Tidak berlaku untuk Dine-In', 'Not valid for Dine-In'],
    RESTAURANT_TAKE_AWAY_NOT_ELIGIBLE: ['Tidak berlaku untuk Take-Away', 'Not valid for Take-Away'],
    RESTAURANT_ORDER_TYPE_MISMATCH: ['Tipe pesanan tidak sesuai', 'Order type does not match'],
    GLOBAL_USAGE_LIMIT_EXCEEDED: ['Kuota total pemakaian sudah habis', 'Total usage quota exhausted'],
    DAILY_USAGE_LIMIT_EXCEEDED: ['Kuota harian sudah habis', 'Daily quota exhausted'],
    WEEKLY_USAGE_LIMIT_EXCEEDED: ['Kuota mingguan sudah habis', 'Weekly quota exhausted'],
    MONTHLY_USAGE_LIMIT_EXCEEDED: ['Kuota bulanan sudah habis', 'Monthly quota exhausted'],
    YEARLY_USAGE_LIMIT_EXCEEDED: ['Kuota tahunan sudah habis', 'Yearly quota exhausted'],
    CUSTOMER_USAGE_LIMIT_EXCEEDED: ['Kuota per pelanggan sudah habis', 'Per-customer quota exhausted'],
    CUSTOMER_DAILY_USAGE_LIMIT_EXCEEDED: ['Kuota harian per pelanggan sudah habis', 'Per-customer daily quota exhausted'],
    DOMAIN_CONDITIONS_NOT_MET: ['Syarat tambahan promo tidak terpenuhi', 'Additional promo conditions not met'],
    NO_QUALIFIED_ITEMS_FOR_DISCOUNT: ['Tidak ada item di keranjang yang termasuk cakupan promo', 'No cart items fall within the promo scope'],
    BEST_BENEFIT_HEADER_LOWER_VALUE: ['Kalah oleh promo transaksi bernilai lebih besar (mode Best Benefit)', 'Beaten by a larger order promo (Best Benefit mode)'],
    SUPERSEDED_BY_BETTER_PROMOTION_OFFERS: ['Digantikan promo lain yang lebih menguntungkan', 'Superseded by a better promotion'],
  };
  const key = Object.keys(map).find((k) => r.startsWith(k));
  const hit = key ? map[key] : undefined;
  if (hit) return isId ? hit[0] : hit[1];
  return r; // alasan dari syarat domain sudah berupa kalimat
}

export default function PromotionSimulatorPage() {
  const { t, locale } = useI18n();
  const { activeOutlet } = useAuth();
  const isId = locale === 'id';

  // Master data
  const [outlets, setOutlets] = useState<any[]>([]);
  const [salesChannels, setSalesChannels] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [memberTiers, setMemberTiers] = useState<any[]>([]);
  const [products, setProducts] = useState<SimProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Skenario
  const [outletId, setOutletId] = useState('');
  const [salesChannelId, setSalesChannelId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [memberTierId, setMemberTierId] = useState('');
  const [diningType, setDiningType] = useState<'DINE_IN' | 'TAKE_AWAY' | 'DELIVERY'>('DINE_IN');
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState('');

  // Keranjang
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [cartPage, setCartPage] = useState(1);
  const [cartPageSize, setCartPageSize] = useState(10);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [addItemQty, setAddItemQty] = useState(1);

  // Kontrol kasir (dikirim ke server)
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [forcedIds, setForcedIds] = useState<string[]>([]);

  // Hasil
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);
  const requestSeq = useRef(0);

  const selectedOutlet = outlets.find((o) => o.id === outletId);
  const isRestaurant = selectedOutlet?.outletType === 'RESTAURANT';
  const selectedCustomer = customers.find((c) => c.id === customerId);

  // 1. Master data
  useEffect(() => {
    (async () => {
      const [outRes, chanRes, custRes, tierRes] = await Promise.all([
        api.get<any>('/company/outlets').catch(() => []),
        api.get<any>('/company/sales-channels').catch(() => []),
        api.get<any>('/contacts/customers?limit=200').catch(() => []),
        api.get<any>('/contacts/member-levels').catch(() => []),
      ]);
      const outList = toList(outRes).filter((o: any) => !o.status || o.status === 'ACTIVE');
      setOutlets(outList);
      setSalesChannels(toList(chanRes).filter((c: any) => c.isActive !== false));
      setCustomers(toList(custRes));
      setMemberTiers(toList(tierRes));
      const preferred = outList.find((o: any) => o.id === activeOutlet?.id) || outList[0];
      if (preferred) setOutletId(preferred.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Produk yang dijual di outlet terpilih + harga outlet (sama seperti katalog POS)
  useEffect(() => {
    if (!outletId) return;
    let cancelled = false;
    setLoadingProducts(true);
    api
      .get<any>(`/catalog/products?outletId=${outletId}&canBeSold=true&limit=200`)
      .then((res) => {
        if (cancelled) return;
        const list: SimProduct[] = toList(res);
        setProducts(list);
        // Samakan harga baris yang sudah ada dengan harga outlet baru
        setCartLines((prev) =>
          prev.map((l) => {
            const p = list.find((x) => x.id === l.productId);
            return p ? { ...l, unitPrice: productPrice(p) } : l;
          }),
        );
      })
      .catch(() => !cancelled && setProducts([]))
      .finally(() => !cancelled && setLoadingProducts(false));
    return () => {
      cancelled = true;
    };
  }, [outletId]);

  // 3. Evaluasi otomatis (debounce) setiap kali skenario / keranjang / kontrol kasir berubah
  const runSimulation = useCallback(async () => {
    if (!outletId || cartLines.length === 0) {
      setSimResult(null);
      return;
    }
    const seq = ++requestSeq.current;
    setIsSimulating(true);
    setSimError(null);
    try {
      const data = await api.post<SimulationResult>('/promotions/simulate', {
        outletId,
        salesChannelId: salesChannelId || undefined,
        customerId: customerId || undefined,
        memberLevelId: !customerId && memberTierId ? memberTierId : undefined,
        voucherCode: appliedVoucher || undefined,
        diningType: isRestaurant ? diningType : undefined,
        excludedPromotionIds: excludedIds,
        forcedPromotionIds: forcedIds,
        lines: cartLines.map((l) => ({
          productId: l.productId,
          productName: l.productName,
          categoryId: l.categoryId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
      });
      if (seq === requestSeq.current) setSimResult(data);
    } catch (err: any) {
      if (seq === requestSeq.current) setSimError(err.message || (isId ? 'Gagal mengevaluasi promosi.' : 'Failed to evaluate promotions.'));
    } finally {
      if (seq === requestSeq.current) setIsSimulating(false);
    }
  }, [outletId, salesChannelId, customerId, memberTierId, appliedVoucher, isRestaurant, diningType, excludedIds, forcedIds, cartLines, isId]);

  useEffect(() => {
    const h = setTimeout(runSimulation, 350);
    return () => clearTimeout(h);
  }, [runSimulation]);

  // Handlers keranjang
  const handleAddProductToCart = () => {
    const p = products.find((prod) => prod.id === selectedProductId);
    if (!p) return;
    const qty = Math.max(1, addItemQty);
    setCartLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === p.id);
      if (idx >= 0) return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + qty } : l));
      return [
        ...prev,
        {
          productId: p.id,
          productName: p.name,
          sku: p.sku || '-',
          categoryId: p.categoryId,
          categoryName: p.category?.name,
          quantity: qty,
          unitPrice: productPrice(p),
        },
      ];
    });
    setSelectedProductId('');
    setAddItemQty(1);
  };

  const setLineQty = (index: number, qty: number) => {
    if (qty <= 0) {
      setCartLines((prev) => prev.filter((_, i) => i !== index));
      return;
    }
    setCartLines((prev) => prev.map((l, i) => (i === index ? { ...l, quantity: qty } : l)));
  };

  const applyVoucher = () => setAppliedVoucher(voucherInput.trim().toUpperCase());
  const removeVoucher = () => {
    setAppliedVoucher('');
    setVoucherInput('');
  };

  // Kontrol kasir — meniru PosCartService.excludePromotion / restorePromotion / applyPromotionOverride
  const excludePromo = (id: string) => {
    setExcludedIds((prev) => Array.from(new Set([...prev, id])));
    setForcedIds((prev) => prev.filter((x) => x !== id));
  };
  const restorePromo = (id: string) => setExcludedIds((prev) => prev.filter((x) => x !== id));
  const forcePromo = (promo: AvailablePromo) => {
    setForcedIds((prev) => Array.from(new Set([...prev, promo.id])));
    setExcludedIds((prev) => {
      const next = prev.filter((x) => x !== promo.id);
      if (promo.overriddenBy?.promotionId) next.push(promo.overriddenBy.promotionId);
      return Array.from(new Set(next));
    });
  };
  const unforcePromo = (id: string) => setForcedIds((prev) => prev.filter((x) => x !== id));
  const resetOverrides = () => {
    setExcludedIds([]);
    setForcedIds([]);
  };

  const resetAll = () => {
    setCartLines([]);
    setCustomerId('');
    setMemberTierId('');
    setSalesChannelId('');
    setDiningType('DINE_IN');
    removeVoucher();
    resetOverrides();
    setSimResult(null);
  };

  // Turunan hasil
  const grossTotal = cartLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const availablePromos = simResult?.availablePromotions || [];
  const availableIds = new Set(availablePromos.map((p) => p.id));
  const appliedIds = new Set((simResult?.appliedPromotions || []).map((p) => p.id));
  const voucherPromoIds = new Set((simResult?.appliedPromotions || []).filter((p) => p.isVoucher).map((p) => p.id));

  const rejectedPromos = useMemo(() => {
    if (!simResult) return [] as SimulationResult['disqualifiedPromotions'];
    const seen = new Set<string>();
    return simResult.disqualifiedPromotions.filter((d) => {
      if (seen.has(d.promotionId) || appliedIds.has(d.promotionId) || availableIds.has(d.promotionId)) return false;
      // Voucher lain yang memang belum dimasukkan kodenya tidak perlu ditampilkan satu per satu
      if (d.rejectionReason === 'VOUCHER_CODE_MISMATCH' && !appliedVoucher) return false;
      seen.add(d.promotionId);
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simResult, appliedVoucher]);

  const hiddenVoucherCount = useMemo(() => {
    if (!simResult || appliedVoucher) return 0;
    const shown = new Set((simResult.availablePromotions || []).map((p) => p.id));
    return new Set(
      simResult.disqualifiedPromotions
        .filter((d) => d.rejectionReason === 'VOUCHER_CODE_MISMATCH' && !shown.has(d.promotionId))
        .map((d) => d.promotionId),
    ).size;
  }, [simResult, appliedVoucher]);

  const voucherRejected =
    !!appliedVoucher && !!simResult && !simResult.appliedPromotions.some((p) => p.isVoucher);

  const statusBadge = (p: AvailablePromo) => {
    if (p.status === 'APPLIED') return <span className="badge badge-success">{isId ? 'Diterapkan' : 'Applied'}{p.isForced ? (isId ? ' (dipaksa)' : ' (forced)') : ''}</span>;
    if (p.status === 'EXCLUDED') return <span className="badge badge-neutral">{isId ? 'Dikecualikan' : 'Excluded'}</span>;
    if (p.status === 'OVERRIDDEN') return <span className="badge badge-warning">{isId ? 'Kalah' : 'Overridden'}</span>;
    return <span className="badge badge-primary">{isId ? 'Tersedia' : 'Available'}</span>;
  };

  const sectionTitle: React.CSSProperties = { fontSize: '15px', fontWeight: 700, marginBottom: '12px', color: 'var(--brand-ocean)' };
  const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '13px', marginBottom: '8px' };

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <Link href="/promotions" style={{ color: 'var(--text-muted)', fontSize: '13px', textDecoration: 'none' }}>
            ← {isId ? 'Kembali ke Daftar Promosi' : 'Back to Promotions'}
          </Link>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main)', marginTop: '6px' }}>{t('simulator.title')}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px', maxWidth: '760px' }}>
            {isId
              ? 'Susun keranjang contoh dan skenario transaksi. Promo dihitung dengan mesin yang sama seperti kasir POS, otomatis setiap ada perubahan.'
              : 'Build a sample cart and transaction scenario. Promotions are computed by the same engine as the POS cashier, automatically on every change.'}
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={resetAll}>
          {isId ? 'Mulai Ulang' : 'Start Over'}
        </button>
      </div>

      {simError && (
        <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
          {simError}
        </div>
      )}

      <div className="grid-2" style={{ gap: '20px', alignItems: 'flex-start' }}>
        {/* ===== Kolom kiri: skenario & keranjang ===== */}
        <div>
          <div className="card" style={{ marginBottom: '16px', padding: '16px' }}>
            <h3 style={sectionTitle}>{isId ? '1. Skenario Transaksi' : '1. Transaction Scenario'}</h3>

            <div className="grid-2" style={{ gap: '12px', marginBottom: '12px' }}>
              <div className="form-group">
                <label className="form-label">{t('simulator.outlet')}</label>
                <SearchableSelect
                  options={outlets.map((o) => ({ value: o.id, label: o.name, subLabel: o.outletType === 'RESTAURANT' ? (isId ? 'Restoran' : 'Restaurant') : (isId ? 'Ritel' : 'Retail') }))}
                  value={outletId}
                  onChange={(val) => setOutletId(val)}
                  placeholder={isId ? '-- Pilih Outlet --' : '-- Select Outlet --'}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t('simulator.channel')}</label>
                <SearchableSelect
                  options={[
                    { value: '', label: isId ? 'Kasir POS (tanpa channel khusus)' : 'POS cashier (no specific channel)' },
                    ...salesChannels.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  value={salesChannelId}
                  onChange={(val) => setSalesChannelId(val)}
                />
              </div>
            </div>

            <div className="grid-2" style={{ gap: '12px', marginBottom: '12px' }}>
              <div className="form-group">
                <label className="form-label">{isId ? 'Pelanggan' : 'Customer'}</label>
                <SearchableSelect
                  options={[
                    { value: '', label: isId ? 'Walk-in / Tamu' : 'Walk-in / Guest' },
                    ...customers.map((c) => ({ value: c.id, label: c.name, subLabel: c.memberLevel?.name || c.phone || undefined })),
                  ]}
                  value={customerId}
                  onChange={(val) => {
                    setCustomerId(val);
                    setMemberTierId('');
                  }}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t('simulator.memberTier')}</label>
                {customerId ? (
                  <input
                    className="form-input"
                    disabled
                    value={selectedCustomer?.memberLevel?.name || memberTiers.find((m) => m.id === selectedCustomer?.memberLevelId)?.name || (isId ? 'Non-member' : 'Non-member')}
                    title={isId ? 'Mengikuti level member pelanggan, sama seperti di kasir' : "Follows the customer's member tier, same as the cashier"}
                  />
                ) : (
                  <SearchableSelect
                    options={[{ value: '', label: isId ? 'Non-member' : 'Non-member' }, ...memberTiers.map((tier) => ({ value: tier.id, label: tier.name }))]}
                    value={memberTierId}
                    onChange={(val) => setMemberTierId(val)}
                  />
                )}
              </div>
            </div>

            {isRestaurant && (
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label className="form-label">{isId ? 'Tipe Pesanan (Restoran)' : 'Order Type (Restaurant)'}</label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {([
                    ['DINE_IN', 'Dine-In'],
                    ['TAKE_AWAY', 'Take-Away'],
                    ['DELIVERY', 'Delivery'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`btn btn-sm ${diningType === val ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setDiningType(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">{t('simulator.voucherCode')}</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder={isId ? 'Kode voucher' : 'Voucher code'}
                  value={voucherInput}
                  disabled={!!appliedVoucher}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && voucherInput.trim()) applyVoucher();
                  }}
                  style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                />
                {appliedVoucher ? (
                  <button type="button" className="btn btn-danger-outline" onClick={removeVoucher}>
                    {isId ? 'Hapus' : 'Remove'}
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={applyVoucher} disabled={!voucherInput.trim()}>
                    {isId ? 'Terapkan' : 'Apply'}
                  </button>
                )}
              </div>
              {voucherRejected && (
                <div style={{ fontSize: '12px', color: 'var(--color-danger)', marginTop: '6px' }}>
                  {isId
                    ? `Voucher "${appliedVoucher}" tidak berlaku untuk skenario ini — lihat alasannya di bagian "Tidak Memenuhi Syarat".`
                    : `Voucher "${appliedVoucher}" does not apply to this scenario — see the reason under "Not Eligible".`}
                </div>
              )}
            </div>
          </div>

          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ ...sectionTitle, marginBottom: 0 }}>{isId ? '2. Keranjang Contoh' : '2. Sample Cart'}</h3>
              <span className="badge badge-neutral">
                {cartLines.reduce((s, l) => s + l.quantity, 0)} {isId ? 'item' : 'items'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 240px' }}>
                <label className="form-label" style={{ fontSize: '11px' }}>
                  {isId ? 'Produk (harga sesuai outlet)' : 'Product (outlet price)'}
                </label>
                <SearchableSelect
                  options={products.map((p) => ({ value: p.id, label: p.name, subLabel: `${p.sku || '-'} • ${formatCurrency(productPrice(p))}` }))}
                  value={selectedProductId}
                  onChange={(val) => setSelectedProductId(val)}
                  placeholder={loadingProducts ? (isId ? 'Memuat produk…' : 'Loading products…') : isId ? '-- Cari Produk --' : '-- Search Product --'}
                  disabled={loadingProducts || !outletId}
                />
              </div>
              <div style={{ width: '80px' }}>
                <label className="form-label" style={{ fontSize: '11px' }}>Qty</label>
                <input type="number" min="1" className="form-input" value={addItemQty} onChange={(e) => setAddItemQty(parseInt(e.target.value) || 1)} />
              </div>
              <button type="button" className="btn btn-primary" onClick={handleAddProductToCart} disabled={!selectedProductId} style={{ height: '36px' }}>
                {isId ? '+ Tambah' : '+ Add'}
              </button>
            </div>

            <div className="table-responsive">
              <table className="data-table" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th>{isId ? 'Produk' : 'Product'}</th>
                    <th style={{ width: '110px' }}>Qty</th>
                    <th style={{ width: '140px', textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {cartLines.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                        {isId ? 'Keranjang masih kosong. Tambahkan produk untuk mulai simulasi.' : 'Cart is empty. Add products to start simulating.'}
                      </td>
                    </tr>
                  ) : (
                    cartLines.slice((cartPage - 1) * cartPageSize, cartPage * cartPageSize).map((line, idx) => {
                      const actualIdx = (cartPage - 1) * cartPageSize + idx;
                      const subtotal = line.quantity * line.unitPrice;
                      const lineDisc = simResult?.lineDiscounts?.find((ld) => ld.lineId === `sim-line-${actualIdx + 1}`);
                      const discount = lineDisc?.discountAmount || 0;
                      return (
                        <tr key={`${line.productId}-${actualIdx}`}>
                          <td>
                            <strong>{line.productName}</strong>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                              {formatCurrency(line.unitPrice)} • {line.sku}
                              {line.categoryName ? ` • ${line.categoryName}` : ''}
                            </div>
                            {lineDisc && discount > 0 && (
                              <span className="badge badge-success" style={{ fontSize: '10px', marginTop: '4px', display: 'inline-block' }}>
                                {lineDisc.promotionName}
                              </span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <button type="button" className="btn btn-secondary btn-xs" onClick={() => setLineQty(actualIdx, line.quantity - 1)} aria-label={isId ? 'Kurangi' : 'Decrease'}>
                                −
                              </button>
                              <input
                                type="number"
                                min="0"
                                className="form-input form-input-sm"
                                style={{ width: '48px', textAlign: 'center' }}
                                value={line.quantity}
                                onChange={(e) => setLineQty(actualIdx, parseInt(e.target.value) || 0)}
                              />
                              <button type="button" className="btn btn-secondary btn-xs" onClick={() => setLineQty(actualIdx, line.quantity + 1)} aria-label={isId ? 'Tambah' : 'Increase'}>
                                +
                              </button>
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {discount > 0 ? (
                              <>
                                <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '11px' }}>{formatCurrency(subtotal)}</div>
                                <strong style={{ color: 'var(--color-success)' }}>{formatCurrency(Math.max(0, subtotal - discount))}</strong>
                              </>
                            ) : (
                              <strong>{formatCurrency(subtotal)}</strong>
                            )}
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
                  itemLabel={isId ? 'baris' : 'lines'}
                />
              </div>
            )}
          </div>
        </div>

        {/* ===== Kolom kanan: hasil ===== */}
        <div>
          <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ ...sectionTitle, marginBottom: 0 }}>{isId ? '3. Hasil Seperti di Kasir' : '3. Result as at the Cashier'}</h3>
              {isSimulating && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{isId ? 'Menghitung…' : 'Calculating…'}</span>}
            </div>

            {!simResult ? (
              <div style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontWeight: 600 }}>{isId ? 'Belum ada hasil' : 'No result yet'}</div>
                <p style={{ fontSize: '12px', marginTop: '4px' }}>
                  {isId ? 'Pilih outlet dan tambahkan produk ke keranjang — hasil promo langsung muncul di sini.' : 'Pick an outlet and add products — the promo result appears here instantly.'}
                </p>
              </div>
            ) : (
              <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                <div style={row}>
                  <span style={{ color: 'var(--text-muted)' }}>{isId ? 'Subtotal Kotor' : 'Gross Subtotal'}</span>
                  <span style={{ fontWeight: 600 }}>{formatCurrency(simResult.subtotalGross ?? grossTotal)}</span>
                </div>
                {simResult.totalLineDiscount > 0 && (
                  <div style={{ ...row, color: 'var(--color-success)' }}>
                    <span>{isId ? 'Diskon Item' : 'Item Discounts'}</span>
                    <span style={{ fontWeight: 700 }}>−{formatCurrency(simResult.totalLineDiscount)}</span>
                  </div>
                )}
                {simResult.headerDiscounts.map((h) => {
                  const isVoucher = voucherPromoIds.has(h.promotionId);
                  return (
                    <div key={h.promotionId} style={{ ...row, color: isVoucher ? 'var(--brand-ocean)' : 'var(--color-success)' }}>
                      <span>{isVoucher ? `Voucher (${appliedVoucher || h.promotionCode})` : `Promo: ${h.promotionName}`}</span>
                      <span style={{ fontWeight: 700 }}>−{formatCurrency(h.discountAmount)}</span>
                    </div>
                  );
                })}
                <div style={{ ...row, padding: '8px 10px', background: 'var(--color-primary-subtle)', borderRadius: 'var(--radius-sm)', margin: '10px 0', color: 'var(--color-success)', fontWeight: 700 }}>
                  <span>✓ {isId ? 'Total Potongan Promo' : 'Total Promo Savings'}</span>
                  <span>−{formatCurrency(simResult.totalDiscount)}</span>
                </div>
                <div style={{ ...row, paddingTop: '10px', borderTop: '2px dashed var(--border-subtle)', fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)', marginBottom: 0 }}>
                  <span>{isId ? 'Total Setelah Promo' : 'Total After Promotions'}</span>
                  <span>{formatCurrency(simResult.finalTotal)}</span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px' }}>
                  {isId
                    ? 'Belum termasuk service charge, pajak, diskon manual, dan tukar poin — semuanya dihitung kasir saat transaksi.'
                    : 'Excludes service charge, tax, manual discounts and point redemption — those are computed by the cashier at checkout.'}
                </div>
              </div>
            )}
          </div>

          {simResult && (
            <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <h3 style={{ ...sectionTitle, marginBottom: 0 }}>{isId ? 'Promo yang Berlaku untuk Keranjang Ini' : 'Promotions Valid for This Cart'}</h3>
                {(excludedIds.length > 0 || forcedIds.length > 0) && (
                  <button type="button" className="btn btn-ghost btn-xs" onClick={resetOverrides}>
                    {isId ? 'Reset ke Otomatis' : 'Reset to Automatic'}
                  </button>
                )}
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                {isId
                  ? 'Daftar ini sama dengan tombol "Promo / Diskon" di POS. Coba kecualikan atau paksa pakai promo untuk melihat dampaknya.'
                  : 'This list matches the "Promo / Discount" button at the POS. Exclude or force promotions to see the impact.'}
              </p>

              {availablePromos.length === 0 ? (
                <div style={{ padding: '12px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: '12px' }}>
                  {isId ? 'Tidak ada promo yang memenuhi syarat untuk skenario ini.' : 'No promotions qualify for this scenario.'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {availablePromos.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        background: 'var(--bg-surface)',
                        border: `1px solid ${p.status === 'APPLIED' ? 'var(--color-success)' : 'var(--border-subtle)'}`,
                        borderRadius: 'var(--radius-md)',
                        padding: '10px 12px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>{p.name}</div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                          {statusBadge(p)}
                          <span className="badge badge-sand" style={{ fontFamily: 'var(--font-mono)', fontSize: '10px' }}>{p.code}</span>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{p.isVoucher ? 'Voucher' : isId ? 'Otomatis' : 'Automatic'}</span>
                        </div>
                        {p.status === 'OVERRIDDEN' && p.overriddenBy && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                            {isId ? 'Kalah oleh' : 'Beaten by'} {p.overriddenBy.promotionName}
                            {p.overriddenBy.productName ? ` (${p.overriddenBy.productName})` : ''}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: p.status === 'APPLIED' ? 'var(--color-success)' : 'var(--text-muted)' }}>
                          −{formatCurrency(p.calculatedDiscount)}
                        </div>
                        <div style={{ marginTop: '4px' }}>
                          {p.isVoucher ? (
                            p.status === 'APPLIED' ? (
                              <button type="button" className="btn btn-danger-outline btn-xs" onClick={removeVoucher}>
                                {isId ? 'Hapus Voucher' : 'Remove Voucher'}
                              </button>
                            ) : p.voucherCode ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-xs"
                                onClick={() => {
                                  setVoucherInput(p.voucherCode || '');
                                  setAppliedVoucher((p.voucherCode || '').toUpperCase());
                                }}
                              >
                                {isId ? 'Pakai Voucher' : 'Use Voucher'}
                              </button>
                            ) : (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{isId ? 'Butuh nomor seri' : 'Needs serial code'}</span>
                            )
                          ) : p.status === 'APPLIED' ? (
                            p.isForced ? (
                              <button type="button" className="btn btn-ghost btn-xs" onClick={() => unforcePromo(p.id)}>
                                {isId ? 'Batal Paksa' : 'Unforce'}
                              </button>
                            ) : (
                              <button type="button" className="btn btn-danger-outline btn-xs" onClick={() => excludePromo(p.id)}>
                                ✕ {isId ? 'Kecualikan' : 'Exclude'}
                              </button>
                            )
                          ) : p.status === 'EXCLUDED' ? (
                            <button type="button" className="btn btn-secondary btn-xs" onClick={() => restorePromo(p.id)}>
                              {isId ? 'Pulihkan' : 'Restore'}
                            </button>
                          ) : (
                            <button type="button" className="btn btn-primary btn-xs" onClick={() => forcePromo(p)}>
                              {isId ? 'Paksa Pakai' : 'Force Apply'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {simResult && (
            <div className="card" style={{ padding: '16px' }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowRejected((v) => !v)}
                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: 0, fontWeight: 700, color: 'var(--text-main)' }}
                aria-expanded={showRejected}
              >
                <span>
                  {isId ? 'Tidak Memenuhi Syarat' : 'Not Eligible'} ({rejectedPromos.length})
                </span>
                <span>{showRejected ? '▴' : '▾'}</span>
              </button>
              {hiddenVoucherCount > 0 && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  {isId
                    ? `${hiddenVoucherCount} voucher lain tidak ditampilkan karena butuh kode voucher.`
                    : `${hiddenVoucherCount} other vouchers hidden because they require a voucher code.`}
                </div>
              )}
              {showRejected && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '10px', maxHeight: '320px', overflowY: 'auto' }}>
                  {rejectedPromos.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{isId ? 'Tidak ada.' : 'None.'}</div>
                  ) : (
                    rejectedPromos.map((d) => (
                      <div key={d.promotionId} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '8px 10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                          <strong style={{ fontSize: '12px' }}>{d.promotionName}</strong>
                          <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)', fontSize: '10px' }}>{d.promotionCode}</span>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '3px' }}>{describeReason(d.rejectionReason, isId)}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
