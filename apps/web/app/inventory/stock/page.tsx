'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { useToast } from '@/lib/toast-context';
import { exportReportToExcel, exportReportToCsv } from '@/lib/report-export';
import { StatCard, StatGrid } from '@/components/common/StatCard';


interface ProductLotDetail {
  lotId?: string;
  lotNumber: string;
  expiryDate?: string;
  qtyOnHand: number;
  qtyReserved?: number;
  qtyAvailable: number;
  avgCost?: number;
  warehouseId?: string;
  warehouseName?: string;
  outletName?: string;
  variantId?: string | null;
}

interface StockProductSummary {
  productId: string;
  sku: string;
  barcode?: string;
  name: string;
  categoryName: string;
  uomName: string;
  isLotTracked: boolean;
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
  hasVariants?: boolean;
  parentOnHand?: number;
  variants?: Array<{
    variantId: string;
    sku: string;
    barcode?: string;
    variantName: string;
    isActive?: boolean;
    currentOnHand: number;
    currentReserved: number;
    currentAvailable: number;
    costPrice: number;
    totalValuation: number;
    lots?: ProductLotDetail[];
  }>;
  lots: ProductLotDetail[];
}

interface WarehouseStockBreakdown {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  outletName: string;
  isDefault: boolean;
  isSalesWarehouse: boolean;
  qtyOnHand: number;
  qtyReserved: number;
  qtyAvailable: number;
  avgCost: number;
  totalValuation: number;
  lots: {
    lotId: string;
    lotNumber: string;
    expiryDate?: string;
    manufactureDate?: string;
    qtyOnHand: number;
    qtyReserved: number;
    qtyAvailable: number;
    avgCost: number;
  }[];
}

interface ProductWarehouseBreakdownResponse {
  product: {
    id: string;
    sku: string;
    code: string;
    name: string;
    barcode?: string;
    imageUrl?: string;
    categoryName: string;
    uomName: string;
    isLotTracked: boolean;
    isExpiryTracked: boolean;
    baseSellingPrice: number;
    basePurchasePrice: number;
  };
  totals: {
    qtyOnHand: number;
    qtyReserved: number;
    qtyAvailable: number;
    totalValuation: number;
  };
  warehouses: WarehouseStockBreakdown[];
}

interface FlatLotStockRow {
  key: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  isParentStock?: boolean;
  sku: string;
  barcode?: string;
  name: string;
  categoryName: string;
  uomName: string;
  isLotTracked: boolean;
  lotId?: string;
  lotNumber: string;
  expiryDate?: string;
  daysUntilExpiry: number | null;
  expiryStatus: 'SAFE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_EXPIRY' | 'NON_LOT';
  qtyOnHand: number;
  qtyReserved: number;
  qtyAvailable: number;
  avgCost: number;
  totalValuation: number;
  warehouseName: string;
  outletName: string;
}

interface WarehouseItem {
  id: string;
  name: string;
  code: string;
  outletId?: string;
  outlet?: { id: string; name: string };
}

