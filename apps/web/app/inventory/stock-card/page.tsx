'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { useToast } from '@/lib/toast-context';

interface VariantStockCardSummaryItem {
  variantId: string;
  variantName: string;
  sku: string;
  barcode?: string | null;
  isActive?: boolean;
  beginningStock: number;
  totalIn: number;
  totalOut: number;
  totalAdjustment: number;
  endingStock: number;
  currentOnHand: number;
  currentReserved: number;
  currentAvailable: number;
  costPrice: number;
  avgCost?: number;
  totalValuation: number;
}

interface StockCardSummaryItem {
  productId: string;
  sku: string;
  barcode?: string;
  name: string;
  categoryName: string;
  uomName: string;
  isLotTracked: boolean;
  hasVariants?: boolean;
  parentOnHand?: number;
  parentSummary?: {
    beginningStock: number;
    totalIn: number;
    totalOut: number;
    totalAdjustment: number;
    endingStock: number;
    currentOnHand: number;
    avgCost: number;
    totalValuation: number;
    hasMovements?: boolean;
  };
  variants?: VariantStockCardSummaryItem[];
  beginningStock: number;
  totalIn: number;
  totalOut: number;
  totalAdjustment: number;
  endingStock: number;
  currentOnHand: number;
  currentReserved: number;
  currentAvailable: number;
  avgCost: number;
  totalValuation: number;
}

interface StockCardLedgerEntry {
  id: string;
  date: string;
  movementType: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  runningBalance: number;
  referenceType: string;
  referenceId?: string;
  notes?: string;
  actor?: string;
  lotNumber?: string;
  variantId?: string | null;
  variantName?: string | null;
  variantSku?: string | null;
}

