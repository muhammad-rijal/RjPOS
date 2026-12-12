'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import * as XLSX from 'xlsx';
import { StatCard, StatGrid } from '@/components/common/StatCard';

interface OpnameLine {
  id: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  lotId?: string;
  lotNumber?: string;
  newLotNumber?: string;
  expiryDate?: string;
  newExpiryDate?: string;
  sku: string;
  productName: string;
  expectedQty: number;
  actualQty: number;
  unitCost: number;
  notes?: string;
  isManualAdded?: boolean;
}


interface StockOpnameSession {
  id: string;
  opnameNumber: string;
  warehouseId: string;
  warehouseName: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'RECONCILED' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
  reconciledAt?: string;
  reconciledBy?: string;
  totalItems: number;
  totalVarianceQty: number;
  totalVarianceValue: number;
  lines: OpnameLine[];
}

export default function StockOpnamePage() {
  const { activeOutlet, activeWarehouse, warehouses } = useAuth();
  const { t, locale } = useI18n();
  const { toast } = useToast();

  const [sessions, setSessions] = useState<StockOpnameSession[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [activeSession, setActiveSession] = useState<StockOpnameSession | null>(null);
  const [editingOpnameId, setEditingOpnameId] = useState<string | null>(null);
  const [editingOpnameNumber, setEditingOpnameNumber] = useState<string>('');
  const [cancelSessionTarget, setCancelSessionTarget] = useState<StockOpnameSession | null>(null);
  const [cancellingSession, setCancellingSession] = useState(false);

  const handleConfirmCancelSession = async () => {
    if (!cancelSessionTarget) return;
    setCancellingSession(true);
    try {
      await api.delete(`/inventory/opnames/${cancelSessionTarget.id}`);
      showToast('success', locale === 'id' ? 'Sesi opname berhasil dihapus' : 'Opname session deleted');
      setCancelSessionTarget(null);
      fetchOpnameData();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal menghapus sesi opname' : 'Failed to delete opname session'));
    } finally {
      setCancellingSession(false);
    }
  };
  
  // Form State for new/active opname (Outlet -> Warehouse Hierarchy)
  const [targetOutletId, setTargetOutletId] = useState('');
  const [targetWarehouseId, setTargetWarehouseId] = useState('');
  const [opnameNotes, setOpnameNotes] = useState('');
  const [opnameLines, setOpnameLines] = useState<OpnameLine[]>([]);
  const [opnameProductSearch, setOpnameProductSearch] = useState('');
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Discrepancy Filter Tab: 'ALL' | 'DIFF' | 'SAME'
  const [discrepancyFilter, setDiscrepancyFilter] = useState<'ALL' | 'DIFF' | 'SAME'>('ALL');

  // Modal "+ Tambah Baris Hitung Fisik" State
  const [isAddLineModalOpen, setIsAddLineModalOpen] = useState(false);
  const [addSelectedProductId, setAddSelectedProductId] = useState('');
  const [addSelectedVariantId, setAddSelectedVariantId] = useState('');
  const [addSelectedUomId, setAddSelectedUomId] = useState('');
  const [selectedProductDetail, setSelectedProductDetail] = useState<any | null>(null);
  const [addLotMode, setAddLotMode] = useState<'EXISTING' | 'NEW' | 'NONE'>('NONE');
  const [addSelectedLotId, setAddSelectedLotId] = useState('');
  const [addNewLotNumber, setAddNewLotNumber] = useState('');
  const [addNewExpiryDate, setAddNewExpiryDate] = useState('');
  const [addCountQty, setAddCountQty] = useState<number>(1);
  const [addNotes, setAddNotes] = useState('');
  const [selectedProductVariants, setSelectedProductVariants] = useState<any[]>([]);
  const [selectedProductLots, setSelectedProductLots] = useState<any[]>([]);
  const [selectedVariantStockMap, setSelectedVariantStockMap] = useState<Record<string, number>>({});
  const [loadingProductMeta, setLoadingProductMeta] = useState(false);

  const availableUomsForAdd = useMemo(() => {
    if (!selectedProductDetail) return [];
    const list: Array<{ id: string; code: string; name: string; ratio: number; isBase: boolean }> = [];
    const baseId = selectedProductDetail.baseUom?.id || selectedProductDetail.baseUomId;
    const baseCode = selectedProductDetail.baseUom?.code || selectedProductDetail.baseUom?.name || 'Unit';
    const baseName = selectedProductDetail.baseUom?.name || baseCode;
    if (baseId) {
      list.push({ id: baseId, code: baseCode, name: baseName, ratio: 1, isBase: true });
    }
    for (const c of (selectedProductDetail.uomConversions || [])) {
      const fromId = c.fromUom?.id || c.fromUomId;
      const fromCode = c.fromUom?.code || c.fromUom?.name || 'Unit';
      const fromName = c.fromUom?.name || fromCode;
      const ratio = Number(c.conversionRatio) || 1;
      if (fromId && fromId !== baseId && !list.some((u) => u.id === fromId)) {
        list.push({ id: fromId, code: fromCode, name: fromName, ratio, isBase: false });
      }
    }
    return list;
  }, [selectedProductDetail]);

  // Export & Import Opname States
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importWarehouseId, setImportWarehouseId] = useState('');
  const [importNotes, setImportNotes] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importParsedLines, setImportParsedLines] = useState<any[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);

  // Load user accessible outlets & warehouses
  useEffect(() => {
    async function loadOutlets() {
      try {
        const [outRes, usersRes] = await Promise.all([
          api.get<any[]>('/company/outlets').catch(() => []),
          api.get<any[]>('/company/supervisors').catch(() => []),
        ]);
        const loadedOutlets = outRes || [];
        setOutlets(loadedOutlets);
        setUsers(usersRes || []);

        const initOutletId = activeOutlet?.id || loadedOutlets[0]?.id || '';
        setSelectedOutletId(initOutletId);
        setTargetOutletId(initOutletId);

        const initWhs = loadedOutlets.find((o: any) => o.id === initOutletId)?.warehouses || warehouses;
        if (initWhs && initWhs.length > 0) {
          setTargetWarehouseId(initWhs[0].id);
          setImportWarehouseId(initWhs[0].id);
        }
      } catch (err) {
        console.warn('Could not load outlets for opname:', err);
      }
    }
    loadOutlets();
  }, [activeOutlet]);

  // Load catalog products for client-side SKU validation
  useEffect(() => {
    async function loadCatalog() {
      try {
        const res = await api.get<any>('/catalog/products?limit=500&includeInactiveVariants=true');
        const items = res?.items || (Array.isArray(res) ? res : []);
        setCatalogProducts(items);
      } catch (err) {
        console.warn('Failed to load catalog products for opname import:', err);
      }
    }
    loadCatalog();
  }, []);

  // Check URL query parameters for auto-opening import modal
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('action') === 'import' || urlParams.get('import') === 'true') {
        const defWh = selectedWarehouseId || targetWarehouseId || (warehouses[0]?.id || '');
        setImportWarehouseId(defWh);
        setIsImportModalOpen(true);
      }
    }
  }, [warehouses, selectedWarehouseId, targetWarehouseId]);

  // Filter available warehouses based on selected outlet in main filter
  const currentFilteredWarehouses = selectedOutletId
    ? warehouses.filter((w) => w.outletId === selectedOutletId)
    : warehouses;

  // Filter warehouses for modal based on target outlet
  const modalTargetWarehouses = targetOutletId
    ? warehouses.filter((w) => w.outletId === targetOutletId)
    : warehouses;

  useEffect(() => {
    fetchOpnameData();
  }, [selectedWarehouseId, selectedOutletId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, selectedOutletId, selectedWarehouseId]);

  useEffect(() => {
    const handleOutletChanged = (e: any) => {
      if (e.detail?.activeOutlet?.id) {
        setSelectedOutletId(e.detail.activeOutlet.id);
        setTargetOutletId(e.detail.activeOutlet.id);
      }
      setSelectedWarehouseId('');
      if (e.detail?.activeWarehouse?.id) {
        setTargetWarehouseId(e.detail.activeWarehouse.id);
      }
      fetchOpnameData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    if (type === 'success') toast.success(text);
    else toast.error(text);
  };

  const fetchOpnameData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (statusFilter !== 'ALL') {
        params.append('status', statusFilter === 'RECONCILED' ? 'COMPLETED' : statusFilter);
      }
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      params.append('limit', '50');

      const res = await api.get<any>(`/inventory/opnames?${params.toString()}`);
      const rawList = res?.items || (Array.isArray(res) ? res : []);
      const mapped = rawList.map((item: any) => ({
        ...item,
        status: item.status === 'COMPLETED' ? 'RECONCILED' : item.status,
      }));
      setSessions(mapped);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to fetch stock opname sessions');
    } finally {
      setLoading(false);
    }
  };

  const loadStockForOpname = async (whId: string) => {
    try {
      const summaryRes = await api.get<any[]>(`/inventory/stock-summary-by-product?warehouseId=${whId}`).catch(() => []);
      const productsSummary = summaryRes || [];

      if (Array.isArray(productsSummary) && productsSummary.length > 0) {
        const lines: OpnameLine[] = [];
        let lineCounter = 0;

        for (const p of productsSummary) {
          const isTracked = Boolean(p.isLotTracked || p.isExpiryTracked);

          if (p.hasVariants && p.variants && p.variants.length > 0) {
            // Product has variants -> Add opname line only for variants / lots that have stock > 0
            for (const v of p.variants) {
              const variantId = v.variantId || v.id;
              if (isTracked) {
                // Find lots for this variant with stock > 0
                const vLots = (
                  (v.lots && v.lots.length > 0 ? v.lots : (p.lots || []).filter((l: any) => l.variantId === variantId)) || []
                ).filter((l: any) => Number(l.qtyOnHand || 0) > 0.0001);

                if (vLots.length > 0) {
                  for (const l of vLots) {
                    lineCounter++;
                    const lotId = l.lotId || l.id;
                    lines.push({
                      id: `line-${p.productId}-${variantId}-${lotId || 'lot'}-${lineCounter}`,
                      productId: p.productId,
                      variantId: variantId,
                      variantName: v.variantName,
                      lotId: lotId,
                      lotNumber: l.lotNumber,
                      expiryDate: l.expiryDate,
                      sku: v.sku || p.sku,
                      productName: `${p.name} - ${v.variantName}`,
                      expectedQty: Number(l.qtyOnHand || 0),
                      actualQty: Number(l.qtyOnHand || 0),
                      unitCost: Number(l.avgCost || v.costPrice || p.avgCost || 0),
                    });
                  }
                }
                // If vLots.length === 0, do NOT add a 0-stock lotless line.
                // User will add it via "+ Tambah Baris Hitung Fisik" with Product > Variant > Expired.
              } else {
                // Non-lot variant: only add if currentOnHand > 0.0001
                if (Number(v.currentOnHand || 0) > 0.0001) {
                  lineCounter++;
                  lines.push({
                    id: `line-${p.productId}-${variantId || 'var'}-${lineCounter}`,
                    productId: p.productId,
                    variantId: variantId,
                    variantName: v.variantName,
                    sku: v.sku || p.sku,
                    productName: `${p.name} - ${v.variantName}`,
                    expectedQty: Number(v.currentOnHand || 0),
                    actualQty: Number(v.currentOnHand || 0),
                    unitCost: Number(v.costPrice || p.avgCost || 0),
                  });
                }
              }
            }

            // Only add parent product line if it has remaining stock (> 0)
            const totalVarOnHand = p.variants.reduce((sum: number, v: any) => sum + Number(v.currentOnHand || 0), 0);
            const parentOnHand = p.parentOnHand !== undefined
              ? Number(p.parentOnHand || 0)
              : Math.max(0, Number(p.currentOnHand || 0) - totalVarOnHand);
            if (parentOnHand > 0.0001) {
              if (isTracked) {
                const parentLots = (p.lots || []).filter((l: any) => !l.variantId && Math.abs(Number(l.qtyOnHand || 0)) > 0.0001);
                if (parentLots.length > 0) {
                  for (const l of parentLots) {
                    lineCounter++;
                    const lotId = l.lotId || l.id;
                    lines.push({
                      id: `line-${p.productId}-parent-${lotId || 'lot'}-${lineCounter}`,
                      productId: p.productId,
                      variantId: undefined,
                      variantName: (locale === 'id' ? 'Saldo Induk (Non-Varian)' : 'Parent Balance (Non-Variant)'),
                      lotId: lotId,
                      lotNumber: l.lotNumber,
                      expiryDate: l.expiryDate,
                      sku: `${p.sku} (Induk)`,
                      productName: `${p.name} [Saldo Induk Non-Varian]`,
                      expectedQty: Number(l.qtyOnHand || 0),
                      actualQty: Number(l.qtyOnHand || 0),
                      unitCost: Number(l.avgCost || p.avgCost || 0),
                      notes: 'Saldo induk non-varian sebelum dipecah varian',
                    });
                  }
                }
              } else {
                lineCounter++;
                lines.push({
                  id: `line-${p.productId}-parent-${lineCounter}`,
                  productId: p.productId,
                  variantId: undefined,
                  variantName: (locale === 'id' ? 'Saldo Induk (Non-Varian)' : 'Parent Balance (Non-Variant)'),
                  sku: `${p.sku} (Induk)`,
                  productName: `${p.name} [Saldo Induk Non-Varian]`,
                  expectedQty: Number(parentOnHand),
                  actualQty: Number(parentOnHand),
                  unitCost: Number(p.avgCost || 0),
                  notes: 'Saldo induk non-varian sebelum dipecah varian',
                });
              }
            }
          } else if (isTracked) {
            // Product is lot/expiry tracked without variants: only add lots with stock > 0
            const pLots = (p.lots || []).filter((l: any) => Math.abs(Number(l.qtyOnHand || 0)) > 0.0001);
            if (pLots.length > 0) {
              for (const l of pLots) {
                lineCounter++;
                const lotId = l.lotId || l.id;
                lines.push({
                  id: `line-${p.productId}-${lotId || 'lot'}-${lineCounter}`,
                  productId: p.productId,
                  lotId: lotId,
                  lotNumber: l.lotNumber,
                  expiryDate: l.expiryDate,
                  sku: p.sku,
                  productName: p.name,
                  expectedQty: Number(l.qtyOnHand || 0),
                  actualQty: Number(l.qtyOnHand || 0),
                  unitCost: Number(l.avgCost || p.avgCost || 0),
                });
              }
            }
          } else {
            // Non-lot general product: only add if currentOnHand > 0.0001
            if (Number(p.currentOnHand || 0) > 0.0001) {
              lineCounter++;
              lines.push({
                id: `line-${p.productId}-${lineCounter}`,
                productId: p.productId,
                sku: p.sku,
                productName: p.name,
                expectedQty: Number(p.currentOnHand || 0),
                actualQty: Number(p.currentOnHand || 0),
                unitCost: Number(p.avgCost || 0),
              });
            }
          }
        }
        setOpnameLines(lines);
      } else {
        setOpnameLines([]);
      }
    } catch {
      setOpnameLines([]);
    }
  };


  const handleResumeOpname = async (session: StockOpnameSession) => {
    try {
      setLoading(true);
      const detail = await api.get<any>(`/inventory/opnames/${session.id}`);
      if (!detail) throw new Error((locale === 'id' ? 'Data opname tidak ditemukan' : "Opname data not found"));

      setEditingOpnameId(detail.id);
      setEditingOpnameNumber(detail.opnameNumber);
      setTargetOutletId(detail.outletId || '');
      setTargetWarehouseId(detail.warehouseId);
      setOpnameNotes(detail.notes || '');
      setSupervisorUserId('');
      setSupervisorPin('');
      setOpnameProductSearch('');

      const lines: OpnameLine[] = (detail.lines || []).map((l: any) => ({
        id: l.id,
        productId: l.productId,
        variantId: l.variantId,
        variantName: l.variantName,
        lotId: l.lotId,
        lotNumber: l.lotNumber,
        expiryDate: l.expiryDate,
        sku: l.sku,
        productName: l.variantName ? (l.productName.includes(l.variantName) ? l.productName : `${l.productName} - ${l.variantName}`) : l.productName,
        expectedQty: Number(l.expectedQty) || 0,
        actualQty: Number(l.actualQty) || 0,
        unitCost: Number(l.unitCost) || 0,
        notes: l.notes || '',
      }));
      setOpnameLines(lines);

      setIsDetailModalOpen(false);
      setIsModalOpen(true);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat sesi opname' : 'Failed to load opname sessions'));
    } finally {
      setLoading(false);
    }
  };

  const handleStartNewOpname = async () => {
    setEditingOpnameId(null);
    setEditingOpnameNumber('');
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum memulai Stock Opname.' : 'Please select a specific outlet in the header before starting Stock Opname.');
      return;
    }
    const defOutlet = (activeOutlet && outlets.find((o) => o.id === activeOutlet.id)) || outlets[0];
    const defWhs = warehouses.filter((w) => w.outletId === defOutlet?.id);
    const defWhId = (activeWarehouse?.id && defWhs.some((w) => w.id === activeWarehouse.id))
      ? activeWarehouse.id
      : (defWhs[0]?.id || '');
    setTargetOutletId(defOutlet?.id || '');
    setTargetWarehouseId(defWhId);
    setOpnameLines([]);
    setOpnameNotes('');
    setSupervisorUserId('');
    setSupervisorPin('');
    setOpnameProductSearch('');

    setIsModalOpen(true);
    if (defWhId) {
      await loadStockForOpname(defWhId);
    }
  };

  const handleTargetWarehouseChange = async (newWhId: string) => {
    setTargetWarehouseId(newWhId);
    if (newWhId) {
      await loadStockForOpname(newWhId);
    }
  };

  const handleLineActualQtyChange = (lineId: string, val: number) => {
    setOpnameLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, actualQty: Math.max(0, val) } : l)),
    );
  };

  // Helper to safely format date for display without timezone confusion (e.g. "15 Des 2027")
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

  // Helper to generate default lot number: SKU-YYYYMMDD-sequence based on Expiry Date
  const generateLotNumber = (sku: string, dateStr: string, seq: number = 1) => {
    const cleanSku = (sku || 'LOT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    let yyyymmdd = '';
    if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      yyyymmdd = dateStr.slice(0, 10).replace(/-/g, '');
    } else {
      const d = dateStr ? new Date(dateStr) : new Date();
      yyyymmdd = isNaN(d.getTime())
        ? new Date().toISOString().slice(0, 10).replace(/-/g, '')
        : `${d.getFullYear()}${(d.getMonth() + 1).toString().padStart(2, '0')}${d.getDate().toString().padStart(2, '0')}`;
    }
    const seqStr = seq.toString().padStart(2, '0');
    return `${cleanSku}-${yyyymmdd}-${seqStr}`;
  };

  const handleSetAllToSystem = () => {
    setOpnameLines((prev) => prev.map((l) => ({ ...l, actualQty: l.expectedQty })));
    showToast('success', (locale === 'id' ? 'Seluruh baris diatur sama dengan saldo sistem.' : "All rows set equal to system balance."));
  };

  const handleClearAllCounts = () => {
    setOpnameLines((prev) => prev.map((l) => ({ ...l, actualQty: 0 })));
    showToast('success', (locale === 'id' ? 'Seluruh hasil hitung fisik dikosongkan (0) untuk mode hitung buta.' : "All physical counts cleared (0) for blind count mode."));
  };

  const handleRemoveManualLine = (lineId: string) => {
    setOpnameLines((prev) => prev.filter((l) => l.id !== lineId));
    showToast('success', (locale === 'id' ? 'Baris hitung berhasil dihapus.' : "Count row removed successfully."));
  };

  const handleAddProductSelect = async (productId: string) => {
    setAddSelectedProductId(productId);
    setAddSelectedVariantId('');
    setAddSelectedLotId('');
    setAddNewLotNumber('');
    setAddNewExpiryDate('');
    setSelectedProductVariants([]);
    setSelectedProductLots([]);
    setAddLotMode('NONE');
    setSelectedProductDetail(null);
    setAddSelectedUomId('');

    if (!productId) return;

    setLoadingProductMeta(true);
    try {
      const [prodRes, balRes] = await Promise.all([
        api.get<any>(`/catalog/products/${productId}`).catch(() => null),
        api.get<any>(`/inventory/balances?warehouseId=${targetWarehouseId}`).catch(() => []),
      ]);
      setSelectedProductDetail(prodRes);
      if (prodRes) {
        setAddSelectedUomId(prodRes.baseUomId || prodRes.baseUom?.id || '');
      }
      const balances = Array.isArray(balRes) ? balRes : (balRes?.data || balRes?.items || []);
      const map: Record<string, number> = {};
      if (Array.isArray(balances)) {
        balances.forEach((b: any) => {
          if (b.productId === productId) {
            const key = b.variantId || '__PARENT__';
            map[key] = (map[key] || 0) + Number(b.qtyOnHand ?? b.qtyAvailable ?? 0);
          }
        });
      }
      setSelectedVariantStockMap(map);

      if (prodRes) {
        if (prodRes.hasVariants && Array.isArray(prodRes.variants) && prodRes.variants.length > 0) {
          setSelectedProductVariants(
            prodRes.variants.filter((v: any) => v.isActive !== false || Number(map[v.id] || 0) > 0)
          );
        }

        if (prodRes.isLotTracked || prodRes.isExpiryTracked) {
          const whRes = await api.get<any>(`/inventory/products/${productId}/warehouses-stock`).catch(() => []);
          const whArr: any[] = Array.isArray(whRes) ? whRes : (whRes?.warehouses || []);
          const currentWh = whArr.find((w: any) => (w.warehouseId || w.id) === targetWarehouseId) || whArr[0];
          if (currentWh && Array.isArray(currentWh.lots) && currentWh.lots.length > 0) {
            setSelectedProductLots(currentWh.lots);
            setAddLotMode('EXISTING');
            setAddSelectedLotId(currentWh.lots[0].lotId || '');
            if (currentWh.lots[0].expiryDate) {
              setAddNewExpiryDate(currentWh.lots[0].expiryDate.slice(0, 10));
            }
          } else {
            setSelectedProductLots([]);
            setAddSelectedLotId('');
            setAddLotMode('NEW');
            const nextYear = new Date();
            nextYear.setFullYear(nextYear.getFullYear() + 1);
            const defExp = nextYear.toISOString().slice(0, 10);
            setAddNewExpiryDate(defExp);
            const activeSku = prodRes.sku || 'LOT';
            setAddNewLotNumber(generateLotNumber(activeSku, defExp, 1));
          }
        }
      }
    } catch (err) {
      console.warn('Gagal memuat metadata produk untuk baris opname:', err);
    } finally {
      setLoadingProductMeta(false);
    }
  };

  const handleConfirmAddLine = () => {
    if (!addSelectedProductId) {
      showToast('error', (locale === 'id' ? 'Silakan pilih produk terlebih dahulu.' : "Please select a product first."));
      return;
    }

    const prod = catalogProducts.find((p) => p.id === addSelectedProductId);
    if (!prod) {
      showToast('error', (locale === 'id' ? 'Produk tidak valid.' : "Invalid product."));
      return;
    }

    const isParent = addSelectedVariantId === '__PARENT__';
    if (prod.hasVariants && selectedProductVariants.length > 0 && !addSelectedVariantId) {
      showToast('error', (locale === 'id' ? 'Produk ini memiliki varian. Silakan pilih varian produk atau saldo induk.' : "This product has variants. Please select a product variant or parent balance."));
      return;
    }

    const selectedVariant = isParent ? undefined : selectedProductVariants.find((v) => v.id === addSelectedVariantId);

    let resolvedLotId: string | undefined = undefined;
    let resolvedLotNumber: string | undefined = undefined;
    let resolvedNewLotNumber: string | undefined = undefined;
    let resolvedExpiryDate: string | undefined = undefined;
    let resolvedNewExpiryDate: string | undefined = undefined;

    const isTracked = Boolean(prod.isLotTracked || prod.isExpiryTracked);
    if (isTracked) {
      if (addLotMode === 'NEW') {
        if (!addNewExpiryDate) {
          showToast('error', (locale === 'id' ? 'Tanggal Kedaluwarsa Baru wajib dipilih untuk men-generate lot baru.' : "A new Expiry Date is required to generate a new lot."));
          return;
        }
        if (!addNewLotNumber.trim()) {
          showToast('error', (locale === 'id' ? 'Nomor Lot Baru wajib diisi untuk produk dengan pelacakan batch/lot.' : "New Lot Number is required for products with batch/lot tracking."));
          return;
        }
        resolvedNewLotNumber = addNewLotNumber.trim();
        resolvedNewExpiryDate = addNewExpiryDate;
        resolvedLotNumber = addNewLotNumber.trim();
        resolvedExpiryDate = addNewExpiryDate;
      } else if (addLotMode === 'EXISTING') {
        if (!addSelectedLotId) {
          showToast('error', (locale === 'id' ? 'Silakan pilih nomor lot terdaftar untuk produk ini.' : "Please select a registered lot number for this product."));
          return;
        }
        const lot = selectedProductLots.find((l) => l.lotId === addSelectedLotId);
        if (!lot) {
          showToast('error', (locale === 'id' ? 'Nomor lot yang dipilih tidak valid.' : "The selected lot number is invalid."));
          return;
        }
        resolvedLotId = lot.lotId;
        resolvedLotNumber = lot.lotNumber;
        resolvedExpiryDate = lot.expiryDate;
      } else {
        showToast('error', (locale === 'id' ? 'Produk ini memiliki pelacakan lot. Silakan pilih lot terdaftar atau buat lot baru.' : "This product has lot tracking. Please select a registered lot or create a new lot."));
        return;
      }

      if (!resolvedLotId && !resolvedNewLotNumber) {
        showToast('error', (locale === 'id' ? 'Nomor lot wajib diisi untuk produk dengan pelacakan batch/lot.' : "Lot number is required for products with batch/lot tracking."));
        return;
      }
    }

    const targetVariantId = isParent ? '' : (addSelectedVariantId || '');
    const activeUom = availableUomsForAdd.find((u) => u.id === addSelectedUomId) || availableUomsForAdd[0];
    const ratio = activeUom?.ratio || 1;
    const countedInBase = Math.round(Number(addCountQty || 0) * ratio * 10000) / 10000;
    const lineNote = ratio !== 1
      ? (addNotes ? `${addNotes} (Hitung: ${addCountQty} ${activeUom?.code || ''})` : `Hitung: ${addCountQty} ${activeUom?.code || ''}`)
      : addNotes;

    const existingIndex = opnameLines.findIndex(
      (l) =>
        l.productId === addSelectedProductId &&
        (l.variantId || '') === targetVariantId &&
        (l.lotId || '') === (resolvedLotId || '') &&
        (!resolvedNewLotNumber || l.newLotNumber === resolvedNewLotNumber),
    );

    if (existingIndex >= 0) {
      setOpnameLines((prev) =>
        prev.map((l, idx) =>
          idx === existingIndex
            ? {
                ...l,
                actualQty: countedInBase,
                notes: lineNote || l.notes,
              }
            : l,
        ),
      );
      showToast('success', `Kuantitas fisik untuk ${prod.name} diperbarui.`);
    } else {
      const existingLot = selectedProductLots.find((l) => l.lotId === resolvedLotId);
      const expectedQty = isParent
        ? (selectedVariantStockMap['__PARENT__'] ?? 0)
        : (selectedVariantStockMap[selectedVariant?.id || ''] ?? (existingLot ? Number(existingLot.qtyOnHand || 0) : 0));
      const unitCost = Number(selectedVariant?.costPrice || existingLot?.avgCost || prod.basePurchasePrice || 0);

      const newLine: OpnameLine = {
        id: `line-manual-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        productId: prod.id,
        variantId: isParent ? undefined : selectedVariant?.id,
        variantName: isParent ? (locale === 'id' ? 'Saldo Induk (Non-Varian)' : 'Parent Balance (Non-Variant)') : selectedVariant?.variantName,
        sku: isParent ? `${prod.sku} (Induk)` : (selectedVariant?.sku || prod.sku),
        productName: isParent ? `${prod.name} [Saldo Induk Non-Varian]` : (selectedVariant?.variantName ? `${prod.name} - ${selectedVariant.variantName}` : prod.name),
        lotId: resolvedLotId,
        lotNumber: resolvedLotNumber,
        newLotNumber: resolvedNewLotNumber,
        expiryDate: resolvedExpiryDate,
        newExpiryDate: resolvedNewExpiryDate,
        expectedQty,
        actualQty: countedInBase,
        unitCost,
        notes: isParent ? (lineNote || 'Saldo induk non-varian sebelum dipecah varian') : (lineNote || undefined),
        isManualAdded: true,
      };

      setOpnameLines((prev) => [newLine, ...prev]);
      showToast('success', (locale === 'id' ? `Baris fisik ${newLine.productName} berhasil ditambahkan ke lembar hitung.` : `Physical row ${newLine.productName} added to the count sheet.`));
    }

    setIsAddLineModalOpen(false);
    setAddSelectedProductId('');
    setAddSelectedVariantId('');
    setAddSelectedUomId('');
    setSelectedProductDetail(null);
    setAddSelectedLotId('');
    setAddNewLotNumber('');
    setAddNewExpiryDate('');
    setAddCountQty(1);
    setAddNotes('');
    setSelectedProductVariants([]);
    setSelectedProductLots([]);
    setAddLotMode('NONE');
  };

  const handlePostReconciliation = async (asReconciled: boolean) => {
    if (asReconciled) {
      const hasDiscrepancy = opnameLines.some((l) => l.actualQty !== l.expectedQty);
      if (hasDiscrepancy) {
        if (!supervisorUserId) {
          showToast('error', (locale === 'id' ? 'Pilih Supervisor / Manager yang memberikan otorisasi rekonsiliasi.' : "Select the Supervisor / Manager authorizing the reconciliation."));
          return;
        }
        if (!supervisorPin.trim()) {
          showToast('error', (locale === 'id' ? 'PIN Supervisor wajib diisi untuk otorisasi rekonsiliasi opname (BR-009).' : "Supervisor PIN is required to authorize opname reconciliation (BR-009)."));
          return;
        }
      }
    }

    if (!targetWarehouseId) {
      showToast('error', (locale === 'id' ? 'Gudang target belum dipilih.' : "Target warehouse not selected."));
      return;
    }

    if (opnameLines.length === 0) {
      showToast('error', (locale === 'id' ? 'Tidak ada item produk untuk dihitung pada gudang ini.' : "No product items to count in this warehouse."));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        warehouseId: targetWarehouseId,
        notes: opnameNotes || undefined,
        status: asReconciled ? 'COMPLETED' : 'IN_PROGRESS',
        asReconciled,
        supervisorUserId: asReconciled ? (supervisorUserId || undefined) : undefined,
        supervisorPin: asReconciled ? supervisorPin : undefined,
        lines: opnameLines.map((line) => ({
          id: line.id && !line.id.startsWith('line-') ? line.id : undefined,
          productId: line.productId,
          variantId: line.variantId || undefined,
          lotId: line.lotId || undefined,
          lotNumber: line.lotNumber || undefined,
          newLotNumber: line.newLotNumber || undefined,
          expiryDate: line.expiryDate || undefined,
          newExpiryDate: line.newExpiryDate || undefined,
          expectedQty: Number(line.expectedQty) || 0,
          actualQty: Number(line.actualQty) || 0,
          unitCost: Number(line.unitCost) || 0,
          notes: line.notes || undefined,
        })),
      };

      if (editingOpnameId) {
        await api.put(`/inventory/opnames/${editingOpnameId}`, payload);
      } else {
        await api.post('/inventory/opnames', payload);
      }

      setIsModalOpen(false);
      setEditingOpnameId(null);
      setEditingOpnameNumber('');
      showToast(
        'success',
        asReconciled
          ? (locale === 'id' ? 'Stock Opname berhasil dibukukan dan mutasi penyesuaian stok dicatat!' : 'Stock Opname posted and ledger balances reconciled successfully!')
          : (locale === 'id' ? 'Draft Stock Opname berhasil disimpan (In-Progress).' : 'Stock Opname draft saved in progress.'),
      );
      await fetchOpnameData();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to save stock opname');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Export Opnames to Excel / CSV
  const handleExportOpnames = (format: 'xlsx' | 'csv') => {
    try {
      if (sessions.length === 0) {
        showToast('error', (locale === 'id' ? 'Tidak ada data sesi opname untuk diekspor.' : "No opname session data to export."));
        return;
      }
      const rows = sessions.map((s, idx) => ({
        'No': idx + 1,
        'Nomor Opname': s.opnameNumber,
        'Gudang': s.warehouseName,
        'Status': s.status,
        'Tanggal Sesi': new Date(s.createdAt).toLocaleDateString('id-ID'),
        'Tanggal Rekonsiliasi': s.reconciledAt ? new Date(s.reconciledAt).toLocaleDateString('id-ID') : '-',
        'Diotorisasi Oleh': s.reconciledBy || '-',
        'Total Produk': s.totalItems,
        'Selisih Unit (Qty)': s.totalVarianceQty > 0 ? `+${s.totalVarianceQty}` : s.totalVarianceQty,
        'Nilai Selisih (Rp)': s.totalVarianceValue,
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 22 },
        { wch: 20 },
        { wch: 14 },
        { wch: 14 },
        { wch: 18 },
        { wch: 24 },
        { wch: 14 },
        { wch: 18 },
        { wch: 20 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Stock Opname');

      const dateStr = new Date().toISOString().slice(0, 10);
      if (format === 'xlsx') {
        XLSX.writeFile(wb, `Laporan_Stock_Opname_${dateStr}.xlsx`);
      } else {
        XLSX.writeFile(wb, `Laporan_Stock_Opname_${dateStr}.csv`, { bookType: 'csv' });
      }
      setIsExportDropdownOpen(false);
      showToast('success', (locale === 'id' ? `Laporan Stock Opname berhasil diekspor (${format.toUpperCase()})` : `Stock Opname report exported (${format.toUpperCase()})`));
    } catch (err: any) {
      showToast('error', (locale === 'id' ? `Gagal mengekspor data: ${err.message}` : `Failed to export data: ${err.message}`));
    }
  };

  // Download official Template for Opname / Stock Adjustment Import
  const downloadOpnameTemplate = (format: 'xlsx' | 'csv') => {
    try {
      const targetWh = warehouses.find((w) => w.id === importWarehouseId) || warehouses[0];
      const sampleProd1 = catalogProducts[0] || { sku: 'SKU-SAMPLE-01', name: 'Contoh Produk A' };
      const sampleProd2 = catalogProducts[1] || { sku: 'SKU-SAMPLE-02', name: 'Contoh Produk B' };

      const templateData = [
        {
          'Gudang': targetWh?.code || 'GUDANG-PUSAT',
          'SKU Produk': sampleProd1.sku,
          'Nama Produk': sampleProd1.name,
          'Jumlah Fisik': 50,
          'Tipe Mode': 'FISIK',
          'Nomor Lot': 'LOT-2026-X1',
          'Expired Date': '2028-12-31',
          'Catatan': 'Hasil hitung fisik rak utama',
        },
        {
          'Gudang': targetWh?.code || 'GUDANG-PUSAT',
          'SKU Produk': sampleProd2.sku,
          'Nama Produk': sampleProd2.name,
          'Jumlah Fisik': 25,
          'Tipe Mode': 'FISIK',
          'Nomor Lot': '',
          'Expired Date': '',
          'Catatan': 'Hasil hitung fisik rak display',
        },
      ];

      const ws = XLSX.utils.json_to_sheet(templateData);
      ws['!cols'] = [
        { wch: 16 },
        { wch: 18 },
        { wch: 28 },
        { wch: 14 },
        { wch: 12 },
        { wch: 16 },
        { wch: 14 },
        { wch: 24 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template Opname');

      if (format === 'xlsx') {
        XLSX.writeFile(wb, 'Template_Import_Stock_Opname.xlsx');
      } else {
        XLSX.writeFile(wb, 'Template_Import_Stock_Opname.csv', { bookType: 'csv' });
      }
      showToast('success', (locale === 'id' ? `Template Stock Opname (${format.toUpperCase()}) berhasil diunduh.` : `Stock Opname template (${format.toUpperCase()}) downloaded.`));
    } catch (err: any) {
      showToast('error', (locale === 'id' ? `Gagal mengunduh template: ${err.message}` : `Failed to download template: ${err.message}`));
    }
  };

  // Parse uploaded Excel / CSV file
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFile(file);
    setImportErrors([]);
    setImportParsedLines([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          setImportErrors([(locale === 'id' ? 'Sheet dalam file Excel tidak ditemukan.' : 'Sheet not found in the Excel file.')]);
          return;
        }

        const sheet = workbook.Sheets[sheetName];
        if (!sheet) {
          setImportErrors(['Sheet dalam file Excel kosong.']);
          return;
        }
        const rawJson: any[] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, dateNF: 'YYYY-MM-DD' });

        if (rawJson.length < 2) {
          setImportErrors([(locale === 'id' ? 'File kosong atau tidak memiliki baris data.' : 'File is empty or has no data rows.')]);
          return;
        }

        let headerRowIndex = -1;
        const colIndices: Record<string, number> = {};

        for (let r = 0; r < Math.min(rawJson.length, 5); r++) {
          const row = (rawJson[r] || []).map((c: any) => String(c || '').toLowerCase().trim());
          if (row.some((cell: string) => cell.includes('sku') || cell.includes('produk') || cell.includes('fisik') || cell.includes('qty'))) {
            headerRowIndex = r;
            row.forEach((cell: string, idx: number) => {
              if (cell.includes('gudang')) colIndices.warehouse = idx;
              else if (cell.includes('sku')) colIndices.sku = idx;
              else if (cell.includes('barcode')) colIndices.barcode = idx;
              else if (cell.includes('nama')) colIndices.name = idx;
              else if (cell.includes('fisik') || cell.includes('jumlah') || cell.includes('qty') || cell.includes('aktual') || cell.includes('count')) colIndices.qty = idx;
              else if (cell.includes('tipe') || cell.includes('mode') || cell.includes('jenis')) colIndices.type = idx;
              else if (cell.includes('lot') || cell.includes('batch')) colIndices.lot = idx;
              else if (cell.includes('exp') || cell.includes('kedaluwarsa') || cell.includes('kadaluarsa')) colIndices.expiry = idx;
              else if (cell.includes('catatan') || cell.includes('note') || cell.includes('alasan') || cell.includes('keterangan')) colIndices.notes = idx;
            });
            break;
          }
        }

        if (headerRowIndex === -1 || (colIndices.sku === undefined && colIndices.barcode === undefined)) {
          setImportErrors([(locale === 'id' ? 'Format header file tidak dikenali. Pastikan terdapat kolom SKU Produk dan Jumlah / Qty Fisik. Silakan gunakan template resmi.' : 'Unrecognized file header format. Make sure the Product SKU and Physical Qty columns exist. Please use the official template.')]);
          return;
        }

        const parsed: any[] = [];
        const errList: string[] = [];

        for (let r = headerRowIndex + 1; r < rawJson.length; r++) {
          const row = rawJson[r] || [];
          if (!row || row.every((val: any) => val === null || val === undefined || String(val).trim() === '')) {
            continue;
          }

          const rowNum = r + 1;
          const sku = colIndices.sku !== undefined ? String(row[colIndices.sku] || '').trim() : '';
          const barcode = colIndices.barcode !== undefined ? String(row[colIndices.barcode] || '').trim() : '';
          const name = colIndices.name !== undefined ? String(row[colIndices.name] || '').trim() : '';
          const qtyRaw = colIndices.qty !== undefined ? String(row[colIndices.qty] || '0').replace(/[^0-9.-]/g, '') : '0';
          const typeRaw = colIndices.type !== undefined ? String(row[colIndices.type] || '').trim().toUpperCase() : 'FISIK';
          const lotNum = colIndices.lot !== undefined ? String(row[colIndices.lot] || '').trim() : '';
          let expDate = colIndices.expiry !== undefined ? String(row[colIndices.expiry] || '').trim() : '';
          const notes = colIndices.notes !== undefined ? String(row[colIndices.notes] || '').trim() : '';

          const qty = parseFloat(qtyRaw);

          if (expDate && expDate.includes('/')) {
            const parts = expDate.split('/');
            const p0 = parts[0];
            const p1 = parts[1];
            const p2 = parts[2];
            if (parts.length === 3 && p0 && p1 && p2 && p2.length === 4) {
              expDate = `${p2}-${p1.padStart(2, '0')}-${p0.padStart(2, '0')}`;
            }
          }

          const rowErrors: string[] = [];
          if (!sku && !barcode) rowErrors.push('SKU / Barcode kosong');

          const matchedProduct = catalogProducts.find((p) =>
            (sku && p.sku?.toLowerCase() === sku.toLowerCase()) ||
            (barcode && p.code?.toLowerCase() === barcode.toLowerCase()) ||
            (barcode && p.barcode?.toLowerCase() === barcode.toLowerCase())
          );

          if (!matchedProduct) {
            rowErrors.push(`Produk dengan SKU '${sku}' tidak ditemukan di katalog`);
          }

          if (isNaN(qty) || qty < 0) {
            rowErrors.push((locale === 'id' ? 'Jumlah fisik harus angka >= 0' : 'Physical quantity must be a number >= 0'));
          }

          if (matchedProduct?.isLotTracked && !lotNum) {
            rowErrors.push(`Produk '${matchedProduct.name}' wajib nomor Lot`);
          }

          if (matchedProduct?.isExpiryTracked && lotNum && !expDate) {
            rowErrors.push(`Produk '${matchedProduct.name}' wajib expired date`);
          }

          const isValid = rowErrors.length === 0;
          if (!isValid) errList.push(`Baris ${rowNum}: ${rowErrors.join(', ')}`);

          let countMode = 'ACTUAL_QTY';
          let adjustmentType: string | undefined = undefined;
          if (typeRaw.includes('OUT') || typeRaw.includes('KELUAR') || typeRaw.includes('KURANG') || '-' === typeRaw) {
            countMode = 'ADJUSTMENT_QTY';
            adjustmentType = 'ADJUSTMENT_OUT';
          } else if (typeRaw.includes('IN') || typeRaw.includes('MASUK') || typeRaw.includes('TAMBAH') || '+' === typeRaw) {
            countMode = 'ADJUSTMENT_QTY';
            adjustmentType = 'ADJUSTMENT_IN';
          }

          parsed.push({
            rowNum,
            isValid,
            errors: rowErrors,
            sku: matchedProduct?.sku || sku,
            barcode: matchedProduct?.barcode || barcode,
            productName: matchedProduct?.name || name || (locale === 'id' ? 'Produk Tidak Ditemukan' : 'Product Not Found'),
            productId: matchedProduct?.id || '',
            quantity: qty,
            countMode,
            adjustmentType,
            lotNumber: lotNum || undefined,
            expiryDate: expDate || undefined,
            notes: notes || (locale === 'id' ? 'Import Hasil Hitung Fisik Opname' : 'Import Opname Physical Count Results'),
          });
        }

        setImportParsedLines(parsed);
        setImportErrors(errList);
      } catch (err: any) {
        setImportErrors([`Gagal membaca file: ${err.message || (locale === 'id' ? 'Format tidak valid' : 'Invalid format')}`]);
        setImportParsedLines([]);
      }
    };
    reader.readAsBinaryString(file);
  };

  // Submit and create IN_PROGRESS Stock Opname session from import
  const handleExecuteImport = async () => {
    const validLines = importParsedLines.filter((l) => l.isValid);
    if (validLines.length === 0) {
      showToast('error', (locale === 'id' ? 'Tidak ada baris data valid untuk di-import.' : "No valid data rows to import."));
      return;
    }

    if (!importWarehouseId) {
      showToast('error', (locale === 'id' ? 'Silakan pilih gudang target.' : "Please select a target warehouse."));
      return;
    }

    setIsImporting(true);
    try {
      const payload = {
        warehouseId: importWarehouseId,
        notes: importNotes.trim() || (locale === 'id' ? 'Import Hasil Hitung Fisik / Penyesuaian Stok' : 'Import Physical Count / Stock Adjustment'),
        items: validLines.map((l) => ({
          sku: l.sku,
          barcode: l.barcode,
          productName: l.productName,
          quantity: l.quantity,
          countMode: l.countMode,
          adjustmentType: l.adjustmentType,
          lotNumber: l.lotNumber,
          expiryDate: l.expiryDate,
          notes: l.notes,
        })),
      };

      const res = await api.post<any>('/inventory/opnames/import', payload);
      showToast(
        'success',
        `✓ Berhasil import ${validLines.length} produk! Sesi Stock Opname #${res.opnameNumber} dibuat dengan status IN_PROGRESS.`,
      );

      setIsImportModalOpen(false);
      setImportFile(null);
      setImportParsedLines([]);
      setImportErrors([]);
      setImportNotes('');

      await fetchOpnameData();

      if (res && res.id) {
        setActiveSession({
          id: res.id,
          opnameNumber: res.opnameNumber,
          warehouseId: res.warehouseId,
          warehouseName: res.warehouseName,
          status: 'IN_PROGRESS',
          createdAt: res.createdAt,
          totalItems: res.totalItems,
          totalVarianceQty: res.totalVarianceQty,
          totalVarianceValue: res.totalVarianceValue,
          lines: res.lines,
        });
        setIsDetailModalOpen(true);
      }
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal mengimpor data ke sesi stock opname.' : 'Failed to import data into the stock opname session.'));
    } finally {
      setIsImporting(false);
    }
  };

  const filteredSessions = sessions.filter((s) => {
    if (selectedWarehouseId && s.warehouseId !== selectedWarehouseId) return false;
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        s.opnameNumber.toLowerCase().includes(q) ||
        s.warehouseName.toLowerCase().includes(q) ||
        (s.reconciledBy && s.reconciledBy.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const paginatedSessions = filteredSessions.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Filtered opname lines for modal search & discrepancy filter
  const visibleOpnameLines = opnameLines.filter((line) => {
    if (opnameProductSearch.trim()) {
      const q = opnameProductSearch.toLowerCase();
      const match =
        line.productName.toLowerCase().includes(q) ||
        line.sku.toLowerCase().includes(q) ||
        (line.lotNumber && line.lotNumber.toLowerCase().includes(q)) ||
        (line.newLotNumber && line.newLotNumber.toLowerCase().includes(q));
      if (!match) return false;
    }
    if (discrepancyFilter === 'DIFF') {
      return line.actualQty !== line.expectedQty;
    }
    if (discrepancyFilter === 'SAME') {
      return line.actualQty === line.expectedQty;
    }
    return true;
  });

  const diffCount = opnameLines.filter((l) => l.actualQty !== l.expectedQty).length;
  const sameCount = opnameLines.filter((l) => l.actualQty === l.expectedQty).length;
  const totalModalVarianceVal = opnameLines.reduce((acc, l) => acc + (l.actualQty - l.expectedQty) * l.unitCost, 0);
  const totalModalVarianceQty = opnameLines.reduce((acc, l) => acc + (l.actualQty - l.expectedQty), 0);

  // Calculate Summary KPI metrics
  const totalOpnames = sessions.length;
  const reconciledOpnames = sessions.filter((s) => s.status === 'RECONCILED').length;
  const totalNetVarianceValue = sessions.reduce((acc, s) => acc + s.totalVarianceValue, 0);

  return (
    <div>
      {/* Page Header */}
      <div className="page-header-container" style={{ marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
            {t('inventory.opnameTitle')}
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
            {t('inventory.opnameSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* Export Dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <span>{locale === 'id' ? "Export Opname ▾" : "Export Opname ▾"}</span>
            </button>
            {isExportDropdownOpen && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '100%',
                  marginTop: '4px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  boxShadow: 'var(--shadow-lg)',
                  zIndex: 20,
                  minWidth: '180px',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  onClick={() => handleExportOpnames('xlsx')}
                >
                  Export Excel (.xlsx)
                </button>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    background: 'transparent',
                    border: 'none',
                    borderTop: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  onClick={() => handleExportOpnames('csv')}
                >
                  Export CSV (.csv)
                </button>
              </div>
            )}
          </div>

          {/* Import Penyesuaian (Stock Opname) */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const defWh = selectedWarehouseId || targetWarehouseId || (warehouses[0]?.id || '');
              setImportWarehouseId(defWh);
              setIsImportModalOpen(true);
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <span>{locale === 'id' ? "Import Penyesuaian (Opname)" : "Import Adjustment (Opname)"}</span>
          </button>

          {/* Mulai Stock Opname */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleStartNewOpname}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t('inventory.startOpname')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <StatGrid>
        <StatCard
          label={locale === 'id' ? 'Total Sesi Opname' : 'Total Opname Sessions'}
          value={totalOpnames}
          hint={locale === 'id' ? 'Sesi hitung tercatat' : 'Recorded count sessions'}
        />
        <StatCard
          label={locale === 'id' ? 'Direkonsiliasi & Diposting' : 'Reconciled & Posted'}
          value={reconciledOpnames}
          hint={locale === 'id' ? 'Penyesuaian ledger tersinkron' : 'Ledger adjustments synchronized'}
          tone="success"
        />
        <StatCard
          label={locale === 'id' ? 'Nilai Selisih Bersih' : 'Net Variance Value'}
          value={<>Rp {Math.abs(totalNetVarianceValue).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 500 }}>{totalNetVarianceValue < 0 ? (locale === 'id' ? '(Rugi)' : '(Loss)') : (locale === 'id' ? '(Lebih)' : '(Gain)')}</span></>}
          hint={locale === 'id' ? 'Total dampak selisih finansial' : 'Total financial discrepancy impact'}
          tone={totalNetVarianceValue < 0 ? 'danger' : 'neutral'}
        />
      </StatGrid>

      {/* Filter Bar with Outlet -> Warehouse Hierarchy */}
      <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Search */}
          <div style={{ flex: '1 1 200px' }}>
            <input
              type="text"
              className="form-input"
              placeholder={`${t('common.search')} ${locale === 'id' ? 'nomor opname, nama gudang' : 'opname number, warehouse name'}...`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Warehouse Filter Hierarchy */}
          <div style={{ minWidth: '180px' }}>
            <select
              className="form-select"
              value={selectedWarehouseId}
              onChange={(e) => {
                setSelectedWarehouseId(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="">{locale === 'id' ? 'Semua Gudang' : 'All Warehouses'}</option>
              {currentFilteredWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div style={{ minWidth: '150px' }}>
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">{locale === 'id' ? 'Semua Status' : 'All Status'}</option>
              <option value="RECONCILED">Reconciled (Posted)</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sessions Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'No. Opname' : 'Opname #'}</th>
              <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
              <th>{locale === 'id' ? 'Status' : 'Status'}</th>
              <th>{locale === 'id' ? 'Tanggal Dibuat' : 'Created At'}</th>
              <th>{locale === 'id' ? 'Item Dihitung' : 'Items Counted'}</th>
              <th>{locale === 'id' ? 'Selisih Qty' : 'Qty Discrepancy'}</th>
              <th>{locale === 'id' ? 'Dampak Valuasi' : 'Valuation Impact'}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '32px' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredSessions.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  No stock opname sessions found. Click &quot;New Stock Opname&quot; to begin physical counting.
                </td>
              </tr>
            ) : (
              paginatedSessions.map((session) => (
                <tr key={session.id}>
                  <td style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {session.opnameNumber}
                  </td>
                  <td>{session.warehouseName}</td>
                  <td>
                    <span
                      className={`badge ${
                        session.status === 'RECONCILED'
                          ? 'badge-success'
                          : session.status === 'IN_PROGRESS'
                          ? 'badge-warning'
                          : 'badge-neutral'
                      }`}
                    >
                      {session.status}
                    </span>
                  </td>
                  <td>{new Date(session.createdAt).toLocaleDateString()}</td>
                  <td>{session.totalItems} products</td>
                  <td
                    style={{
                      fontWeight: 700,
                      color:
                        session.totalVarianceQty < 0
                          ? 'var(--color-danger)'
                          : session.totalVarianceQty > 0
                          ? 'var(--color-success)'
                          : 'var(--text-main)',
                    }}
                  >
                    {session.totalVarianceQty > 0 ? `+${session.totalVarianceQty}` : session.totalVarianceQty}
                  </td>
                  <td
                    style={{
                      fontWeight: 600,
                      color:
                        session.totalVarianceValue < 0
                          ? 'var(--color-danger)'
                          : session.totalVarianceValue > 0
                          ? 'var(--color-success)'
                          : 'var(--text-main)',
                    }}
                  >
                    Rp {Math.abs(session.totalVarianceValue).toLocaleString('id-ID')}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <ActionMenu
                      items={[
                        ...(session.status === 'IN_PROGRESS' || session.status === 'DRAFT'
                          ? [
                              {
                                label: locale === 'id' ? 'Proses / Lanjutkan Opname' : 'Resume / Process Opname',
                                icon: '⚡',
                                onClick: () => handleResumeOpname(session),
                              },
                            ]
                          : []),
                        {
                          label: locale === 'id' ? 'Lihat Detail Opname' : 'View Opname Details',
                          icon: '🔍',
                          onClick: () => {
                            setActiveSession(session);
                            setIsDetailModalOpen(true);
                          },
                        },
                        ...(session.status !== 'RECONCILED' && session.status !== 'COMPLETED'
                          ? [
                              {
                                label: locale === 'id' ? 'Batalkan Sesi Opname' : 'Cancel Opname Session',
                                icon: '🗑️',
                                onClick: () => {
                                  setCancelSessionTarget(session);
                                },
                              },
                            ]
                          : []),
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredSessions.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'sesi opname' : 'opname sessions'}
        />
      </div>

      {/* NEW / EDIT STOCK OPNAME MODAL */}
      <ModalPortal isOpen={isModalOpen} onClose={() => {
        if (!isSubmitting) {
          setIsModalOpen(false);
          setEditingOpnameId(null);
          setEditingOpnameNumber('');
        }
      }}>
        <div
          className="modal-card"
          style={{ maxWidth: '1100px', width: '100%' }}
        >
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 700 }}>
                {editingOpnameId
                  ? `Lanjutkan Stock Opname #${editingOpnameNumber}`
                  : (locale === 'id' ? 'Pelaksanaan Stock Opname Fisik' : 'Physical Stock Opname')}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {editingOpnameId
                  ? (locale === 'id'
                      ? 'Perbarui hasil hitung fisik (Physical Count). Anda dapat menyimpan progres kembali atau langsung membukukan rekonsiliasi.'
                      : 'Update physical counts. You can save progress again or post reconciliation.')
                  : (locale === 'id'
                      ? 'Pilih outlet & gudang, lalu isi hasil hitung fisik (Physical Count default = System Qty).'
                      : 'Select outlet & warehouse, then enter physical counts.')}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setIsModalOpen(false);
                setEditingOpnameId(null);
                setEditingOpnameNumber('');
              }}
              disabled={isSubmitting}
            >
              ✕
            </button>
          </div>

          {/* Hirarki Pemilihan Outlet -> Gudang */}
          <div className="grid-3" style={{ marginBottom: '16px', alignItems: 'center' }}>
            <div>
              <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                {locale === 'id' ? "1. Outlet Opname (Mengikuti Header)" : "1. Opname Outlet (Follows Header)"}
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
                  {outlets.find((o) => o.id === targetOutletId)?.name || activeOutlet?.name || 'Outlet'}
                </span>
                <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{locale === 'id' ? "2. Gudang Opname *" : "2. Opname Warehouse *"}</label>
              {editingOpnameId ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    minHeight: '38px',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '13px' }}>
                    {warehouses.find((w) => w.id === targetWarehouseId)?.name || targetWarehouseId}
                  </span>
                  <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '2px 6px' }}>Terkunci</span>
                </div>
              ) : (
                <SearchableSelect
                  options={modalTargetWarehouses.map((w) => ({
                    value: w.id,
                    label: `${w.name}`,
                    subLabel: w.code,
                  }))}
                  value={targetWarehouseId}
                  onChange={(val) => handleTargetWarehouseChange(val)}
                  disabled={isSubmitting}
                  placeholder={locale === 'id' ? "-- Pilih Gudang --" : "-- Select Warehouse --"}
                  searchPlaceholder="Cari gudang..."
                  required
                />
              )}
            </div>

            <div className="form-group">
              <label className="form-label">{locale === 'id' ? "Catatan / Tujuan Audit" : "Notes / Audit Purpose"}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? "cth: Audit Rutin Akhir Bulan Kosmetik" : "e.g. Monthly Cosmetics Routine Audit"}
                value={opnameNotes}
                onChange={(e) => setOpnameNotes(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
          </div>

          {/* Discrepancy & Valuation Summary Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <div
              style={{
                padding: '10px 14px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                {locale === 'id' ? "Total Item Lembar Hitung" : "Total Count Sheet Items"}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '2px' }}>
                {opnameLines.length} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>{locale === 'id' ? "baris" : "rows"}</span>
              </div>
            </div>

            <div
              style={{
                padding: '10px 14px',
                background: diffCount > 0 ? 'var(--color-danger-bg)' : 'var(--bg-canvas)',
                border: diffCount > 0 ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <div style={{ fontSize: '11px', color: diffCount > 0 ? 'var(--color-danger)' : 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                {locale === 'id' ? "Baris Ada Selisih" : "Rows with Variance"}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '2px', color: diffCount > 0 ? 'var(--color-danger)' : 'var(--text-main)' }}>
                {diffCount} <span style={{ fontSize: '12px', fontWeight: 500 }}>item</span>
              </div>
            </div>

            <div
              style={{
                padding: '10px 14px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                {locale === 'id' ? "Net Selisih Qty Fisik" : "Net Physical Qty Variance"}
              </div>
              <div
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  marginTop: '2px',
                  color: totalModalVarianceQty > 0 ? 'var(--color-success)' : totalModalVarianceQty < 0 ? 'var(--color-danger)' : 'var(--text-main)',
                }}
              >
                {totalModalVarianceQty > 0 ? `+${totalModalVarianceQty}` : totalModalVarianceQty}{' '}
                <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>unit</span>
              </div>
            </div>

            <div
              style={{
                padding: '10px 14px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                Net Dampak Valuasi
              </div>
              <div
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  marginTop: '2px',
                  color: totalModalVarianceVal > 0 ? 'var(--color-success)' : totalModalVarianceVal < 0 ? 'var(--color-danger)' : 'var(--text-main)',
                }}
              >
                Rp {Math.abs(totalModalVarianceVal).toLocaleString('id-ID')}
                <span style={{ fontSize: '11px', marginLeft: '4px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {totalModalVarianceVal < 0 ? (locale === 'id' ? '(Kurang)' : '(Short)') : totalModalVarianceVal > 0 ? (locale === 'id' ? '(Lebih)' : '(Over)') : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Actions & Discrepancy Filter Tabs Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              marginBottom: '12px',
              padding: '10px 12px',
              background: 'var(--bg-canvas)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {/* Filter Tabs */}
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button
                type="button"
                className={`btn btn-sm ${discrepancyFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setDiscrepancyFilter('ALL')}
                style={{ padding: '5px 12px', fontSize: '12px' }}
              >
                {locale === 'id' ? 'Semua' : 'All'} ({opnameLines.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${discrepancyFilter === 'DIFF' ? 'btn-danger' : 'btn-secondary'}`}
                onClick={() => setDiscrepancyFilter('DIFF')}
                style={{ padding: '5px 12px', fontSize: '12px' }}
              >
                Ada Selisih ({diffCount})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${discrepancyFilter === 'SAME' ? 'btn-success' : 'btn-secondary'}`}
                onClick={() => setDiscrepancyFilter('SAME')}
                style={{ padding: '5px 12px', fontSize: '12px' }}
              >
                Sesuai ({sameCount})
              </button>
            </div>

            {/* Quick Action Buttons */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSetAllToSystem}
                title={locale === 'id' ? "Salin semua kuantitas sistem ke hitung fisik" : "Copy all system quantities to physical count"}
                style={{ fontSize: '12px' }}
              >
                {(locale === 'id' ? "Set Semua = Sistem" : "Set All = System")}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleClearAllCounts}
                title={locale === 'id' ? "Kosongkan hitung fisik ke 0 untuk mode hitung buta" : "Reset physical count to 0 for blind count mode"}
                style={{ fontSize: '12px' }}
              >
                Kosongkan
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setIsAddLineModalOpen(true)}
                style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}
              >
                <span>{locale === 'id' ? "Tambah Baris Hitung Fisik" : "Add Physical Count Row"}</span>
              </button>
            </div>
          </div>

          {/* Live Search & Summary Header */}
          <div style={{ marginBottom: '12px', display: 'flex', gap: '10px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? "Cari baris produk, varian, SKU, atau nomor lot..." : "Search product row, variant, SKU, or lot number..."}
                value={opnameProductSearch}
                onChange={(e) => setOpnameProductSearch(e.target.value)}
              />
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? `Menampilkan ${visibleOpnameLines.length} dari ${opnameLines.length} baris lembar hitung` : `Showing ${visibleOpnameLines.length} of ${opnameLines.length} count sheet rows`}
            </div>
          </div>

          {/* Opname Line Items Table */}
          <div style={{ marginBottom: '20px' }}>
            <div className="table-container" style={{ maxHeight: '340px', overflowY: 'auto' }}>
              <table className="data-table" style={{ fontSize: '12.5px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk & Varian' : 'Product & Variant'}</th>
                    <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                    <th style={{ minWidth: '150px' }}>{locale === 'id' ? 'Lot & Kedaluwarsa' : 'Lot & Expiry'}</th>
                    <th>{t('inventory.expectedQty')} (Sistem)</th>
                    <th style={{ width: '120px' }}>{t('inventory.actualQty')} (Fisik)</th>
                    <th>{t('inventory.variance')}</th>
                    <th>{locale === 'id' ? 'Selisih Nilai (Rp)' : 'Valuation Diff (Rp)'}</th>
                    <th style={{ width: '50px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleOpnameLines.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                        {opnameLines.length === 0
                          ? (locale === 'id' ? 'Belum ada data stok di gudang yang dipilih. Gunakan tombol "+ Tambah Baris Hitung Fisik" untuk mulai memasukkan item.' : 'No stock data in the selected warehouse yet. Use the "+ Add Physical Count Row" button to start entering items.')
                          : (locale === 'id' ? 'Tidak ada baris produk yang cocok dengan pencarian atau filter selisih saat ini.' : 'No product rows match the current search or variance filter.')}
                      </td>
                    </tr>
                  ) : (
                    visibleOpnameLines.map((line, idx) => {
                      const variance = line.actualQty - line.expectedQty;
                      const valImpact = variance * line.unitCost;
                      const isLot = Boolean(line.lotNumber || line.newLotNumber || line.lotId);

                      return (
                        <tr key={line.id || `line-${line.productId}-${idx}`} style={{ background: line.isManualAdded ? 'var(--color-info-bg)' : undefined }}>
                          <td style={{ fontWeight: 600 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>{line.productName}</span>
                              {line.isManualAdded && (
                                <span className="badge badge-primary" style={{ fontSize: '9.5px', padding: '1px 5px' }}>
                                  + Manual
                                </span>
                              )}
                            </div>
                            {line.variantName && (
                              <div style={{ marginTop: '2px' }}>
                                {line.variantName.includes('Saldo Induk') ? (
                                  <span className="badge" style={{ fontSize: '10px', padding: '1px 6px', backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', border: '1px solid rgba(217, 119, 6, 0.3)', fontWeight: 600 }}>
                                    {line.variantName}
                                  </span>
                                ) : (
                                  <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '1px 6px' }}>
                                    Varian: {line.variantName}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td>
                            <code style={{ fontSize: '11.5px' }}>{line.sku}</code>
                          </td>

                          <td>
                            {isLot ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                <span className="badge badge-primary" style={{ fontSize: '10.5px', padding: '1px 6px', fontFamily: 'var(--font-mono)' }}>
                                  {line.newLotNumber ? `Lot Baru: ${line.newLotNumber}` : `Lot: ${line.lotNumber || '-'}`}
                                </span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  Exp: {formatDateDisplay(line.expiryDate || line.newExpiryDate)}
                                </span>
                              </div>
                            ) : (
                              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>- (Non-Lot)</span>
                            )}
                          </td>

                          <td style={{ fontWeight: 600, color: 'var(--text-muted)' }}>
                            {line.expectedQty}{' '}
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {catalogProducts.find((p) => p.id === line.productId)?.baseUom?.code || ''}
                            </span>
                          </td>

                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <input
                                type="number"
                                min="0"
                                className="form-input"
                                style={{
                                  padding: '4px 8px',
                                  height: '32px',
                                  fontWeight: 700,
                                  borderColor: variance !== 0 ? (variance < 0 ? 'var(--color-danger-text)' : 'var(--color-success-text)') : undefined,
                                }}
                                value={line.actualQty}
                                onChange={(e) => handleLineActualQtyChange(line.id, Number(e.target.value))}
                              />
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                                {catalogProducts.find((p) => p.id === line.productId)?.baseUom?.code || ''}
                              </span>
                            </div>
                          </td>

                          <td
                            style={{
                              fontWeight: 700,
                              color:
                                variance < 0
                                  ? 'var(--color-danger)'
                                  : variance > 0
                                  ? 'var(--color-success)'
                                  : 'var(--text-main)',
                            }}
                          >
                            {variance > 0 ? `+${variance}` : variance}
                          </td>

                          <td
                            style={{
                              fontWeight: 600,
                              color:
                                valImpact < 0
                                  ? 'var(--color-danger)'
                                  : valImpact > 0
                                  ? 'var(--color-success)'
                                  : 'var(--text-muted)',
                            }}
                          >
                            Rp {Math.abs(valImpact).toLocaleString('id-ID')}
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            {line.isManualAdded && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--color-danger)', padding: '2px 6px' }}
                                onClick={() => handleRemoveManualLine(line.id)}
                                title={locale === 'id' ? "Hapus baris hitung ini" : "Remove this count row"}
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Supervisor / Manager Authorization for Reconciliation */}
          <div
            style={{
              padding: '16px',
              background: 'var(--bg-canvas)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <label className="form-label" style={{ color: 'var(--color-warning)', fontWeight: 700, margin: 0 }}>
                {locale === 'id' ? "Otorisasi Supervisor / Manager (Wajib untuk Rekonsiliasi) *" : "Supervisor / Manager Authorization (Required for Reconciliation) *"}
              </label>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Audit Trail Discrepancy (BR-009)</span>
            </div>

            <div className="grid-2" style={{ gap: '14px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                  1. Supervisor / Manager Pengotorisasi *
                </label>
                <SearchableSelect
                  options={users.map((u) => ({
                    value: u.id,
                    label: u.displayName,
                    subLabel: (u.roles && u.roles.length > 0 ? (Array.isArray(u.roles) ? (typeof u.roles[0] === 'string' ? u.roles.join(', ') : u.roles.map((r: any) => r.name || r).join(', ')) : String(u.roles)) : u.email),
                  }))}
                  value={supervisorUserId}
                  onChange={(val) => setSupervisorUserId(val)}
                  placeholder={locale === 'id' ? "-- Pilih Supervisor / Manager --" : "-- Select Supervisor / Manager --"}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                  2. PIN Otorisasi *
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  className="form-input"
                  placeholder={locale === 'id' ? "Masukkan 4-6 digit PIN..." : 'Enter 4-6 digit PIN...'}
                  value={supervisorPin}
                  onChange={(e) => setSupervisorPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                />
              </div>
            </div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
              {locale === 'id' ? "Rekonsiliasi opname yang menghasilkan selisih akan membukukan mutasi penyesuaian inventori atas otorisasi manajer yang dipilih." : "Reconciling an opname with variances posts inventory adjustment movements under the selected manager's authorization."}
            </span>
          </div>

          {/* Modal Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setIsModalOpen(false);
                setEditingOpnameId(null);
                setEditingOpnameNumber('');
              }}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handlePostReconciliation(false)}
              disabled={isSubmitting}
            >
              {locale === 'id' ? 'Simpan sebagai In-Progress' : 'Save as In-Progress'}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handlePostReconciliation(true)}
              disabled={isSubmitting}
            >
              {isSubmitting ? t('common.loading') : locale === 'id' ? 'Bukukan Rekonsiliasi (Reconciled)' : 'Post Reconciliation (Reconciled)'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* MODAL TAMBAH BARIS HITUNG FISIK (PHYSICAL COUNT) */}
      <ModalPortal isOpen={isAddLineModalOpen} onClose={() => setIsAddLineModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '640px', width: '100%' }}>
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: '17px', fontWeight: 700 }}>
                {locale === 'id' ? "Tambah Baris Hitung Fisik (Physical Count)" : "Add Physical Count Row"}
              </h3>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Tambahkan produk atau varian yang ditemukan di rak fisik gudang ke dalam lembar opname." : "Add products or variants found on the warehouse shelves to the opname sheet."}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setIsAddLineModalOpen(false)}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* 1. Pilih Produk */}
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: '12px', fontWeight: 700 }}>
                {locale === 'id' ? "1. Pilih Produk *" : "1. Select Product *"}
              </label>
              <SearchableSelect
                options={catalogProducts.map((p) => ({
                  value: p.id,
                  label: p.name,
                  subLabel: `SKU: ${p.sku} | ${p.category?.name || 'Katalog'}${p.hasVariants ? (locale === 'id' ? ' (Memiliki Varian)' : ' (Has Variants)') : ''}${p.isLotTracked ? ' (Lot Tracked)' : ''}`,
                }))}
                value={addSelectedProductId}
                onChange={handleAddProductSelect}
                placeholder={locale === 'id' ? "-- Pilih Produk --" : "-- Select Product --"}
                searchPlaceholder={locale === 'id' ? "Ketik nama produk atau SKU..." : 'Type product name or SKU...'}
              />
            </div>

            {loadingProductMeta && (
              <div style={{ fontSize: '12px', color: 'var(--brand-ocean)', padding: '4px 0' }}>
                {locale === 'id' ? "Memuat varian & data lot gudang..." : "Loading variants & warehouse lot data..."}
              </div>
            )}

            {/* 2. Pilih Varian Produk (jika ada) */}
            {selectedProductVariants.length > 0 && (
              <div className="form-group" style={{ margin: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)', margin: 0 }}>
                    {locale === 'id' ? "2. Pilih Varian Produk *" : "2. Select Product Variant *"}
                  </label>
                  {addSelectedVariantId && (
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                      Stok Buku: {selectedVariantStockMap[addSelectedVariantId] ?? 0} pcs
                    </span>
                  )}
                </div>
                <select
                  className="form-input"
                  value={addSelectedVariantId}
                  onChange={(e) => {
                    const vId = e.target.value;
                    setAddSelectedVariantId(vId);
                    if (vId && selectedVariantStockMap[vId] !== undefined) {
                      setAddCountQty(selectedVariantStockMap[vId] > 0 ? selectedVariantStockMap[vId] : 1);
                    }
                    const activeProd = catalogProducts.find((p) => p.id === addSelectedProductId);
                    const isTracked = Boolean(activeProd?.isLotTracked || activeProd?.isExpiryTracked);

                    if (isTracked) {
                      const selVar = selectedProductVariants.find((v) => v.id === vId);
                      const activeSku = selVar?.sku || activeProd?.sku || 'LOT';
                      const varLots = selectedProductLots.filter((l) => (vId === '__PARENT__' ? !l.variantId : l.variantId === vId));

                      if (varLots.length > 0) {
                        setAddLotMode('EXISTING');
                        setAddSelectedLotId(varLots[0].lotId || '');
                        if (varLots[0].expiryDate) {
                          setAddNewExpiryDate(varLots[0].expiryDate.slice(0, 10));
                        }
                      } else {
                        // Variant has no existing lots -> Automatically switch to NEW lot mode and generate
                        setAddLotMode('NEW');
                        setAddSelectedLotId('');
                        const nextYear = new Date();
                        nextYear.setFullYear(nextYear.getFullYear() + 1);
                        const defExp = addNewExpiryDate || nextYear.toISOString().slice(0, 10);
                        setAddNewExpiryDate(defExp);
                        const cleanPrefix = `${activeSku.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${defExp.replace(/-/g, '')}`;
                        const countExisting = selectedProductLots.filter((l) => l.lotNumber && l.lotNumber.toUpperCase().startsWith(cleanPrefix)).length +
                          opnameLines.filter((l) => (l.lotNumber || l.newLotNumber || '').toUpperCase().startsWith(cleanPrefix)).length;
                        setAddNewLotNumber(generateLotNumber(activeSku, defExp, countExisting + 1));
                      }
                    }
                  }}
                  style={{ fontWeight: 600 }}
                >
                  <option value="">{locale === 'id' ? "-- Pilih Spesifik Varian Produk --" : "-- Select Specific Product Variant --"}</option>
                  {(() => {
                    const parentStock = selectedVariantStockMap['__PARENT__'] ?? 0;
                    return (
                      <>
                        {parentStock > 0 && (
                          <option value="__PARENT__" style={{ fontWeight: 'bold', color: 'var(--color-warning-text)' }}>
                            [Saldo Induk Non-Varian / Sebelum Dipecah] • Stok Buku: {parentStock} pcs
                          </option>
                        )}
                        {selectedProductVariants.map((v) => {
                          const combo = v.combinations?.map((c: any) => c.attributeValue?.name).filter(Boolean).join(' / ') || v.variantName || v.sku;
                          const vStock = selectedVariantStockMap[v.id] ?? Number(v.availableStock ?? v.quantityOnHand ?? 0);
                          return (
                            <option key={v.id} value={v.id}>
                              {combo} ({v.sku}){v.isActive === false ? (locale === 'id' ? ' [Non-Aktif]' : ' [Inactive]') : ''} • Stok Buku: {vStock} pcs {v.costPrice ? `• HPP: Rp ${Number(v.costPrice).toLocaleString('id-ID')}` : ''}
                            </option>
                          );
                        })}
                      </>
                    );
                  })()}
                </select>
                {addSelectedVariantId ? (
                  <div style={{ marginTop: '6px' }}>
                    <span
                      className="badge"
                      style={{
                        backgroundColor: (selectedVariantStockMap[addSelectedVariantId] ?? 0) > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                        color: (selectedVariantStockMap[addSelectedVariantId] ?? 0) > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                        fontWeight: 700,
                        fontSize: '11px',
                        padding: '3px 8px',
                        border: `1px solid ${(selectedVariantStockMap[addSelectedVariantId] ?? 0) > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)'}`,
                      }}
                    >
                      Stok Buku Sistem: {selectedVariantStockMap[addSelectedVariantId] ?? 0} pcs
                    </span>
                  </div>
                ) : (selectedVariantStockMap['__PARENT__'] ?? 0) > 0 ? (
                  <div style={{ fontSize: '11px', color: 'var(--color-warning-text)', marginTop: '6px', fontWeight: 600, padding: '6px 10px', backgroundColor: 'var(--color-warning-bg)', borderRadius: '6px', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                    <strong>Perhatian:</strong> {locale === 'id' ? "Produk ini masih memiliki sisa saldo stok induk non-varian sebesar" : "This product still has a non-variant parent stock balance of"} <strong>{selectedVariantStockMap['__PARENT__']} pcs</strong>{locale === 'id' ? ". Anda dapat memilih" : ". You can choose"} <em>{locale === 'id' ? "[Saldo Induk Non-Varian]" : "[Non-Variant Parent Balance]"}</em> di atas untuk menghitung fisik saldo tersebut.
                  </div>
                ) : (
                  <span style={{ fontSize: '11px', color: 'var(--color-warning-text)', marginTop: '4px', display: 'block', fontWeight: 600 }}>
                    {locale === 'id' ? "Produk ini memiliki varian. Pastikan memilih varian untuk melihat stok sistem dan mencatat hasil fisik." : "This product has variants. Make sure to select a variant to see system stock and record the physical result."}
                  </span>
                )}
              </div>
            )}

            {/* 3. Konfigurasi Lot / Batch & Expired Date */}
            {Boolean(catalogProducts.find((p) => p.id === addSelectedProductId)?.isLotTracked || catalogProducts.find((p) => p.id === addSelectedProductId)?.isExpiryTracked) && (
              <div
                style={{
                  padding: '12px',
                  background: 'var(--bg-canvas)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 700, margin: 0 }}>
                    {locale === 'id' ? "3. Nomor Lot / Batch & Tanggal Kedaluwarsa *" : "3. Lot / Batch Number & Expiry Date *"}
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${addLotMode === 'EXISTING' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        setAddLotMode('EXISTING');
                        if (selectedProductLots.length > 0 && !addSelectedLotId) {
                          setAddSelectedLotId(selectedProductLots[0].lotId || '');
                        }
                      }}
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                    >
                      {locale === 'id' ? "Pilih Lot Terdaftar" : "Select Registered Lot"}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${addLotMode === 'NEW' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        setAddLotMode('NEW');
                        const activeSku = selectedProductVariants.find((v) => v.id === addSelectedVariantId)?.sku || catalogProducts.find((p) => p.id === addSelectedProductId)?.sku || 'LOT';
                        let targetDate = addNewExpiryDate;
                        if (!targetDate) {
                          const nextYear = new Date();
                          nextYear.setFullYear(nextYear.getFullYear() + 1);
                          targetDate = nextYear.toISOString().slice(0, 10);
                          setAddNewExpiryDate(targetDate);
                        }
                        const cleanPrefix = `${(activeSku || 'LOT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${targetDate.replace(/-/g, '')}`;
                        const countExisting = selectedProductLots.filter((l) => l.lotNumber && l.lotNumber.toUpperCase().startsWith(cleanPrefix)).length +
                          opnameLines.filter((l) => (l.lotNumber || l.newLotNumber || '').toUpperCase().startsWith(cleanPrefix)).length;
                        setAddNewLotNumber(generateLotNumber(activeSku, targetDate, countExisting + 1));
                      }}
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                    >
                      {locale === 'id' ? "+ Buat Lot Baru" : "+ Create New Lot"}
                    </button>
                  </div>
                </div>

                {addLotMode === 'EXISTING' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {selectedProductLots.length === 0 ? (
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '6px 0' }}>
                        Belum ada lot terdaftar untuk produk ini di gudang target. Silakan gunakan mode <strong>{locale === 'id' ? "\"+ Buat Lot Baru\"" : "\"+ Create New Lot\""}</strong>.
                      </div>
                    ) : (
                      <div>
                        <label className="form-label" style={{ fontSize: '11.5px', fontWeight: 600 }}>
                          {locale === 'id' ? "Pilih Lot Terdaftar di Gudang *" : "Select Registered Lot in Warehouse *"}
                        </label>
                        <select
                          className="form-input"
                          value={addSelectedLotId}
                          onChange={(e) => {
                            setAddSelectedLotId(e.target.value);
                            const found = selectedProductLots.find((l) => l.lotId === e.target.value);
                            if (found && found.expiryDate) {
                              setAddNewExpiryDate(found.expiryDate.slice(0, 10));
                            }
                          }}
                        >
                          <option value="">{locale === 'id' ? "-- Pilih Nomor Lot --" : "-- Select Lot Number --"}</option>
                          {(addSelectedVariantId && addSelectedVariantId !== '__PARENT__'
                            ? selectedProductLots.filter((l) => !l.variantId || l.variantId === addSelectedVariantId)
                            : selectedProductLots
                          ).map((l) => (
                            <option key={l.lotId} value={l.lotId}>
                              Lot {l.lotNumber} (Saldo Sistem: {l.qtyOnHand} | Exp: {formatDateDisplay(l.expiryDate)})
                            </option>
                          ))}
                        </select>
                        <div style={{ marginTop: '8px', padding: '8px 12px', borderRadius: '6px', backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                          <strong>Konsep Adjustment:</strong> {locale === 'id' ? "Tanggal kedaluwarsa lot eksisting bersifat permanen. Jika fisik barang memiliki tanggal kedaluwarsa baru, sesuaikan kuantitas lot ini ke bawah, lalu gunakan tombol" : "An existing lot's expiry date is permanent. If the physical goods have a new expiry date, reduce this lot's quantity, then use the button"} <strong>{locale === 'id' ? "\"+ Buat Lot Baru\"" : "\"+ Create New Lot\""}</strong> di atas untuk menambahkan baris dengan tanggal kedaluwarsa baru.
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div className="grid-2" style={{ gap: '10px' }}>
                      <div>
                        <label className="form-label" style={{ fontSize: '11.5px', fontWeight: 700 }}>
                          {locale === 'id' ? "Tanggal Kedaluwarsa (Expired Date) *" : "Expiry Date *"}
                        </label>
                        <input
                          type="date"
                          className="form-input"
                          value={addNewExpiryDate}
                          onChange={(e) => {
                            const newDate = e.target.value;
                            setAddNewExpiryDate(newDate);
                            const activeSku = selectedProductVariants.find((v) => v.id === addSelectedVariantId)?.sku || catalogProducts.find((p) => p.id === addSelectedProductId)?.sku || 'LOT';
                            const cleanPrefix = `${(activeSku || 'LOT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${newDate ? newDate.replace(/-/g, '') : ''}`;
                            const countExisting = selectedProductLots.filter((l) => l.lotNumber && l.lotNumber.toUpperCase().startsWith(cleanPrefix)).length +
                              opnameLines.filter((l) => (l.lotNumber || l.newLotNumber || '').toUpperCase().startsWith(cleanPrefix)).length;
                            setAddNewLotNumber(generateLotNumber(activeSku, newDate, countExisting + 1));
                          }}
                        />
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                          {locale === 'id' ? "Pilih tanggal expired untuk men-generate otomatis nomor lot." : "Pick an expiry date to auto-generate the lot number."}
                        </span>
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <label className="form-label" style={{ fontSize: '11.5px', fontWeight: 700 }}>
                            {locale === 'id' ? "Nomor Lot Baru (Auto-Generated) *" : "New Lot Number (Auto-Generated) *"}
                          </label>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            style={{ fontSize: '10.5px', padding: '1px 6px', color: 'var(--brand-ocean)' }}
                            onClick={() => {
                              const activeSku = selectedProductVariants.find((v) => v.id === addSelectedVariantId)?.sku || catalogProducts.find((p) => p.id === addSelectedProductId)?.sku || 'LOT';
                              const cleanPrefix = `${(activeSku || 'LOT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${addNewExpiryDate ? addNewExpiryDate.replace(/-/g, '') : ''}`;
                              const countExisting = selectedProductLots.filter((l) => l.lotNumber && l.lotNumber.toUpperCase().startsWith(cleanPrefix)).length +
                                opnameLines.filter((l) => (l.lotNumber || l.newLotNumber || '').toUpperCase().startsWith(cleanPrefix)).length;
                              setAddNewLotNumber(generateLotNumber(activeSku, addNewExpiryDate, countExisting + 1));
                            }}
                          >
                            {locale === 'id' ? "Generate Ulang" : "Regenerate"}
                          </button>
                        </div>
                        <input
                          type="text"
                          className="form-input"
                          placeholder={locale === 'id' ? "cth: SKU-YYYYMMDD-01" : "e.g. SKU-YYYYMMDD-01"}
                          style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}
                          value={addNewLotNumber}
                          onChange={(e) => setAddNewLotNumber(e.target.value)}
                        />
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                          Format: SKU-TanggalExpired-Urutan (otomatis tergenerate dari tanggal expired).
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. Kuantitas Fisik (Actual Count) & Catatan */}
            <div className="grid-2" style={{ gap: '12px' }}>
              <div>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 700 }}>
                  {locale === 'id' ? "4. Kuantitas Fisik Dihitung (Actual Qty) & Satuan *" : "4. Physical Counted Quantity (Actual Qty) & Unit *"}
                </label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="form-input"
                    style={{ fontSize: '14px', fontWeight: 700, flex: '1 1 auto' }}
                    value={addCountQty}
                    onChange={(e) => setAddCountQty(Math.max(0, Number(e.target.value)))}
                  />
                  {availableUomsForAdd.length > 1 ? (
                    <select
                      className="form-select"
                      style={{ width: '135px', flexShrink: 0, fontWeight: 600 }}
                      value={addSelectedUomId}
                      onChange={(e) => setAddSelectedUomId(e.target.value)}
                    >
                      {availableUomsForAdd.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code} {u.ratio !== 1 ? `(${u.ratio}x)` : '(Base)'}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className="badge badge-subtle"
                      style={{ padding: '6px 10px', fontSize: '12px', fontWeight: 600, flexShrink: 0 }}
                    >
                      {availableUomsForAdd[0]?.code || selectedProductDetail?.baseUom?.code || 'Base'}
                    </span>
                  )}
                </div>
                {availableUomsForAdd.find((u) => u.id === addSelectedUomId)?.ratio !== 1 &&
                  (availableUomsForAdd.find((u) => u.id === addSelectedUomId)?.ratio || 1) > 1 && (
                    <div style={{ fontSize: '11.5px', color: 'var(--brand-ocean)', fontWeight: 600, marginTop: '4px' }}>
                      = {Math.round((addCountQty || 0) * (availableUomsForAdd.find((u) => u.id === addSelectedUomId)?.ratio || 1) * 10000) / 10000}{' '}
                      {availableUomsForAdd[0]?.code || 'Base'} (Satuan Base Stok)
                    </div>
                  )}
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '12px', fontWeight: 700 }}>
                  {locale === 'id' ? "Catatan Baris (Opsional)" : "Row Notes (Optional)"}
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "cth: Ditemukan di rak display..." : "e.g. Found on the display shelf..."}
                  value={addNotes}
                  onChange={(e) => setAddNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsAddLineModalOpen(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmAddLine}
              disabled={!addSelectedProductId}
              style={{ fontWeight: 700 }}
            >
              {locale === 'id' ? "Tambahkan ke Lembar Opname" : "Add to Opname Sheet"}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* DETAIL MODAL */}
      <ModalPortal isOpen={isDetailModalOpen && !!activeSession} onClose={() => setIsDetailModalOpen(false)}>
        {activeSession && (
          <div
            className="modal-card"
            style={{ maxWidth: '780px', width: '100%' }}
          >
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>
                  Stock Opname #{activeSession.opnameNumber}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Warehouse: {activeSession.warehouseName} | Status: {activeSession.status}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIsDetailModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="table-container" style={{ marginBottom: '20px' }}>
              <table className="data-table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                    <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                    <th>{locale === 'id' ? 'Ekspektasi Sistem' : 'System Expected'}</th>
                    <th>{locale === 'id' ? 'Hitung Fisik' : 'Physical Count'}</th>
                    <th>{locale === 'id' ? 'Selisih' : 'Discrepancy'}</th>
                    <th>{locale === 'id' ? 'Selisih Valuasi' : 'Valuation Difference'}</th>
                  </tr>
                </thead>
                <tbody>
                  {activeSession.lines.map((line) => {
                    const variance = line.actualQty - line.expectedQty;
                    const valImpact = variance * line.unitCost;
                    return (
                      <tr key={line.id}>
                        <td style={{ fontWeight: 600 }}>
                          <div>{line.productName}</div>
                          {line.variantName && (
                            <div style={{ marginTop: '2px' }}>
                              <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '1px 6px' }}>
                                Varian: {line.variantName}
                              </span>
                            </div>
                          )}
                          {line.lotNumber && (
                            <div style={{ marginTop: '2px' }}>
                              <span className="badge badge-primary" style={{ fontSize: '10px', padding: '1px 6px' }}>
                                Lot: {line.lotNumber} {line.expiryDate ? `(Exp: ${formatDateDisplay(line.expiryDate)})` : ''}
                              </span>
                            </div>
                          )}
                        </td>
                        <td><code>{line.sku}</code></td>
                        <td>{line.expectedQty}</td>
                        <td>{line.actualQty}</td>
                        <td
                          style={{
                            fontWeight: 700,
                            color:
                              variance < 0
                                ? 'var(--color-danger)'
                                : variance > 0
                                ? 'var(--color-success)'
                                : 'var(--text-main)',
                          }}
                        >
                          {variance > 0 ? `+${variance}` : variance}
                        </td>
                        <td
                          style={{
                            fontWeight: 600,
                            color:
                              valImpact < 0
                                ? 'var(--color-danger)'
                                : valImpact > 0
                                ? 'var(--color-success)'
                                : 'var(--text-main)',
                          }}
                        >
                          Rp {Math.abs(valImpact).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsDetailModalOpen(false)}
              >
                {t('common.close') || 'Tutup'}
              </button>
              {(activeSession.status === 'IN_PROGRESS' || activeSession.status === 'DRAFT') && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleResumeOpname(activeSession)}
                  style={{ fontWeight: 700 }}
                >
                  {locale === 'id' ? 'Proses / Lanjutkan Opname Ini' : 'Process / Resume This Opname'}
                </button>
              )}
            </div>
          </div>
        )}
      </ModalPortal>

      {/* MODAL IMPORT PENYESUAIAN STOCK OPNAME */}
      <ModalPortal isOpen={isImportModalOpen} onClose={() => {
        if (!isImporting) {
          setIsImportModalOpen(false);
          setImportFile(null);
          setImportParsedLines([]);
          setImportErrors([]);
        }
      }}>
        <div className="modal-card" style={{ maxWidth: '840px', width: '100%' }}>
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 700 }}>
                {locale === 'id' ? "Import Penyesuaian Stok ke Stock Opname" : "Import Stock Adjustment into Stock Opname"}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                File yang di-import akan otomatis membuat sesi Stock Opname baru dengan status <strong>IN_PROGRESS</strong>.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (!isImporting) {
                  setIsImportModalOpen(false);
                  setImportFile(null);
                  setImportParsedLines([]);
                  setImportErrors([]);
                }
              }}
              disabled={isImporting}
            >
              ✕
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '16px' }}>
            {/* Info Banner */}
            <div
              style={{
                background: 'var(--color-info-bg)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                borderRadius: 'var(--radius-sm)',
                padding: '12px 14px',
                fontSize: '12px',
                lineHeight: '1.5',
                color: 'var(--text-main)',
              }}
            >
              <strong>{locale === 'id' ? "Status Sesi IN-PROGRESS:" : "IN-PROGRESS Session Status:"}</strong> {locale === 'id' ? "Penyesuaian stok dari file Excel/CSV tidak langsung memotong atau menambah ledger mutasi stok secara instan. Hasil import akan dimasukkan ke sesi" : "Stock adjustments from Excel/CSV do not instantly change the stock movement ledger. The import result is placed into the session"} <strong>{locale === 'id' ? "Stock Opname" : "Stock Opname"}</strong> berstatus <strong>IN_PROGRESS</strong> agar selisih stok (variance) dapat ditinjau terlebih dahulu dan disetujui (rekonsiliasi) oleh Supervisor.
            </div>

            {/* Warehouse selection & Notes */}
            <div className="grid-3" style={{ gap: '14px', alignItems: 'center' }}>
              <div>
                <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  {locale === 'id' ? "1. Outlet Opname (Mengikuti Header)" : "1. Opname Outlet (Follows Header)"}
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
                    {outlets.find((o) => o.id === targetOutletId)?.name || activeOutlet?.name || 'Outlet'}
                  </span>
                  <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
                </div>
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '12px' }}>
                  2. Gudang Target ({activeOutlet?.name || 'Outlet'}) *
                </label>
                <select
                  className="form-input"
                  value={importWarehouseId}
                  onChange={(e) => setImportWarehouseId(e.target.value)}
                  disabled={isImporting}
                >
                  <option value="">{locale === 'id' ? "-- Pilih Gudang Target --" : "-- Select Target Warehouse --"}</option>
                  {modalTargetWarehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} - {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '12px' }}>
                  {locale === 'id' ? "3. Catatan Sesi Opname" : "3. Opname Session Notes"}
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "Contoh: Hasil Opname Fisik Akhir Bulan / Penyesuaian Stok" : "Example: End-of-Month Physical Opname / Stock Adjustment"}
                  value={importNotes}
                  onChange={(e) => setImportNotes(e.target.value)}
                  disabled={isImporting}
                />
              </div>
            </div>

            {/* Template Download Section */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--bg-canvas)',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-subtle)',
              }}
            >
              <div>
                <strong style={{ fontSize: '12px', display: 'block' }}>Format Template Resmi:</strong>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Kolom: Gudang, SKU Produk*, Nama Produk, Jumlah Fisik*, Tipe (FISIK/ADJUSTMENT_IN/ADJUSTMENT_OUT), Nomor Lot, Expired Date (YYYY-MM-DD), Catatan.
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => downloadOpnameTemplate('xlsx')}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: '11px' }}
                >
                  Template Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => downloadOpnameTemplate('csv')}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: '11px' }}
                >
                  Template CSV (.csv)
                </button>
              </div>
            </div>

            {/* File Upload Input */}
            <div>
              <label className="form-label" style={{ fontSize: '12px' }}>
                {locale === 'id' ? "Pilih File Penyesuaian / Hasil Opname (.xlsx, .xls, .csv) *" : "Select Adjustment / Opname Result File (.xlsx, .xls, .csv) *"}
              </label>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileChange}
                className="form-input"
                style={{ padding: '6px' }}
                disabled={isImporting}
              />
              {importFile && (
                <div style={{ marginTop: '4px', fontSize: '11px', color: 'var(--brand-ocean)' }}>
                  {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>

            {/* Error alerts if any */}
            {importErrors.length > 0 && (
              <div
                style={{
                  background: 'var(--color-danger-bg)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '10px 14px',
                  maxHeight: '120px',
                  overflowY: 'auto',
                }}
              >
                <strong style={{ fontSize: '12px', color: 'var(--color-danger)', display: 'block', marginBottom: '4px' }}>
                  Ditemukan {importErrors.length} kendala dalam file:
                </strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '11px', color: 'var(--color-danger)' }}>
                  {importErrors.slice(0, 10).map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                  {importErrors.length > 10 && <li>...dan {importErrors.length - 10} baris error lainnya.</li>}
                </ul>
              </div>
            )}

            {/* Preview Table */}
            {importParsedLines.length > 0 && (
              <div style={{ marginTop: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <strong style={{ fontSize: '13px' }}>
                    Preview Pembacaan File ({importParsedLines.length} baris):
                  </strong>
                  <div style={{ display: 'flex', gap: '8px', fontSize: '12px' }}>
                    <span className="badge badge-success">
                      ✓ {importParsedLines.filter((l) => l.isValid).length} Baris Valid
                    </span>
                    {importParsedLines.filter((l) => !l.isValid).length > 0 && (
                      <span className="badge badge-danger">
                        {importParsedLines.filter((l) => !l.isValid).length} Baris Error
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ maxHeight: '240px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <table className="table" style={{ fontSize: '12px', margin: 0 }}>
                    <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-canvas)', zIndex: 1 }}>
                      <tr>
                        <th style={{ width: '40px' }}>#</th>
                        <th style={{ width: '80px' }}>Status</th>
                        <th>{locale === 'id' ? 'SKU / Produk' : 'SKU / Product'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Jumlah Fisik' : 'Physical Qty'}</th>
                        <th>{locale === 'id' ? 'Tipe / Mode' : 'Type / Mode'}</th>
                        <th>{locale === 'id' ? 'Nomor Lot / Exp' : 'Lot / Exp #'}</th>
                        <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importParsedLines.map((line, idx) => (
                        <tr key={idx} style={{ background: line.isValid ? 'transparent' : 'var(--color-danger-bg)' }}>
                          <td>{line.rowNum}</td>
                          <td>
                            {line.isValid ? (
                              <span className="badge badge-success" style={{ fontSize: '10px' }}>✓ Siap</span>
                            ) : (
                              <span className="badge badge-danger" style={{ fontSize: '10px' }} title={line.errors?.join(', ')}>Error</span>
                            )}
                          </td>
                          <td>
                            <strong style={{ display: 'block' }}>{line.productName}</strong>
                            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {line.sku}
                            </span>
                            {!line.isValid && line.errors?.length > 0 && (
                              <div style={{ color: 'var(--color-danger)', fontSize: '10px', marginTop: '2px' }}>
                                {line.errors.join(' | ')}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {line.quantity}
                          </td>
                          <td>
                            <span className="badge badge-neutral" style={{ fontSize: '10px' }}>
                              {line.countMode === 'ADJUSTMENT_QTY' ? (line.adjustmentType || 'ADJUSTMENT') : 'FISIK'}
                            </span>
                          </td>
                          <td>
                            {line.lotNumber ? (
                              <div>
                                <code style={{ fontSize: '11px' }}>{line.lotNumber}</code>
                                {line.expiryDate && (
                                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                    Exp: {formatDateDisplay(line.expiryDate)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>-</span>
                            )}
                          </td>
                          <td>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {line.notes || '-'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportFile(null);
                  setImportParsedLines([]);
                  setImportErrors([]);
                }}
                className="btn btn-secondary"
                disabled={isImporting}
              >
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleExecuteImport}
                className="btn btn-primary"
                disabled={isImporting || importParsedLines.filter((l) => l.isValid).length === 0 || !importWarehouseId}
              >
                {isImporting
                  ? (locale === 'id' ? 'Menyimpan Opname In-Progress...' : 'Saving In-Progress Opname...')
                  : `✓ Simpan Sebagai Opname In-Progress (${importParsedLines.filter((l) => l.isValid).length} Baris Valid)`}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* Confirmation Modal for Cancelling Stock Opname Session */}
      <ConfirmationModal
        isOpen={Boolean(cancelSessionTarget)}
        title={
          locale === 'id'
            ? `Batalkan Sesi Opname ${cancelSessionTarget?.opnameNumber}?`
            : `Cancel Opname Session ${cancelSessionTarget?.opnameNumber}?`
        }
        description={
          locale === 'id'
            ? `Sesi opname ${cancelSessionTarget?.opnameNumber} akan dihapus secara permanen beserta data hitung fisik yang belum direkonsiliasi. Tindakan ini tidak dapat dibatalkan.`
            : `Opname session ${cancelSessionTarget?.opnameNumber} will be permanently removed along with unreconciled count lines. This action cannot be undone.`
        }
        confirmLabel={locale === 'id' ? 'Ya, Batalkan Sesi' : 'Yes, Delete Session'}
        cancelLabel={locale === 'id' ? 'Kembali' : 'Back'}
        variant="danger"
        isLoading={cancellingSession}
        onConfirm={handleConfirmCancelSession}
        onClose={() => setCancelSessionTarget(null)}
      />
    </div>
  );
}
