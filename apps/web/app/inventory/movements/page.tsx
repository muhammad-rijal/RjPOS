'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';
import { useToast } from '@/lib/toast-context';
import { exportReportToExcel, exportReportToCsv } from '@/lib/report-export';

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface OutletOption {
  id: string;
  code: string;
  name: string;
  warehouses?: WarehouseOption[];
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  code: string;
  basePurchasePrice?: number;
  baseUomId?: string;
  isLotTracked?: boolean;
  isExpiryTracked?: boolean;
  hasVariants?: boolean;
  variants?: Array<{
    id: string;
    variantName: string;
    sku: string;
    barcode?: string | null;
    isActive?: boolean;
    costPrice?: number;
    availableStock?: number;
    quantityOnHand?: number;
    combinations?: Array<{
      attributeValue?: { name: string; attribute?: { name: string } };
    }>;
  }>;
}

interface LotOption {
  id: string;
  variantId?: string | null;
  lotNumber: string;
  expiryDate?: string;
  manufactureDate?: string;
  qtyOnHand: number;
  qtyAvailable: number;
  qtyReserved: number;
}

interface MovementItem {
  id: string;
  createdAt: string;
  movementType: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  referenceType: string;
  referenceId?: string;
  notes?: string;
  actor: string;
  product?: { id: string; name: string; sku: string; code: string; baseUom?: { name: string; code: string } };
  variant?: { id: string; variantName: string; sku: string; barcode?: string | null };
  warehouse?: { id: string; name: string; code: string };
  lot?: { id: string; lotNumber: string; expiryDate?: string };
}

interface UserOption {
  id: string;
  email: string;
  displayName: string;
  roles?: { id: string; code: string; name: string }[];
}