export default function StockCardPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, selectedOutletIds } = useAuth();
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);

  const [warehouses, setWarehouses] = useState<{ id: string; name: string; code: string; outletId?: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);

  // Filters: Date Range, Outlet, Warehouse, Category, Search
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(1); // First day of current month
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const [summaryList, setSummaryList] = useState<StockCardSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [expandedProductIds, setExpandedProductIds] = useState<Set<string>>(new Set());

  const toggleExpansion = (id: string) => {
    setExpandedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Single Product / Variant Ledger Drilldown Modal
  const [drilldownProduct, setDrilldownProduct] = useState<StockCardSummaryItem | null>(null);
  const [selectedVariantForLedger, setSelectedVariantForLedger] = useState<{ id: string; name: string } | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<StockCardLedgerEntry[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<{ beginningStock: number; totalIn: number; totalOut: number; endingStock: number }>({
    beginningStock: 0,
    totalIn: 0,
    totalOut: 0,
    endingStock: 0,
  });
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // Load Metadata
  const loadMeta = async () => {
    try {
      const [whRes, catRes] = await Promise.all([
        api.get<any[]>('/company/warehouses'),
        api.get<any[]>('/catalog/categories'),
      ]);
      setWarehouses(whRes || []);
      setCategories(catRes || []);
    } catch (err) {
      console.warn('Could not load stock card meta:', err);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    if (activeOutlet?.id) {
      setSelectedOutletId(activeOutlet.id);
    }
  }, [activeOutlet]);

  useEffect(() => {
    const handleOutletChanged = async (e: any) => {
      if (e.detail?.activeOutlet?.id) {
        setSelectedOutletId(e.detail.activeOutlet.id);
      }
      setSelectedWarehouseId('');
      await loadMeta();
      loadStockCardSummary();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const [recalculating, setRecalculating] = useState(false);

  // Load Stock Card Summary for all products in date range
  const loadStockCardSummary = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (selectedCategoryId) params.append('categoryId', selectedCategoryId);
      if (search) params.append('search', search);

      const res = await api.get<StockCardSummaryItem[]>(`/inventory/stock-summary-by-product?${params.toString()}`);
      setSummaryList(res || []);
    } catch (err) {
      console.warn('Could not load stock card summary:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRecalculateAll = async () => {
    setRecalculating(true);
    try {
      await api.post('/inventory/recalculate-all', {});
      showToast(locale === 'id' ? 'Berhasil merekam & menyinkronkan ulang seluruh saldo stok' : 'Stock balances recalculated successfully', 'success');
      await loadStockCardSummary();
    } catch (err: any) {
      showToast(err?.message || (locale === 'id' ? 'Gagal menyinkronkan saldo stok' : 'Failed to recalculate stock balances'), 'error');
    } finally {
      setRecalculating(false);
      setConfirmSyncOpen(false);
    }
  };

  useEffect(() => {
    loadStockCardSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, selectedWarehouseId, selectedCategoryId, selectedOutletIds]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    loadStockCardSummary();
  };

  // Fetch Ledger Data (all product movements, single variant, or parent-only)
  const fetchLedgerData = async (productId: string, variantId?: string) => {
    setLedgerLoading(true);
    try {
      const params = new URLSearchParams({
        productId,
      });
      if (variantId) params.append('variantId', variantId);
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);

      const res = await api.get<{
        beginningStock?: number;
        totalIn?: number;
        totalOut?: number;
        endingStock?: number;
        movements: StockCardLedgerEntry[];
      }>(`/inventory/stock-card?${params.toString()}`);

      setLedgerEntries(res.movements || []);
      setLedgerSummary({
        beginningStock: res.beginningStock ?? 0,
        totalIn: res.totalIn ?? 0,
        totalOut: res.totalOut ?? 0,
        endingStock: res.endingStock ?? 0,
      });
    } catch (err) {
      console.warn('Could not load ledger:', err);
      setLedgerEntries([]);
      setLedgerSummary({
        beginningStock: 0,
        totalIn: 0,
        totalOut: 0,
        endingStock: 0,
      });
    } finally {
      setLedgerLoading(false);
    }
  };

  // Open Product / Variant Ledger Drilldown
  const openProductLedger = async (product: StockCardSummaryItem, variantId?: string, variantName?: string) => {
    setDrilldownProduct(product);
    setSelectedVariantForLedger(variantId ? { id: variantId, name: variantName || '' } : null);
    await fetchLedgerData(product.productId, variantId);
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  const formatDocumentRef = (refId?: string, notes?: string) => {
    if (!refId) return '';
    if (refId.startsWith('cm') && refId.length >= 24) {
      const match = notes?.match(/(ORD-[\w-]+|SO-[\w-]+|GRN-[\w-]+|PO-[\w-]+|TRF-[\w-]+|ADJ-[\w-]+|INV-[\w-]+|VAL-[\w-]+)/i);
      if (match) return `#${match[1]}`;
      return `#${refId.slice(0, 8)}...`;
    }
    return refId.startsWith('#') ? refId : `#${refId}`;
  };

  // Summary Totals
  const totalBeginning = summaryList.reduce((sum, item) => sum + item.beginningStock, 0);
  const totalIn = summaryList.reduce((sum, item) => sum + item.totalIn, 0);
  const totalOut = summaryList.reduce((sum, item) => sum + item.totalOut, 0);
  const totalEnding = summaryList.reduce((sum, item) => sum + item.endingStock, 0);
  const totalValuation = summaryList.reduce((sum, item) => sum + item.totalValuation, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Kartu Stok Inventori (Stock Card)' : 'Inventory Stock Card Statement'}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Laporan pergerakan seluruh produk per rentang tanggal: mencatat Stok Awal, Total Masuk, Total Keluar, Penyesuaian, dan Stok Akhir.'
              : 'Period stock statement across all products: Beginning Stock, Total IN, Total OUT, Adjustments, and Ending Stock.'}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setConfirmSyncOpen(true)}
            disabled={recalculating}
            className="btn btn-primary"
            title="Sinkronisasi & Rekalkulasi Saldo Stok dari Buku Besar Ledger Mutasi (Single Source of Truth)"
          >
            <span>{recalculating ? (locale === 'id' ? '🔄 Menyinkronkan...' : '🔄 Syncing...') : (locale === 'id' ? '⚡ Sinkronisasi Saldo' : '⚡ Sync Balances')}</span>
          </button>
          <button
            type="button"
            onClick={loadStockCardSummary}
            className="btn btn-secondary"
            title={locale === 'id' ? 'Refresh Laporan' : 'Refresh Statement'}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 4v6h-6M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            <span>{locale === 'id' ? 'Segarkan' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>{locale === 'id' ? 'TOTAL STOK AWAL' : 'TOTAL BEGINNING STOCK'}</span>
            <span>🏁</span>
          </div>
          <div className="kpi-value">{totalBeginning.toLocaleString(currencyLocale)}</div>
          <div className="kpi-subtext">{locale === 'id' ? `Per tgl ${new Date(startDate).toLocaleDateString(currencyLocale)}` : `As of ${new Date(startDate).toLocaleDateString(currencyLocale)}`}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{locale === 'id' ? 'TOTAL MASUK (+IN)' : 'TOTAL INFLOW (+IN)'}</span>
            <span>📥</span>
          </div>
          <div className="kpi-value text-primary">+{totalIn.toLocaleString(currencyLocale)}</div>
          <div className="kpi-subtext">{locale === 'id' ? 'Penerimaan PO & Transfer Masuk' : 'PO Receipts & Transfers In'}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{locale === 'id' ? 'TOTAL KELUAR (-OUT)' : 'TOTAL OUTFLOW (-OUT)'}</span>
            <span>📤</span>
          </div>
          <div className="kpi-value text-warning">-{totalOut.toLocaleString(currencyLocale)}</div>
          <div className="kpi-subtext">{locale === 'id' ? 'Penjualan POS & Transfer Keluar' : 'POS Sales & Transfers Out'}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{locale === 'id' ? 'TOTAL STOK AKHIR' : 'TOTAL ENDING STOCK'}</span>
            <span>🏁</span>
          </div>
          <div className="kpi-value" style={{ color: 'var(--brand-ocean)' }}>
            {totalEnding.toLocaleString(currencyLocale)}
          </div>
          <div className="kpi-subtext">
            {locale === 'id' ? 'Valuasi: ' : 'Valuation: '}<strong>Rp {Math.round(totalValuation).toLocaleString(currencyLocale)}</strong>
          </div>
        </div>
      </div>

      {/* Date Range & Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <form onSubmit={handleFilterSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'flex-end' }}>
          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>{locale === 'id' ? 'Dari Tanggal' : 'From Date'}</label>
            <input
              type="date"
              className="form-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>{locale === 'id' ? 'Sampai Tanggal' : 'To Date'}</label>
            <input
              type="date"
              className="form-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div style={{ minWidth: '180px' }}>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>{locale === 'id' ? 'Gudang' : 'Warehouse'}</label>
            <SearchableSelect
              options={[
                { value: '', label: locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --' },
                ...warehouses
                  .filter((w) => !selectedOutletId || !w.outletId || w.outletId === selectedOutletId)
                  .map((w: any) => ({
                    value: w.id,
                    label: `📦 ${w.name}`,
                    subLabel: w.code,
                  })),
              ]}
              value={selectedWarehouseId}
              onChange={(whId) => setSelectedWarehouseId(whId)}
              placeholder={locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --'}
              searchPlaceholder={locale === 'id' ? 'Cari gudang...' : 'Search warehouse...'}
            />
          </div>

          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>{locale === 'id' ? 'Kategori' : 'Category'}</label>
            <select
              className="form-select"
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
            >
              <option value="">{locale === 'id' ? '-- Semua Kategori --' : '-- All Categories --'}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px' }}>{locale === 'id' ? 'Pencarian' : 'Search'}</label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'SKU / Nama...' : 'SKU / Name...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary">
                {locale === 'id' ? 'Filter' : 'Filter'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Stock Card Table */}
      <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
        <div className="table-container" style={{ border: 'none', borderRadius: '0' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }}></th>
                <th style={{ minWidth: '180px' }}>{locale === 'id' ? 'Produk & SKU' : 'Product & SKU'}</th>
                <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                <th>{locale === 'id' ? 'Satuan' : 'UoM'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Awal' : 'Beginning Stock'} ({new Date(startDate).toLocaleDateString(currencyLocale)})</th>
                <th style={{ textAlign: 'right', color: 'var(--color-success)' }}>{locale === 'id' ? '+ Masuk' : '+ Inflow'}</th>
                <th style={{ textAlign: 'right', color: 'var(--color-danger)' }}>{locale === 'id' ? '- Keluar' : '- Outflow'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Penyesuaian' : 'Adjustment'}</th>
                <th style={{ textAlign: 'right', fontWeight: 800 }}>{locale === 'id' ? 'Stok Akhir' : 'Ending Stock'} ({new Date(endDate).toLocaleDateString(currencyLocale)})</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP (Avg Cost)' : 'COGS (Avg Cost)'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Valuasi' : 'Total Valuation'}</th>
                <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Buku Besar' : 'Ledger'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {t('common.loading')}
                  </td>
                </tr>
              ) : summaryList.length === 0 ? (
                <tr>
                  <td colSpan={12} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tidak ada pergerakan stok pada periode tanggal ini.' : 'No stock movements recorded in this date range.'}
                  </td>
                </tr>
              ) : (
                summaryList
                  .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                  .map((item) => {
                    const isExpanded = expandedProductIds.has(item.productId);
                    const hasVars = item.hasVariants && item.variants && item.variants.length > 0;
                    return (
                      <React.Fragment key={item.productId}>
                        <tr style={{ background: isExpanded ? 'var(--bg-subtle)' : undefined }}>
                          <td>
                            {hasVars && (
                              <button
                                type="button"
                                onClick={() => toggleExpansion(item.productId)}
                                className="btn btn-ghost btn-xs"
                                style={{ width: '26px', height: '26px', padding: 0, fontSize: '12px' }}
                                title="Tampilkan / Sembunyikan Rincian Varian"
                              >
                                {isExpanded ? '▼' : '►'}
                              </button>
                            )}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{item.name}</span>
                              {hasVars && (
                                <span
                                  style={{
                                    fontSize: '10px',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    backgroundColor: 'rgba(37, 141, 203, 0.1)',
                                    border: '1px solid var(--brand-ocean)',
                                    color: 'var(--brand-ocean)',
                                    fontWeight: 700,
                                  }}
                                >
                                  🧩 {item.variants!.length} Varian
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {item.sku}
                            </div>
                          </td>
                          <td>
                            <span style={{ fontSize: '13px' }}>{item.categoryName}</span>
                          </td>
                          <td>
                            <span className="badge badge-neutral">{item.uomName}</span>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>
                            {item.beginningStock.toLocaleString(currencyLocale)}
                          </td>
                          <td style={{ textAlign: 'right', color: item.totalIn > 0 ? 'var(--color-success)' : 'var(--text-muted)', fontWeight: item.totalIn > 0 ? 700 : 400 }}>
                            {item.totalIn > 0 ? `+${item.totalIn.toLocaleString(currencyLocale)}` : '0'}
                          </td>
                          <td style={{ textAlign: 'right', color: item.totalOut > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontWeight: item.totalOut > 0 ? 700 : 400 }}>
                            {item.totalOut > 0 ? `-${item.totalOut.toLocaleString(currencyLocale)}` : '0'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {item.totalAdjustment !== 0 ? item.totalAdjustment.toLocaleString(currencyLocale) : '-'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <strong style={{ fontSize: '14px', color: item.endingStock > 0 ? 'var(--text-main)' : 'var(--color-danger)' }}>
                              {item.endingStock.toLocaleString(currencyLocale)}
                            </strong>
                          </td>
                          <td style={{ textAlign: 'right', fontSize: '13px' }}>
                            Rp {Math.round(item.avgCost).toLocaleString(currencyLocale)}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                            Rp {Math.round(item.totalValuation).toLocaleString(currencyLocale)}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => openProductLedger(item)}
                              className="btn btn-secondary btn-xs"
                              title={locale === 'id' ? 'Lihat histori kronologis buku besar kartu stok produk ini' : 'View chronological ledger history for this product'}
                            >
                              📖 {locale === 'id' ? 'Ledger' : 'Ledger'}
                            </button>
                          </td>
                        </tr>

                        {/* Expandable Variant Breakdown in Stock Card */}
                        {isExpanded && hasVars && (
                          <tr style={{ background: 'var(--bg-canvas)' }}>
                            <td></td>
                            <td colSpan={11} style={{ padding: '10px 16px' }}>
                              <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden' }}>
                                <div style={{ padding: '8px 12px', backgroundColor: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-subtle)', fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <span>🧩</span>
                                    <span>{locale === 'id' ? `Rincian Kartu Stok Varian (${item.name}):` : `Variant Stock Card Breakdown (${item.name}):`}</span>
                                  </div>
                                  <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>
                                    {locale === 'id' ? 'Kolom & saldo mutasi sinkron dengan kartu stok induk' : 'Columns & movements reconciled with parent product'}
                                  </span>
                                </div>
                                <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                                      <th style={{ textAlign: 'left', padding: '8px 12px' }}>{locale === 'id' ? 'Varian / Baris' : 'Variant / Line'}</th>
                                      <th style={{ textAlign: 'left', padding: '8px 12px' }}>{locale === 'id' ? 'SKU & Barcode' : 'SKU & Barcode'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>{locale === 'id' ? 'Stok Awal' : 'Beginning Stock'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px', color: 'var(--color-success)' }}>{locale === 'id' ? '+ Masuk' : '+ Inflow'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px', color: 'var(--color-danger)' }}>{locale === 'id' ? '- Keluar' : '- Outflow'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>{locale === 'id' ? 'Penyesuaian' : 'Adjustment'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px', fontWeight: 700 }}>{locale === 'id' ? 'Stok Akhir' : 'Ending Stock'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>{locale === 'id' ? 'HPP Satuan' : 'Unit Cost'}</th>
                                      <th style={{ textAlign: 'right', padding: '8px 12px' }}>{locale === 'id' ? 'Total Valuasi' : 'Total Valuation'}</th>
                                      <th style={{ textAlign: 'center', padding: '8px 12px' }}>{locale === 'id' ? 'Buku Besar' : 'Ledger'}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {/* Saldo Induk (Non-Varian) Row if mutations exist at parent level */}
                                    {item.parentSummary && item.parentSummary.hasMovements && (
                                      <tr style={{ borderBottom: '1px dashed var(--border-subtle)', background: 'rgba(234, 179, 8, 0.04)' }}>
                                        <td style={{ padding: '8px 12px', fontWeight: 600 }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span className="badge badge-warning" style={{ fontSize: '10px' }}>📦 Saldo Induk (Non-Varian)</span>
                                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                              {locale === 'id' ? '(Mutasi tanpa spesifikasi varian)' : '(Mutations without variant specification)'}
                                            </span>
                                          </div>
                                        </td>
                                        <td style={{ padding: '8px 12px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                                          {item.sku}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600 }}>
                                          {item.parentSummary.beginningStock.toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', color: item.parentSummary.totalIn > 0 ? 'var(--color-success)' : 'var(--text-muted)', fontWeight: item.parentSummary.totalIn > 0 ? 700 : 400 }}>
                                          {item.parentSummary.totalIn > 0 ? `+${item.parentSummary.totalIn.toLocaleString(currencyLocale)}` : '0'}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', color: item.parentSummary.totalOut > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontWeight: item.parentSummary.totalOut > 0 ? 700 : 400 }}>
                                          {item.parentSummary.totalOut > 0 ? `-${item.parentSummary.totalOut.toLocaleString(currencyLocale)}` : '0'}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                          {item.parentSummary.totalAdjustment !== 0 ? item.parentSummary.totalAdjustment.toLocaleString(currencyLocale) : '-'}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: item.parentSummary.endingStock > 0 ? 'var(--text-main)' : 'var(--color-danger)' }}>
                                          {item.parentSummary.endingStock.toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                          Rp {Math.round(item.parentSummary.avgCost || item.avgCost).toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                          Rp {Math.round(item.parentSummary.totalValuation).toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                          <button
                                            type="button"
                                            onClick={() => openProductLedger(item, 'PARENT_ONLY', 'Saldo Induk (Non-Varian)')}
                                            className="btn btn-secondary btn-xs"
                                            title="Buku besar mutasi non-varian"
                                          >
                                            📖 Ledger
                                          </button>
                                        </td>
                                      </tr>
                                    )}

                                    {/* Individual Variant Rows */}
                                    {item.variants!.map((v) => (
                                      <tr key={v.variantId} style={{ borderBottom: '1px dashed var(--border-subtle)' }}>
                                        <td style={{ padding: '8px 12px', fontWeight: 600 }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span>🧩 {v.variantName}</span>
                                            {v.isActive === false && (
                                              <span
                                                className="badge badge-neutral"
                                                style={{
                                                  fontSize: '9.5px',
                                                  padding: '1px 5px',
                                                  backgroundColor: 'rgba(100, 116, 139, 0.15)',
                                                  color: '#64748b',
                                                  border: '1px solid rgba(100, 116, 139, 0.3)',
                                                }}
                                                title="Varian dinonaktifkan, tetap ditampilkan karena memiliki riwayat mutasi / saldo stok"
                                              >
                                                🔒 Non-Aktif
                                              </span>
                                            )}
                                          </div>
                                        </td>
                                        <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: 'var(--brand-ocean)' }}>
                                          <div>{v.sku}</div>
                                          {v.barcode && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>🏷️ {v.barcode}</div>}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600 }}>
                                          {v.beginningStock.toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', color: v.totalIn > 0 ? 'var(--color-success)' : 'var(--text-muted)', fontWeight: v.totalIn > 0 ? 700 : 400 }}>
                                          {v.totalIn > 0 ? `+${v.totalIn.toLocaleString(currencyLocale)}` : '0'}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', color: v.totalOut > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontWeight: v.totalOut > 0 ? 700 : 400 }}>
                                          {v.totalOut > 0 ? `-${v.totalOut.toLocaleString(currencyLocale)}` : '0'}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                          {v.totalAdjustment !== 0 ? v.totalAdjustment.toLocaleString(currencyLocale) : '-'}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: v.endingStock > 0 ? 'var(--text-main)' : 'var(--color-danger)' }}>
                                          {v.endingStock.toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                          Rp {Math.round(v.costPrice || v.avgCost || 0).toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                          Rp {Math.round(v.totalValuation).toLocaleString(currencyLocale)}
                                        </td>
                                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                                          <button
                                            type="button"
                                            onClick={() => openProductLedger(item, v.variantId, v.variantName)}
                                            className="btn btn-secondary btn-xs"
                                            title={`Buku besar mutasi ${v.variantName}`}
                                          >
                                            📖 Ledger
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                  <tfoot>
                                    <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700, borderTop: '2px solid var(--border-subtle)' }}>
                                      <td colSpan={2} style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>
                                        <span style={{ color: 'var(--color-success)' }}>✓</span> {locale === 'id' ? 'Total Rekonsiliasi (Varian + Saldo Induk)' : 'Reconciliation Total (Variants + Parent)'}
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                        {item.beginningStock.toLocaleString(currencyLocale)}
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right', color: 'var(--color-success)' }}>
                                        {item.totalIn > 0 ? `+${item.totalIn.toLocaleString(currencyLocale)}` : '0'}
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right', color: 'var(--color-danger)' }}>
                                        {item.totalOut > 0 ? `-${item.totalOut.toLocaleString(currencyLocale)}` : '0'}
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                                        {item.totalAdjustment !== 0 ? item.totalAdjustment.toLocaleString(currencyLocale) : '-'}
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right', color: 'var(--brand-ocean)' }}>
                                        {item.endingStock.toLocaleString(currencyLocale)}
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right', color: 'var(--text-muted)', fontSize: '11px' }}>
                                        (Avg: Rp {Math.round(item.avgCost).toLocaleString(currencyLocale)})
                                      </td>
                                      <td style={{ padding: '8px 12px', textAlign: 'right', color: 'var(--brand-ocean)' }}>
                                        Rp {Math.round(item.totalValuation).toLocaleString(currencyLocale)}
                                      </td>
                                      <td></td>
                                    </tr>
                                  </tfoot>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={summaryList.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'produk' : 'products'}
        />
      </div>

      {/* Modal: Single Product Ledger Drilldown */}
      <ModalPortal isOpen={!!drilldownProduct} onClose={() => setDrilldownProduct(null)}>
        {drilldownProduct && (
          <div className="modal-card modal-card-lg" style={{ maxWidth: '900px', width: '100%' }}>
            <div className="card-header">
              <div>
                <h2 style={{ fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span>{locale === 'id' ? 'Buku Besar Kartu Stok:' : 'Stock Card Ledger:'}</span>
                  <span>{drilldownProduct.name}</span>
                  {selectedVariantForLedger && (
                    <span className="badge badge-brand" style={{ fontSize: '12px' }}>
                      {selectedVariantForLedger.name}
                    </span>
                  )}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  SKU: <code style={{ fontFamily: 'var(--font-mono)' }}>{drilldownProduct.sku}</code> • {locale === 'id' ? 'Satuan:' : 'UoM:'} {drilldownProduct.uomName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldownProduct(null)}
                className="btn btn-ghost btn-sm"
              >
                ✕
              </button>
            </div>

            {/* If product has variants, show switcher pills */}
            {drilldownProduct.hasVariants && (
              <div style={{ padding: '0 16px 12px 16px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Filter Varian:' : 'Filter Variant:'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVariantForLedger(null);
                    fetchLedgerData(drilldownProduct.productId);
                  }}
                  className={`btn btn-xs ${!selectedVariantForLedger ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ borderRadius: '20px' }}
                >
                  🌐 {locale === 'id' ? 'Semua Mutasi Produk' : 'All Product Movements'}
                </button>
                {drilldownProduct.parentSummary?.hasMovements && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVariantForLedger({ id: 'PARENT_ONLY', name: 'Saldo Induk (Non-Varian)' });
                      fetchLedgerData(drilldownProduct.productId, 'PARENT_ONLY');
                    }}
                    className={`btn btn-xs ${selectedVariantForLedger?.id === 'PARENT_ONLY' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ borderRadius: '20px' }}
                  >
                    📦 Saldo Induk
                  </button>
                )}
                {drilldownProduct.variants?.map((v) => {
                  const isSelected = selectedVariantForLedger?.id === v.variantId;
                  return (
                    <button
                      key={v.variantId}
                      type="button"
                      onClick={() => {
                        setSelectedVariantForLedger({ id: v.variantId, name: v.variantName });
                        fetchLedgerData(drilldownProduct.productId, v.variantId);
                      }}
                      className={`btn btn-xs ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ borderRadius: '20px' }}
                    >
                      🧩 {v.variantName}
                    </button>
                  );
                })}
              </div>
            )}

            {ledgerLoading ? (
              <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
                {t('common.loading')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Ledger Quick Summary Strip */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', background: 'var(--bg-subtle)', padding: '12px', borderRadius: 'var(--radius-md)' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? 'Stok Awal' : 'Beginning Stock'} ({new Date(startDate).toLocaleDateString(currencyLocale)})
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700 }}>{ledgerSummary.beginningStock.toLocaleString(currencyLocale)} {drilldownProduct.uomName}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--color-success)' }}>
                      {locale === 'id' ? 'Total Masuk (+IN)' : 'Total Inflow (+IN)'}
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--color-success)' }}>+{ledgerSummary.totalIn.toLocaleString(currencyLocale)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--color-danger)' }}>
                      {locale === 'id' ? 'Total Keluar (-OUT)' : 'Total Outflow (-OUT)'}
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--color-danger)' }}>-{ledgerSummary.totalOut.toLocaleString(currencyLocale)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--brand-ocean)' }}>
                      {locale === 'id' ? 'Stok Akhir' : 'Ending Stock'} ({new Date(endDate).toLocaleDateString(currencyLocale)})
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--brand-ocean)' }}>{ledgerSummary.endingStock.toLocaleString(currencyLocale)} {drilldownProduct.uomName}</div>
                  </div>
                </div>

                <div className="table-responsive" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                  <table className="data-table" style={{ fontSize: '12px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Waktu & Tanggal' : 'Date & Time'}</th>
                        <th>{locale === 'id' ? 'Tipe Mutasi' : 'Movement Type'}</th>
                        <th>{locale === 'id' ? 'No. Referensi / Dokumen' : 'Ref / Document No.'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Perubahan Qty' : 'Qty Change'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Saldo Berjalan' : 'Running Balance'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP Unit' : 'Unit Cost'}</th>
                        <th>{locale === 'id' ? 'Lot / Batch' : 'Lot / Batch'}</th>
                        <th>{locale === 'id' ? 'Pengguna / Pelaku' : 'User / Actor'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* Beginning Stock Baseline Row */}
                      {startDate && (
                        <tr style={{ background: 'var(--bg-subtle)', fontWeight: 600 }}>
                          <td>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {locale === 'id' ? `Sebelum ${new Date(startDate).toLocaleDateString(currencyLocale)}` : `Before ${new Date(startDate).toLocaleDateString(currencyLocale)}`}
                            </span>
                          </td>
                          <td>
                            <span className="badge badge-neutral">SALDO_AWAL</span>
                          </td>
                          <td>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Saldo stok awal periode' : 'Beginning period balance'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>-</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                            {ledgerSummary.beginningStock}
                          </td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>-</td>
                          <td>-</td>
                          <td><span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>System</span></td>
                        </tr>
                      )}

                      {ledgerEntries.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Tidak ada mutasi baru pada rentang tanggal ini.' : 'No stock movements recorded in this date range.'}
                          </td>
                        </tr>
                      ) : (
                        ledgerEntries.map((e) => (
                          <tr key={e.id}>
                            <td>{new Date(e.date).toLocaleString(currencyLocale)}</td>
                            <td>
                              <span className={`badge ${e.quantity > 0 ? 'badge-success' : 'badge-danger'}`}>
                                {e.movementType}
                              </span>
                            </td>
                            <td>
                              <strong>{e.referenceType}</strong>
                              {e.variantName && (
                                <div style={{ marginTop: '2px' }}>
                                  <span className="badge badge-brand" style={{ fontSize: '10px', padding: '1px 6px' }}>
                                    🧩 {e.variantName}
                                  </span>
                                </div>
                              )}
                              {e.referenceId && (
                                <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                  {formatDocumentRef(e.referenceId, e.notes)}
                                </span>
                              )}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: e.quantity > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                              {e.quantity > 0 ? `+${e.quantity}` : e.quantity}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {e.runningBalance}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              Rp {Math.round(e.unitCost).toLocaleString(currencyLocale)}
                            </td>
                            <td>
                              {e.lotNumber ? <span className="badge badge-neutral">{e.lotNumber}</span> : '-'}
                            </td>
                            <td>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{e.actor || 'System'}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setDrilldownProduct(null)}
                    className="btn btn-secondary"
                  >
                    {locale === 'id' ? 'Tutup' : 'Close'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalPortal>

      {/* Confirmation Modal for Recalculate/Sync Balances */}
      <ConfirmationModal
        isOpen={confirmSyncOpen}
        title={locale === 'id' ? '⚡ Konfirmasi Sinkronisasi Saldo Stok' : '⚡ Confirm Stock Balance Synchronization'}
        message={
          locale === 'id'
            ? 'Sistem akan menghitung ulang seluruh saldo fisik inventaris berdasarkan buku besar mutasi stok (Single Source of Truth). Proses ini aman dan memastikan integritas data stok. Lanjutkan?'
            : 'The system will recalculate all inventory stock balances from the immutable movement ledger (Single Source of Truth). Continue?'
        }
        confirmLabel={locale === 'id' ? 'Ya, Sinkronkan Saldo' : 'Yes, Sync Balances'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="primary"
        isLoading={recalculating}
        onConfirm={handleRecalculateAll}
        onCancel={() => setConfirmSyncOpen(false)}
      />
    </div>
  );
}