export default function StockOverviewPage() {
  const { t, locale } = useI18n();
  const { activeOutlet, selectedOutletIds } = useAuth();
  const { showToast } = useToast();

  const formatDateDisplay = (dateVal: string | Date | undefined | null) => {
    if (!dateVal) return '-';
    const str = typeof dateVal === 'string' ? dateVal : dateVal.toISOString();
    const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match && match[1] && match[2] && match[3]) {
      const year = match[1];
      const month = match[2];
      const day = match[3];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const mIdx = parseInt(month, 10) - 1;
      return `${parseInt(day, 10)} ${months[mIdx] || month} ${year}`;
    }
    const d = new Date(dateVal);
    return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [viewMode, setViewMode] = useState<'BY_ITEM' | 'BY_LOT'>('BY_ITEM');
  const [expiryStatusFilter, setExpiryStatusFilter] = useState<'ALL' | 'EXPIRING_SOON' | 'EXPIRED' | 'SAFE' | 'NON_LOT'>('ALL');
  const [showZeroStockLots, setShowZeroStockLots] = useState<boolean>(false);

  const [stockList, setStockList] = useState<StockProductSummary[]>([]);
  const [expandedProductIds, setExpandedProductIds] = useState<Set<string>>(new Set());
  const [collapsedVariantIds, setCollapsedVariantIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  // Export State
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Active Stock Reservation Inspector Modal
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [selectedResProduct, setSelectedResProduct] = useState<{ id?: string; name?: string; sku?: string } | null>(null);
  const [reservationsList, setReservationsList] = useState<any[]>([]);
  const [loadingReservations, setLoadingReservations] = useState(false);
  const [releasingResId, setReleasingResId] = useState<string | null>(null);

  const openReservationModal = async (productId?: string, productName?: string, productSku?: string) => {
    setSelectedResProduct(productId ? { id: productId, name: productName, sku: productSku } : null);
    setReservationModalOpen(true);
    setLoadingReservations(true);
    try {
      const url = productId ? `/inventory/reservations?productId=${productId}` : '/inventory/reservations';
      const res = await api.get<any[]>(url);
      setReservationsList(res || []);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat rincian reservasi stok' : 'Failed to load stock reservation details'));
    } finally {
      setLoadingReservations(false);
    }
  };

  // Export Stock Handler
  const handleExportStock = (format: 'xlsx' | 'csv') => {
    try {
      setIsExporting(true);
      setExportDropdownOpen(false);

      if (stockList.length === 0) {
        showToast('error', (locale === 'id' ? 'Tidak ada data stok untuk di-export.' : "No stock data to export."));
        return;
      }

      const headers = [
        'No',
        'SKU',
        'Barcode',
        'Nama Produk',
        'Kategori',
        'Satuan',
        'Stok Awal',
        'Total Masuk (+)',
        'Total Keluar (-)',
        'Penyesuaian (Adj)',
        'Stok Fisik (On-Hand)',
        'Stok Reserved (Kasir)',
        'Stok Tersedia (Available)',
        'HPP Satuan (Rp)',
        'Total Valuasi (Rp)',
        'Rincian Lot & Kedaluwarsa',
      ];

      let grandTotalOnHand = 0;
      let grandTotalReserved = 0;
      let grandTotalAvailable = 0;
      let grandTotalValuation = 0;

      const rows = stockList.map((item, idx) => {
        grandTotalOnHand += item.currentOnHand || 0;
        grandTotalReserved += item.currentReserved || 0;
        grandTotalAvailable += item.currentAvailable || 0;
        grandTotalValuation += item.totalValuation || 0;

        const validExportLots = (item.lots || []).filter((l) => showZeroStockLots || Math.abs(l.qtyOnHand) > 0.0001);
        const lotsStr = validExportLots.length > 0
          ? validExportLots.map((l) => `${l.lotNumber} (${l.qtyOnHand} pcs${l.expiryDate ? `, Exp: ${formatDateDisplay(l.expiryDate)}` : ''})`).join('; ')
          : '-';

        return [
          idx + 1,
          item.sku,
          item.barcode || '-',
          item.name,
          item.categoryName || '-',
          item.uomName || 'Unit',
          item.beginningStock,
          item.totalIn,
          item.totalOut,
          item.totalAdjustment,
          item.currentOnHand,
          item.currentReserved,
          item.currentAvailable,
          Math.round(item.avgCost || 0),
          Math.round(item.totalValuation || 0),
          lotsStr,
        ];
      });

      const totalsRow = [
        'TOTAL',
        '',
        '',
        `${stockList.length} Produk`,
        '',
        '',
        '',
        '',
        '',
        '',
        grandTotalOnHand,
        grandTotalReserved,
        grandTotalAvailable,
        '',
        grandTotalValuation,
        '',
      ];

      const currentWhName = selectedWarehouseId
        ? warehouses.find((w) => w.id === selectedWarehouseId)?.name || (locale === 'id' ? 'Semua Gudang' : 'All Warehouses')
        : (locale === 'id' ? 'Semua Gudang' : 'All Warehouses');

      const meta = {
        reportTitle: 'LAPORAN SALDO & VALUASI STOK (STOCK VALUATION OVERVIEW)',
        outletName: activeOutlet?.name || (locale === 'id' ? 'Semua Outlet' : 'All Outlets'),
        periodLabel: `Gudang: ${currentWhName}`,
        printedBy: 'Staff',
      };

      const dateTag = new Date().toISOString().slice(0, 10);
      const filename = `Saldo_Stok_${currentWhName.replace(/\s+/g, '_')}_${dateTag}`;

      if (format === 'xlsx') {
        exportReportToExcel(
          filename,
          [
            {
              name: 'Saldo Stok',
              title: 'RINGKASAN SALDO & VALUASI STOK',
              subtitle: `Gudang: ${currentWhName}`,
              headers,
              rows,
              totals: totalsRow,
            },
          ],
          meta
        );
      } else {
        exportReportToCsv(filename, headers, [...rows, totalsRow], meta);
      }

      showToast('success', locale === 'id' ? `Export ${format.toUpperCase()} berhasil diunduh (${stockList.length} produk).` : `${format.toUpperCase()} export downloaded (${stockList.length} products).`);
    } catch (err: any) {
      showToast('error', (locale === 'id' ? `Gagal export data: ${err.message || 'Terjadi kesalahan'}` : `Failed to export data: ${err.message || 'An error occurred'}`));
    } finally {
      setIsExporting(false);
    }
  };

  const handleForceReleaseReservation = async (reservationId: string) => {
    setReleasingResId(reservationId);
    try {
      await api.post(`/inventory/reservations/${reservationId}/release`, {});
      showToast('success', (locale === 'id' ? 'Reservasi stok berhasil dilepas!' : "Stock reservation released successfully!"));
      setReservationsList((prev) => prev.filter((r) => r.id !== reservationId));
      await loadStockData();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal melepas reservasi stok' : 'Failed to release stock reservation'));
    } finally {
      setReleasingResId(null);
    }
  };


  // Multi-Warehouse Breakdown Modal (Catatan 12)
  const [selectedProductIdForBreakdown, setSelectedProductIdForBreakdown] = useState<string | null>(null);
  const [breakdownData, setBreakdownData] = useState<ProductWarehouseBreakdownResponse | null>(null);
  const [breakdownLoading, setBreakdownLoading] = useState(false);
  const [breakdownOnlyWithStock, setBreakdownOnlyWithStock] = useState(true);

  // Load Meta
  const loadMeta = async () => {
    try {
      const [whRes, catRes] = await Promise.all([
        api.get<WarehouseItem[]>('/company/warehouses'),
        api.get<any[]>('/catalog/categories'),
      ]);
      const loadedWhs = whRes || [];
      setWarehouses(loadedWhs);
      setCategories(catRes || []);
    } catch (err) {
      console.warn('Could not load metadata:', err);
    }
  };

  useEffect(() => {
    loadMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [recalculating, setRecalculating] = useState(false);

  // Load Stock Overview Data
  const loadStockData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (selectedCategoryId) params.append('categoryId', selectedCategoryId);
      if (search) params.append('search', search);

      const res = await api.get<StockProductSummary[]>(`/inventory/stock-summary-by-product?${params.toString()}`);
      setStockList(res || []);
    } catch (err) {
      console.warn('Could not load stock summary:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRecalculateAll = async () => {
    setRecalculating(true);
    try {
      await api.post('/inventory/recalculate-all', {});
      await loadStockData();
    } catch (err) {
      console.warn('Could not recalculate stock balances:', err);
    } finally {
      setRecalculating(false);
    }
  };

  useEffect(() => {
    loadStockData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWarehouseId, selectedCategoryId, selectedOutletIds]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedWarehouseId, selectedCategoryId, viewMode, expiryStatusFilter, showZeroStockLots]);

  useEffect(() => {
    const handleOutletChanged = async () => {
      setSelectedWarehouseId('');
      await loadMeta();
      loadStockData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Handle Search submit
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadStockData();
  };

  // Toggle Lot Expansion
  const toggleLotExpansion = (productId: string) => {
    setExpandedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  // Toggle Variant Collapse inside Product Hierarchy
  const toggleVariantCollapse = (variantKey: string) => {
    setCollapsedVariantIds((prev) => {
      const next = new Set(prev);
      if (next.has(variantKey)) next.delete(variantKey);
      else next.add(variantKey);
      return next;
    });
  };

  // Open Multi-Warehouse Breakdown Modal
  const openBreakdownModal = async (productId: string) => {
    setSelectedProductIdForBreakdown(productId);
    setBreakdownLoading(true);
    setBreakdownOnlyWithStock(true);
    try {
      const res = await api.get<ProductWarehouseBreakdownResponse>(`/inventory/products/${productId}/warehouses-stock`);
      setBreakdownData(res);
    } catch (err) {
      console.warn('Could not load warehouse stock breakdown:', err);
    } finally {
      setBreakdownLoading(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  // Calculate Global KPI Totals
  const totalOnHand = stockList.reduce((sum, item) => sum + item.currentOnHand, 0);
  const totalValuation = stockList.reduce((sum, item) => sum + item.totalValuation, 0);

  // Flatten stock list into flat rows for "View Lots & Expired" mode
  const allFlatLotRows: FlatLotStockRow[] = stockList.flatMap((item, pIdx): FlatLotStockRow[] => {
    if (item.isLotTracked && item.lots && item.lots.length > 0) {
      const activeOrFilteredLots = item.lots.filter((lot) => showZeroStockLots || Math.abs(lot.qtyOnHand) > 0.0001);
      return activeOrFilteredLots.map((lot, lIdx) => {
        const diffDays = lot.expiryDate
          ? Math.ceil((new Date(lot.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
          : null;

        let status: 'SAFE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_EXPIRY' = 'NO_EXPIRY';
        if (diffDays !== null) {
          if (diffDays <= 0) status = 'EXPIRED';
          else if (diffDays <= 30) status = 'EXPIRING_SOON';
          else status = 'SAFE';
        }

        const matchedVar = lot.variantId
          ? item.variants?.find((v) => v.variantId === lot.variantId || (v as any).id === lot.variantId)
          : undefined;
        const isParentStock = Boolean(item.hasVariants && !lot.variantId);
        const avgCost = lot.avgCost || matchedVar?.costPrice || item.avgCost;
        const lotValuation = lot.qtyOnHand * avgCost;

        return {
          key: `flat-lot-${item.productId}-${lot.warehouseId || 'nowh'}-${lot.lotId || lot.lotNumber || 'nolot'}-${pIdx}-${lIdx}`,
          productId: item.productId,
          variantId: lot.variantId || undefined,
          variantName: matchedVar?.variantName,
          isParentStock,
          sku: matchedVar?.sku || (isParentStock ? `${item.sku} (Induk)` : item.sku),
          barcode: matchedVar?.barcode || item.barcode,
          name: item.name,
          categoryName: item.categoryName,
          uomName: item.uomName,
          isLotTracked: true,
          lotId: lot.lotId,
          lotNumber: lot.lotNumber,
          expiryDate: lot.expiryDate,
          daysUntilExpiry: diffDays,
          expiryStatus: status,
          qtyOnHand: lot.qtyOnHand,
          qtyReserved: lot.qtyReserved || 0,
          qtyAvailable: lot.qtyAvailable,
          avgCost,
          totalValuation: lotValuation,
          warehouseName: lot.warehouseName || (selectedWarehouseId ? warehouses.find((w) => w.id === selectedWarehouseId)?.name || (locale === 'id' ? 'Semua Gudang' : 'All Warehouses') : 'Gudang Utama'),
          outletName: lot.outletName || (selectedWarehouseId ? warehouses.find((w) => w.id === selectedWarehouseId)?.outlet?.name || '-' : '-'),
        };
      });
    } else {
      // Non-lot tracked product or product with no lots yet -> 1 row as requested
      return [
        {
          key: `flat-nonlot-${item.productId}-${pIdx}`,
          productId: item.productId,
          sku: item.sku,
          barcode: item.barcode,
          name: item.name,
          categoryName: item.categoryName,
          uomName: item.uomName,
          isLotTracked: false,
          lotId: undefined,
          lotNumber: '- (Non-Lot)',
          expiryDate: undefined,
          daysUntilExpiry: null,
          expiryStatus: 'NON_LOT' as const,
          qtyOnHand: item.currentOnHand,
          qtyReserved: item.currentReserved,
          qtyAvailable: item.currentAvailable,
          avgCost: item.avgCost,
          totalValuation: item.totalValuation,
          warehouseName: selectedWarehouseId ? warehouses.find((w) => w.id === selectedWarehouseId)?.name || (locale === 'id' ? 'Semua Gudang' : 'All Warehouses') : (locale === 'id' ? 'Semua Gudang' : 'All Warehouses'),
          outletName: selectedWarehouseId ? warehouses.find((w) => w.id === selectedWarehouseId)?.outlet?.name || '-' : '-',
        },
      ];
    }
  });

  // Filter flat lot rows based on expiry filter and zero stock filter
  const filteredFlatLotRows = allFlatLotRows.filter((row: FlatLotStockRow) => {
    if (row.isLotTracked && !showZeroStockLots && Math.abs(row.qtyOnHand) <= 0.0001) return false;
    if (expiryStatusFilter === 'EXPIRING_SOON') return row.expiryStatus === 'EXPIRING_SOON';
    if (expiryStatusFilter === 'EXPIRED') return row.expiryStatus === 'EXPIRED';
    if (expiryStatusFilter === 'SAFE') return row.expiryStatus === 'SAFE';
    if (expiryStatusFilter === 'NON_LOT') return row.expiryStatus === 'NON_LOT' || row.expiryStatus === 'NO_EXPIRY';
    return true;
  });

  const totalLotsCount = allFlatLotRows.filter((r: FlatLotStockRow) => r.isLotTracked && (showZeroStockLots || Math.abs(r.qtyOnHand) > 0.0001)).length;
  const totalExpiringSoonCount = allFlatLotRows.filter((r: FlatLotStockRow) => r.expiryStatus === 'EXPIRING_SOON').length;
  const totalExpiredCount = allFlatLotRows.filter((r: FlatLotStockRow) => r.expiryStatus === 'EXPIRED').length;

  const currentTotal = viewMode === 'BY_ITEM' ? stockList.length : filteredFlatLotRows.length;
  const paginatedStockList = stockList.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const paginatedFlatLotRows = filteredFlatLotRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Tampilan Stok Akhir Produk & Lot' : 'Stock Overview & Batch Balances'}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Monitoring saldo stok akhir per produk, rincian detail per lot/batch & expired date, dan sebaran stok antar gudang.'
              : 'Real-time ending stock balances per product, lot/batch & expiry breakdown, and multi-warehouse distribution.'}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* Export Dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setExportDropdownOpen((prev) => !prev)}
              disabled={isExporting}
              className="btn btn-secondary"
              title={locale === 'id' ? "Export saldo dan valuasi stok ke Excel / CSV" : "Export stock balances and valuation to Excel / CSV"}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{isExporting ? 'Mengexport...' : 'Export Saldo'}</span>
              <span style={{ fontSize: '10px', marginLeft: '2px' }}>▼</span>
            </button>

            {exportDropdownOpen && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 100 }}
                  onClick={() => setExportDropdownOpen(false)}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: '4px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: 'var(--shadow-lg)',
                    minWidth: '180px',
                    zIndex: 101,
                    padding: '4px 0',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleExportStock('xlsx')}
                    style={{
                      padding: '8px 14px',
                      textAlign: 'left',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: 'var(--text-main)',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-subtle)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                  >
                    <span>Export Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportStock('csv')}
                    style={{
                      padding: '8px 14px',
                      textAlign: 'left',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: 'var(--text-main)',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-subtle)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                  >
                    <span>Export CSV (.csv)</span>
                  </button>
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => openReservationModal()}
            className="btn btn-warning"
            title={locale === 'id' ? "Lihat seluruh stok yang sedang ditahan/direservasi oleh keranjang aktif kasir" : "View all stock currently held/reserved by active cashier carts"}
          >
            <span>{locale === 'id' ? "Cek Stok Reserved" : "Check Reserved Stock"}</span>
          </button>
          <button
            type="button"
            onClick={handleRecalculateAll}
            disabled={recalculating}
            className="btn btn-primary"
            title={locale === 'id' ? "Sinkronisasi & Rekalkulasi Saldo Stok dari Buku Besar Ledger Mutasi (Single Source of Truth)" : "Sync & Recalculate Stock Balances from the Movement Ledger (Single Source of Truth)"}
          >
            <span>{recalculating ? 'Menyinkronkan...' : 'Sinkronisasi Saldo'}</span>
          </button>
          <button
            type="button"
            onClick={loadStockData}
            className="btn btn-secondary"
            title={locale === 'id' ? "Refresh Data Stok" : "Refresh Stock Data"}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 4v6h-6M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            <span>Refresh</span>
          </button>
        </div>

      </div>

      {/* KPI Cards */}
      <StatGrid>
        <StatCard
          label={locale === 'id' ? 'Total Stok Fisik' : 'Total On-Hand Stock'}
          value={totalOnHand.toLocaleString(currencyLocale)}
          hint={locale === 'id' ? `${stockList.length} SKU terdaftar` : `${stockList.length} SKUs registered`}
        />
        <StatCard
          label={locale === 'id' ? 'Lot / Batch Aktif' : 'Active Lots / Batches'}
          value={totalLotsCount.toLocaleString(currencyLocale)}
          hint={locale === 'id' ? 'Jumlah lot fisik di gudang' : 'Physical lots in warehouses'}
        />
        <StatCard
          label={locale === 'id' ? 'Hampir / Sudah Kedaluwarsa' : 'Expiring / Expired'}
          value={totalExpiringSoonCount + totalExpiredCount}
          tone={totalExpiredCount > 0 ? 'danger' : totalExpiringSoonCount > 0 ? 'warning' : 'neutral'}
          hint={locale === 'id'
            ? `${totalExpiredCount} kedaluwarsa · ${totalExpiringSoonCount} < 30 hari`
            : `${totalExpiredCount} expired · ${totalExpiringSoonCount} < 30 days`}
        />
        <StatCard
          label={locale === 'id' ? 'Valuasi Stok (HPP)' : 'Stock Valuation (COGS)'}
          value={`Rp ${Math.round(totalValuation).toLocaleString(currencyLocale)}`}
          hint={locale === 'id' ? 'Berdasarkan Moving Average Cost' : 'Based on Moving Average Cost'}
        />
      </StatGrid>

      {/* View Switcher & Filter Bar */}
      <div className="card" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* Mode Selector Tabs */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
          <div style={{ display: 'inline-flex', gap: '4px', background: 'var(--bg-subtle)', padding: '4px', borderRadius: 'var(--radius-md)' }}>
            <button
              type="button"
              onClick={() => {
                setViewMode('BY_ITEM');
                setCurrentPage(1);
              }}
              className={`btn btn-sm ${viewMode === 'BY_ITEM' ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '6px 14px', fontSize: '13px', fontWeight: 600 }}
            >
              {locale === 'id' ? 'Per Produk' : 'By Product'}
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('BY_LOT');
                setCurrentPage(1);
              }}
              className={`btn btn-sm ${viewMode === 'BY_LOT' ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '6px 14px', fontSize: '13px', fontWeight: 600 }}
            >
              {locale === 'id' ? 'Per Lot & Kedaluwarsa' : 'By Lot & Expiry'}
            </button>
          </div>

          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {viewMode === 'BY_ITEM'
              ? (locale === 'id' ? `Menampilkan ${stockList.length} produk` : `Showing ${stockList.length} products`)
              : (locale === 'id' ? `Menampilkan ${filteredFlatLotRows.length} baris lot` : `Showing ${filteredFlatLotRows.length} lot rows`)}
          </div>
        </div>

        {/* Filter Controls */}
        <form onSubmit={handleSearchSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'center' }}>
          {/* Warehouse Selector */}
          <div>
            <SearchableSelect
              options={[
                { value: '', label: (locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --') },
                ...warehouses
                  .filter((w) => !activeOutlet?.id || activeOutlet.id === 'ALL' || (!w.outletId && !w.outlet?.id) || (w.outletId || w.outlet?.id) === activeOutlet.id)
                  .map((w: any) => ({
                  value: w.id,
                  label: `${w.name}`,
                  subLabel: w.code,
                })),
              ]}
              value={selectedWarehouseId}
              onChange={(whId) => {
                setSelectedWarehouseId(whId);
                setCurrentPage(1);
              }}
              placeholder={locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --'}
              searchPlaceholder="Cari gudang..."
            />
          </div>

          {/* Category Selector */}
          <div>
            <select
              className="form-select"
              value={selectedCategoryId}
              onChange={(e) => {
                setSelectedCategoryId(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="">{locale === 'id' ? '-- Semua Kategori --' : '-- All Categories --'}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Expiry Filter (active in BY_LOT mode) */}
          {viewMode === 'BY_LOT' && (
            <div>
              <select
                className="form-select"
                value={expiryStatusFilter}
                onChange={(e) => {
                  setExpiryStatusFilter(e.target.value as any);
                  setCurrentPage(1);
                }}
                style={{
                  borderColor:
                    expiryStatusFilter === 'EXPIRING_SOON'
                      ? 'var(--color-warning)'
                      : expiryStatusFilter === 'EXPIRED'
                      ? 'var(--color-danger)'
                      : undefined,
                }}
              >
                <option value="ALL">{locale === 'id' ? 'Semua Status Expired' : 'All Expiry Statuses'}</option>
                <option value="EXPIRING_SOON">{locale === 'id' ? "Hampir Expired (< 30 Hari)" : "Expiring Soon (< 30 Days)"}</option>
                <option value="EXPIRED">{locale === 'id' ? "Sudah Expired" : "Expired"}</option>
                <option value="SAFE">{locale === 'id' ? "Masih Aman (> 30 Hari)" : "Safe (> 30 Days)"}</option>
                <option value="NON_LOT">{locale === 'id' ? "Non-Lot / Tanpa Expired" : "Non-Lot / No Expiry"}</option>
              </select>
            </div>
          )}

          {/* Show Zero Stock Lots Toggle */}
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                userSelect: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                color: showZeroStockLots ? 'var(--brand-ocean)' : 'var(--text-muted)',
                background: showZeroStockLots ? 'var(--color-info-bg)' : 'var(--bg-canvas)',
                border: `1px solid ${showZeroStockLots ? 'var(--brand-ocean)' : 'var(--border-subtle)'}`,
                borderRadius: '8px',
                padding: '8px 12px',
                height: '38px',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
              title={locale === 'id' ? 'Centang untuk menampilkan lot yang stoknya 0. Jika tidak dipilih, hanya menampilkan lot dengan stok != 0' : 'Check to show lots with 0 stock. If unchecked, only lots with stock != 0 are shown'}
            >
              <input
                type="checkbox"
                checked={showZeroStockLots}
                onChange={(e) => {
                  setShowZeroStockLots(e.target.checked);
                  setCurrentPage(1);
                }}
                style={{ cursor: 'pointer', accentColor: 'var(--brand-ocean)', width: '16px', height: '16px' }}
              />
              <span>{locale === 'id' ? 'Tampilkan Lot Stok 0' : 'Show Zero-Stock Lots'}</span>
            </label>
          </div>

          {/* Search Input */}
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="form-input"
              placeholder={viewMode === 'BY_LOT' ? (locale === 'id' ? "Cari SKU, Nama, atau No Lot..." : "Search SKU, Name, or Lot No...") : (locale === 'id' ? "Cari SKU, Barcode, Nama Produk..." : "Search SKU, Barcode, Product Name...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary">
              {locale === 'id' ? "Cari" : "Search"}
            </button>
          </div>
        </form>
      </div>

      {/* Main Stock Table */}
      <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
        <div className="table-container" style={{ border: 'none', borderRadius: '0' }}>
          {viewMode === 'BY_ITEM' ? (
            /* ========================================================================= */
            /* MODE 1: VIEW ITEMS (AGGREGATED PER PRODUCT WITH EXPANDABLE LOTS)           */
            /* ========================================================================= */
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}></th>
                  <th style={{ minWidth: '180px' }}>{locale === 'id' ? 'Produk & SKU' : 'Product & SKU'}</th>
                  <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                  <th>{locale === 'id' ? 'Satuan' : 'UoM'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik (On-Hand)' : 'On-Hand Stock'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Dikunci (Reserved)' : 'Reserved Stock'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Tersedia' : 'Available Stock'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP (Avg Cost)' : 'COGS (Avg Cost)'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai Stok' : 'Total Stock Value'}</th>
                  <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </td>
                  </tr>
                ) : stockList.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Tidak ada data stok ditemukan." : "No stock data found."}
                    </td>
                  </tr>
                ) : (
                  paginatedStockList.map((item) => {
                    const isExpanded = expandedProductIds.has(item.productId);
                    const hasLots = item.lots && item.lots.length > 0;

                    return (
                      <React.Fragment key={item.productId}>
                        <tr style={{ background: isExpanded ? 'var(--bg-subtle)' : undefined }}>
                          <td>
                            {((item.isLotTracked && hasLots) || (item.hasVariants && item.variants && item.variants.length > 0)) && (
                              <button
                                type="button"
                                onClick={() => toggleLotExpansion(item.productId)}
                                className="btn btn-ghost btn-xs"
                                style={{ width: '26px', height: '26px', padding: 0, fontSize: '12px' }}
                                title={item.hasVariants ? (locale === 'id' ? 'Tampilkan / Sembunyikan Rincian Varian' : 'Show / Hide Variant Details') : (locale === 'id' ? 'Tampilkan / Sembunyikan Rincian Lot' : 'Show / Hide Lot Details')}
                              >
                                {isExpanded ? '▼' : '►'}
                              </button>
                            )}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{item.name}</span>
                              {item.hasVariants && item.variants && item.variants.length > 0 && (
                                <span
                                  style={{
                                    fontSize: '10px',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    backgroundColor: 'var(--color-info-bg)',
                                    border: '1px solid var(--brand-ocean)',
                                    color: 'var(--brand-ocean)',
                                    fontWeight: 700,
                                  }}
                                >
                                  {item.variants.length} Varian
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {item.sku} {item.barcode ? `• Barcode: ${item.barcode}` : ''}
                            </div>
                          </td>
                          <td>
                            <span style={{ fontSize: '13px' }}>{item.categoryName}</span>
                          </td>
                          <td>
                            <span className="badge badge-neutral">{item.uomName}</span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <strong style={{ fontSize: '14px', color: item.currentOnHand > 0 ? 'var(--text-main)' : 'var(--color-danger)' }}>
                              {item.currentOnHand.toLocaleString(currencyLocale)}
                            </strong>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {item.currentReserved > 0 ? (
                              <button
                                type="button"
                                onClick={() => openReservationModal(item.productId, item.name, item.sku)}
                                className="badge badge-warning"
                                style={{ cursor: 'pointer', border: 'none', padding: '3px 7px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 700 }}
                                title={locale === 'id' ? "Klik untuk melihat rincian kasir/cart yang menahan stok ini" : "Click to view the cashiers/carts holding this stock"}
                              >
                                {item.currentReserved.toLocaleString(currencyLocale)} (Detail)
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>0</span>
                            )}
                          </td>

                          <td style={{ textAlign: 'right' }}>
                            <strong style={{ fontSize: '14px', color: item.currentAvailable > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                              {item.currentAvailable.toLocaleString(currencyLocale)}
                            </strong>
                          </td>
                          <td style={{ textAlign: 'right', fontSize: '13px' }}>
                            Rp {Math.round(item.avgCost).toLocaleString(currencyLocale)}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <strong style={{ color: 'var(--brand-ocean)' }}>
                              Rp {Math.round(item.totalValuation).toLocaleString(currencyLocale)}
                            </strong>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => openBreakdownModal(item.productId)}
                                className="btn btn-secondary btn-xs"
                                title={locale === 'id' ? "Lihat sebaran stok produk ini di seluruh gudang" : "View this product's stock distribution across all warehouses"}
                              >
                                {locale === 'id' ? "Sebaran Gudang" : "Warehouse Distribution"}
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Expandable Hierarchy: Product > Variant > Lot */}
                        {isExpanded && (
                          <tr style={{ background: 'var(--bg-canvas)' }}>
                            <td></td>
                            <td colSpan={9} style={{ padding: '12px 18px' }}>
                              {item.hasVariants && item.variants && item.variants.length > 0 ? (
                                /* ========================================================= */
                                /* HIERARCHICAL TREE: PRODUCT > VARIANT > BATCH / LOT       */
                                /* ========================================================= */
                                <div
                                  style={{
                                    background: 'var(--bg-surface)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: '10px',
                                    overflow: 'hidden',
                                    boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
                                  }}
                                >
                                  {/* Hierarchy Header */}
                                  <div
                                    style={{
                                      padding: '10px 14px',
                                      backgroundColor: 'var(--bg-subtle)',
                                      borderBottom: '1px solid var(--border-subtle)',
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      flexWrap: 'wrap',
                                      gap: '8px',
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                        {locale === 'id' ? 'Hirarki Struktur Stok: Produk > Varian > Batch / Lot' : 'Stock Hierarchy: Product > Variant > Batch / Lot'}
                                      </span>
                                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>({item.name})</span>
                                    </div>
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                      <span className="badge badge-primary" style={{ fontSize: '11px', padding: '2px 8px' }}>
                                        {item.variants.length} Varian Terdaftar
                                      </span>
                                      {item.isLotTracked && (
                                        <span className="badge badge-neutral" style={{ fontSize: '11px', padding: '2px 8px' }}>
                                          {item.lots?.length || 0} Total Lot Terhubung
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Tree Branches */}
                                  <div>
                                    {/* BRANCH 1: Saldo Induk Non-Varian (jika ada) */}
                                    {(() => {
                                      const totalVarOnHand = item.variants.reduce((sum, v) => sum + (v.currentOnHand || 0), 0);
                                      const unallocatedOnHand = item.parentOnHand !== undefined
                                        ? Number(item.parentOnHand || 0)
                                        : Math.max(0, (item.currentOnHand || 0) - totalVarOnHand);
                                      const totalVarAvail = item.variants.reduce((sum, v) => sum + (v.currentAvailable || 0), 0);
                                      const unallocatedAvail = Math.max(0, (item.currentAvailable || 0) - totalVarAvail);
                                      const parentLots = (item.lots || []).filter((l) => !l.variantId && (showZeroStockLots || Math.abs(l.qtyOnHand) > 0.0001));

                                      if (unallocatedOnHand > 0.0001 || parentLots.length > 0) {
                                        const isParentOpen = !collapsedVariantIds.has(`${item.productId}-parent`);

                                        return (
                                          <div style={{ borderBottom: '1px solid var(--border-subtle)', backgroundColor: 'var(--color-warning-bg)' }}>
                                            {/* Saldo Induk Header Banner */}
                                            <div
                                              style={{
                                                padding: '10px 14px',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                flexWrap: 'wrap',
                                                gap: '8px',
                                                borderBottom: isParentOpen && parentLots.length > 0 ? '1px dashed rgba(245, 158, 11, 0.25)' : undefined,
                                              }}
                                            >
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                {item.isLotTracked && parentLots.length > 0 && (
                                                  <button
                                                    type="button"
                                                    onClick={() => toggleVariantCollapse(`${item.productId}-parent`)}
                                                    className="btn btn-ghost btn-xs"
                                                    style={{ width: '22px', height: '22px', padding: 0, fontSize: '10px', color: 'var(--color-warning-text)' }}
                                                    title={locale === 'id' ? "Buka / Tutup Lot Saldo Induk" : "Expand / Collapse Parent Balance Lots"}
                                                  >
                                                    {isParentOpen ? '▼' : '►'}
                                                  </button>
                                                )}
                                                <div>
                                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <span style={{ fontWeight: 700, color: 'var(--color-warning-text)', fontSize: '13px' }}>
                                                      {locale === 'id' ? "Saldo Induk (Non-Varian)" : "Parent Balance (Non-Variant)"}
                                                    </span>
                                                    <span className="badge" style={{ fontSize: '10px', padding: '1px 6px', backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', border: '1px solid rgba(217, 119, 6, 0.3)', fontWeight: 600 }}>
                                                      {locale === 'id' ? "Belum Dipecah" : "Not Split"}
                                                    </span>
                                                    {item.isLotTracked && (
                                                      <span className="badge badge-primary" style={{ fontSize: '10px', padding: '1px 6px' }}>
                                                        {parentLots.length} Lot Induk
                                                      </span>
                                                    )}
                                                  </div>
                                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                                                    SKU: {item.sku} (Induk) • Sisa saldo sebelum produk dipecah varian
                                                  </div>
                                                </div>
                                              </div>

                                              {/* Quantities & Valuations */}
                                              <div style={{ display: 'flex', gap: '16px', alignItems: 'center', fontSize: '12px' }}>
                                                <div>
                                                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Fisik (On-Hand):" : "Physical (On-Hand):"} </span>
                                                  <strong style={{ color: 'var(--color-warning-text)', fontSize: '13px' }}>
                                                    {unallocatedOnHand.toLocaleString(currencyLocale)} {item.uomName}
                                                  </strong>
                                                </div>
                                                <div>
                                                  <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Tersedia:" : "Available:"} </span>
                                                  <strong style={{ color: 'var(--color-warning-text)', fontSize: '13px' }}>
                                                    {unallocatedAvail.toLocaleString(currencyLocale)} {item.uomName}
                                                  </strong>
                                                </div>
                                                <div>
                                                  <span style={{ color: 'var(--text-muted)' }}>HPP: </span>
                                                  <strong>Rp {Math.round(item.avgCost).toLocaleString(currencyLocale)}</strong>
                                                </div>
                                                <div>
                                                  <span style={{ color: 'var(--text-muted)' }}>Total Valuasi: </span>
                                                  <strong style={{ color: 'var(--color-warning-text)' }}>
                                                    Rp {Math.round(unallocatedOnHand * item.avgCost).toLocaleString(currencyLocale)}
                                                  </strong>
                                                </div>
                                              </div>
                                            </div>

                                            {/* Lots under Saldo Induk */}
                                            {item.isLotTracked && isParentOpen && (
                                              <div style={{ padding: '8px 14px 10px 40px' }}>
                                                {parentLots.length > 0 ? (
                                                  <div style={{ background: 'var(--bg-canvas)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: '6px', overflow: 'hidden' }}>
                                                    <div style={{ padding: '6px 10px', backgroundColor: 'var(--color-warning-bg)', fontSize: '11px', fontWeight: 700, color: 'var(--color-warning-text)', display: 'flex', justifyContent: 'space-between' }}>
                                                      <span>{locale === 'id' ? "Rincian Lot Saldo Induk:" : "Parent Balance Lot Details:"}</span>
                                                      <span>{parentLots.length} lot fisik</span>
                                                    </div>
                                                    <table style={{ width: '100%', fontSize: '11.5px', borderCollapse: 'collapse' }}>
                                                      <thead>
                                                        <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                                                          <th style={{ textAlign: 'left', padding: '6px 10px' }}>{locale === 'id' ? 'Nomor Lot / Batch' : 'Lot / Batch Number'}</th>
                                                          <th style={{ textAlign: 'left', padding: '6px 10px' }}>{locale === 'id' ? 'Tgl Kedaluwarsa' : 'Expiry Date'}</th>
                                                          <th style={{ textAlign: 'left', padding: '6px 10px' }}>Status</th>
                                                          <th style={{ textAlign: 'left', padding: '6px 10px' }}>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                                                          <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'Stok Fisik' : 'Physical Stock'}</th>
                                                          <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'Stok Tersedia' : 'Available Stock'}</th>
                                                          <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'HPP Satuan' : 'Unit Cost'}</th>
                                                          <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'Total Valuasi' : 'Total Valuation'}</th>
                                                        </tr>
                                                      </thead>
                                                      <tbody>
                                                        {parentLots.map((l, lIdx) => {
                                                          const diffDays = l.expiryDate
                                                            ? Math.ceil((new Date(l.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                                                            : null;
                                                          const isExp = diffDays !== null && diffDays <= 0;
                                                          const isSoon = diffDays !== null && diffDays > 0 && diffDays <= 30;

                                                          return (
                                                            <tr key={`parent-lot-${item.productId}-${l.lotId || 'nolot'}-${l.warehouseId || l.warehouseName || ''}-${lIdx}`} style={{ borderBottom: '1px dashed var(--border-subtle)' }}>
                                                              <td style={{ padding: '6px 10px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                                                                <span className="badge badge-primary" style={{ fontSize: '10.5px' }}>{l.lotNumber}</span>
                                                              </td>
                                                              <td style={{ padding: '6px 10px' }}>
                                                                {l.expiryDate ? formatDateDisplay(l.expiryDate) : '- (Non-Expiry)'}
                                                              </td>
                                                              <td style={{ padding: '6px 10px' }}>
                                                                {isExp ? (
                                                                  <span className="badge badge-danger" style={{ fontSize: '9.5px', padding: '1px 5px' }}>Expired</span>
                                                                ) : isSoon ? (
                                                                  <span className="badge badge-warning" style={{ fontSize: '9.5px', padding: '1px 5px' }}>&lt; {diffDays} hr</span>
                                                                ) : l.expiryDate ? (
                                                                  <span className="badge badge-success" style={{ fontSize: '9.5px', padding: '1px 5px' }}>✓ Aman</span>
                                                                ) : (
                                                                  <span className="badge badge-neutral" style={{ fontSize: '9.5px', padding: '1px 5px' }}>No Exp</span>
                                                                )}
                                                              </td>
                                                              <td style={{ padding: '6px 10px', color: 'var(--text-muted)' }}>
                                                                {l.warehouseName || '-'}
                                                              </td>
                                                              <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700 }}>
                                                                {l.qtyOnHand.toLocaleString(currencyLocale)} {item.uomName}
                                                              </td>
                                                              <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                                                                {l.qtyAvailable.toLocaleString(currencyLocale)} {item.uomName}
                                                              </td>
                                                              <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                                                                Rp {Math.round(l.avgCost || item.avgCost).toLocaleString(currencyLocale)}
                                                              </td>
                                                              <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                                                Rp {Math.round(l.qtyOnHand * (l.avgCost || item.avgCost)).toLocaleString(currencyLocale)}
                                                              </td>
                                                            </tr>
                                                          );
                                                        })}
                                                      </tbody>
                                                    </table>
                                                  </div>
                                                ) : (
                                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '4px 0' }}>
                                                    {locale === 'id' ? "Saldo stok induk ini belum memiliki alokasi batch/lot khusus." : "This parent stock balance has no specific batch/lot allocation yet."}
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      }
                                      return null;
                                    })()}

                                    {/* BRANCH 2: Each Variant and its Connected Lots */}
                                    {item.variants.map((v, vIdx) => {
                                      const vId = v.variantId || (v as any).id;
                                      const vLots = (
                                        (v.lots && v.lots.length > 0
                                          ? v.lots
                                          : (item.lots || []).filter((l) => l.variantId === vId || (l as any).variantId === v.variantId)
                                        ) || []
                                      ).filter((l) => showZeroStockLots || Math.abs(l.qtyOnHand) > 0.0001);
                                      const isVarOpen = !collapsedVariantIds.has(vId);

                                      return (
                                        <div
                                          key={vId || vIdx}
                                          style={{
                                            borderBottom: item.variants && vIdx === item.variants.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                                            background: 'var(--bg-surface)',
                                          }}
                                        >
                                          {/* Variant Row Header */}
                                          <div
                                            style={{
                                              padding: '10px 14px',
                                              display: 'flex',
                                              justifyContent: 'space-between',
                                              alignItems: 'center',
                                              flexWrap: 'wrap',
                                              gap: '8px',
                                              borderBottom: isVarOpen && vLots.length > 0 ? '1px dashed var(--border-subtle)' : undefined,
                                            }}
                                          >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                              {item.isLotTracked && vLots.length > 0 && (
                                                <button
                                                  type="button"
                                                  onClick={() => toggleVariantCollapse(vId)}
                                                  className="btn btn-ghost btn-xs"
                                                  style={{ width: '22px', height: '22px', padding: 0, fontSize: '10px' }}
                                                  title={locale === 'id' ? "Buka / Tutup Lot Varian Ini" : "Expand / Collapse This Variant's Lots"}
                                                >
                                                  {isVarOpen ? '▼' : '►'}
                                                </button>
                                              )}
                                              <div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                  <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>{v.variantName}</strong>
                                                  {v.isActive === false && (
                                                    <span
                                                      className="badge badge-neutral"
                                                      style={{
                                                        fontSize: '10px',
                                                        padding: '1px 6px',
                                                        backgroundColor: 'rgba(100, 116, 139, 0.15)',
                                                        color: 'var(--text-muted)',
                                                        border: '1px solid rgba(100, 116, 139, 0.3)',
                                                      }}
                                                      title={locale === 'id' ? "Varian dinonaktifkan, tetap ditampilkan karena memiliki riwayat mutasi / saldo stok" : "Variant deactivated, still shown because it has movement history / stock balance"}
                                                    >
                                                      {locale === 'id' ? "Non-Aktif" : "Inactive"}
                                                    </span>
                                                  )}
                                                  {item.isLotTracked && (
                                                    <span
                                                      className={vLots.length > 0 ? 'badge badge-primary' : 'badge badge-neutral'}
                                                      style={{ fontSize: '10px', padding: '1px 6px' }}
                                                    >
                                                      {vLots.length > 0 ? `${vLots.length} Lot Terhubung` : '- Non-Lot'}
                                                    </span>
                                                  )}
                                                </div>
                                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                                                  SKU: <span style={{ color: 'var(--brand-ocean)' }}>{v.sku}</span> {v.barcode ? `• Barcode: ${v.barcode}` : ''}
                                                </div>
                                              </div>
                                            </div>

                                            {/* Variant Quantities & Valuation */}
                                            <div style={{ display: 'flex', gap: '16px', alignItems: 'center', fontSize: '12px' }}>
                                              <div>
                                                <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Fisik (On-Hand):" : "Physical (On-Hand):"} </span>
                                                <strong style={{ color: v.currentOnHand > 0 ? 'var(--text-main)' : 'var(--color-danger)', fontSize: '13px' }}>
                                                  {v.currentOnHand.toLocaleString(currencyLocale)} {item.uomName}
                                                </strong>
                                              </div>
                                              <div>
                                                <span style={{ color: 'var(--text-muted)' }}>Reserved: </span>
                                                <strong style={{ color: v.currentReserved > 0 ? 'var(--color-warning)' : 'var(--text-muted)' }}>
                                                  {v.currentReserved.toLocaleString(currencyLocale)}
                                                </strong>
                                              </div>
                                              <div>
                                                <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Tersedia:" : "Available:"} </span>
                                                <strong style={{ color: v.currentAvailable > 0 ? 'var(--color-success)' : 'var(--color-danger)', fontSize: '13px' }}>
                                                  {v.currentAvailable.toLocaleString(currencyLocale)} {item.uomName}
                                                </strong>
                                              </div>
                                              <div>
                                                <span style={{ color: 'var(--text-muted)' }}>HPP: </span>
                                                <strong>Rp {Math.round(v.costPrice).toLocaleString(currencyLocale)}</strong>
                                              </div>
                                              <div>
                                                <span style={{ color: 'var(--text-muted)' }}>Total Valuasi: </span>
                                                <strong style={{ color: 'var(--brand-ocean)' }}>
                                                  Rp {Math.round(v.totalValuation).toLocaleString(currencyLocale)}
                                                </strong>
                                              </div>
                                            </div>
                                          </div>

                                          {/* Nested Lots connected directly to this Variant */}
                                          {item.isLotTracked && isVarOpen && (
                                            <div style={{ padding: '8px 14px 10px 40px' }}>
                                              {vLots.length > 0 ? (
                                                <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', overflow: 'hidden' }}>
                                                  <div style={{ padding: '6px 10px', backgroundColor: 'var(--bg-subtle)', fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <span>{locale === 'id' ? "Daftar Lot / Batch Terhubung untuk Varian" : "Linked Lots / Batches for Variant"} <em>{v.variantName}</em>:</span>
                                                    <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>{vLots.length} lot fisik</span>
                                                  </div>
                                                  <table style={{ width: '100%', fontSize: '11.5px', borderCollapse: 'collapse' }}>
                                                    <thead>
                                                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                                                        <th style={{ textAlign: 'left', padding: '6px 10px' }}>{locale === 'id' ? 'Nomor Lot / Batch' : 'Lot / Batch Number'}</th>
                                                        <th style={{ textAlign: 'left', padding: '6px 10px' }}>{locale === 'id' ? 'Tgl Kedaluwarsa (Exp)' : 'Expiry Date'}</th>
                                                        <th style={{ textAlign: 'left', padding: '6px 10px' }}>Status</th>
                                                        <th style={{ textAlign: 'left', padding: '6px 10px' }}>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                                                        <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'Stok Fisik' : 'Physical Stock'}</th>
                                                        <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'Stok Tersedia' : 'Available Stock'}</th>
                                                        <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'HPP Satuan' : 'Unit Cost'}</th>
                                                        <th style={{ textAlign: 'right', padding: '6px 10px' }}>{locale === 'id' ? 'Total Valuasi Lot' : 'Total Lot Valuation'}</th>
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      {vLots.map((lot: ProductLotDetail, lIdx: number) => {
                                                        const diffDays = lot.expiryDate
                                                          ? Math.ceil((new Date(lot.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                                                          : null;
                                                        const isExp = diffDays !== null && diffDays <= 0;
                                                        const isSoon = diffDays !== null && diffDays > 0 && diffDays <= 30;

                                                        return (
                                                          <tr key={`var-lot-${vId}-${lot.lotId || 'nolot'}-${lot.warehouseId || lot.warehouseName || ''}-${lIdx}`} style={{ borderBottom: '1px dashed var(--border-subtle)' }}>
                                                            <td style={{ padding: '6px 10px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                                                              <span className="badge badge-primary" style={{ fontSize: '10.5px' }}>{lot.lotNumber}</span>
                                                            </td>
                                                            <td style={{ padding: '6px 10px' }}>
                                                              {lot.expiryDate ? (
                                                                <span style={{ color: isExp ? 'var(--color-danger)' : isSoon ? 'var(--color-warning)' : 'var(--text-main)', fontWeight: isExp || isSoon ? 600 : 400 }}>
                                                                  {formatDateDisplay(lot.expiryDate)}
                                                                </span>
                                                              ) : (
                                                                <span style={{ color: 'var(--text-muted)' }}>- (Non-Expiry)</span>
                                                              )}
                                                            </td>
                                                            <td style={{ padding: '6px 10px' }}>
                                                              {isExp ? (
                                                                <span className="badge badge-danger" style={{ fontSize: '9.5px', padding: '1px 5px' }}>Expired</span>
                                                              ) : isSoon ? (
                                                                <span className="badge badge-warning" style={{ fontSize: '9.5px', padding: '1px 5px' }}>&lt; {diffDays} hr</span>
                                                              ) : lot.expiryDate ? (
                                                                <span className="badge badge-success" style={{ fontSize: '9.5px', padding: '1px 5px' }}>✓ Aman</span>
                                                              ) : (
                                                                <span className="badge badge-neutral" style={{ fontSize: '9.5px', padding: '1px 5px' }}>No Exp</span>
                                                              )}
                                                            </td>
                                                            <td style={{ padding: '6px 10px', color: 'var(--text-muted)' }}>
                                                              {lot.warehouseName || '-'}
                                                            </td>
                                                            <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700 }}>
                                                              {lot.qtyOnHand.toLocaleString(currencyLocale)} {item.uomName}
                                                            </td>
                                                            <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                                                              {lot.qtyAvailable.toLocaleString(currencyLocale)} {item.uomName}
                                                            </td>
                                                            <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                                                              Rp {Math.round(lot.avgCost || v.costPrice || item.avgCost).toLocaleString(currencyLocale)}
                                                            </td>
                                                            <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                                              Rp {Math.round(lot.qtyOnHand * (lot.avgCost || v.costPrice || item.avgCost)).toLocaleString(currencyLocale)}
                                                            </td>
                                                          </tr>
                                                        );
                                                      })}
                                                    </tbody>
                                                  </table>
                                                </div>
                                              ) : (
                                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '4px 0' }}>
                                                  {locale === 'id' ? "Varian ini belum memiliki saldo batch/lot terdaftar." : "This variant has no registered batch/lot balance yet."}
                                                </div>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : hasLots ? (
                                /* ========================================================= */
                                /* NON-VARIANT LOT-TRACKED PRODUCT: DIRECT LOT TABLE         */
                                /* ========================================================= */
                                <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                                  <div style={{ fontSize: '12.5px', fontWeight: 700, marginBottom: '8px', color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <span>Rincian Batch / Lot Terdaftar untuk {item.name}:</span>
                                  </div>
                                  <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                                    <thead>
                                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>{locale === 'id' ? 'Nomor Lot / Batch' : 'Lot / Batch No.'}</th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>{locale === 'id' ? 'Tgl Kedaluwarsa (Expiry)' : 'Expiry Date'}</th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                                        <th style={{ textAlign: 'right', padding: '6px 8px' }}>{locale === 'id' ? 'Stok Fisik (On-Hand)' : 'On-Hand Stock'}</th>
                                        <th style={{ textAlign: 'right', padding: '6px 8px' }}>{locale === 'id' ? 'Stok Tersedia' : 'Available Stock'}</th>
                                        <th style={{ textAlign: 'right', padding: '6px 8px' }}>{locale === 'id' ? 'HPP Satuan' : 'COGS'}</th>
                                        <th style={{ textAlign: 'right', padding: '6px 8px' }}>{locale === 'id' ? 'Valuasi Lot' : 'Valuation'}</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {item.lots
                                        .filter((lot) => showZeroStockLots || Math.abs(lot.qtyOnHand) > 0.0001)
                                        .map((lot, lIdx) => {
                                        const diffDays = lot.expiryDate
                                          ? Math.ceil((new Date(lot.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                                          : null;
                                        const isExp = diffDays !== null && diffDays <= 0;
                                        const isSoon = diffDays !== null && diffDays > 0 && diffDays <= 30;

                                        return (
                                          <tr key={`item-lot-${item.productId}-${lot.lotId || 'nolot'}-${lot.warehouseId || lot.warehouseName || ''}-${lIdx}`} style={{ borderBottom: '1px dashed var(--border-subtle)' }}>
                                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                                              <span className="badge badge-primary" style={{ fontSize: '11px' }}>{lot.lotNumber}</span>
                                            </td>
                                            <td style={{ padding: '6px 8px' }}>
                                              {lot.expiryDate ? (
                                                <span style={{ color: isExp ? 'var(--color-danger)' : isSoon ? 'var(--color-warning)' : 'var(--text-main)', fontWeight: isExp || isSoon ? 600 : 400 }}>
                                                  {formatDateDisplay(lot.expiryDate)}
                                                  {isExp ? ' (Expired)' : isSoon ? ` (< ${diffDays} hr)` : ''}
                                                </span>
                                              ) : (
                                                <span style={{ color: 'var(--text-muted)' }}>Non-Expiry</span>
                                              )}
                                            </td>
                                            <td style={{ padding: '6px 8px', color: 'var(--text-muted)' }}>
                                              {lot.warehouseName || '-'}
                                            </td>
                                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>
                                              {lot.qtyOnHand.toLocaleString(currencyLocale)} {item.uomName}
                                            </td>
                                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                                              {lot.qtyAvailable.toLocaleString(currencyLocale)} {item.uomName}
                                            </td>
                                            <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                                              Rp {Math.round(lot.avgCost || item.avgCost).toLocaleString(currencyLocale)}
                                            </td>
                                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                              Rp {Math.round(lot.qtyOnHand * (lot.avgCost || item.avgCost)).toLocaleString(currencyLocale)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            /* ========================================================================= */
            /* MODE 2: VIEW LOTS & EXPIRED (DIRECT ROW-BY-ROW LOT/BATCH STATEMENT)      */
            /* ========================================================================= */
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>{locale === 'id' ? 'No' : 'No.'}</th>
                  <th style={{ minWidth: '160px' }}>{locale === 'id' ? 'Produk & SKU' : 'Product & SKU'}</th>
                  <th>{locale === 'id' ? 'Gudang / Outlet' : 'Warehouse / Outlet'}</th>
                  <th style={{ minWidth: '140px' }}>{locale === 'id' ? 'Nomor Lot / Batch' : 'Lot / Batch No.'}</th>
                  <th>{locale === 'id' ? 'Tgl Kedaluwarsa' : 'Expiry Date'}</th>
                  <th>{locale === 'id' ? 'Status Kedaluwarsa' : 'Expiry Status'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik' : 'Physical Stock'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Tersedia' : 'Available Stock'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Valuasi (HPP)' : 'Valuation (COGS)'}</th>
                  <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </td>
                  </tr>
                ) : filteredFlatLotRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Tidak ada baris lot atau item yang sesuai dengan filter." : "No lot rows or items match the filter."}
                    </td>
                  </tr>
                ) : (
                  paginatedFlatLotRows.map((row, idx) => (
                    <tr key={row.key || `flat-row-${currentPage}-${idx}`}>
                      <td style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{(currentPage - 1) * pageSize + idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span>{row.name}</span>
                          {row.variantName && (
                            <span
                              className={row.isParentStock ? 'badge' : 'badge badge-neutral'}
                              style={{
                                fontSize: '10.5px',
                                padding: '1px 6px',
                                backgroundColor: row.isParentStock ? 'var(--color-warning-bg)' : undefined,
                                color: row.isParentStock ? 'var(--color-warning-text)' : undefined,
                                border: row.isParentStock ? '1px solid rgba(217, 119, 6, 0.3)' : undefined,
                                fontWeight: row.isParentStock ? 700 : 500,
                              }}
                            >
                              {row.isParentStock ? '' : (locale === 'id' ? 'Varian: ' : 'Variant: ')}{row.variantName}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {row.sku} {row.barcode ? `• Barcode: ${row.barcode}` : ''} • {row.categoryName} ({row.uomName})
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '13px', fontWeight: 500 }}>{row.warehouseName}</div>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{row.outletName}</span>
                      </td>
                      <td>
                        {row.isLotTracked ? (
                          <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)', fontSize: '13px' }}>
                            {row.lotNumber}
                          </strong>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>-</span>
                        )}
                      </td>
                      <td>
                        {row.expiryDate ? (
                          <span style={{ fontSize: '13px' }}>
                            {formatDateDisplay(row.expiryDate)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>-</span>
                        )}
                      </td>
                      <td>
                        {row.expiryStatus === 'EXPIRED' && (
                          <span className="badge badge-danger">
                            Expired
                          </span>
                        )}
                        {row.expiryStatus === 'EXPIRING_SOON' && (
                          <span className="badge badge-warning">
                            &lt; {row.daysUntilExpiry} Hari
                          </span>
                        )}
                        {row.expiryStatus === 'SAFE' && (
                          <span className="badge badge-success">
                            ✓ Aman ({row.daysUntilExpiry} hr)
                          </span>
                        )}
                        {row.expiryStatus === 'NO_EXPIRY' && (
                          <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                            No Expiry
                          </span>
                        )}
                        {row.expiryStatus === 'NON_LOT' && (
                          <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                            Non-Lot
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: '14px', color: row.qtyOnHand > 0 ? 'var(--text-main)' : 'var(--color-danger)' }}>
                          {row.qtyOnHand.toLocaleString(currencyLocale)} {row.uomName}
                        </strong>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: '14px', color: row.qtyAvailable > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                          {row.qtyAvailable.toLocaleString(currencyLocale)} {row.uomName}
                        </strong>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <strong style={{ color: 'var(--brand-ocean)' }}>
                          Rp {Math.round(row.totalValuation).toLocaleString(currencyLocale)}
                        </strong>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => openBreakdownModal(row.productId)}
                          className="btn btn-secondary btn-xs"
                          title={locale === 'id' ? "Lihat sebaran produk di seluruh gudang" : "View product distribution across all warehouses"}
                        >
                          Sebaran
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={currentTotal}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={viewMode === 'BY_ITEM' ? 'produk' : 'baris lot'}
        />
      </div>

      {/* Modal: Multi-Warehouse Product Stock Breakdown (Catatan 12) */}
      <ModalPortal
        isOpen={!!selectedProductIdForBreakdown}
        onClose={() => {
          setSelectedProductIdForBreakdown(null);
          setBreakdownData(null);
        }}
      >
        <div className="modal-card modal-card-lg" style={{ maxWidth: '900px', width: '100%' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px' }}>
                {locale === 'id' ? 'Sebaran Stok per Gudang' : 'Stock Breakdown by Warehouse'}: {breakdownData?.product.name || (locale === 'id' ? 'Memuat...' : 'Loading...')}
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                SKU: <code style={{ fontFamily: 'var(--font-mono)' }}>{breakdownData?.product.sku}</code> • {locale === 'id' ? 'Satuan' : 'Unit'}: {breakdownData?.product.uomName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedProductIdForBreakdown(null);
                setBreakdownData(null);
              }}
              className="btn btn-ghost btn-sm"
            >
              ✕
            </button>
          </div>

          {breakdownLoading ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {t('common.loading')}
            </div>
          ) : breakdownData ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Total Across All Warehouses Header Banner */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)' }}>
                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>TOTAL ON-HAND</span>
                  <strong style={{ fontSize: '18px' }}>{breakdownData.totals.qtyOnHand} {breakdownData.product.uomName}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>TOTAL RESERVED</span>
                  <strong style={{ fontSize: '18px', color: 'var(--color-warning)' }}>{breakdownData.totals.qtyReserved}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>{locale === 'id' ? "TOTAL TERSEDIA" : "TOTAL AVAILABLE"}</span>
                  <strong style={{ fontSize: '18px', color: 'var(--color-success)' }}>{breakdownData.totals.qtyAvailable}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>{locale === 'id' ? "TOTAL NILAI STOK" : "TOTAL STOCK VALUE"}</span>
                  <strong style={{ fontSize: '18px', color: 'var(--brand-ocean)' }}>
                    Rp {Math.round(breakdownData.totals.totalValuation).toLocaleString(currencyLocale)}
                  </strong>
                </div>
              </div>

              {/* Warehouse Table */}
              {(() => {
                const warehousesWithStock = breakdownData.warehouses.filter((wh) => wh.qtyOnHand > 0 || wh.qtyReserved > 0);
                const displayedWarehouses = breakdownOnlyWithStock ? warehousesWithStock : breakdownData.warehouses;

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        Rincian per Gudang ({displayedWarehouses.length} {breakdownOnlyWithStock ? (locale === 'id' ? 'Gudang Ada Stok' : 'Warehouses with Stock') : (locale === 'id' ? 'Semua Gudang' : 'All Warehouses')})
                      </div>

                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={breakdownOnlyWithStock}
                          onChange={(e) => setBreakdownOnlyWithStock(e.target.checked)}
                          style={{ accentColor: 'var(--brand-ocean)', cursor: 'pointer' }}
                        />
                        <span>Hanya gudang yang ada stok ({warehousesWithStock.length}/{breakdownData.warehouses.length})</span>
                      </label>
                    </div>

                    <div className="table-responsive">
                      <table className="data-table" style={{ fontSize: '12px' }}>
                        <thead>
                          <tr>
                            <th>{locale === 'id' ? 'Gudang & Outlet' : 'Warehouse & Outlet'}</th>
                            <th>{locale === 'id' ? 'Tipe Gudang' : 'Warehouse Type'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik' : 'Physical Stock'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Tersedia' : 'Available'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP (Avg Cost)' : 'COGS (Avg Cost)'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nilai Stok' : 'Stock Value'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedWarehouses.length === 0 ? (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                                <div style={{ fontSize: '24px', marginBottom: '6px' }}>📦</div>
                                <strong style={{ fontSize: '14px', color: 'var(--text-main)', display: 'block' }}>
                                  {locale === 'id' ? "Belum ada saldo stok fisik di gudang manapun" : "No physical stock in any warehouse yet"}
                                </strong>
                                <p style={{ fontSize: '12px', margin: '4px 0 12px', color: 'var(--text-muted)' }}>
                                  Semua {breakdownData.warehouses.length} gudang saat ini memiliki saldo 0 {breakdownData.product.uomName}.
                                </p>
                                {breakdownOnlyWithStock && breakdownData.warehouses.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setBreakdownOnlyWithStock(false)}
                                    className="btn btn-secondary btn-xs"
                                  >
                                    Tampilkan Seluruh {breakdownData.warehouses.length} Gudang (Saldo 0)
                                  </button>
                                )}
                              </td>
                            </tr>
                          ) : (
                            displayedWarehouses.map((wh) => (
                              <React.Fragment key={wh.warehouseId}>
                                <tr style={{ background: wh.qtyOnHand > 0 ? 'var(--bg-surface)' : undefined }}>
                                  <td>
                                    <strong>{wh.warehouseName}</strong> ({wh.warehouseCode})
                                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                      Outlet: {wh.outletName}
                                    </div>
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                      {wh.isSalesWarehouse && <span className="badge badge-success">{locale === 'id' ? "Gudang Sales" : "Sales Warehouse"}</span>}
                                      {wh.isDefault && <span className="badge badge-primary">Default</span>}
                                    </div>
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                    {wh.qtyOnHand.toLocaleString(currencyLocale)}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, color: wh.qtyAvailable > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                                    {wh.qtyAvailable.toLocaleString(currencyLocale)}
                                  </td>
                                  <td style={{ textAlign: 'right' }}>
                                    Rp {Math.round(wh.avgCost).toLocaleString(currencyLocale)}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                    Rp {Math.round(wh.totalValuation).toLocaleString(currencyLocale)}
                                  </td>
                                </tr>

                                {/* Lots inside this warehouse if any */}
                                {wh.lots && wh.lots.length > 0 && (
                                  <tr>
                                    <td colSpan={6} style={{ padding: '8px 16px', background: 'var(--bg-canvas)' }}>
                                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px', fontWeight: 700 }}>
                                        Lot di {wh.warehouseName}:
                                      </div>
                                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                        {wh.lots.map((l, lIdx) => (
                                          <span key={`wh-lot-${l.lotId}-${lIdx}`} className="badge badge-neutral" style={{ padding: '4px 8px', fontSize: '11px' }}>
                                            <strong>{l.lotNumber}</strong>: {l.qtyAvailable} pcs {l.expiryDate ? `(Exp: ${formatDateDisplay(l.expiryDate)})` : ''}
                                          </span>
                                        ))}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProductIdForBreakdown(null);
                    setBreakdownData(null);
                  }}
                  className="btn btn-secondary"
                >
                  {locale === 'id' ? "Tutup" : "Close"}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </ModalPortal>
      {/* Active Stock Reservations Inspector Modal */}
      <ModalPortal isOpen={reservationModalOpen} onClose={() => setReservationModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '900px', width: '95vw', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', marginBottom: '14px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{locale === 'id' ? "Rincian Alokasi Stok Reserved (Hold Kasir)" : "Reserved Stock Allocation Details (Cashier Hold)"}</span>
              </h2>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                {selectedResProduct
                  ? `Daftar keranjang kasir yang sedang menahan stok produk "${selectedResProduct.name}" (${selectedResProduct.sku})`
                  : (locale === 'id' ? 'Daftar seluruh alokasi keranjang kasir (multi-cashier) yang sedang menahan stok produk secara real-time.' : 'All cashier cart allocations (multi-cashier) currently holding product stock in real time.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReservationModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ fontSize: '16px', padding: '4px 8px' }}
            >
              ✕
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', marginBottom: '14px' }}>
            {loadingReservations ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Memuat rincian alokasi reservasi..." : "Loading reservation allocation details..."}
              </div>
            ) : reservationsList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>✨</div>
                <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-main)', marginBottom: '4px' }}>
                  {locale === 'id' ? "Tidak Ada Stok yang Sedang Di-Reserve" : "No Stock Currently Reserved"}
                </div>
                <div style={{ fontSize: '13px' }}>
                  {locale === 'id' ? "Semua stok fisik berstatus On-Hand 100% tersedia (Available) dan siap untuk dijual atau ditransfer." : "All physical stock is On-Hand and 100% Available, ready to sell or transfer."}
                </div>
              </div>
            ) : (
              <table className="data-table" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '35px' }}>#</th>
                    <th>{locale === 'id' ? 'Produk & SKU' : 'Product & SKU'}</th>
                    <th>{locale === 'id' ? 'Gudang & Outlet' : 'Warehouse & Outlet'}</th>
                    <th>{locale === 'id' ? 'Kasir & Register' : 'Cashier & Register'}</th>
                    <th>{locale === 'id' ? 'Lot / Batch' : 'Lot / Batch'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Reserved' : 'Reserved Qty'}</th>
                    <th>{locale === 'id' ? 'Waktu / Expired' : 'Time / Expiry'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {reservationsList.map((res: any, idx: number) => {
                    const isExp = res.expiresAt && new Date(res.expiresAt).getTime() < Date.now();
                    return (
                      <tr key={res.id}>
                        <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{res.product?.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            {res.product?.sku}
                          </div>
                        </td>
                        <td>
                          <div>{res.warehouse?.name}</div>
                          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{res.warehouse?.outlet?.name || '-'}</span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{res.cashier?.displayName || res.cashier?.email || (locale === 'id' ? 'Kasir' : 'Cashier')}</div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {res.cartInfo?.sessionNumber ? `${locale === 'id' ? 'Sesi' : 'Session'} #${res.cartInfo.sessionNumber}` : ''} {res.cartInfo?.registerName ? `• ${res.cartInfo.registerName}` : ''}
                          </div>
                        </td>
                        <td>
                          {res.lot?.lotNumber ? (
                            <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)' }}>
                              {res.lot.lotNumber}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>Non-Lot / General</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <strong style={{ color: 'var(--color-warning)', fontSize: '13px' }}>
                            {res.qtyReserved} {res.product?.baseUom?.code || 'Pcs'}
                          </strong>
                        </td>
                        <td>
                          <div style={{ fontSize: '11px' }}>Dibuat: {new Date(res.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</div>
                          <div style={{ fontSize: '10px', color: isExp ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                            {isExp ? (locale === 'id' ? 'Sudah Expired' : 'Expired') : `Exp: ${new Date(res.expiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleForceReleaseReservation(res.id)}
                            disabled={releasingResId === res.id}
                            className="btn btn-danger btn-xs"
                            title={locale === 'id' ? "Lepas reservasi ini agar stok kembali berstatus Available" : "Release this reservation so the stock becomes Available again"}
                          >
                            {releasingResId === res.id ? 'Melepas...' : 'Lepas'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Total {reservationsList.length} reservasi aktif ditemukan
            </span>
            <button
              type="button"
              onClick={() => setReservationModalOpen(false)}
              className="btn btn-secondary btn-sm"
            >
              {locale === 'id' ? "Tutup" : "Close"}
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}