export default function StockMovementsPage() {
  const { t, locale } = useI18n();
  const { activeOutlet, activeWarehouse, selectedOutletIds } = useAuth();
  const { toast } = useToast();

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);

  // Filter States
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);

  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal State: Record Movement / Manual Adjustment
  const [modalOpen, setModalOpen] = useState(false);
  const [modalOutletId, setModalOutletId] = useState<string>('');
  const [formData, setFormData] = useState({
    warehouseId: '',
    productId: '',
    variantId: '',
    uomId: '',
    movementType: 'ADJUSTMENT_IN',
    quantity: '' as any,
    unitCost: '' as any,
    referenceType: 'MANUAL_ADJUSTMENT',
    referenceId: '',
    notes: '',
    supervisorUserId: '',
    supervisorPin: '',
    lotId: '',
    newLotNumber: '',
    newLotExpiryDate: '',
  });
  const [productLots, setProductLots] = useState<LotOption[]>([]);
  const [loadingLots, setLoadingLots] = useState(false);
  const [lotSelectionMode, setLotSelectionMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [variantStockMap, setVariantStockMap] = useState<Record<string, number>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Export State
  const [isExporting, setIsExporting] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);


  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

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

  // Load Metadata
  const loadMeta = async () => {
    try {
      const [whRes, prdRes, outRes, usersRes] = await Promise.all([
        api.get<WarehouseOption[]>('/company/warehouses'),
        api.get<{ items: ProductOption[] }>('/catalog/products?limit=500&includeInactiveVariants=true'),
        api.get<OutletOption[]>('/company/outlets'),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      const loadedWhs = whRes || [];
      setWarehouses(loadedWhs);
      setProducts(prdRes.items || []);
      setOutlets(outRes || []);
      setUsers(usersRes || []);
    } catch (err) {
      console.warn('Could not load movement meta:', err);
    }
  };

  useEffect(() => {
    loadMeta();
  }, [activeWarehouse]);

  useEffect(() => {
    const handleOutletChanged = async () => {
      setSelectedWarehouseId('');
      await loadMeta();
      loadMovements();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Load Movements List
  const loadMovements = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (selectedProductId) params.append('productId', selectedProductId);
      if (selectedVariantId) params.append('variantId', selectedVariantId);
      if (selectedType) params.append('movementType', selectedType);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);

      const res = await api.get<{ items: MovementItem[]; total: number }>(
        `/inventory/movements?${params.toString()}`,
      );
      setMovements(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat daftar mutasi inventori' : 'Failed to load inventory movements'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMovements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, selectedWarehouseId, selectedProductId, selectedVariantId, selectedType, startDate, endDate, selectedOutletIds]);

  // Load lots for product in warehouse
  const fetchLots = async (productId: string, warehouseId?: string) => {
    if (!productId) {
      setProductLots([]);
      return;
    }
    try {
      setLoadingLots(true);
      const url = warehouseId
        ? `/inventory/products/${productId}/lots?warehouseId=${warehouseId}`
        : `/inventory/products/${productId}/lots`;
      const res = await api.get<LotOption[]>(url);
      const loaded = res || [];
      setProductLots(loaded);
      if (loaded.length === 0) {
        setLotSelectionMode('NEW');
      } else {
        setLotSelectionMode('EXISTING');
      }
    } catch (err) {
      console.warn('Could not load lots for product:', err);
      setProductLots([]);
    } finally {
      setLoadingLots(false);
    }
  };

  // Check URL parameter for auto opening modal
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'adjust' && !modalOpen && outlets.length > 0) {
        openRecordModal();
      } else if (params.get('action') === 'import') {
        window.location.replace('/inventory/opname?action=import');
      }
    }
  }, [outlets, warehouses]);

  // Export Movements to Excel / CSV
  const handleExport = async (format: 'xlsx' | 'csv') => {
    try {
      setIsExporting(true);
      setExportDropdownOpen(false);

      const params = new URLSearchParams({
        page: '1',
        limit: '2000',
      });
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (selectedProductId) params.append('productId', selectedProductId);
      if (selectedType) params.append('movementType', selectedType);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);

      const res = await api.get<{ items: MovementItem[]; total: number }>(
        `/inventory/movements?${params.toString()}`
      );
      const itemsToExport = res.items || [];

      if (itemsToExport.length === 0) {
        showNotification('error', (locale === 'id' ? 'Tidak ada data mutasi/penyesuaian untuk di-export.' : 'No movement/adjustment data to export.'));
        return;
      }

      const headers = [
        'No',
        'Tanggal & Waktu',
        'No. Referensi / Dokumen',
        'Jenis Mutasi',
        'Gudang',
        'Kode Gudang',
        'SKU Produk',
        'Nama Produk',
        'Nomor Lot / Batch',
        'Tanggal Kedaluwarsa',
        'Qty Masuk (+)',
        'Qty Keluar (-)',
        'Qty Mutasi Bersih',
        'Satuan (UOM)',
        'HPP / Biaya Satuan (Rp)',
        'Total Nilai (Rp)',
        'Alasan / Catatan Penyesuaian',
        'Petugas / Actor',
      ];

      let totalQtyIn = 0;
      let totalQtyOut = 0;
      let totalNetQty = 0;
      let grandTotalCost = 0;

      const rows = itemsToExport.map((m, idx) => {
        const qtyIn = m.quantity > 0 ? m.quantity : 0;
        const qtyOut = m.quantity < 0 ? Math.abs(m.quantity) : 0;
        totalQtyIn += qtyIn;
        totalQtyOut += qtyOut;
        totalNetQty += m.quantity;
        grandTotalCost += m.totalCost || 0;

        const dateStr = new Date(m.createdAt).toLocaleString(currencyLocale, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const expStr = m.lot?.expiryDate
          ? formatDateDisplay(m.lot.expiryDate)
          : '-';

        return [
          idx + 1,
          dateStr,
          formatDocumentRef(m.referenceId, m.notes),
          m.movementType,
          m.warehouse?.name || '-',
          m.warehouse?.code || '-',
          m.product?.sku || '-',
          m.product?.name || '-',
          m.lot?.lotNumber || '-',
          expStr,
          qtyIn,
          qtyOut,
          m.quantity,
          m.product?.baseUom?.code || m.product?.baseUom?.name || 'Unit',
          Math.round(m.unitCost || 0),
          Math.round(m.totalCost || 0),
          m.notes || '-',
          m.actor || 'System',
        ];
      });

      const totalsRow = [
        'TOTAL',
        '',
        '',
        '',
        '',
        '',
        '',
        `${itemsToExport.length} Transaksi`,
        '',
        '',
        totalQtyIn,
        totalQtyOut,
        totalNetQty,
        '',
        '',
        grandTotalCost,
        '',
        '',
      ];

      const currentWhName = selectedWarehouseId
        ? warehouses.find((w) => w.id === selectedWarehouseId)?.name || (locale === 'id' ? 'Semua Gudang' : 'All Warehouses')
        : (locale === 'id' ? 'Semua Gudang' : 'All Warehouses');

      const meta = {
        reportTitle: 'LAPORAN MUTASI & PENYESUAIAN STOK (INVENTORY ADJUSTMENT)',
        outletName: activeOutlet?.name || (locale === 'id' ? 'Semua Outlet' : 'All Outlets'),
        periodLabel: `${startDate || 'Awal'} s/d ${endDate || (locale === 'id' ? 'Hari Ini' : 'Today')} (Gudang: ${currentWhName})`,
        printedBy: users.find((u) => u.email === 'admin@rjpos.local')?.displayName || 'Staff',
      };

      const dateTag = new Date().toISOString().slice(0, 10);
      const filename = `Mutasi_Penyesuaian_Stok_${dateTag}`;

      if (format === 'xlsx') {
        exportReportToExcel(
          filename,
          [
            {
              name: (locale === 'id' ? 'Mutasi & Penyesuaian' : 'Movements & Adjustments'),
              title: 'LAPORAN MUTASI & PENYESUAIAN STOK',
              subtitle: `Gudang: ${currentWhName} | Filter: ${selectedType || (locale === 'id' ? 'Semua Tipe' : 'All Types')}`,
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

      showNotification('success', (locale === 'id' ? `Export ${format.toUpperCase()} berhasil diunduh (${itemsToExport.length} baris data).` : `${format.toUpperCase()} export downloaded (${itemsToExport.length} data rows).`));
    } catch (err: any) {
      showNotification('error', (locale === 'id' ? `Gagal export data: ${err.message || 'Terjadi kesalahan'}` : `Failed to export data: ${err.message || 'An error occurred'}`));
    } finally {
      setIsExporting(false);
    }
  };

  // Open Record Modal
  const openRecordModal = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum mencatat mutasi stok.' : 'Please select a specific outlet in the header before recording stock movement.');
      return;
    }
    const defOut = (activeOutlet && outlets.find((o) => o.id === activeOutlet.id)) || outlets[0];
    const targetOutId = defOut?.id || activeOutlet?.id || '';
    const outletWhs =
      defOut?.warehouses && defOut.warehouses.length > 0
        ? defOut.warehouses
        : warehouses.filter((w: any) => (w.outletId || w.outlet?.id) === targetOutId);
    const defWh =
      (activeWarehouse?.id && outletWhs.some((w: any) => w.id === activeWarehouse.id))
        ? activeWarehouse.id
        : (outletWhs[0]?.id || '');
    setModalOutletId(targetOutId);
    setFormData({
      warehouseId: defWh,
      productId: '',
      variantId: '',
      uomId: '',
      movementType: 'ADJUSTMENT_IN',
      quantity: '' as any,
      unitCost: '' as any,
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceId: `ADJ-${Date.now().toString().slice(-6)}`,
      notes: '',
      supervisorUserId: '',
      supervisorPin: '',
      lotId: '',
      newLotNumber: '',
      newLotExpiryDate: '',
    });
    setProductLots([]);
    setLotSelectionMode('EXISTING');
    setFormError(null);
    setModalOpen(true);
  };

  const loadVariantStocksForWarehouse = async (prodId: string, whId: string) => {
    if (!prodId || !whId) {
      setVariantStockMap({});
      return;
    }
    try {
      const balRes = await api.get<any>(`/inventory/balances?warehouseId=${whId}`).catch(() => []);
      const balances = Array.isArray(balRes) ? balRes : (balRes?.data || balRes?.items || []);
      const map: Record<string, number> = {};
      if (Array.isArray(balances)) {
        balances.forEach((b: any) => {
          if (b.productId === prodId) {
            const key = b.variantId || '__PARENT__';
            map[key] = (map[key] || 0) + Number(b.qtyAvailable ?? b.qtyOnHand ?? 0);
          }
        });
      }
      setVariantStockMap(map);
    } catch {
      setVariantStockMap({});
    }
  };

  // Handle Warehouse Selection in Modal
  const handleSelectWarehouse = (whId: string) => {
    setFormData((prev) => ({
      ...prev,
      warehouseId: whId,
      lotId: '',
    }));
    if (formData.productId) {
      fetchLots(formData.productId, whId);
      loadVariantStocksForWarehouse(formData.productId, whId);
    }
  };

  // Handle Product Selection in Modal
  const handleSelectProduct = (prdId: string) => {
    const selected = products.find((p) => p.id === prdId);
    setFormData((prev) => ({
      ...prev,
      productId: prdId,
      variantId: '',
      unitCost: selected?.basePurchasePrice || prev.unitCost,
      lotId: '',
      newLotNumber: '',
      newLotExpiryDate: '',
    }));
    fetchLots(prdId, formData.warehouseId);
    loadVariantStocksForWarehouse(prdId, formData.warehouseId);
  };

  // Submit Stock Movement
  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.warehouseId || !formData.productId || !formData.quantity) {
      setFormError((locale === 'id' ? 'Harap lengkapi gudang, produk, dan jumlah unit mutasi.' : 'Please complete warehouse, product, and movement quantity.'));
      return;
    }

    const selectedProduct = products.find((p) => p.id === formData.productId);

    if (selectedProduct?.hasVariants && selectedProduct?.variants && selectedProduct.variants.length > 0 && !formData.variantId) {
      setFormError((locale === 'id' ? 'Produk memiliki varian. Harap pilih varian spesifik atau opsi Saldo Induk Non-Varian untuk penyesuaian stok.' : 'Product has variants. Please select a specific variant or the Non-Variant Parent Balance option for stock adjustment.'));
      return;
    }

    // Lot validation
    const isLotRequired = Boolean(selectedProduct?.isLotTracked || selectedProduct?.isExpiryTracked);
    if (isLotRequired) {
      if (lotSelectionMode === 'EXISTING' && !formData.lotId) {
        setFormError((locale === 'id' ? 'Harap pilih lot yang ada atau buat lot baru untuk produk yang memiliki pelacakan lot/kedaluwarsa.' : 'Please select an existing lot or create a new lot for products with lot/expiry tracking.'));
        return;
      }
      if (lotSelectionMode === 'NEW') {
        if (!formData.newLotNumber.trim()) {
          setFormError((locale === 'id' ? 'Nomor lot baru wajib diisi untuk produk ini.' : 'A new lot number is required for this product.'));
          return;
        }
        if (!formData.newLotExpiryDate) {
          setFormError((locale === 'id' ? 'Tanggal kedaluwarsa (Expired Date) wajib diisi untuk produk ini.' : 'Expiry date is required for this product.'));
          return;
        }
      }
    }

    // Require Supervisor & PIN if adjustment
    if (formData.movementType.includes('ADJUSTMENT')) {
      if (!formData.supervisorUserId) {
        setFormError((locale === 'id' ? 'Harap pilih Supervisor / Manager yang memberikan otorisasi penyesuaian.' : 'Please select the Supervisor / Manager authorizing the adjustment.'));
        return;
      }
      if (!formData.supervisorPin) {
        setFormError((locale === 'id' ? 'PIN Supervisor wajib diisi untuk otorisasi penyesuaian stok (Adjustment).' : 'Supervisor PIN is required to authorize the stock adjustment.'));
        return;
      }
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const ratio = Number((formData as any).uomRatio) || 1;
      const rawQty = Number(formData.quantity);
      const baseQty = rawQty * ratio;
      const isOutflow = formData.movementType === 'OUT' || formData.movementType === 'ADJUSTMENT_OUT' || formData.movementType === 'TRANSFER_OUT';
      const finalQuantity = isOutflow ? -Math.abs(baseQty) : Math.abs(baseQty);
      const rawUnitCost = Number(formData.unitCost) || 0;
      const baseUnitCost = ratio > 1 ? rawUnitCost / ratio : rawUnitCost;

      const supervisor = users.find((u) => u.id === formData.supervisorUserId);
      const supervisorName = supervisor ? supervisor.displayName : '';
      const notesWithAuth = formData.supervisorUserId
        ? `${formData.notes || (locale === 'id' ? 'Penyesuaian Manual' : 'Manual Adjustment')} (Otorisasi: ${supervisorName})`
        : (formData.notes || (locale === 'id' ? 'Penyesuaian Manual' : 'Manual Adjustment'));

      const payload: any = {
        warehouseId: formData.warehouseId,
        productId: formData.productId,
        variantId: formData.variantId === '__PARENT__' ? undefined : (formData.variantId || undefined),
        uomId: selectedProduct?.baseUomId || formData.uomId || undefined,
        movementType: formData.movementType,
        quantity: finalQuantity,
        unitCost: baseUnitCost,
        referenceType: formData.referenceType || 'MANUAL_ADJUSTMENT',
        referenceId: formData.referenceId || undefined,
        notes: notesWithAuth,
        supervisorUserId: formData.supervisorUserId || undefined,
        supervisorPin: formData.supervisorPin || undefined,
      };

      if (lotSelectionMode === 'NEW' && formData.newLotNumber.trim()) {
        payload.lotNumber = formData.newLotNumber.trim();
        if (formData.newLotExpiryDate) {
          payload.expiryDate = formData.newLotExpiryDate;
        }
      } else if (lotSelectionMode === 'EXISTING' && formData.lotId) {
        payload.lotId = formData.lotId;
      }

      await api.post('/inventory/movements', payload);
      showNotification('success', (locale === 'id' ? 'Mutasi stok berhasil dicatat ke buku besar inventori!' : 'Stock movement recorded to the inventory ledger!'));
      setModalOpen(false);
      loadMovements();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal mencatat mutasi stok.' : 'Failed to record stock movement.'));
    } finally {
      setIsSubmitting(false);
    }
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

  const getBadgeClass = (type: string) => {
    if (type.includes('IN') || type === 'PO_RECEIPT') return 'badge-success';
    if (type.includes('OUT') || type === 'POS_SALE') return 'badge-danger';
    if (type.includes('TRANSFER')) return 'badge-primary';
    return 'badge-neutral';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Mutasi Stok & Penyesuaian (Movements)' : 'Stock Movements & Adjustments'}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Catatan buku besar mutasi transaksi inventori: memeriksa rincian transaksi barang masuk, keluar, transfer, dan penyesuaian (Adjustment).'
              : 'Detailed transaction movement ledger: audit trails for goods in, out, sales deductions, transfers, and adjustments.'}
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
              title={locale === 'id' ? "Export riwayat mutasi & penyesuaian stok ke Excel / CSV" : "Export stock movement & adjustment history to Excel / CSV"}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{isExporting ? 'Mengexport...' : 'Export Data'}</span>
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
                    onClick={() => handleExport('xlsx')}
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
                    onClick={() => handleExport('csv')}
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

          {/* Record Adjustment Button */}
          <button type="button" onClick={openRecordModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{locale === 'id' ? '+ Catat Penyesuaian Stok' : '+ Record Adjustment'}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'center' }}>

          {/* Warehouse Selector */}
          <div>
            <SearchableSelect
              options={[
                { value: '', label: (locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --') },
                ...warehouses
                  .filter((w: any) => {
                    const wOutId = w.outletId || w.outlet?.id;
                    if (!wOutId) return true;
                    if (selectedOutletIds && selectedOutletIds.length > 0) return selectedOutletIds.includes(wOutId);
                    if (activeOutlet?.id && activeOutlet.id !== 'ALL') return wOutId === activeOutlet.id;
                    return true;
                  })
                  .map((w) => ({
                    value: w.id,
                    label: `${w.name}`,
                    subLabel: w.code,
                  })),
              ]}
              value={selectedWarehouseId}
              onChange={(whId) => {
                setSelectedWarehouseId(whId);
                setPage(1);
              }}
              placeholder={locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --'}
              searchPlaceholder="Cari gudang..."
            />
          </div>

          {/* Product Selector */}
          <div>
            <SearchableSelect
              options={[
                { value: '', label: (locale === 'id' ? "-- Semua Produk --" : "-- All Products --") },
                ...products.map((p) => ({
                  value: p.id,
                  label: p.name,
                  subLabel: `SKU: ${p.sku}`,
                })),
              ]}
              value={selectedProductId}
              onChange={(pId) => {
                setSelectedProductId(pId);
                setSelectedVariantId('');
                setPage(1);
              }}
              placeholder={locale === 'id' ? '-- Semua Produk --' : '-- All Products --'}
              searchPlaceholder="Cari produk / SKU..."
            />
          </div>

          {/* Variant Selector (if selected product has variants) */}
          {(() => {
            const prod = products.find((p) => p.id === selectedProductId);
            if (!prod?.hasVariants || !prod?.variants || prod.variants.length === 0) return null;
            return (
              <div>
                <select
                  className="form-select"
                  value={selectedVariantId}
                  onChange={(e) => {
                    setSelectedVariantId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{locale === 'id' ? "-- Semua Varian --" : "-- All Variants --"}</option>
                  {prod.variants.map((v: any) => {
                    const combo = v.combinations?.map((c: any) => c.attributeValue?.name).filter(Boolean).join(' / ') || v.variantName || v.sku;
                    return (
                      <option key={v.id} value={v.id}>
                        {combo} ({v.sku}){v.isActive === false ? (locale === 'id' ? ' (Non-Aktif)' : ' (Inactive)') : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            );
          })()}

          {/* Movement Type */}
          <div>
            <select
              className="form-select"
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{locale === 'id' ? '-- Semua Tipe Mutasi --' : '-- All Movement Types --'}</option>
              <option value="IN">{locale === 'id' ? "IN (Penerimaan Barang)" : "IN (Goods Receipt)"}</option>
              <option value="OUT">OUT (Pengeluaran)</option>
              <option value="PO_RECEIPT">{locale === 'id' ? "PO_RECEIPT (Penerimaan PO)" : "PO_RECEIPT (PO Receipt)"}</option>
              <option value="POS_SALE">{locale === 'id' ? "POS_SALE (Penjualan Kasir)" : "POS_SALE (Cashier Sale)"}</option>
              <option value="POS_RETURN">{locale === 'id' ? "POS_RETURN (Retur Penjualan)" : "POS_RETURN (Sales Return)"}</option>
              <option value="TRANSFER_IN">{locale === 'id' ? "TRANSFER_IN (Transfer Masuk)" : "TRANSFER_IN (Transfer In)"}</option>
              <option value="TRANSFER_OUT">{locale === 'id' ? "TRANSFER_OUT (Transfer Keluar)" : "TRANSFER_OUT (Transfer Out)"}</option>
              <option value="ADJUSTMENT_IN">{locale === 'id' ? "ADJUSTMENT_IN (Penyesuaian Masuk)" : "ADJUSTMENT_IN (Adjustment In)"}</option>
              <option value="ADJUSTMENT_OUT">{locale === 'id' ? "ADJUSTMENT_OUT (Penyesuaian Keluar)" : "ADJUSTMENT_OUT (Adjustment Out)"}</option>
              <option value="OPNAME_ADJUSTMENT">{locale === 'id' ? "OPNAME_ADJUSTMENT (Hasil Opname)" : "OPNAME_ADJUSTMENT (Opname Result)"}</option>
            </select>
          </div>

          {/* Start Date */}
          <div>
            <input
              type="date"
              className="form-input"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {/* End Date */}
          <div>
            <input
              type="date"
              className="form-input"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </div>

      {/* Movements Ledger Table */}
      <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
        <div className="table-container" style={{ border: 'none', borderRadius: '0' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{locale === 'id' ? 'Waktu & Tanggal' : 'Date & Time'}</th>
                <th>{locale === 'id' ? 'Tipe Mutasi' : 'Movement Type'}</th>
                <th>{locale === 'id' ? 'Produk & SKU' : 'Product & SKU'}</th>
                <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Perubahan Qty' : 'Qty Change'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP Unit' : 'Unit Cost'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai' : 'Total Value'}</th>
                <th>{locale === 'id' ? 'Dokumen / Referensi' : 'Document / Reference'}</th>
                <th>{locale === 'id' ? 'Lot / Batch' : 'Lot / Batch'}</th>
                <th>{locale === 'id' ? 'Pengguna / Pelaku' : 'User / Actor'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {t('common.loading')}
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Belum ada riwayat mutasi stok." : "No stock movement history yet."}
                  </td>
                </tr>
              ) : (
                movements.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <span style={{ fontSize: '13px', fontWeight: 600 }}>
                        {new Date(m.createdAt).toLocaleDateString(currencyLocale)}
                      </span>
                      <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)' }}>
                        {new Date(m.createdAt).toLocaleTimeString(currencyLocale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${getBadgeClass(m.movementType)}`}>
                        {m.movementType}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--text-main)' }}>{m.product?.name || 'Produk'}</strong>
                      {m.variant && (
                        <div style={{ marginTop: '2px' }}>
                          <span className="badge badge-brand" style={{ fontSize: '10px', padding: '1px 6px' }}>
                            {m.variant.variantName}
                          </span>
                        </div>
                      )}
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {m.variant?.sku || m.product?.sku}
                      </div>
                    </td>
                    <td>
                      <span>{m.warehouse?.name || '-'}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <strong style={{ fontSize: '14px', color: m.quantity > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {m.product?.baseUom?.code || ''}
                      </strong>
                    </td>
                    <td style={{ textAlign: 'right', fontSize: '13px' }}>
                      Rp {Math.round(m.unitCost).toLocaleString(currencyLocale)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>
                      Rp {Math.round(m.totalCost).toLocaleString(currencyLocale)}
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{m.referenceType}</span>
                      {m.referenceId && (
                        <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {formatDocumentRef(m.referenceId, m.notes)}
                        </span>
                      )}
                      {m.notes && (
                        <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-subtle)' }}>
                          {m.notes}
                        </span>
                      )}
                    </td>
                    <td>
                      {m.lot?.lotNumber ? (
                        <div>
                          <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)' }}>
                            {m.lot.lotNumber}
                          </span>
                          {m.lot.expiryDate && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Exp: {formatDateDisplay(m.lot.expiryDate)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                      )}
                    </td>
                    <td>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {m.actor || 'System'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={setLimit}
          itemLabel={locale === 'id' ? 'mutasi' : 'movements'}
        />
      </div>

      {/* Modal: Record Stock Movement / Manual Adjustment */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Catat Penyesuaian / Mutasi Stok Manual' : 'Record Manual Stock Adjustment'}</h2>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
              {formError}
            </div>
          )}

          <form onSubmit={handleSaveMovement}>
            {/* Locked Outlet -> Warehouse */}
            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {locale === 'id' ? '1. Outlet / Cabang (Mengikuti Header)' : '1. Outlet / Branch (Locked to Header)'}
              </label>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                minHeight: '38px',
              }}>
                <span style={{ fontWeight: 700, fontSize: '13px' }}>
                  {outlets.find((o) => o.id === modalOutletId)?.name || activeOutlet?.name || 'Outlet'}
                </span>
                <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">{locale === 'id' ? '2. Pilih Gudang *' : '2. Select Warehouse *'}</label>
              <SearchableSelect
                options={(modalOutletId
                  ? (outlets.find((o) => o.id === modalOutletId)?.warehouses?.length
                      ? outlets.find((o) => o.id === modalOutletId)!.warehouses!
                      : warehouses.filter((w: any) => (w.outletId || w.outlet?.id) === modalOutletId))
                  : warehouses
                ).map((w) => ({
                  value: w.id,
                  label: `${w.name}`,
                  subLabel: w.code,
                }))}
                value={formData.warehouseId}
                onChange={(whId) => handleSelectWarehouse(whId)}
                placeholder={locale === 'id' ? '-- Pilih Gudang --' : '-- Select Warehouse --'}
                searchPlaceholder="Cari gudang..."
              />
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">{locale === 'id' ? 'Pilih Produk *' : 'Select Product *'}</label>
              <SearchableSelect
                options={products.map((p) => ({
                  value: p.id,
                  label: p.name,
                  subLabel: `SKU: ${p.sku} | HPP: Rp ${(p.basePurchasePrice || 0).toLocaleString(currencyLocale)}${p.isLotTracked ? ' | Lot Tracked' : ''}${p.hasVariants ? (locale === 'id' ? ' | Varian' : ' | Variant') : ''}`,
                }))}
                value={formData.productId}
                onChange={(pId) => handleSelectProduct(pId)}
                placeholder={locale === 'id' ? '-- Pilih Produk --' : '-- Select Product --'}
                searchPlaceholder="Cari produk / SKU..."
              />
            </div>

            {/* Variant Selector (if Product has variants) */}
            {(() => {
              const selectedProduct = products.find((p) => p.id === formData.productId);
              if (!selectedProduct?.hasVariants || !selectedProduct?.variants || selectedProduct.variants.length === 0) return null;
              const isParentSelected = formData.variantId === '__PARENT__';
              const parentStock = variantStockMap['__PARENT__'] ?? 0;
              const selVariantStock = isParentSelected
                ? parentStock
                : formData.variantId
                ? (variantStockMap[formData.variantId] ?? Number(selectedProduct.variants.find((v: any) => v.id === formData.variantId)?.availableStock ?? selectedProduct.variants.find((v: any) => v.id === formData.variantId)?.quantityOnHand ?? 0))
                : 0;

              return (
                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: 0 }}>
                      <span>{locale === 'id' ? "Pilih Varian / Saldo Induk *" : "Select Variant / Parent Balance *"}</span>
                      <span className="badge badge-warning" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Wajib" : "Required"}</span>
                    </label>
                    {formData.variantId && (
                      <span style={{ fontSize: '11px', fontWeight: 700, color: selVariantStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)' }}>
                        {isParentSelected ? `Stok Induk: ${selVariantStock} pcs` : `Stok Varian: ${selVariantStock} pcs`}
                      </span>
                    )}
                  </div>
                  <select
                    className="form-select"
                    value={formData.variantId}
                    onChange={(e) => {
                      const vId = e.target.value;
                      if (vId === '__PARENT__') {
                        setFormData((prev) => ({
                          ...prev,
                          variantId: '__PARENT__',
                          unitCost: selectedProduct.basePurchasePrice || prev.unitCost,
                          lotId: '',
                        }));
                      } else {
                        const v = selectedProduct.variants?.find((varItem: any) => varItem.id === vId);
                        setFormData((prev) => ({
                          ...prev,
                          variantId: vId,
                          unitCost: v?.costPrice && Number(v.costPrice) > 0 ? Number(v.costPrice) : prev.unitCost,
                          lotId: '',
                        }));
                      }
                      const varLots = productLots.filter((l) => (vId === '__PARENT__' ? !l.variantId : !l.variantId || l.variantId === vId));
                      if (varLots.length === 0) {
                        setLotSelectionMode('NEW');
                      }
                    }}
                    required
                  >
                    <option value="">{locale === 'id' ? "-- Pilih Varian Produk atau Saldo Induk --" : "-- Select Product Variant or Parent Balance --"}</option>
                    {parentStock > 0 && (
                      <option value="__PARENT__" style={{ fontWeight: 'bold', color: 'var(--color-warning-text)' }}>
                        [Saldo Induk Non-Varian / Sebelum Dipecah] • Stok: {parentStock} pcs (Siap Direklasifikasi)
                      </option>
                    )}
                    {selectedProduct.variants.map((v: any) => {
                      const combo = v.combinations?.map((c: any) => c.attributeValue?.name).filter(Boolean).join(' / ') || v.variantName || v.sku;
                      const vStock = variantStockMap[v.id] ?? Number(v.availableStock ?? v.quantityOnHand ?? 0);
                      return (
                        <option key={v.id} value={v.id}>
                          {combo} ({v.sku}){v.isActive === false ? (locale === 'id' ? ' [Non-Aktif]' : ' [Inactive]') : ''} • Stok: {vStock} pcs {v.costPrice ? `- HPP: Rp ${Number(v.costPrice).toLocaleString(currencyLocale)}` : ''}
                        </option>
                      );
                    })}
                  </select>
                  {formData.variantId ? (
                    <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          className="badge"
                          style={{
                            backgroundColor: selVariantStock > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                            color: selVariantStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                            fontWeight: 700,
                            fontSize: '11px',
                            padding: '3px 8px',
                            border: `1px solid ${selVariantStock > 0 ? 'rgba(5, 150, 105, 0.3)' : 'rgba(220, 38, 38, 0.3)'}`,
                          }}
                        >
                          {isParentSelected ? (locale === 'id' ? 'Stok Tersedia Induk Non-Varian' : 'Non-Variant Parent Available Stock') : (locale === 'id' ? 'Stok Tersedia Varian' : 'Variant Available Stock')}: {selVariantStock} pcs
                        </span>
                      </div>
                      {isParentSelected && selVariantStock > 0 && (
                        <span style={{ fontSize: '11px', color: 'var(--color-warning-text)', fontWeight: 600 }}>
                          Tips Reklasifikasi: Pilih jenis mutasi <strong>ADJUSTMENT_OUT</strong> {locale === 'id' ? "untuk mengurangi saldo induk ini, kemudian buat mutasi" : "to reduce this parent balance, then create a movement"} <strong>ADJUSTMENT_IN</strong> ke varian-varian baru.
                        </span>
                      )}
                    </div>
                  ) : parentStock > 0 ? (
                    <div style={{ fontSize: '11px', color: 'var(--color-warning-text)', marginTop: '6px', fontWeight: 600, padding: '6px 10px', backgroundColor: 'var(--color-warning-bg)', borderRadius: '6px', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                      <strong>Perhatian Reklasifikasi:</strong> {locale === 'id' ? "Produk ini masih memiliki saldo" : "This product still has a balance"} <strong>{parentStock} pcs</strong> {locale === 'id' ? "pada level Induk Non-Varian. Pilih opsi" : "at the Non-Variant Parent level. Choose option"} <em>{locale === 'id' ? "[Saldo Induk Non-Varian]" : "[Non-Variant Parent Balance]"}</em> di atas jika Anda ingin melakukan reklasifikasi stok ke varian.
                    </div>
                  ) : (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {locale === 'id' ? "Pilih salah satu varian untuk melihat saldo stok dan mencatat mutasi." : "Select a variant to view its stock balance and record a movement."}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Lot / Batch & Expiry Date Section */}
            {(() => {
              const selectedProduct = products.find((p) => p.id === formData.productId);
              if (!selectedProduct) return null;

              const filteredLots = productLots.filter((l) => {
                if (formData.variantId === '__PARENT__') return !l.variantId;
                if (formData.variantId) return !l.variantId || l.variantId === formData.variantId;
                return true;
              });

              return (
                <div
                  style={{
                    marginBottom: '16px',
                    padding: '14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <label className="form-label" style={{ fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>Informasi Lot / Batch & Kedaluwarsa</span>
                      {selectedProduct.isLotTracked && (
                        <span className="badge badge-warning" style={{ fontSize: '10px', padding: '2px 6px' }}>
                          {locale === 'id' ? "Wajib Lot" : "Lot Required"}
                        </span>
                      )}
                      {selectedProduct.isExpiryTracked && (
                        <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                          {locale === 'id' ? "Wajib Expired" : "Expiry Required"}
                        </span>
                      )}
                    </label>
                    {loadingLots && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Memuat lot...</span>}
                  </div>

                  {/* Mode Selector: Existing Lot vs New Lot */}
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <button
                      type="button"
                      onClick={() => setLotSelectionMode('EXISTING')}
                      className={`btn btn-sm ${lotSelectionMode === 'EXISTING' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      <span>Pilih Lot yang Ada ({filteredLots.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLotSelectionMode('NEW')}
                      className={`btn btn-sm ${lotSelectionMode === 'NEW' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      <span>{locale === 'id' ? "Tambah Lot Baru" : "Add New Lot"}</span>
                    </button>
                  </div>

                  {lotSelectionMode === 'EXISTING' ? (
                    <div>
                      {filteredLots.length === 0 ? (
                        <div style={{ padding: '12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                          {locale === 'id' ? "Belum ada lot terdaftar untuk produk / varian ini di gudang terpilih." : "No lots registered for this product / variant in the selected warehouse."}
                          <div style={{ marginTop: '8px' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary"
                              onClick={() => setLotSelectionMode('NEW')}
                            >
                              {locale === 'id' ? "+ Buat Lot Baru Sekarang" : "+ Create New Lot Now"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="form-label" style={{ fontSize: '12px' }}>
                            Pilih Nomor Lot / Batch {selectedProduct.isLotTracked ? '*' : (locale === 'id' ? '(Opsional)' : '(Optional)')}
                          </label>
                          <select
                            className="form-select"
                            value={formData.lotId}
                            onChange={(e) => setFormData((prev) => ({ ...prev, lotId: e.target.value }))}
                            required={selectedProduct.isLotTracked}
                          >
                            <option value="">{selectedProduct.isLotTracked ? (locale === 'id' ? '-- Pilih Nomor Lot (Wajib) --' : '-- Select Lot Number (Required) --') : (locale === 'id' ? '-- Pilih Lot (Opsional) --' : '-- Select Lot (Optional) --')}</option>
                            {filteredLots.map((lot) => {
                              const expStr = lot.expiryDate
                                ? ` | Exp: ${formatDateDisplay(lot.expiryDate)}`
                                : ' | No Exp';
                              return (
                                <option key={lot.id} value={lot.id}>
                                  {`${lot.lotNumber}${expStr} | Saldo: ${lot.qtyOnHand} unit`}
                                </option>
                              );
                            })}
                          </select>

                          {formData.lotId && (
                            <div
                              style={{
                                marginTop: '10px',
                                padding: '10px 12px',
                                background: 'var(--bg-card)',
                                borderRadius: 'var(--radius-sm)',
                                border: '1px solid var(--border-subtle)',
                                fontSize: '12px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                              }}
                            >
                              {(() => {
                                const selLot = productLots.find((l) => l.id === formData.lotId);
                                if (!selLot) return null;
                                const isExpired = selLot.expiryDate && new Date(selLot.expiryDate) < new Date();
                                return (
                                  <>
                                    <div>
                                      <div><strong>No. Lot:</strong> <code style={{ color: 'var(--brand-ocean)' }}>{selLot.lotNumber}</code></div>
                                      <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
                                        <strong>Expired:</strong> {selLot.expiryDate ? formatDateDisplay(selLot.expiryDate) : (locale === 'id' ? 'Tidak ada' : 'None')}
                                        {isExpired && <span className="badge badge-danger" style={{ marginLeft: '6px' }}>KEDALUWARSA</span>}
                                      </div>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                      <div style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Stok Saat Ini:" : "Current Stock:"}</div>
                                      <strong style={{ fontSize: '14px', color: selLot.qtyOnHand > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                                        {selLot.qtyOnHand}
                                      </strong>
                                    </div>
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Form Tambah Lot Baru */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div className="grid-2" style={{ gap: '12px' }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontSize: '12px' }}>
                            Nomor Lot / Batch Baru {selectedProduct.isLotTracked ? '*' : ''}
                          </label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder={locale === 'id' ? "Contoh: LOT-2026-X1" : "Example: LOT-2026-X1"}
                            value={formData.newLotNumber}
                            onChange={(e) => setFormData((prev) => ({ ...prev, newLotNumber: e.target.value }))}
                            required={selectedProduct.isLotTracked}
                          />
                        </div>

                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontSize: '12px' }}>
                            Tanggal Kedaluwarsa (Expired Date) {selectedProduct.isExpiryTracked ? '*' : ''}
                          </label>
                          <input
                            type="date"
                            className="form-input"
                            value={formData.newLotExpiryDate}
                            onChange={(e) => setFormData((prev) => ({ ...prev, newLotExpiryDate: e.target.value }))}
                            required={selectedProduct.isExpiryTracked}
                          />
                        </div>
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Lot baru ini akan otomatis dibuat di sistem dan dicatat pada buku besar mutasi inventori." : "This new lot will be created automatically and recorded in the inventory movement ledger."}
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">Jenis Mutasi *</label>
                <select
                  className="form-select"
                  value={formData.movementType}
                  onChange={(e) => setFormData((prev) => ({ ...prev, movementType: e.target.value }))}
                  required
                >
                  <option value="ADJUSTMENT_IN">{locale === 'id' ? "ADJUSTMENT IN (+ Menambah Stok)" : "ADJUSTMENT IN (+ Increase Stock)"}</option>
                  <option value="ADJUSTMENT_OUT">{locale === 'id' ? "ADJUSTMENT OUT (- Mengurangi Stok)" : "ADJUSTMENT OUT (- Decrease Stock)"}</option>
                  <option value="IN">{locale === 'id' ? "IN (+ Barang Masuk)" : "IN (+ Goods In)"}</option>
                  <option value="OUT">{locale === 'id' ? "OUT (- Barang Keluar)" : "OUT (- Goods Out)"}</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? "Jumlah Unit & Satuan (Qty & UoM) *" : "Quantity & Unit (Qty & UoM) *"}</label>
                <QuantityWithUomInput
                  productId={formData.productId}
                  products={products}
                  qty={formData.quantity}
                  selectedUomId={formData.uomId}
                  onChangeQty={(q) => setFormData((prev) => ({ ...prev, quantity: q }))}
                  onChangeUom={(uomId, ratio) => setFormData((prev) => ({ ...prev, uomId, uomRatio: ratio }))}
                  min={1}
                  style={{ width: '100%' }}
                  inputStyle={{ width: '100%', textAlign: 'left' }}
                />
              </div>
            </div>

            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? "HPP / Biaya Satuan (Unit Cost Rp)" : "COGS / Unit Cost (Rp)"}</label>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  value={formData.unitCost}
                  onChange={(e) => setFormData((prev) => ({ ...prev, unitCost: parseFloat(e.target.value) || 0 }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">No. Referensi / Berita Acara</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "Contoh: ADJ-20260920" : "Example: ADJ-20260920"}
                  value={formData.referenceId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, referenceId: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">{locale === 'id' ? "Alasan / Catatan Penyesuaian" : "Adjustment Reason / Notes"}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? "Barang rusak, selisih fisik, sampling, retur, dll..." : "Damaged goods, physical variance, sampling, return, etc..."}
                value={formData.notes}
                onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                required
              />
            </div>

            {/* Supervisor / Manager Authorization */}
            <div className="form-group" style={{ marginBottom: '18px', background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <label className="form-label" style={{ color: 'var(--color-warning)', fontWeight: 700, margin: 0 }}>
                  Otorisasi Supervisor / Manager *
                </label>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Wajib untuk Penyesuaian Stok (BR-009)" : "Required for Stock Adjustment (BR-009)"}</span>
              </div>

              <div className="grid-2" style={{ gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>
                    1. Supervisor / Manager Pengotorisasi *
                  </label>
                  <SearchableSelect
                    options={users.map((u) => ({
                      value: u.id,
                      label: u.displayName,
                      subLabel: (u.roles && u.roles.length > 0 ? (Array.isArray(u.roles) ? (typeof u.roles[0] === 'string' ? u.roles.join(', ') : u.roles.map((r: any) => r.name || r).join(', ')) : String(u.roles)) : u.email),
                    }))}
                    value={formData.supervisorUserId}
                    onChange={(val) => setFormData((prev) => ({ ...prev, supervisorUserId: val }))}
                    placeholder={locale === 'id' ? "-- Pilih Supervisor / Manager --" : "-- Select Supervisor / Manager --"}
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>
                    2. PIN Otorisasi *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    className="form-input"
                    placeholder={locale === 'id' ? "Masukkan 4-6 digit PIN..." : 'Enter 4-6 digit PIN...'}
                    value={formData.supervisorPin}
                    onChange={(e) => setFormData((prev) => ({ ...prev, supervisorPin: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                    maxLength={6}
                    required={formData.movementType.includes('ADJUSTMENT')}
                  />
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
                {locale === 'id' ? "Penyesuaian saldo inventori memerlukan otorisasi Supervisor untuk memastikan akuntabilitas audit trail (BR-009)." : "Inventory balance adjustments require Supervisor authorization to ensure audit trail accountability (BR-009)."}
              </span>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn btn-secondary"
                disabled={isSubmitting}
              >
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Menyimpan...' : (locale === 'id' ? '✓ Simpan Mutasi' : '✓ Save Movement')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>
    </div>
  );
}
