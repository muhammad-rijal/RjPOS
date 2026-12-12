'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { ActionMenu } from '@/components/common/ActionMenu';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';
import { useI18n } from '@/lib/i18n';
import { StatCard, StatGrid } from '@/components/common/StatCard';

interface TransferLine {
  id: string;
  productId: string;
  variantId?: string | null;
  lotId?: string | null;
  qtySent: number;
  qtyReceived: number;
  qtyFailed: number;
  failureReason?: string | null;
  unitCost: number;
  product?: {
    id: string;
    name: string;
    sku: string;
    barcode?: string | null;
    hasVariants?: boolean;
    variants?: Array<{ id: string; variantName: string; sku: string }>;
    baseUom?: { name: string; symbol?: string | null };
  };
  variant?: {
    id: string;
    variantName: string;
    sku: string;
  } | null;
  lot?: {
    id: string;
    lotNumber: string;
    expiryDate?: string | null;
  } | null;
}

interface StockTransfer {
  id: string;
  transferNumber: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  direction: 'OUT' | 'IN';
  status: 'DRAFT' | 'WAITING_APPROVAL' | 'READY_TO_DISPATCH' | 'IN_TRANSIT' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  requisitionId?: string | null;
  deliveryBatchId?: string | null;
  linkedTransferId?: string | null;
  isReturnTransfer: boolean;
  deliveryFailed: boolean;
  failureReason?: string | null;
  failedAt?: string | null;
  dispatchDate?: string | null;
  receiveDate?: string | null;
  notes?: string | null;
  createdById: string;
  createdAt: string;
  fromWarehouse: { id: string; name: string; code: string };
  toWarehouse: { id: string; name: string; code: string };
  requisition?: { id: string; requisitionNumber: string; status: string } | null;
  deliveryBatch?: { id: string; batchNumber: string; vehicleNumber: string; driverName: string } | null;
  linkedTransfer?: { id: string; transferNumber: string; status: string; direction: string } | null;
  createdBy?: { id: string; displayName: string } | null;
  lines: TransferLine[];
}

export default function StockTransfersPage() {
  const { locale } = useI18n();
  const isId = locale === 'id';
  const { showToast } = useToast();
  const { activeOutlet, selectedOutletIds } = useAuth();

  const [loading, setLoading] = useState(true);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Master data
  const [outlets, setOutlets] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [activeBatches, setActiveBatches] = useState<any[]>([]);

  // Outlets that are checked in the topbar (or active outlet if single)
  const checkedOutlets = useMemo(() => {
    if (selectedOutletIds && selectedOutletIds.length > 0) {
      const filtered = outlets.filter((o) => selectedOutletIds.includes(o.id));
      if (filtered.length > 0) return filtered;
    }
    if (activeOutlet) {
      const filtered = outlets.filter((o) => o.id === activeOutlet.id);
      if (filtered.length > 0) return filtered;
    }
    return outlets;
  }, [outlets, selectedOutletIds, activeOutlet]);

  // Modals
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<StockTransfer | null>(null);

  // Manual Transfer Modal
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualFromOutletId, setManualFromOutletId] = useState('');
  const [manualFromWhId, setManualFromWhId] = useState('');
  const [manualToOutletId, setManualToOutletId] = useState('');
  const [manualToWhId, setManualToWhId] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualLines, setManualLines] = useState<
    Array<{
      productId: string;
      variantId?: string;
      lotId?: string;
      uomId?: string;
      newLotNumber?: string;
      newLotExpiryDate?: string;
      isCustomLot?: boolean;
      autoPolicy?: 'FEFO' | 'FIFO' | 'LIFO';
      qtySent: number;
    }>
  >([]);

  // Return Modal
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returnFromOutletId, setReturnFromOutletId] = useState('');
  const [returnFromWhId, setReturnFromWhId] = useState('');
  const [returnToOutletId, setReturnToOutletId] = useState('');
  const [returnToWhId, setReturnToWhId] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnLines, setReturnLines] = useState<
    Array<{
      productId: string;
      variantId?: string;
      lotId?: string;
      uomId?: string;
      newLotNumber?: string;
      newLotExpiryDate?: string;
      isCustomLot?: boolean;
      autoPolicy?: 'FEFO' | 'FIFO' | 'LIFO';
      qtySent: number;
    }>
  >([]);

  // Lot Cache per (warehouseId_productId_variantId)
  const [lotCache, setLotCache] = useState<
    Record<
      string,
      Array<{
        id: string;
        lotNumber: string;
        expiryDate?: string | null;
        createdAt?: string;
        qtyAvailable: number;
        qtyOnHand: number;
      }>
    >
  >({});
  const [loadingLots, setLoadingLots] = useState<Record<string, boolean>>({});

  // Failure Report Modal
  const [isFailureModalOpen, setIsFailureModalOpen] = useState(false);
  const [isFullFailure, setIsFullFailure] = useState(true);
  const [failureReason, setFailureReason] = useState('');
  const [partialFailureLines, setPartialFailureLines] = useState<Record<string, { qty: number; reason: string }>>({});

  // Assign to Batch Modal
  const [isAssignBatchModalOpen, setIsAssignBatchModalOpen] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState('');

  // Receive Goods Modal (Input Qty Diterima & Qty Gagal)
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [receiveTransferTarget, setReceiveTransferTarget] = useState<StockTransfer | null>(null);
  const [receiveLinesData, setReceiveLinesData] = useState<
    Record<
      string,
      {
        qtyReceived: number;
        qtyFailed: number;
        failureReason: string;
      }
    >
  >({});
  const [receiveNotes, setReceiveNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    variant?: 'primary' | 'warning' | 'danger' | 'success';
    confirmLabel?: string;
    onConfirm: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'primary',
    onConfirm: () => {},
  });

  // 1. Load Master Data
  const loadMasterData = useCallback(async () => {
    try {
      const [whsRes, outletsRes, prodsRes, batchesRes] = await Promise.all([
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any>('/catalog/products?limit=250&includeInactiveVariants=true').catch(() => ({ items: [] })),
        api.get<any>('/inventory/delivery-batches?status=DRAFT&limit=50').catch(() => ({ items: [] })),
      ]);

      const fetchedWarehouses = whsRes || [];
      let fetchedOutlets = outletsRes || [];
      const whMap = new Map<string, any>();
      fetchedOutlets.forEach((o: any) => {
        if (Array.isArray(o.warehouses)) {
          o.warehouses.forEach((w: any) => whMap.set(w.id, { ...w, outletId: w.outletId || o.id }));
        }
      });
      fetchedWarehouses.forEach((w: any) => whMap.set(w.id, w));
      const allWarehouses = Array.from(whMap.values());

      if (fetchedOutlets.length === 0 && allWarehouses.length > 0) {
        const map = new Map<string, any>();
        allWarehouses.forEach((w: any) => {
          if (w.outlet) map.set(w.outlet.id, w.outlet);
        });
        fetchedOutlets = Array.from(map.values());
      }

      setWarehouses(allWarehouses);
      setOutlets(fetchedOutlets);
      setProducts(prodsRes?.items || []);
      setActiveBatches(batchesRes?.items || []);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat master data' : 'Failed to load master data'), 'error');
    }
  }, [showToast]);

  // 2. Load Transfers
  const fetchTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (directionFilter === 'RETURN') {
        params.set('isReturn', 'true');
      } else if (directionFilter !== 'ALL') {
        params.set('direction', directionFilter);
      }
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get<{ items: StockTransfer[]; total: number }>(
        `/inventory/transfers?${params.toString()}`,
      );
      setTransfers(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat daftar transfer' : 'Failed to load transfers'), 'error');
    } finally {
      setLoading(false);
    }
  }, [page, limit, directionFilter, statusFilter, search, showToast]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    fetchTransfers();
  }, [fetchTransfers, activeOutlet?.id, selectedOutletIds]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setIsManualModalOpen(false);
      setIsReturnModalOpen(false);
      loadMasterData();
      fetchTransfers();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [loadMasterData, fetchTransfers]);

  // Open Detail
  const handleOpenDetail = async (transfer: StockTransfer) => {
    try {
      const full = await api.get<StockTransfer>(`/inventory/transfers/${transfer.id}`);
      setDetailItem(full);
      setIsDetailOpen(true);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat detail transfer' : 'Failed to load transfer details'), 'error');
    }
  };

  // Fetch lots helper
  const fetchLotsForProduct = useCallback(async (warehouseId: string, productId: string, variantId?: string) => {
    if (!warehouseId || !productId) return [];
    const cacheKey = `${warehouseId}_${productId}_${variantId || 'all'}`;
    if (lotCache[cacheKey]) return lotCache[cacheKey];

    setLoadingLots((prev) => ({ ...prev, [cacheKey]: true }));
    try {
      const q = new URLSearchParams();
      q.set('warehouseId', warehouseId);
      if (variantId) q.set('variantId', variantId);
      const res = await api.get<any[]>(`/inventory/products/${productId}/lots?${q.toString()}`);
      const lots = Array.isArray(res) ? res : [];
      setLotCache((prev) => ({ ...prev, [cacheKey]: lots }));
      return lots;
    } catch (err) {
      console.warn('Gagal memuat lot:', err);
      return [];
    } finally {
      setLoadingLots((prev) => ({ ...prev, [cacheKey]: false }));
    }
  }, [lotCache]);

  // Determine auto lot selection according to FEFO / FIFO / LIFO policy
  const getAutoLotForProduct = (lots: any[], product: any) => {
    if (!lots || lots.length === 0) return { lotId: '', autoPolicy: undefined };

    const policy: 'FEFO' | 'FIFO' | 'LIFO' = product?.allocationPolicy || (product?.isExpiryTracked ? 'FEFO' : 'FIFO');

    const sorted = [...lots].sort((a, b) => {
      if (policy === 'FEFO') {
        const timeA = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
        const timeB = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
        return timeA - timeB;
      } else if (policy === 'LIFO') {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      } else {
        // FIFO
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeA - timeB;
      }
    });

    const bestLot = sorted.find((l) => (l.qtyAvailable ?? l.qtyOnHand) > 0) || sorted[0];
    return {
      lotId: bestLot?.id || '',
      autoPolicy: policy,
    };
  };

  // Product Selection on Form Line
  const handleProductChangeOnLine = async (lineIdx: number, productId: string, isManual: boolean) => {
    const fromWhId = isManual ? manualFromWhId : returnFromWhId;
    const setLines = isManual ? setManualLines : setReturnLines;
    const prod = products.find((p) => p.id === productId);

    setLines((prev) => {
      const copy = [...prev];
      const cur = copy[lineIdx];
      if (cur) {
        cur.productId = productId;
        cur.variantId = '';
        cur.lotId = '';
        cur.uomId = prod?.baseUomId || prod?.baseUom?.id || '';
        cur.isCustomLot = false;
        cur.newLotNumber = '';
        cur.newLotExpiryDate = '';
        cur.autoPolicy = undefined;
      }
      return copy;
    });

    if (prod?.isLotTracked && fromWhId && productId) {
      const lots = await fetchLotsForProduct(fromWhId, productId);
      const { lotId, autoPolicy } = getAutoLotForProduct(lots, prod);
      setLines((prev) => {
        const copy = [...prev];
        const cur = copy[lineIdx];
        if (cur && cur.productId === productId) {
          cur.lotId = lotId;
          cur.autoPolicy = autoPolicy;
        }
        return copy;
      });
    }
  };

  // Variant Selection on Form Line
  const handleVariantChangeOnLine = async (lineIdx: number, variantId: string, isManual: boolean) => {
    const fromWhId = isManual ? manualFromWhId : returnFromWhId;
    const lines = isManual ? manualLines : returnLines;
    const setLines = isManual ? setManualLines : setReturnLines;
    const curLine = lines[lineIdx];
    if (!curLine) return;

    const prod = products.find((p) => p.id === curLine.productId);

    setLines((prev) => {
      const copy = [...prev];
      const cur = copy[lineIdx];
      if (cur) {
        cur.variantId = variantId;
        cur.lotId = '';
        cur.isCustomLot = false;
        cur.newLotNumber = '';
        cur.newLotExpiryDate = '';
      }
      return copy;
    });

    if (prod?.isLotTracked && fromWhId && curLine.productId) {
      const lots = await fetchLotsForProduct(fromWhId, curLine.productId, variantId);
      const { lotId, autoPolicy } = getAutoLotForProduct(lots, prod);
      setLines((prev) => {
        const copy = [...prev];
        const cur = copy[lineIdx];
        if (cur && cur.productId === curLine.productId) {
          cur.lotId = lotId;
          cur.autoPolicy = autoPolicy;
        }
        return copy;
      });
    }
  };

  // Auto Split across multiple lots if qty exceeds first lot
  const handleAutoSplitLine = (lineIndex: number, isManual: boolean) => {
    const lines = isManual ? manualLines : returnLines;
    const setLines = isManual ? setManualLines : setReturnLines;
    const currentLine = lines[lineIndex];
    if (!currentLine) return;

    const fromWhId = isManual ? manualFromWhId : returnFromWhId;
    const cacheKey = `${fromWhId}_${currentLine.productId}_${currentLine.variantId || 'all'}`;
    const lots = lotCache[cacheKey] || [];
    if (lots.length === 0) return;

    const prod = products.find((p) => p.id === currentLine.productId);
    const policy = prod?.allocationPolicy || (prod?.isExpiryTracked ? 'FEFO' : 'FIFO');

    const sortedLots = [...lots].sort((a, b) => {
      if (policy === 'FEFO') {
        const timeA = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
        const timeB = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
        return timeA - timeB;
      } else if (policy === 'LIFO') {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      } else {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeA - timeB;
      }
    });

    let totalNeeded = currentLine.qtySent;
    const splitLines: typeof manualLines = [];

    for (const lot of sortedLots) {
      if (totalNeeded <= 0) break;
      const lotStock = Math.max(0, lot.qtyAvailable ?? lot.qtyOnHand);
      if (lotStock <= 0) continue;

      const take = Math.min(totalNeeded, lotStock);
      splitLines.push({
        productId: currentLine.productId,
        variantId: currentLine.variantId,
        lotId: lot.id,
        qtySent: take,
        autoPolicy: policy as any,
      });
      totalNeeded -= take;
    }

    if (totalNeeded > 0) {
      const last = splitLines[splitLines.length - 1];
      if (last) {
        last.qtySent += totalNeeded;
      } else {
        splitLines.push({ ...currentLine });
      }
    }

    if (splitLines.length > 0) {
      setLines((prev) => {
        const copy = [...prev];
        copy.splice(lineIndex, 1, ...splitLines);
        return copy;
      });
      showToast((locale === 'id' ? `Alokasi kuantitas berhasil dipecah menjadi ${splitLines.length} baris lot sesuai ${policy}.` : `Quantity allocation split into ${splitLines.length} lot rows per ${policy}.`), 'info');
    }
  };

  // Refetch lots when manual transfer source warehouse changes
  useEffect(() => {
    if (!manualFromWhId || !isManualModalOpen) return;
    manualLines.forEach((line, idx) => {
      if (line.productId) {
        const prod = products.find((p) => p.id === line.productId);
        if (prod?.isLotTracked) {
          fetchLotsForProduct(manualFromWhId, line.productId, line.variantId).then((lots) => {
            if (!line.lotId && !line.isCustomLot) {
              const { lotId, autoPolicy } = getAutoLotForProduct(lots, prod);
              setManualLines((prev) => {
                const copy = [...prev];
                if (copy[idx]) {
                  copy[idx].lotId = lotId;
                  copy[idx].autoPolicy = autoPolicy;
                }
                return copy;
              });
            }
          });
        }
      }
    });
  }, [manualFromWhId, isManualModalOpen, products, fetchLotsForProduct]);

  // Refetch lots when return transfer source warehouse changes
  useEffect(() => {
    if (!returnFromWhId || !isReturnModalOpen) return;
    returnLines.forEach((line, idx) => {
      if (line.productId) {
        const prod = products.find((p) => p.id === line.productId);
        if (prod?.isLotTracked) {
          fetchLotsForProduct(returnFromWhId, line.productId, line.variantId).then((lots) => {
            if (!line.lotId && !line.isCustomLot) {
              const { lotId, autoPolicy } = getAutoLotForProduct(lots, prod);
              setReturnLines((prev) => {
                const copy = [...prev];
                if (copy[idx]) {
                  copy[idx].lotId = lotId;
                  copy[idx].autoPolicy = autoPolicy;
                }
                return copy;
              });
            }
          });
        }
      }
    });
  }, [returnFromWhId, isReturnModalOpen, products, fetchLotsForProduct]);

  // Open Manual Transfer Modal
  const handleOpenManual = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast((locale === 'id' ? 'Silakan pilih cabang outlet aktif spesifik pada Header sebelum membuat Transfer Manual.' : 'Please select a specific active outlet in the Header before creating a Manual Transfer.'), 'error');
      return;
    }
    const defaultOutletId = activeOutlet?.id || checkedOutlets[0]?.id || outlets[0]?.id || '';

    const fromOutlet = defaultOutletId;
    const toOutlet = defaultOutletId;

    const fromWhs = warehouses.filter((w) => (w.outletId || w.outlet?.id) === fromOutlet);
    const toWhs = warehouses.filter((w) => (w.outletId || w.outlet?.id) === toOutlet);

    const initialFromWh = fromWhs[0]?.id || '';
    const initialToWh = toWhs.find((w) => w.id !== initialFromWh)?.id || toWhs[0]?.id || '';

    setManualFromOutletId(fromOutlet);
    setManualFromWhId(initialFromWh);
    setManualToOutletId(toOutlet);
    setManualToWhId(initialToWh);
    setManualNotes('');
    setManualLines([{ productId: '', variantId: '', lotId: '', qtySent: 1 }]);
    setIsManualModalOpen(true);
  };

  // Submit Manual Transfer
  const handleSubmitManual = async () => {
    if (!manualFromOutletId || !manualFromWhId) {
      showToast((locale === 'id' ? 'Pilih outlet asal dan gudang asal pengiriman.' : 'Select the origin outlet and shipping warehouse.'), 'warning');
      return;
    }
    if (!manualToOutletId || !manualToWhId) {
      showToast((locale === 'id' ? 'Pilih outlet tujuan dan gudang tujuan penerimaan.' : 'Select the destination outlet and receiving warehouse.'), 'warning');
      return;
    }
    if (manualFromWhId === manualToWhId) {
      showToast((locale === 'id' ? 'Gudang asal dan tujuan tidak boleh sama.' : 'Origin and destination warehouses cannot be the same.'), 'warning');
      return;
    }
    const validLines = manualLines.filter((l) => l.productId && l.qtySent > 0);
    if (validLines.length === 0) {
      showToast((locale === 'id' ? 'Wajib memasukkan minimal 1 baris item dengan kuantitas valid.' : 'At least 1 item row with a valid quantity is required.'), 'warning');
      return;
    }

    // Lot validation check
    for (let i = 0; i < validLines.length; i++) {
      const l = validLines[i];
      if (!l) continue;
      const prod = products.find((p) => p.id === l.productId);
      if (prod?.isLotTracked) {
        if (!l.lotId && !l.newLotNumber?.trim()) {
          showToast((locale === 'id' ? `Item #${i + 1} (${prod.name}) wajib memilih nomor lot yang ada atau memasukkan nomor lot baru.` : `Item #${i + 1} (${prod.name}) must select an existing lot number or enter a new one.`), 'warning');
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      await api.post('/inventory/transfers', {
        fromWarehouseId: manualFromWhId,
        toWarehouseId: manualToWhId,
        notes: manualNotes.trim() || undefined,
        lines: validLines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId || undefined,
          lotId: l.lotId || undefined,
          uomId: l.uomId || undefined,
          newLotNumber: l.newLotNumber?.trim() || undefined,
          newLotExpiryDate: l.newLotExpiryDate || undefined,
          qtySent: Number(l.qtySent),
        })),
      });

      showToast('Dokumen transfer manual berhasil dibuat.', 'success');
      setIsManualModalOpen(false);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal membuat transfer manual' : 'Failed to create manual transfer'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Return Modal
  const handleOpenReturn = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast((locale === 'id' ? 'Silakan pilih cabang outlet aktif spesifik pada Header sebelum membuat Retur Cabang.' : 'Please select a specific active outlet in the Header before creating a Branch Return.'), 'error');
      return;
    }
    const storeOutlet = activeOutlet?.id || checkedOutlets[0]?.id || outlets[0]?.id || '';
    const storeWhs = warehouses.filter((w) => (w.outletId || w.outlet?.id) === storeOutlet);

    const dcWh = warehouses.find((w) => Boolean(w.isDistributionCenter)) || warehouses.find((w) => (w.outletId || w.outlet?.id) !== storeOutlet) || warehouses[0];
    const dcOutlet = dcWh?.outletId || dcWh?.outlet?.id || outlets.find((o) => o.id !== storeOutlet)?.id || outlets[0]?.id || '';
    const dcWhs = warehouses.filter((w) => (w.outletId || w.outlet?.id) === dcOutlet);

    setReturnFromOutletId(storeOutlet);
    setReturnFromWhId(storeWhs[0]?.id || '');
    setReturnToOutletId(dcOutlet);
    setReturnToWhId(dcWhs.find((w) => Boolean(w.isDistributionCenter))?.id || dcWhs[0]?.id || '');
    setReturnNotes('');
    setReturnLines([{ productId: '', variantId: '', lotId: '', qtySent: 1 }]);
    setIsReturnModalOpen(true);
  };

  // Submit Return Transfer
  const handleSubmitReturn = async () => {
    if (!returnFromOutletId || !returnFromWhId) {
      showToast((locale === 'id' ? 'Pilih outlet toko dan gudang toko pengirim retur.' : 'Select the store outlet and sending store warehouse.'), 'warning');
      return;
    }
    if (!returnToOutletId || !returnToWhId) {
      showToast((locale === 'id' ? 'Pilih outlet DC dan gudang DC tujuan retur.' : 'Select the DC outlet and target DC warehouse.'), 'warning');
      return;
    }
    if (returnFromWhId === returnToWhId) {
      showToast((locale === 'id' ? 'Gudang toko dan gudang DC tujuan retur tidak boleh sama.' : 'Store warehouse and target DC warehouse cannot be the same.'), 'warning');
      return;
    }
    const validLines = returnLines.filter((l) => l.productId && l.qtySent > 0);
    if (validLines.length === 0) {
      showToast((locale === 'id' ? 'Pilih minimal 1 item retur dengan kuantitas valid.' : 'Select at least 1 return item with a valid quantity.'), 'warning');
      return;
    }

    // Lot validation check
    for (let i = 0; i < validLines.length; i++) {
      const l = validLines[i];
      if (!l) continue;
      const prod = products.find((p) => p.id === l.productId);
      if (prod?.isLotTracked) {
        if (!l.lotId && !l.newLotNumber?.trim()) {
          showToast((locale === 'id' ? `Item #${i + 1} (${prod.name}) wajib memilih nomor lot yang ada atau memasukkan nomor lot baru.` : `Item #${i + 1} (${prod.name}) must select an existing lot number or enter a new one.`), 'warning');
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      await api.post('/inventory/transfers/return', {
        fromWarehouseId: returnFromWhId,
        toWarehouseId: returnToWhId,
        notes: returnNotes.trim() || undefined,
        lines: validLines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId || undefined,
          lotId: l.lotId || undefined,
          uomId: l.uomId || undefined,
          newLotNumber: l.newLotNumber?.trim() || undefined,
          newLotExpiryDate: l.newLotExpiryDate || undefined,
          qtySent: Number(l.qtySent),
        })),
      });

      showToast((locale === 'id' ? 'Pengajuan retur cabang berhasil dibuat. Menunggu validasi keluar toko.' : 'Branch return submitted. Awaiting store exit validation.'), 'success');
      setIsReturnModalOpen(false);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal mengajukan retur' : 'Failed to submit return'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Dispatch Action
  const handleDispatch = () => {
    if (!detailItem) return;
    setConfirmModal({
      isOpen: true,
      title: (locale === 'id' ? 'Konfirmasi Pengiriman Transfer OUT' : "Confirm Transfer OUT Dispatch"),
      message: `Kirim dokumen Transfer OUT ${detailItem.transferNumber}? Stok gudang asal (${detailItem.fromWarehouse?.name}) akan dipotong secara permanen dan status berpindah ke IN_TRANSIT.`,
      variant: 'primary',
      confirmLabel: (locale === 'id' ? 'Ya, Kirim Sekarang' : 'Yes, Dispatch Now'),
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await api.post(`/inventory/transfers/${detailItem.id}/dispatch`);
          showToast((locale === 'id' ? `Transfer OUT ${detailItem.transferNumber} berhasil dikirim (IN_TRANSIT).` : `Transfer OUT ${detailItem.transferNumber} sent (IN_TRANSIT).`), 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));

          const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
          setDetailItem(refreshed);
          fetchTransfers();
        } catch (err: any) {
          showToast(err.message || (locale === 'id' ? 'Gagal mengirim transfer' : 'Failed to send transfer'), 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  // Open Receive Goods Modal
  const handleOpenReceiveModal = async (transfer: StockTransfer) => {
    try {
      const full = await api.get<StockTransfer>(`/inventory/transfers/${transfer.id}`);
      setReceiveTransferTarget(full);
      setReceiveNotes('');
      const initial: Record<string, { qtyReceived: number; qtyFailed: number; failureReason: string }> = {};
      full.lines.forEach((l) => {
        initial[l.id] = {
          qtyReceived: l.qtySent,
          qtyFailed: 0,
          failureReason: '',
        };
      });
      setReceiveLinesData(initial);
      setIsReceiveModalOpen(true);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat dokumen untuk penerimaan' : 'Failed to load document for receiving'), 'error');
    }
  };

  // Submit Receive Goods Form
  const handleSubmitReceive = async () => {
    if (!receiveTransferTarget) return;

    const payloadLines = Object.entries(receiveLinesData).map(([lineId, data]) => ({
      lineId,
      qtyReceived: Number(data.qtyReceived) || 0,
      qtyFailed: Number(data.qtyFailed) || 0,
      failureReason: data.failureReason?.trim() || undefined,
    }));

    for (const pl of payloadLines) {
      if (pl.qtyFailed > 0 && !pl.failureReason) {
        showToast((locale === 'id' ? 'Wajib memberikan alasan kendala untuk barang yang memiliki Qty Gagal / Belum Diterima.' : 'An issue reason is required for items with Failed / Not Received Qty.'), 'warning');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = receiveTransferTarget.isReturnTransfer
        ? `/inventory/transfers/${receiveTransferTarget.id}/validate-return-in`
        : `/inventory/transfers/${receiveTransferTarget.id}/receive`;

      const res = await api.post<any>(endpoint, {
        notes: receiveNotes.trim() || undefined,
        lines: payloadLines,
      });

      showToast(
        res?.message || `Penerimaan transfer ${receiveTransferTarget.transferNumber} berhasil divalidasi dan stok telah disesuaikan!`,
        'success'
      );
      setIsReceiveModalOpen(false);

      if (detailItem && detailItem.id === receiveTransferTarget.id) {
        const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${receiveTransferTarget.id}`);
        setDetailItem(refreshed);
      }
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memproses penerimaan barang' : 'Failed to process goods receipt'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Receive Action from Detail Modal
  const handleReceive = () => {
    if (!detailItem) return;
    handleOpenReceiveModal(detailItem);
  };

  // Open Report Failure Modal
  const handleOpenFailureModal = () => {
    if (!detailItem) return;
    setIsFullFailure(true);
    setFailureReason('');
    const initialPartial: Record<string, { qty: number; reason: string }> = {};
    detailItem.lines.forEach((l) => {
      initialPartial[l.id] = { qty: 0, reason: '' };
    });
    setPartialFailureLines(initialPartial);
    setIsFailureModalOpen(true);
  };

  // Submit Failure Report
  const handleSubmitFailure = async () => {
    if (!detailItem || !failureReason.trim()) {
      showToast((locale === 'id' ? 'Wajib memasukkan alasan kendala pengiriman.' : 'A delivery issue reason is required.'), 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const payload: any = {
        isFullFailure,
        reason: failureReason.trim(),
      };

      if (!isFullFailure) {
        payload.lines = Object.entries(partialFailureLines)
          .filter(([_, v]) => v.qty > 0)
          .map(([lineId, v]) => ({
            lineId,
            qtyFailed: v.qty,
            reason: v.reason || failureReason.trim(),
          }));

        if (payload.lines.length === 0) {
          showToast((locale === 'id' ? 'Masukkan kuantitas gagal minimal pada 1 item.' : 'Enter a failed quantity on at least 1 item.'), 'warning');
          setSubmitting(false);
          return;
        }
      }

      const res = await api.post<any>(`/inventory/transfers/${detailItem.id}/report-failure`, payload);
      showToast(res.message || (locale === 'id' ? 'Laporan gagal kirim berhasil diproses dan saldo DC dipulihkan.' : 'Delivery failure report processed and DC balance restored.'), 'success');
      setIsFailureModalOpen(false);

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal melaporkan kendala pengiriman' : 'Failed to report delivery issue'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Validate Return OUT (Toko)
  const handleValidateReturnOut = () => {
    if (!detailItem) return;
    setConfirmModal({
      isOpen: true,
      title: isId ? 'Validasi Pengeluaran Retur Toko' : 'Store Return Dispatch Validation',
      message: `Validasi pengeluaran fisik barang retur dari toko (${detailItem.fromWarehouse?.name})? Stok fisik toko akan langsung dipotong.`,
      variant: 'warning',
      confirmLabel: isId ? 'Kirim Retur Toko' : 'Dispatch Return',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await api.post<any>(`/inventory/transfers/${detailItem.id}/validate-return-out`);
          showToast(res.message || (locale === 'id' ? 'Fisik retur berhasil divalidasi keluar toko.' : 'Return goods validated out of store.'), 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));

          const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
          setDetailItem(refreshed);
          fetchTransfers();
        } catch (err: any) {
          showToast(err.message || (locale === 'id' ? 'Gagal memvalidasi keluar retur' : 'Failed to validate return exit'), 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  // Validate Return IN (DC) from Detail Modal
  const handleValidateReturnIn = () => {
    if (!detailItem) return;
    handleOpenReceiveModal(detailItem);
  };

  // Assign to Batch
  const handleAssignToBatch = async () => {
    if (!detailItem || !selectedBatchId) {
      showToast((locale === 'id' ? 'Pilih batch armada pengiriman.' : 'Select a delivery fleet batch.'), 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/inventory/delivery-batches/${selectedBatchId}/assign-transfers`, {
        transferIds: [detailItem.id],
      });
      showToast((locale === 'id' ? 'Transfer OUT berhasil dimasukkan ke batch pengiriman.' : 'Transfer OUT added to the delivery batch.'), 'success');
      setIsAssignBatchModalOpen(false);

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memasukkan ke batch' : 'Failed to add to batch'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Quick Action Helpers from Table Row
  const handleQuickDispatch = (t: StockTransfer) => {
    setConfirmModal({
      isOpen: true,
      title: (locale === 'id' ? 'Konfirmasi Pengiriman Transfer OUT' : "Confirm Transfer OUT Dispatch"),
      message: `Kirim dokumen Transfer OUT ${t.transferNumber}? Stok gudang pengirim (${t.fromWarehouse?.name}) akan langsung berkurang dan status berpindah ke IN_TRANSIT.`,
      variant: 'primary',
      confirmLabel: (locale === 'id' ? 'Ya, Kirim Sekarang' : 'Yes, Dispatch Now'),
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await api.post(`/inventory/transfers/${t.id}/dispatch`);
          showToast((locale === 'id' ? `Transfer OUT ${t.transferNumber} berhasil diberangkatkan!` : `Transfer OUT ${t.transferNumber} dispatched!`), 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          fetchTransfers();
        } catch (err: any) {
          showToast(err.message || (locale === 'id' ? 'Gagal mengirim transfer' : 'Failed to send transfer'), 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const handleQuickReceive = (t: StockTransfer) => {
    handleOpenReceiveModal(t);
  };

  const handleQuickFailure = async (t: StockTransfer) => {
    try {
      const full = await api.get<StockTransfer>(`/inventory/transfers/${t.id}`);
      setDetailItem(full);
      setFormError('');
      setIsFullFailure(true);
      setFailureReason('');
      const initialPartial: Record<string, { qty: number; reason: string }> = {};
      full.lines.forEach((l) => {
        initialPartial[l.id] = { qty: 0, reason: '' };
      });
      setPartialFailureLines(initialPartial);
      setIsFailureModalOpen(true);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat transfer' : 'Failed to load transfer'), 'error');
    }
  };

  const handleQuickAssignBatch = async (t: StockTransfer) => {
    try {
      const full = await api.get<StockTransfer>(`/inventory/transfers/${t.id}`);
      setDetailItem(full);
      setSelectedBatchId('');
      setFormError('');
      setIsAssignBatchModalOpen(true);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat transfer' : 'Failed to load transfer'), 'error');
    }
  };

  const handleQuickValidateReturnOut = (t: StockTransfer) => {
    setConfirmModal({
      isOpen: true,
      title: isId ? 'Validasi Pengeluaran Retur Toko' : 'Store Return Dispatch Validation',
      message: `Validasi pengeluaran fisik barang retur dari toko (${t.fromWarehouse?.name})?`,
      variant: 'warning',
      confirmLabel: isId ? 'Kirim Retur' : 'Dispatch Return',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await api.post<any>(`/inventory/transfers/${t.id}/validate-return-out`);
          showToast(res.message || (locale === 'id' ? 'Fisik retur berhasil divalidasi keluar toko.' : 'Return goods validated out of store.'), 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          fetchTransfers();
        } catch (err: any) {
          showToast(err.message || (locale === 'id' ? 'Gagal memvalidasi keluar retur' : 'Failed to validate return exit'), 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const handleQuickValidateReturnIn = (t: StockTransfer) => {
    handleOpenReceiveModal(t);
  };

  // Status Badge UI
  const renderStatusBadge = (status: string, isFailed?: boolean) => {
    if (isFailed) {
      return <span className="badge badge-danger">{locale === 'id' ? "Gagal Kirim" : "Delivery Failed"}</span>;
    }
    switch (status) {
      case 'DRAFT':
        return <span className="badge badge-secondary">Draft</span>;
      case 'WAITING_APPROVAL':
        return <span className="badge badge-warning">{isId ? 'Menunggu Validasi Retur' : 'Awaiting Return Validation'}</span>;
      case 'READY_TO_DISPATCH':
        return <span className="badge badge-info font-medium">{locale === 'id' ? "Siap Kirim" : "Ready to Ship"}</span>;
      case 'IN_TRANSIT':
        return <span className="badge badge-primary font-medium animate-pulse">Dalam Perjalanan</span>;
      case 'RECEIVED':
        return <span className="badge badge-success font-medium">{locale === 'id' ? "✓ Diterima" : "✓ Received"}</span>;
      case 'CANCELLED':
        return <span className="badge badge-secondary">{locale === 'id' ? "Dibatalkan" : "Cancelled"}</span>;
      default:
        return <span className="badge badge-outline">{status}</span>;
    }
  };

  // Computed KPIs
  const totalOut = transfers.filter((t) => t.direction === 'OUT').length;
  const totalIn = transfers.filter((t) => t.direction === 'IN').length;
  const totalInTransit = transfers.filter((t) => t.status === 'IN_TRANSIT').length;
  const totalReturns = transfers.filter((t) => t.isReturnTransfer).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{isId ? 'Inventori & Pergudangan' : 'Inventory & Warehousing'}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{isId ? 'Transfer Stok' : 'Stock Transfers'}</span>
          </div>
          <h1 style={{ margin: 0 }}>{isId ? 'Transfer Stok Antar-Cabang' : 'Inter-Branch Stock Transfers'}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
            {isId
              ? 'Mutasi stok berpasangan (Transfer OUT di pengirim & Transfer IN di penerima), gagal kirim armada, dan retur antar-cabang.'
              : 'Paired stock movements (Transfer OUT at sender & Transfer IN at receiver), failed deliveries, and inter-branch returns.'}
          </p>
        </div>

        <div className="page-header-actions">
          <Link href="/inventory/requisitions" className="btn btn-secondary">
            {isId ? 'Permintaan Toko' : 'Store Requests'}
          </Link>
          <Link href="/inventory/delivery-batches" className="btn btn-secondary">
            {isId ? 'Batch Armada' : 'Delivery Batches'}
          </Link>
          <button type="button" onClick={handleOpenReturn} className="btn btn-secondary">
            {isId ? 'Retur Cabang ke DC' : 'Branch Return to DC'}
          </button>
          <button type="button" onClick={handleOpenManual} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{isId ? 'Buat Transfer Manual' : 'New Manual Transfer'}</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      <StatGrid>
        <StatCard
          label={isId ? 'Total Dokumen Transfer' : 'Total Transfer Documents'}
          value={total}
          hint={isId ? `${transfers.length} termuat pada halaman ini` : `${transfers.length} loaded on this page`}
        />
        <StatCard label="Transfer OUT" value={totalOut} hint={isId ? 'Dokumen sisi gudang pengirim' : 'Sender warehouse documents'} />
        <StatCard label="Transfer IN" value={totalIn} hint={isId ? 'Dokumen sisi outlet penerima' : 'Receiving outlet documents'} />
        <StatCard
          label={isId ? 'Dalam Perjalanan' : 'In Transit'}
          value={totalInTransit}
          tone={totalInTransit > 0 ? 'warning' : 'neutral'}
          hint={isId ? `${totalReturns} dokumen retur` : `${totalReturns} return documents`}
        />
      </StatGrid>

      {/* Filter Card */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Direction Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            {[
              { id: 'ALL', label: isId ? 'Semua Transfer' : 'All Transfers' },
              { id: 'OUT', label: isId ? 'Transfer OUT (Pengirim)' : 'Transfer OUT (Sender)' },
              { id: 'IN', label: isId ? 'Transfer IN (Penerima)' : 'Transfer IN (Receiver)' },
              { id: 'RETURN', label: isId ? 'Retur Antar-Cabang' : 'Inter-Branch Returns' },
            ].map((tab) => {
              const isActive = directionFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setDirectionFilter(tab.id);
                    setPage(1);
                  }}
                  className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                  style={{
                    fontSize: '12px',
                    borderRadius: 'var(--radius-full)',
                    padding: '5px 14px',
                    fontWeight: isActive ? 700 : 500,
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search and Select Filters */}
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px' }}>
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={isId ? "Cari nomor dokumen (TRF/RET), nama gudang asal, tujuan, atau catatan..." : "Search document# (TRF/RET), origin/destination warehouse, notes..."}
                className="form-input"
              />
            </div>

            <div style={{ minWidth: '220px' }}>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="form-select"
              >
                <option value="ALL">{locale === 'id' ? "Semua Status Mutasi" : "All Transfer Statuses"}</option>
                <option value="READY_TO_DISPATCH">{locale === 'id' ? "Siap Kirim" : "Ready to Ship"}</option>
                <option value="IN_TRANSIT">{locale === 'id' ? "Dalam Perjalanan" : "In Transit"}</option>
                <option value="RECEIVED">{locale === 'id' ? "✓ Selesai Diterima" : "✓ Fully Received"}</option>
                <option value="WAITING_APPROVAL">{isId ? "Menunggu Validasi Retur" : "Awaiting Return Validation"}</option>
                <option value="CANCELLED">{locale === 'id' ? "Dibatalkan / Gagal Kirim" : "Cancelled / Delivery Failed"}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => fetchTransfers()}
              className="btn btn-secondary btn-sm"
            >
              {locale === 'id' ? "Muat Ulang" : "Reload"}
            </button>
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{isId ? 'Nomor Transfer' : 'Transfer Number'}</th>
              <th>{isId ? 'Arah' : 'Direction'}</th>
              <th>{isId ? 'Rute Gudang' : 'Warehouse Route'}</th>
              <th>Item</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>{isId ? 'Aksi' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '28px', marginBottom: '8px', animation: 'spin 1.5s infinite linear' }}>🔄</div>
                  <p style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '13px', margin: 0 }}>
                    {locale === 'id' ? "Memuat daftar transfer stok..." : "Loading stock transfers..."}
                  </p>
                </td>
              </tr>
            ) : transfers.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '36px', marginBottom: '8px' }}>📦</div>
                  <p style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '14px', marginBottom: '4px' }}>
                    {locale === 'id' ? "Tidak ada dokumen transfer yang cocok" : "No matching transfer documents"}
                  </p>
                  <p style={{ fontSize: '12px', margin: 0, color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Dokumen transfer otomatis diterbitkan saat Permintaan Barang disetujui DC, atau dapat dibuat manual melalui tombol di atas." : "Transfer documents are issued automatically when a Store Request is approved by the DC, or can be created manually with the button above."}
                  </p>
                </td>
              </tr>
            ) : (
              transfers.map((t) => {
                const totalQty = t.lines.reduce((acc, l) => acc + (Number(l.qtySent) || 0), 0);
                const totalReceived = t.lines.reduce((acc, l) => acc + (Number(l.qtyReceived) || 0), 0);
                const totalFailed = t.lines.reduce((acc, l) => acc + (Number(l.qtyFailed) || 0), 0);
                return (
                  <tr
                    key={t.id}
                    onClick={() => handleOpenDetail(t)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--brand-ocean)' }}>{t.transferNumber}</span>
                        {t.isReturnTransfer && <span className="badge badge-warning">{isId ? 'Retur' : 'Return'}</span>}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                        {t.requisition?.requisitionNumber
                          ? `Req ${t.requisition.requisitionNumber}`
                          : t.deliveryBatch?.batchNumber
                            ? `Batch ${t.deliveryBatch.batchNumber}`
                            : isId ? 'Transfer langsung' : 'Direct transfer'}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${t.direction === 'OUT' ? 'badge-primary' : 'badge-success'}`}>{t.direction}</span>
                    </td>
                    <td>
                      <div style={{ color: 'var(--text-main)', fontWeight: 500 }}>{t.fromWarehouse?.name || '-'}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)' }}>→ {t.toWarehouse?.name || '-'}</div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div>{t.lines.length} SKU · {totalQty.toLocaleString(isId ? 'id-ID' : 'en-US')}</div>
                      {['RECEIVED', 'PARTIALLY_RECEIVED'].includes(t.status) && (
                        <div style={{ fontSize: '11.5px', color: totalFailed > 0 ? 'var(--color-warning-text)' : 'var(--text-subtle)' }}>
                          {isId ? `${totalReceived} diterima` : `${totalReceived} received`}
                          {totalFailed > 0 ? (isId ? ` · ${totalFailed} gagal` : ` · ${totalFailed} failed`) : ''}
                        </div>
                      )}
                    </td>
                    <td>{renderStatusBadge(t.status, t.deliveryFailed)}</td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        size="sm"
                        align="right"
                        actions={[
                          {
                            label: isId ? 'Detail & Surat Jalan' : 'Details & Delivery Note',
                            icon: <span>👁️</span>,
                            onClick: () => handleOpenDetail(t),
                          },
                          ...(t.direction === 'OUT' && !t.isReturnTransfer && ['DRAFT', 'READY_TO_DISPATCH'].includes(t.status) ? [{
                            label: (locale === 'id' ? 'Kirim Sekarang (Dispatch OUT)' : 'Send Now (Dispatch OUT)'),
                            icon: <span>🚀</span>,
                            variant: 'primary' as const,
                            onClick: () => handleQuickDispatch(t),
                          }] : []),
                          ...(t.direction === 'IN' && !t.isReturnTransfer && ['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(t.status) ? [{
                            label: (locale === 'id' ? 'Validasi Terima Barang (Toko)' : 'Validate Goods Receipt (Store)'),
                            icon: <span>✓</span>,
                            variant: 'success' as const,
                            onClick: () => handleQuickReceive(t),
                          }] : []),
                          ...(t.direction === 'OUT' && !t.isReturnTransfer && ['DRAFT', 'READY_TO_DISPATCH'].includes(t.status) && !t.deliveryBatchId ? [{
                            label: (locale === 'id' ? 'Masukkan ke Batch Armada' : 'Add to Fleet Batch'),
                            icon: <span>🚚</span>,
                            onClick: () => handleQuickAssignBatch(t),
                          }] : []),
                          ...(t.direction === 'OUT' && t.status === 'IN_TRANSIT' && !t.deliveryFailed ? [{
                            label: (locale === 'id' ? 'Lapor Kendala / Gagal Kirim' : 'Report Issue / Delivery Failure'),
                            icon: <span>⚠️</span>,
                            variant: 'danger' as const,
                            onClick: () => handleQuickFailure(t),
                          }] : []),
                          ...(t.isReturnTransfer && t.direction === 'OUT' && t.status === 'WAITING_APPROVAL' ? [{
                            label: isId ? 'Validasi Keluar Retur (Toko)' : 'Validate Return Dispatch (Store)',
                            icon: <span>🛡️</span>,
                            variant: 'primary' as const,
                            onClick: () => handleQuickValidateReturnOut(t),
                          }] : []),
                          ...(t.isReturnTransfer && t.direction === 'IN' && t.status === 'IN_TRANSIT' ? [{
                            label: isId ? 'Validasi Terima Retur (DC)' : 'Validate Return Receipt (DC)',
                            icon: <span>🏢</span>,
                            variant: 'success' as const,
                            onClick: () => handleQuickValidateReturnIn(t),
                          }] : []),
                        ]}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setLimit(newSize);
            setPage(1);
          }}
          pageSizeOptions={[10, 25, 50, 100]}
          itemLabel="transfer"
        />
      </div>

      {/* =====================================================================
          MODAL 1: DETAIL TRANSFER & DUAL DOCUMENT ACTION INSPECTOR
         ===================================================================== */}
      <ModalPortal isOpen={isDetailOpen && Boolean(detailItem)} onClose={() => setIsDetailOpen(false)}>
        {detailItem && (
          <div
            className="modal-card modal-card-lg"
            style={{
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '92vh',
              padding: 0,
              overflow: 'hidden',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-xl)',
              color: 'var(--text-main)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="card-header no-print"
              style={{
                padding: '18px 24px',
                margin: 0,
                borderBottom: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {detailItem.transferNumber}
                  </span>
                  <span
                    className="badge"
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      background: detailItem.direction === 'OUT' ? 'var(--color-info-bg)' : 'var(--color-success-bg)',
                      color: detailItem.direction === 'OUT' ? 'var(--brand-ocean)' : 'var(--color-success-text)',
                      border: `1px solid ${detailItem.direction === 'OUT' ? 'rgba(37,99,235,0.2)' : 'var(--color-success-bg)'}`,
                    }}
                  >
                    {detailItem.direction === 'OUT' ? 'Dokumen Transfer OUT' : 'Dokumen Transfer IN'}
                  </span>
                  {renderStatusBadge(detailItem.status, detailItem.deliveryFailed)}
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                  Dibuat pada: {new Date(detailItem.createdAt).toLocaleString('id-ID')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-ghost btn-sm"
                style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="no-print" style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px', flex: 1 }}>
              {/* Linked Pair Notification Banner */}
              {detailItem.linkedTransfer && (
                <div
                  style={{
                    padding: '14px 18px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '12.5px',
                  }}
                >
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Dokumen Pasangan (Dual Document):" : "Paired Document (Dual Document):"} </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                      {detailItem.linkedTransfer.transferNumber}
                    </span>{' '}
                    ({detailItem.linkedTransfer.direction === 'OUT' ? (locale === 'id' ? 'Gudang Pengirim' : 'Sending Warehouse') : 'Toko Penerima'})
                  </div>
                  <div>
                    Status Pasangan: <b>{detailItem.linkedTransfer.status}</b>
                  </div>
                </div>
              )}

              {/* Failure Alert Banner / Penanda Pengirim & Penerima */}
              {(detailItem.deliveryFailed || detailItem.lines.some((l) => Number(l.qtyFailed) > 0)) && (
                <div
                  style={{
                    padding: '16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--color-danger-bg)',
                    border: '1px solid rgba(239,68,68,0.25)',
                    color: 'var(--color-danger-text)',
                    fontSize: '12.5px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{isId ? 'Penanda Barang: Ada Kendala / Gagal Kirim / Selisih Terima' : 'Item Marker: Issue / Delivery Failure / Receipt Discrepancy'}</span>
                  </div>
                  <div>{isId ? 'Alasan:' : 'Reason:'} {detailItem.failureReason || (isId ? 'Sebagian barang tidak diterima di gudang tujuan' : 'Some items were not received at destination warehouse')}</div>
                  {detailItem.failedAt && (
                    <div style={{ fontSize: '11px', opacity: 0.85 }}>
                      Waktu Pelaporan/Validasi: {new Date(detailItem.failedAt).toLocaleString('id-ID')}
                    </div>
                  )}
                  <div style={{ fontSize: '11.5px', marginTop: '2px', padding: '6px 10px', background: 'var(--color-danger-bg)', borderRadius: 'var(--radius-sm)' }}>
                    <strong>Penanda Pihak Pengirim ({detailItem.fromWarehouse?.name}):</strong> Qty barang yang gagal/selisih otomatis dicatat untuk diretur, dan saldo fisik inventaris gudang pengirim telah disesuaikan/direverse.
                  </div>
                </div>
              )}

              {/* Origin and Destination Details */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '16px',
                  padding: '16px 18px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '12.5px',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>
                    {locale === 'id' ? "Gudang Asal (Pengirim)" : "Origin Warehouse (Sender)"}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--text-main)', marginTop: '4px' }}>
                    {detailItem.fromWarehouse?.name}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 600, marginTop: '2px' }}>
                    Outlet: {warehouses.find((w) => w.id === detailItem.fromWarehouseId)?.outlet?.name || detailItem.fromWarehouse?.code}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '1px' }}>
                    Kode Gudang: {detailItem.fromWarehouse?.code}
                  </div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>
                    {locale === 'id' ? "Gudang Tujuan (Penerima)" : "Destination Warehouse (Receiver)"}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--text-main)', marginTop: '4px' }}>
                    {detailItem.toWarehouse?.name}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 600, marginTop: '2px' }}>
                    Outlet: {warehouses.find((w) => w.id === detailItem.toWarehouseId)?.outlet?.name || detailItem.toWarehouse?.code}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '1px' }}>
                    Kode Gudang: {detailItem.toWarehouse?.code}
                  </div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>
                    Waktu Keberangkatan
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '4px' }}>
                    {detailItem.dispatchDate ? (
                      <span style={{ color: 'var(--brand-ocean)', fontWeight: 700 }}>
                        {new Date(detailItem.dispatchDate).toLocaleString('id-ID')}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Belum Berangkat" : "Not Departed"}</span>
                    )}
                  </div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>
                    {locale === 'id' ? "Waktu Penerimaan" : "Received At"}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '13px', marginTop: '4px' }}>
                    {detailItem.receiveDate ? (
                      <span style={{ color: 'var(--color-success-text, #10b981)', fontWeight: 700 }}>
                        {new Date(detailItem.receiveDate).toLocaleString('id-ID')}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Belum Diterima" : "Not Received"}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{locale === 'id' ? "Rincian Barang Fisik" : "Physical Goods Details"}</span>
                  </h3>
                  <span className="badge badge-secondary" style={{ fontSize: '11px' }}>
                    {detailItem.lines.length} Baris SKU
                  </span>
                </div>

                <div className="table-container" style={{ margin: 0 }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: '36px', textAlign: 'center' }}>#</th>
                        <th>{isId ? 'Produk & SKU' : 'Product & SKU'}</th>
                        <th>{isId ? 'Varian' : 'Variant'}</th>
                        <th>Lot / Batch</th>
                        <th style={{ width: '90px', textAlign: 'center' }}>{isId ? 'Qty Dikirim' : 'Sent Qty'}</th>
                        <th style={{ width: '100px', textAlign: 'center' }}>{isId ? 'Qty Diterima' : 'Received Qty'}</th>
                        <th style={{ width: '130px', textAlign: 'center' }}>{isId ? "Qty Gagal & Retur" : "Failed & Returned Qty"}</th>
                        <th style={{ width: '130px', textAlign: 'center' }}>{isId ? 'Status Baris' : 'Line Status'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailItem.lines.map((line, idx) => {
                        const isReceivedState = ['RECEIVED', 'PARTIALLY_RECEIVED'].includes(detailItem.status);
                        const hasFailed = Number(line.qtyFailed) > 0;
                        const isFull = isReceivedState && Number(line.qtyReceived) === Number(line.qtySent) && !hasFailed;

                        return (
                          <tr key={line.id}>
                            <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{idx + 1}</td>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{line.product?.name}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{line.product?.sku}</div>
                            </td>
                            <td>
                              {line.variant ? (
                                <span style={{ fontWeight: 700, color: 'var(--color-warning-text)' }}>
                                  {line.variant.variantName}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>-</span>
                              )}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>
                              {line.lot ? `Lot #${line.lot.lotNumber}` : <span style={{ color: 'var(--text-muted)' }}>-</span>}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-main)', fontSize: '13px' }}>
                              {line.qtySent}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {isReceivedState ? (
                                <span
                                  className="badge badge-success"
                                  style={{ fontWeight: 700, fontSize: '12px' }}
                                >
                                  ✓ {line.qtyReceived || 0}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>-</span>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {hasFailed ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                                  <span className="badge badge-danger" style={{ fontWeight: 700, fontSize: '11px' }}>
                                    {line.qtyFailed} pcs
                                  </span>
                                  {line.failureReason && (
                                    <span style={{ fontSize: '10px', color: 'var(--color-danger-text)', fontStyle: 'italic' }}>
                                      "{line.failureReason}"
                                    </span>
                                  )}
                                  <span style={{ fontSize: '9.5px', color: 'var(--text-muted)' }}>
                                    Diretur ke pengirim
                                  </span>
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>0</span>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {isFull && (
                                <span className="badge badge-success" style={{ fontSize: '10.5px' }}>
                                  {locale === 'id' ? "✓ Diterima Penuh" : "✓ Fully Received"}
                                </span>
                              )}
                              {isReceivedState && hasFailed && Number(line.qtyReceived) > 0 && (
                                <span className="badge badge-warning" style={{ fontSize: '10.5px' }}>
                                  {locale === 'id' ? "Terima Sebagian" : "Partially Received"}
                                </span>
                              )}
                              {isReceivedState && hasFailed && Number(line.qtyReceived) === 0 && (
                                <span className="badge badge-danger" style={{ fontSize: '10.5px' }}>
                                  {locale === 'id' ? "Ditolak Total" : "Fully Rejected"}
                                </span>
                              )}
                              {detailItem.status === 'IN_TRANSIT' && (
                                <span className="badge badge-info" style={{ fontSize: '10.5px' }}>
                                  Dalam Perjalanan
                                </span>
                              )}
                              {['DRAFT', 'READY_TO_DISPATCH', 'WAITING_APPROVAL'].includes(detailItem.status) && (
                                <span className="badge badge-secondary" style={{ fontSize: '10.5px' }}>
                                  {locale === 'id' ? "Menunggu Kirim" : "Awaiting Dispatch"}
                                </span>
                              )}
                              {detailItem.status === 'CANCELLED' && (
                                <span className="badge badge-danger" style={{ fontSize: '10.5px' }}>
                                  {locale === 'id' ? "Dibatalkan" : "Cancelled"}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div
              style={{
                padding: '16px 24px',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                background: 'var(--bg-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsDetailOpen(false)}
                  className="btn btn-secondary"
                >
                  {isId ? 'Tutup' : 'Close'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  {isId ? 'Cetak Surat Jalan (A4)' : 'Print Transfer Note (A4)'}
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                {/* 1. Transfer OUT Actions */}
                {detailItem.direction === 'OUT' && !detailItem.isReturnTransfer && (
                  <>
                    {/* Add to batch if ready and not yet in batch */}
                    {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && !detailItem.deliveryBatchId && (
                      <button
                        type="button"
                        onClick={() => setIsAssignBatchModalOpen(true)}
                        className="btn btn-secondary"
                      >
                        {locale === 'id' ? "Masukkan ke Batch Armada" : "Add to Fleet Batch"}
                      </button>
                    )}

                    {/* Dispatch Transfer OUT */}
                    {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleDispatch}
                        className="btn btn-primary"
                        style={{ fontWeight: 700 }}
                      >
                        {locale === 'id' ? "Kirim Sekarang (Dispatch OUT)" : "Dispatch Now (Dispatch OUT)"}
                      </button>
                    )}

                    {/* Report Failure if In Transit */}
                    {detailItem.status === 'IN_TRANSIT' && !detailItem.deliveryFailed && (
                      <button
                        type="button"
                        onClick={handleOpenFailureModal}
                        className="btn btn-danger"
                      >
                        {locale === 'id' ? "Lapor Gagal Kirim" : "Report Delivery Failure"}
                      </button>
                    )}
                  </>
                )}

                {/* 2. Transfer IN Actions */}
                {detailItem.direction === 'IN' && !detailItem.isReturnTransfer && (
                  <>
                    {['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(detailItem.status) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleReceive}
                        className="btn btn-primary"
                        style={{ background: 'var(--color-success)', borderColor: 'var(--color-success)', fontWeight: 700 }}
                      >
                        {locale === 'id' ? "✓ Validasi Terima Barang (Toko)" : "✓ Validate Goods Receipt (Store)"}
                      </button>
                    )}
                  </>
                )}

                {/* 3. Retur Antar-Cabang Dual Validation Actions */}
                {detailItem.isReturnTransfer && (
                  <>
                    {detailItem.direction === 'OUT' && detailItem.status === 'WAITING_APPROVAL' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleValidateReturnOut}
                        className="btn btn-primary"
                        style={{ fontWeight: 700 }}
                      >
                        {locale === 'id' ? "Validasi Keluar Retur (Toko)" : "Validate Return Dispatch (Store)"}
                      </button>
                    )}

                    {detailItem.direction === 'IN' && detailItem.status === 'IN_TRANSIT' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleValidateReturnIn}
                        className="btn btn-primary"
                        style={{ background: 'var(--color-success)', borderColor: 'var(--color-success)', fontWeight: 700 }}
                      >
                        {locale === 'id' ? "Validasi Terima Retur (DC)" : "Validate Return Receipt (DC)"}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* DEDICATED OFFICIAL A4 SURAT JALAN / BUKTI MUTASI TRANSFER STOK (PRINT ONLY) */}
            <div className="printable-a4 print-only" style={{ display: 'none', background: '#ffffff', color: '#000000', padding: '16px' }}>
              {/* Header / Kop */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2.5px solid #000', paddingBottom: '10px', marginBottom: '14px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 2px', textTransform: 'uppercase' }}>
                    {detailItem.fromWarehouse?.name || 'SURAT JALAN TRANSFER INVENTARIS'}
                  </h2>
                  <p style={{ margin: 0, fontSize: '9pt', color: 'var(--text-muted)' }}>
                    Gudang Pengirim: <b>{detailItem.fromWarehouse?.name}</b> ({detailItem.fromWarehouse?.code})
                  </p>
                  <p style={{ margin: 0, fontSize: '8.5pt', color: 'var(--text-muted)' }}>
                    Waktu Cetak: {new Date().toLocaleString(isId ? 'id-ID' : 'en-US')}
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '17px', fontWeight: 700, letterSpacing: '0.5px' }}>
                    {isId ? 'SURAT JALAN & TRANSFER STOK' : 'STOCK TRANSFER NOTE'}
                  </div>
                  <div style={{ fontSize: '11pt', fontWeight: 700, fontFamily: 'monospace', marginTop: '2px' }}>
                    NO: {detailItem.transferNumber}
                  </div>
                  <div style={{ fontSize: '8.5pt', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Tipe: <b style={{ textTransform: 'uppercase' }}>{detailItem.direction === 'OUT' ? 'TRANSFER KELUAR (OUT)' : 'TRANSFER MASUK (IN)'}</b> | Status: <b>{detailItem.status}</b>
                  </div>
                </div>
              </div>

              {/* Info Details Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', background: 'var(--bg-card-subtle)', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '10px 14px', marginBottom: '14px', fontSize: '9pt' }}>
                <div>
                  <div style={{ marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Gudang Asal (Pengirim):" : "Origin Warehouse (Sender):"} </span>
                    <b>{detailItem.fromWarehouse?.name} ({detailItem.fromWarehouse?.code})</b>
                  </div>
                  <div style={{ marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Gudang Tujuan (Penerima):" : "Destination Warehouse (Receiver):"} </span>
                    <b>{detailItem.toWarehouse?.name} ({detailItem.toWarehouse?.code})</b>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Dibuat Oleh:" : "Created By:"} </span>
                    <b>{detailItem.createdBy?.displayName || '-'}</b>
                  </div>
                </div>
                <div>
                  <div style={{ marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Tanggal Dibuat:" : "Created At:"} </span>
                    <b>{new Date(detailItem.createdAt).toLocaleDateString(isId ? 'id-ID' : 'en-US')}</b>
                  </div>
                  <div style={{ marginBottom: '4px' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Armada / Batch:" : "Fleet / Batch:"} </span>
                    <b>{detailItem.deliveryBatch ? `${detailItem.deliveryBatch.batchNumber} (${detailItem.deliveryBatch.vehicleNumber} - ${detailItem.deliveryBatch.driverName})` : (isId ? 'Pengiriman Langsung / Internal' : 'Direct / Internal')}</b>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Catatan:" : "Notes:"} </span>
                    <span>{detailItem.notes || '-'}</span>
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9pt', marginBottom: '16px' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-card-subtle)', borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
                    <th style={{ padding: '6px 8px', textAlign: 'center', width: '35px' }}>No</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left', width: '130px' }}>{isId ? 'Kode / SKU' : 'Code / SKU'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>{isId ? 'Nama Produk & Varian' : 'Product & Variant'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left', width: '120px' }}>{isId ? 'Lot & Exp' : 'Lot & Exp'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '70px' }}>{isId ? 'Qty Kirim' : 'Sent Qty'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '70px' }}>{isId ? 'Qty Terima' : 'Received Qty'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '70px' }}>{isId ? 'Qty Gagal' : 'Failed Qty'}</th>
                  </tr>
                </thead>
                <tbody>
                  {detailItem.lines.map((ln, idx) => (
                    <tr key={ln.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 8px', textAlign: 'center' }}>{idx + 1}</td>
                      <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>
                        {ln.variant?.sku || ln.product?.sku || '-'}
                      </td>
                      <td style={{ padding: '6px 8px' }}>
                        <b>{ln.product?.name}</b>
                        {ln.variant && <div style={{ fontSize: '8pt', color: 'var(--text-muted)' }}>Varian: {ln.variant.variantName}</div>}
                      </td>
                      <td style={{ padding: '6px 8px', fontSize: '8.5pt' }}>
                        {ln.lot ? (
                          <>
                            <b>{ln.lot.lotNumber}</b>
                            {ln.lot.expiryDate && (
                              <div style={{ color: 'var(--text-muted)' }}>
                                Exp: {new Date(ln.lot.expiryDate).toLocaleDateString(isId ? 'id-ID' : 'en-US')}
                              </div>
                            )}
                          </>
                        ) : (
                          <span style={{ color: 'var(--text-subtle)' }}>-</span>
                        )}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>
                        {Number(ln.qtySent).toLocaleString(isId ? 'id-ID' : 'en-US')} {ln.product?.baseUom?.name || ''}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                        {ln.qtyReceived !== null && ln.qtyReceived !== undefined ? Number(ln.qtyReceived).toLocaleString(isId ? 'id-ID' : 'en-US') : '-'}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: ln.qtyFailed ? 'var(--color-danger-text)' : 'var(--text-muted)' }}>
                        {ln.qtyFailed ? Number(ln.qtyFailed).toLocaleString(isId ? 'id-ID' : 'en-US') : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: '1.5px solid #000', fontWeight: 700 }}>
                    <td colSpan={4} style={{ padding: '8px', textAlign: 'right' }}>{locale === 'id' ? "TOTAL BARANG:" : "TOTAL ITEMS:"}</td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>
                      {detailItem.lines.reduce((acc, curr) => acc + Number(curr.qtySent || 0), 0).toLocaleString(isId ? 'id-ID' : 'en-US')}
                    </td>
                    <td style={{ padding: '8px', textAlign: 'right' }}>
                      {detailItem.lines.reduce((acc, curr) => acc + Number(curr.qtyReceived || 0), 0).toLocaleString(isId ? 'id-ID' : 'en-US')}
                    </td>
                    <td style={{ padding: '8px', textAlign: 'right', color: 'var(--color-danger-text)' }}>
                      {detailItem.lines.reduce((acc, curr) => acc + Number(curr.qtyFailed || 0), 0).toLocaleString(isId ? 'id-ID' : 'en-US')}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* 3 Signature Blocks */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '20px', marginTop: '24px', textAlign: 'center', fontSize: '9pt' }}>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '50px' }}>{locale === 'id' ? "Diserahkan Oleh (Gudang Asal)" : "Handed Over By (Origin Warehouse)"}</div>
                  <div style={{ borderTop: '1px solid #000', paddingTop: '4px', width: '80%', margin: '0 auto' }}>
                    ( {detailItem.createdBy?.displayName || (locale === 'id' ? 'Petugas Gudang' : 'Warehouse Staff')} )
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '50px' }}>{locale === 'id' ? "Dibawa Oleh (Sopir / Kurir)" : "Carried By (Driver / Courier)"}</div>
                  <div style={{ borderTop: '1px solid #000', paddingTop: '4px', width: '80%', margin: '0 auto' }}>
                    ( {detailItem.deliveryBatch?.driverName || 'Sopir / Kurir'} )
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '50px' }}>{locale === 'id' ? "Diterima Oleh (Gudang Tujuan)" : "Received By (Destination Warehouse)"}</div>
                  <div style={{ borderTop: '1px solid #000', paddingTop: '4px', width: '80%', margin: '0 auto' }}>
                    ( ........................................ )
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: LAPOR GAGAL KIRIM (DELIVERY FAILURE)
         ===================================================================== */}
      <ModalPortal isOpen={isFailureModalOpen} onClose={() => !submitting && setIsFailureModalOpen(false)}>
        <div
          className="modal-card"
          style={{
            width: '100%',
            maxWidth: '560px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            padding: 0,
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-xl)',
            color: 'var(--text-main)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            className="card-header"
            style={{
              padding: '16px 20px',
              margin: 0,
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-danger-bg)',
                  color: 'var(--color-danger-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  flexShrink: 0,
                }}
              >
                ⚠️
              </div>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-danger-text)', margin: 0 }}>
                  {locale === 'id' ? "Lapor Kendala Pengiriman (Gagal Kirim)" : "Report Delivery Issue (Delivery Failed)"}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                  {locale === 'id' ? "Stok DC otomatis disesuaikan sesuai laporan kendala." : "DC stock is adjusted automatically according to the issue report."}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsFailureModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 10px', height: '32px', minHeight: 'unset' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
            {formError && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--color-danger-bg)',
                  border: '1px solid rgba(239,68,68,0.25)',
                  color: 'var(--color-danger-text)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="failureMode"
                    checked={isFullFailure}
                    onChange={() => setIsFullFailure(true)}
                  />
                  {locale === 'id' ? "Gagal Kirim Total (Seluruh Pengiriman Dibatalkan)" : "Total Delivery Failure (Entire Shipment Cancelled)"}
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="failureMode"
                    checked={!isFullFailure}
                    onChange={() => setIsFullFailure(false)}
                  />
                  {locale === 'id' ? "Gagal Kirim Parsial (Sebagian Item Rusak / Hilang)" : "Partial Delivery Failure (Some Items Damaged / Lost)"}
                </label>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                  {locale === 'id' ? "Alasan Kendala Pengiriman Wajib *" : "Delivery Issue Reason Required *"}
                </label>
                <textarea
                  rows={3}
                  value={failureReason}
                  onChange={(e) => setFailureReason(e.target.value)}
                  placeholder={isId ? "Contoh: Armada mengalami kendala mesin / barang basah / toko tutup..." : "e.g.: Vehicle breakdown / wet packages / store closed..."}
                  className="form-input"
                  style={{ width: '100%', fontSize: '13px' }}
                />
              </div>

              {/* Partial breakdown */}
              {!isFullFailure && detailItem && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
                  <label style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-main)' }}>
                    {locale === 'id' ? "Input Kuantitas Gagal per Baris:" : "Enter Failed Quantity per Row:"}
                  </label>
                  <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                    {detailItem.lines.map((l) => (
                      <div
                        key={l.id}
                        style={{
                          padding: '10px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '12.5px',
                          borderBottom: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600 }}>{l.product?.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Dikirim: {l.qtySent} pcs</div>
                        </div>
                        <div style={{ width: '100px' }}>
                          <input
                            type="number"
                            min="0"
                            max={l.qtySent}
                            value={partialFailureLines[l.id]?.qty || 0}
                            onChange={(e) => {
                              const val = Math.min(l.qtySent, Math.max(0, Number(e.target.value)));
                              setPartialFailureLines((prev) => ({
                                ...prev,
                                [l.id]: { qty: val, reason: prev[l.id]?.reason || '' },
                              }));
                            }}
                            className="form-input"
                            style={{ width: '100%', textAlign: 'center', fontWeight: 700, color: 'var(--color-danger-text)' }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '16px 20px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '12px',
              background: 'var(--bg-surface)',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsFailureModalOpen(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitFailure}
              className="btn btn-danger"
              style={{ fontWeight: 700 }}
            >
              {submitting ? 'Memproses...' : (locale === 'id' ? 'Konfirmasi Lapor Gagal Kirim' : 'Confirm Delivery Failure Report')}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: MASUKKAN KE BATCH ARMADA
         ===================================================================== */}
      <ModalPortal isOpen={isAssignBatchModalOpen} onClose={() => setIsAssignBatchModalOpen(false)}>
        <div
          className="modal-card"
          style={{
            width: '100%',
            maxWidth: '500px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            padding: 0,
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-xl)',
            color: 'var(--text-main)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            className="card-header"
            style={{
              padding: '16px 20px',
              margin: 0,
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                {locale === 'id' ? "Masukkan Dokumen OUT ke Batch Armada" : "Add OUT Document to Fleet Batch"}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                {locale === 'id' ? "Pilih batch armada pengiriman aktif yang sedang dalam persiapan muat" : "Select an active fleet delivery batch currently in loading preparation"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAssignBatchModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 10px', height: '32px', minHeight: 'unset' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--color-danger-bg)',
                  border: '1px solid rgba(239,68,68,0.25)',
                  color: 'var(--color-danger-text)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                {locale === 'id' ? "Pilih Batch Armada Aktif *" : "Select Active Fleet Batch *"}
              </label>
              <select
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="form-select"
                style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
              >
                <option value="">{isId ? "-- Pilih Batch Armada Aktif --" : "-- Select Active Delivery Batch --"}</option>
                {activeBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchNumber} - {b.vehicleNumber} ({b.driverName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '16px 20px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '12px',
              background: 'var(--bg-surface)',
            }}
          >
            <button
              type="button"
              onClick={() => setIsAssignBatchModalOpen(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting || !selectedBatchId}
              onClick={handleAssignToBatch}
              className="btn btn-primary"
              style={{ fontWeight: 700 }}
            >
              {locale === 'id' ? "Simpan ke Batch" : "Save to Batch"}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          MODAL 4: FORM TRANSFER STOK MANUAL (OUTLET -> GUDANG)
         ===================================================================== */}
      <ModalPortal isOpen={isManualModalOpen} onClose={() => !submitting && setIsManualModalOpen(false)}>
        <div
          className="modal-card modal-card-lg"
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '92vh',
            padding: 0,
            overflow: 'hidden',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-xl)',
            color: 'var(--text-main)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            className="card-header"
            style={{
              padding: '18px 24px',
              margin: 0,
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '17px', fontWeight: 700, margin: 0 }}>{locale === 'id' ? "Buat Dokumen Transfer Stok Manual" : "Create Manual Stock Transfer"}</h2>
                <span className="badge badge-primary" style={{ fontSize: '11px' }}>Dual Document OUT/IN</span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                {locale === 'id' ? "Pindahkan stok antar-outlet atau antar-gudang cabang dengan hierarki pemilihan outlet terlebih dahulu." : "Move stock between outlets or warehouses, choosing the outlet first."}
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsManualModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px', flex: 1 }}>
            {/* Hierarchical Outlet & Warehouse Selection */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
              {/* Box Asal */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px', color: 'var(--brand-ocean)' }}>
                  <span>{isId ? "Cabang & Gudang Asal (Pengirim)" : "Origin Branch & Warehouse (Sender)"}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Outlet Asal (Mengikuti Header Aktif) *" : "Origin Outlet (Follows Active Header) *"}
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                      minHeight: '38px',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '13px' }}>
                      {outlets.find((o) => o.id === manualFromOutletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                      {locale === 'id' ? "Otomatis" : "Automatic"}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Gudang Asal *" : "Origin Warehouse *"}
                  </label>
                  <select
                    value={manualFromWhId}
                    onChange={(e) => {
                      const nextWhId = e.target.value;
                      setManualFromWhId(nextWhId);
                      if (manualFromOutletId === manualToOutletId && manualToWhId === nextWhId) {
                        const altWh = warehouses.filter((w) => w.outletId === manualToOutletId).find((w) => w.id !== nextWhId)?.id || '';
                        setManualToWhId(altWh);
                      }
                    }}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  >
                    {warehouses
                      .filter((w) => w.outletId === manualFromOutletId)
                      .map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.isDistributionCenter ? '[DC] ' : ''}{wh.name} ({wh.code})
                        </option>
                      ))}
                  </select>
                  {warehouses.filter((w) => w.outletId === manualFromOutletId).length === 0 && (
                    <span style={{ fontSize: '11px', color: 'var(--color-danger-text)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? "Belum ada gudang terdaftar pada outlet ini." : "No warehouse registered for this outlet yet."}
                    </span>
                  )}
                </div>
              </div>

              {/* Box Tujuan */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px', color: 'var(--color-success-text, #10b981)' }}>
                  <span>{isId ? "Cabang & Gudang Tujuan (Penerima)" : "Destination Branch & Warehouse (Receiver)"}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    Outlet Tujuan *
                  </label>
                  <select
                    value={manualToOutletId}
                    onChange={(e) => {
                      const nextOutletId = e.target.value;
                      setManualToOutletId(nextOutletId);
                      const filteredWhs = warehouses.filter((w) => w.outletId === nextOutletId);
                      const altWh = filteredWhs.find((w) => w.id !== manualFromWhId)?.id || filteredWhs[0]?.id || '';
                      setManualToWhId(altWh);
                    }}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  >
                    {checkedOutlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Gudang Tujuan *" : "Destination Warehouse *"}
                  </label>
                  <select
                    value={manualToWhId}
                    onChange={(e) => setManualToWhId(e.target.value)}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  >
                    {warehouses
                      .filter((w) => w.outletId === manualToOutletId)
                      .map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.isDistributionCenter ? '[DC] ' : ''}{wh.name} ({wh.code})
                        </option>
                      ))}
                  </select>
                  {warehouses.filter((w) => w.outletId === manualToOutletId).length === 0 && (
                    <span style={{ fontSize: '11px', color: 'var(--color-danger-text)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? "Belum ada gudang terdaftar pada outlet ini." : "No warehouse registered for this outlet yet."}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {manualFromOutletId === manualToOutletId && (
              <div style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--color-info-bg)', border: '1px solid var(--border-subtle)', color: 'var(--color-info-text)', fontSize: '11.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>ℹ️</span>
                <span>{isId ? "Transfer internal antar-gudang pada cabang yang sama (misal: pemindahan dari gudang penyimpanan ke gudang display/toko)." : "Internal transfer between warehouses at the same branch (e.g. storage to display)."}</span>
              </div>
            )}

            {manualFromWhId && manualToWhId && manualFromWhId === manualToWhId && (
              <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--color-danger-bg)', border: '1px solid rgba(239,68,68,0.25)', color: 'var(--color-danger-text)', fontSize: '12px', fontWeight: 600 }}>
                {locale === 'id' ? "Gudang asal dan gudang tujuan tidak boleh sama. Harap pilih gudang yang berbeda (misal: dari Gudang Penyimpanan ke Gudang Display/Toko)." : "Origin and destination warehouses cannot be the same. Please choose a different warehouse (e.g. from Storage Warehouse to Display/Store Warehouse)."}
              </div>
            )}

            {/* Catatan Transfer */}
            <div>
              <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                {locale === 'id' ? "Catatan / Keterangan Transfer (Opsional)" : "Transfer Notes (Optional)"}
              </label>
              <input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder={locale === 'id' ? "Contoh: Pemenuhan stok mendesak akhir pekan..." : "Example: Urgent weekend stock replenishment..."}
                className="form-input"
                style={{ width: '100%', fontSize: '13px' }}
              />
            </div>

            {/* Item Lines Container */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{locale === 'id' ? "Baris Produk yang Ditransfer" : "Product Rows to Transfer"}</span>
                  <span className="badge badge-secondary" style={{ fontSize: '11px' }}>
                    {manualLines.length} Item
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setManualLines((prev) => [...prev, { productId: '', variantId: '', lotId: '', qtySent: 1 }])}
                  className="btn btn-secondary btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
                >
                  <span>{locale === 'id' ? "+ Tambah Baris" : "+ Add Row"}</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {manualLines.map((line, idx) => {
                  const prod = products.find((p) => p.id === line.productId);
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-canvas)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        position: 'relative',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </span>

                        <div style={{ flex: 1 }}>
                          <select
                            value={line.productId}
                            onChange={(e) => {
                              handleProductChangeOnLine(idx, e.target.value, true);
                            }}
                            className="form-select"
                            style={{ width: '100%', fontSize: '13px' }}
                          >
                            <option value="">{isId ? "-- Pilih Produk / SKU --" : "-- Select Product / SKU --"}</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku}) {p.isLotTracked ? (locale === 'id' ? '[Wajib Lot]' : '[Lot Required]') : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div style={{ flexShrink: 0 }}>
                          <QuantityWithUomInput
                            productId={line.productId}
                            products={products}
                            qty={line.qtySent}
                            selectedUomId={line.uomId}
                            min={1}
                            onChangeQty={(val) => {
                              setManualLines((prev) => {
                                const updated = [...prev];
                                const cur = updated[idx];
                                if (cur) {
                                  cur.qtySent = Math.max(1, Number(val) || 1);
                                }
                                return updated;
                              });
                            }}
                            onChangeUom={(newUomId, newRatio) => {
                              setManualLines((prev) => {
                                const updated = [...prev];
                                const cur = updated[idx];
                                if (cur) {
                                  const prod = products.find((p) => p.id === cur.productId);
                                  const oldRatio = (cur as any).uomRatio || (prod?.uomConversions?.find((c: any) => c.fromUomId === cur.uomId)?.conversionRatio) || 1;
                                  const targetRatio = newRatio || (prod?.uomConversions?.find((c: any) => c.fromUomId === newUomId)?.conversionRatio) || 1;
                                  if (cur.qtySent && oldRatio !== targetRatio) {
                                    const baseQty = cur.qtySent * oldRatio;
                                    cur.qtySent = Math.max(1, Math.round(baseQty / targetRatio));
                                  }
                                  cur.uomId = newUomId;
                                  (cur as any).uomRatio = targetRatio;
                                }
                                return updated;
                              });
                            }}
                            size="sm"
                          />
                        </div>

                        {manualLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setManualLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="btn btn-ghost btn-sm"
                            title={locale === 'id' ? "Hapus Baris" : "Remove Row"}
                            style={{ color: 'var(--color-danger-text)', padding: '6px 8px' }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                          </button>
                        )}
                      </div>

                      {prod?.hasVariants && (
                        <div style={{ paddingLeft: '34px' }}>
                          <div style={{ padding: '8px 12px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-warning-text)' }}>
                              {locale === 'id' ? "Pilih Varian *:" : "Select Variant *:"}
                            </span>
                            <select
                              value={line.variantId || ''}
                              onChange={(e) => {
                                handleVariantChangeOnLine(idx, e.target.value, true);
                              }}
                              className="form-select"
                              style={{ flex: 1, fontSize: '12px' }}
                            >
                              <option value="">{isId ? "-- Pilih Varian Wajib --" : "-- Select Required Variant --"}</option>
                              {prod.variants?.map((v: any) => (
                                <option key={v.id} value={v.id}>
                                  {v.variantName} ({v.sku})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {prod?.isLotTracked && (
                        <div style={{ paddingLeft: '34px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <div
                            style={{
                              padding: '10px 14px',
                              background: 'var(--bg-surface)',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--border-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                                  {locale === 'id' ? "Nomor Lot / Batch *:" : "Lot / Batch Number *:"}
                                </span>
                                {line.autoPolicy && !line.isCustomLot && line.lotId && (
                                  <span
                                    className="badge badge-success"
                                    style={{ fontSize: '10.5px', padding: '2px 6px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                    title={`Terpilih otomatis berdasarkan strategi alokasi ${line.autoPolicy}`}
                                  >
                                    <span>Terpilih Otomatis ({line.autoPolicy})</span>
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setManualLines((prev) => {
                                    const updated = [...prev];
                                    const cur = updated[idx];
                                    if (cur) {
                                      cur.isCustomLot = !cur.isCustomLot;
                                      if (cur.isCustomLot) {
                                        cur.lotId = '';
                                        cur.newLotNumber = cur.newLotNumber || '';
                                      } else {
                                        const cacheKey = `${manualFromWhId}_${cur.productId}_${cur.variantId || 'all'}`;
                                        const lots = lotCache[cacheKey] || [];
                                        const auto = getAutoLotForProduct(lots, prod);
                                        cur.lotId = auto.lotId;
                                        cur.autoPolicy = auto.autoPolicy;
                                      }
                                    }
                                    return updated;
                                  });
                                }}
                                className="btn btn-ghost btn-sm"
                                style={{ fontSize: '11px', padding: '2px 6px', textDecoration: 'underline', color: 'var(--color-primary)' }}
                              >
                                {line.isCustomLot ? (locale === 'id' ? '← Pilih Lot yang Ada di Gudang' : '← Select Existing Lot in Warehouse') : (locale === 'id' ? 'Input Nomor Lot Baru' : 'Enter New Lot Number')}
                              </button>
                            </div>

                            {line.isCustomLot ? (
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
                                <div>
                                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                                    {locale === 'id' ? "Nomor Lot Baru *" : "New Lot Number *"}
                                  </label>
                                  <input
                                    type="text"
                                    value={line.newLotNumber || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setManualLines((prev) => {
                                        const updated = [...prev];
                                        if (updated[idx]) updated[idx].newLotNumber = val;
                                        return updated;
                                      });
                                    }}
                                    placeholder={locale === 'id' ? "Contoh: LOT-2026-X1" : "Example: LOT-2026-X1"}
                                    className="form-input"
                                    style={{ width: '100%', fontSize: '12px' }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                                    {locale === 'id' ? "Tanggal Kedaluwarsa (Opsional)" : "Expiry Date (Optional)"}
                                  </label>
                                  <input
                                    type="date"
                                    value={line.newLotExpiryDate || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setManualLines((prev) => {
                                        const updated = [...prev];
                                        if (updated[idx]) updated[idx].newLotExpiryDate = val;
                                        return updated;
                                      });
                                    }}
                                    className="form-input"
                                    style={{ width: '100%', fontSize: '12px' }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div>
                                {(() => {
                                  const cacheKey = `${manualFromWhId}_${line.productId}_${line.variantId || 'all'}`;
                                  const lots = lotCache[cacheKey] || [];
                                  const isLoading = loadingLots[cacheKey];
                                  const selectedLot = lots.find((l) => l.id === line.lotId);
                                  const isExceedingStock = selectedLot && line.qtySent > (selectedLot.qtyAvailable ?? selectedLot.qtyOnHand);

                                  return (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                      <select
                                        value={line.lotId || ''}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          if (val === '__NEW__') {
                                            setManualLines((prev) => {
                                              const updated = [...prev];
                                              if (updated[idx]) {
                                                updated[idx].isCustomLot = true;
                                                updated[idx].lotId = '';
                                              }
                                              return updated;
                                            });
                                          } else {
                                            setManualLines((prev) => {
                                              const updated = [...prev];
                                              if (updated[idx]) {
                                                updated[idx].lotId = val;
                                                updated[idx].autoPolicy = undefined;
                                              }
                                              return updated;
                                            });
                                          }
                                        }}
                                        className="form-select"
                                        style={{ width: '100%', fontSize: '12.5px', fontWeight: 600 }}
                                        disabled={isLoading}
                                      >
                                        <option value="">{isLoading ? (locale === 'id' ? 'Memuat daftar lot...' : 'Loading lots...') : (locale === 'id' ? '-- Pilih Nomor Lot --' : '-- Select Lot Number --')}</option>
                                        {lots.map((l) => {
                                          const avail = l.qtyAvailable ?? l.qtyOnHand;
                                          const expStr = l.expiryDate ? ` | Exp: ${new Date(l.expiryDate).toLocaleDateString('id-ID')}` : '';
                                          return (
                                            <option key={l.id} value={l.id}>
                                              Lot #{l.lotNumber} (Tersedia: {avail} pcs{expStr})
                                            </option>
                                          );
                                        })}
                                        <option value="__NEW__">{locale === 'id' ? "+ Masukkan Nomor Lot Baru (Lot Manual)..." : "+ Enter New Lot Number (Manual Lot)..."}</option>
                                      </select>

                                      {selectedLot && (
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
                                          <span>
                                            Stok Tersedia di Lot ini: <strong style={{ color: 'var(--text-main)' }}>{selectedLot.qtyAvailable ?? selectedLot.qtyOnHand} pcs</strong>
                                            {selectedLot.expiryDate && (
                                              <span> • Kadaluwarsa: {new Date(selectedLot.expiryDate).toLocaleDateString('id-ID')}</span>
                                            )}
                                          </span>
                                        </div>
                                      )}

                                      {isExceedingStock && (
                                        <div
                                          style={{
                                            padding: '8px 10px',
                                            background: 'var(--color-warning-bg)',
                                            border: '1px solid rgba(245,158,11,0.25)',
                                            borderRadius: 'var(--radius-sm)',
                                            color: 'var(--color-warning-text)',
                                            fontSize: '11.5px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            flexWrap: 'wrap',
                                            gap: '6px',
                                          }}
                                        >
                                          <span>
                                            Qty transfer ({line.qtySent}) melebihi stok yang tersedia di lot ini ({selectedLot.qtyAvailable ?? selectedLot.qtyOnHand} pcs).
                                          </span>
                                          {lots.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => handleAutoSplitLine(idx, true)}
                                              className="btn btn-warning btn-sm"
                                              style={{ padding: '2px 8px', fontSize: '11px', fontWeight: 700 }}
                                            >
                                              Pecah Lot Otomatis ({line.autoPolicy || 'FEFO/FIFO'})
                                            </button>
                                          )}
                                        </div>
                                      )}

                                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '2px', flexWrap: 'wrap' }}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setManualLines((prev) => {
                                              const copy = [...prev];
                                              copy.splice(idx + 1, 0, {
                                                productId: line.productId,
                                                variantId: line.variantId,
                                                lotId: '',
                                                qtySent: 1,
                                              });
                                              return copy;
                                            });
                                          }}
                                          className="btn btn-ghost btn-sm"
                                          style={{ fontSize: '11px', padding: '2px 6px', color: 'var(--color-primary)', fontWeight: 600 }}
                                        >
                                          {locale === 'id' ? "+ Tambah Lot Lain untuk Produk Ini (Beda Lot / Multi-Lot)" : "+ Add Another Lot for This Product (Different Lot / Multi-Lot)"}
                                        </button>
                                        {lots.length > 1 && !isExceedingStock && line.qtySent > 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleAutoSplitLine(idx, true)}
                                            className="btn btn-ghost btn-sm"
                                            style={{ fontSize: '11px', padding: '2px 6px', color: 'var(--text-muted)' }}
                                            title={locale === 'id' ? "Bagi alokasi kuantitas ini ke beberapa lot berdasarkan FEFO/FIFO" : "Split this quantity across several lots based on FEFO/FIFO"}
                                          >
                                            Auto-Split Multi-Lot
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'var(--bg-surface)',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsManualModalOpen(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitManual}
              className="btn btn-primary"
              style={{ fontWeight: 700 }}
            >
              {submitting ? 'Memproses...' : 'Terbitkan Dokumen Transfer'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          MODAL 5: FORM PENGAJUAN RETUR CABANG KE DC (OUTLET -> GUDANG)
         ===================================================================== */}
      <ModalPortal isOpen={isReturnModalOpen} onClose={() => !submitting && setIsReturnModalOpen(false)}>
        <div
          className="modal-card modal-card-lg"
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '92vh',
            padding: 0,
            overflow: 'hidden',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-xl)',
            color: 'var(--text-main)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            className="card-header"
            style={{
              padding: '18px 24px',
              margin: 0,
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--color-warning-text)', margin: 0 }}>
                  {locale === 'id' ? "Pengajuan Retur Stok Cabang ke DC" : "Outlet Stock Return Request to DC"}
                </h2>
                <span className="badge badge-warning" style={{ fontSize: '11px' }}>{isId ? "Dual Validation Retur" : "Dual Return Validation"}</span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                {locale === 'id' ? "Pilih outlet toko dan gudang pengirim, serta outlet DC tujuan untuk alur retur stok fisik." : "Select the sending store outlet and warehouse, plus the destination DC outlet for the physical stock return flow."}
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsReturnModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px', flex: 1 }}>
            {/* Hierarchical Outlet & Warehouse Selection */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
              {/* Box Toko Pengirim */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px', color: 'var(--color-warning-text)' }}>
                  <span>{isId ? "Outlet & Gudang Toko (Pengirim Retur)" : "Store Outlet & Warehouse (Return Sender)"}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Outlet Toko Pengirim (Mengikuti Header Aktif) *" : "Sending Store Outlet (Follows Active Header) *"}
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                      minHeight: '38px',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '13px' }}>
                      {outlets.find((o) => o.id === returnFromOutletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                      {locale === 'id' ? "Otomatis" : "Automatic"}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Gudang Toko Pengirim *" : "Sending Store Warehouse *"}
                  </label>
                  <select
                    value={returnFromWhId}
                    onChange={(e) => setReturnFromWhId(e.target.value)}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  >
                    {warehouses
                      .filter((w) => w.outletId === returnFromOutletId)
                      .map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.name} ({wh.code})
                        </option>
                      ))}
                  </select>
                  {warehouses.filter((w) => w.outletId === returnFromOutletId).length === 0 && (
                    <span style={{ fontSize: '11px', color: 'var(--color-danger-text)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? "Belum ada gudang terdaftar pada outlet ini." : "No warehouse registered for this outlet yet."}
                    </span>
                  )}
                </div>
              </div>

              {/* Box DC Penerima */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px', color: 'var(--brand-ocean)' }}>
                  <span>{isId ? "Outlet & Gudang DC Logistik (Penerima Retur)" : "Logistics DC Outlet & Warehouse (Return Receiver)"}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    Outlet DC Penerima *
                  </label>
                  <select
                    value={returnToOutletId}
                    onChange={(e) => {
                      const nextOutletId = e.target.value;
                      setReturnToOutletId(nextOutletId);
                      const filteredWhs = warehouses.filter((w) => w.outletId === nextOutletId);
                      setReturnToWhId(filteredWhs.find((w) => Boolean(w.isDistributionCenter))?.id || filteredWhs[0]?.id || '');
                    }}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px' }}
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Gudang DC Penerima *" : "Receiving DC Warehouse *"}
                  </label>
                  <select
                    value={returnToWhId}
                    onChange={(e) => setReturnToWhId(e.target.value)}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  >
                    {warehouses
                      .filter((w) => w.outletId === returnToOutletId)
                      .map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.name} ({wh.code})
                        </option>
                      ))}
                  </select>
                  {warehouses.filter((w) => w.outletId === returnToOutletId).length === 0 && (
                    <span style={{ fontSize: '11px', color: 'var(--color-danger-text)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? "Belum ada gudang terdaftar pada outlet ini." : "No warehouse registered for this outlet yet."}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {returnFromWhId && returnToWhId && returnFromWhId === returnToWhId && (
              <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--color-danger-bg)', border: '1px solid rgba(239,68,68,0.25)', color: 'var(--color-danger-text)', fontSize: '12px', fontWeight: 600 }}>
                {locale === 'id' ? "Gudang toko pengirim dan gudang DC tujuan retur tidak boleh sama. Harap pilih gudang atau outlet yang berbeda." : "The sending store warehouse and the destination DC warehouse cannot be the same. Please choose a different warehouse or outlet."}
              </div>
            )}

            {/* Alasan Retur */}
            <div>
              <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                {locale === 'id' ? "Alasan Retur Barang *" : "Return Reason *"}
              </label>
              <input
                type="text"
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder={isId ? "Contoh: Kelebihan alokasi stok / retur mendekati expired..." : "e.g.: Overstock allocation / near expiration return..."}
                className="form-input"
                style={{ width: '100%', fontSize: '13px' }}
              />
            </div>

            {/* Lines */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{locale === 'id' ? "Item Produk yang Diretur" : "Returned Product Items"}</span>
                  <span className="badge badge-warning" style={{ fontSize: '11px' }}>
                    {returnLines.length} Item
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setReturnLines((prev) => [...prev, { productId: '', variantId: '', lotId: '', qtySent: 1 }])}
                  className="btn btn-secondary btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
                >
                  <span>{locale === 'id' ? "+ Tambah Baris" : "+ Add Row"}</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {returnLines.map((line, idx) => {
                  const prod = products.find((p) => p.id === line.productId);
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-canvas)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </span>

                        <div style={{ flex: 1 }}>
                          <select
                            value={line.productId}
                            onChange={(e) => {
                              handleProductChangeOnLine(idx, e.target.value, false);
                            }}
                            className="form-select"
                            style={{ width: '100%', fontSize: '13px' }}
                          >
                            <option value="">{isId ? "-- Pilih Produk / SKU --" : "-- Select Product / SKU --"}</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku}) {p.isLotTracked ? (locale === 'id' ? '[Wajib Lot]' : '[Lot Required]') : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div style={{ flexShrink: 0 }}>
                          <QuantityWithUomInput
                            productId={line.productId}
                            products={products}
                            qty={line.qtySent}
                            selectedUomId={line.uomId}
                            min={1}
                            onChangeQty={(val) => {
                              setReturnLines((prev) => {
                                const updated = [...prev];
                                const cur = updated[idx];
                                if (cur) {
                                  cur.qtySent = Math.max(1, Number(val) || 1);
                                }
                                return updated;
                              });
                            }}
                            onChangeUom={(newUomId, newRatio) => {
                              setReturnLines((prev) => {
                                const updated = [...prev];
                                const cur = updated[idx];
                                if (cur) {
                                  const prod = products.find((p) => p.id === cur.productId);
                                  const oldRatio = (cur as any).uomRatio || (prod?.uomConversions?.find((c: any) => c.fromUomId === cur.uomId)?.conversionRatio) || 1;
                                  const targetRatio = newRatio || (prod?.uomConversions?.find((c: any) => c.fromUomId === newUomId)?.conversionRatio) || 1;
                                  if (cur.qtySent && oldRatio !== targetRatio) {
                                    const baseQty = cur.qtySent * oldRatio;
                                    cur.qtySent = Math.max(1, Math.round(baseQty / targetRatio));
                                  }
                                  cur.uomId = newUomId;
                                  (cur as any).uomRatio = targetRatio;
                                }
                                return updated;
                              });
                            }}
                            size="sm"
                          />
                        </div>

                        {returnLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setReturnLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="btn btn-ghost btn-sm"
                            title={locale === 'id' ? "Hapus Baris" : "Remove Row"}
                            style={{ color: 'var(--color-danger-text)', padding: '6px 8px' }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                          </button>
                        )}
                      </div>

                      {prod?.hasVariants && (
                        <div style={{ paddingLeft: '34px' }}>
                          <div style={{ padding: '8px 12px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-warning-text)' }}>
                              {locale === 'id' ? "Pilih Varian *:" : "Select Variant *:"}
                            </span>
                            <select
                              value={line.variantId || ''}
                              onChange={(e) => {
                                handleVariantChangeOnLine(idx, e.target.value, false);
                              }}
                              className="form-select"
                              style={{ flex: 1, fontSize: '12px' }}
                            >
                              <option value="">{isId ? "-- Pilih Varian Wajib --" : "-- Select Required Variant --"}</option>
                              {prod.variants?.map((v: any) => (
                                <option key={v.id} value={v.id}>
                                  {v.variantName} ({v.sku})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {prod?.isLotTracked && (
                        <div style={{ paddingLeft: '34px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <div
                            style={{
                              padding: '10px 14px',
                              background: 'var(--bg-surface)',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--border-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                                  {locale === 'id' ? "Nomor Lot / Batch *:" : "Lot / Batch Number *:"}
                                </span>
                                {line.autoPolicy && !line.isCustomLot && line.lotId && (
                                  <span
                                    className="badge badge-success"
                                    style={{ fontSize: '10.5px', padding: '2px 6px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                    title={`Terpilih otomatis berdasarkan strategi alokasi ${line.autoPolicy}`}
                                  >
                                    <span>Terpilih Otomatis ({line.autoPolicy})</span>
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setReturnLines((prev) => {
                                    const updated = [...prev];
                                    const cur = updated[idx];
                                    if (cur) {
                                      cur.isCustomLot = !cur.isCustomLot;
                                      if (cur.isCustomLot) {
                                        cur.lotId = '';
                                        cur.newLotNumber = cur.newLotNumber || '';
                                      } else {
                                        const cacheKey = `${returnFromWhId}_${cur.productId}_${cur.variantId || 'all'}`;
                                        const lots = lotCache[cacheKey] || [];
                                        const auto = getAutoLotForProduct(lots, prod);
                                        cur.lotId = auto.lotId;
                                        cur.autoPolicy = auto.autoPolicy;
                                      }
                                    }
                                    return updated;
                                  });
                                }}
                                className="btn btn-ghost btn-sm"
                                style={{ fontSize: '11px', padding: '2px 6px', textDecoration: 'underline', color: 'var(--color-primary)' }}
                              >
                                {line.isCustomLot ? (locale === 'id' ? '← Pilih Lot yang Ada di Gudang' : '← Select Existing Lot in Warehouse') : (locale === 'id' ? 'Input Nomor Lot Baru' : 'Enter New Lot Number')}
                              </button>
                            </div>

                            {line.isCustomLot ? (
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
                                <div>
                                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                                    {locale === 'id' ? "Nomor Lot Baru *" : "New Lot Number *"}
                                  </label>
                                  <input
                                    type="text"
                                    value={line.newLotNumber || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setReturnLines((prev) => {
                                        const updated = [...prev];
                                        if (updated[idx]) updated[idx].newLotNumber = val;
                                        return updated;
                                      });
                                    }}
                                    placeholder={locale === 'id' ? "Contoh: LOT-2026-X1" : "Example: LOT-2026-X1"}
                                    className="form-input"
                                    style={{ width: '100%', fontSize: '12px' }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                                    {locale === 'id' ? "Tanggal Kedaluwarsa (Opsional)" : "Expiry Date (Optional)"}
                                  </label>
                                  <input
                                    type="date"
                                    value={line.newLotExpiryDate || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setReturnLines((prev) => {
                                        const updated = [...prev];
                                        if (updated[idx]) updated[idx].newLotExpiryDate = val;
                                        return updated;
                                      });
                                    }}
                                    className="form-input"
                                    style={{ width: '100%', fontSize: '12px' }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div>
                                {(() => {
                                  const cacheKey = `${returnFromWhId}_${line.productId}_${line.variantId || 'all'}`;
                                  const lots = lotCache[cacheKey] || [];
                                  const isLoading = loadingLots[cacheKey];
                                  const selectedLot = lots.find((l) => l.id === line.lotId);
                                  const isExceedingStock = selectedLot && line.qtySent > (selectedLot.qtyAvailable ?? selectedLot.qtyOnHand);

                                  return (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                      <select
                                        value={line.lotId || ''}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          if (val === '__NEW__') {
                                            setReturnLines((prev) => {
                                              const updated = [...prev];
                                              if (updated[idx]) {
                                                updated[idx].isCustomLot = true;
                                                updated[idx].lotId = '';
                                              }
                                              return updated;
                                            });
                                          } else {
                                            setReturnLines((prev) => {
                                              const updated = [...prev];
                                              if (updated[idx]) {
                                                updated[idx].lotId = val;
                                                updated[idx].autoPolicy = undefined;
                                              }
                                              return updated;
                                            });
                                          }
                                        }}
                                        className="form-select"
                                        style={{ width: '100%', fontSize: '12.5px', fontWeight: 600 }}
                                        disabled={isLoading}
                                      >
                                        <option value="">{isLoading ? (locale === 'id' ? 'Memuat daftar lot...' : 'Loading lots...') : (locale === 'id' ? '-- Pilih Nomor Lot --' : '-- Select Lot Number --')}</option>
                                        {lots.map((l) => {
                                          const avail = l.qtyAvailable ?? l.qtyOnHand;
                                          const expStr = l.expiryDate ? ` | Exp: ${new Date(l.expiryDate).toLocaleDateString('id-ID')}` : '';
                                          return (
                                            <option key={l.id} value={l.id}>
                                              Lot #{l.lotNumber} (Tersedia: {avail} pcs{expStr})
                                            </option>
                                          );
                                        })}
                                        <option value="__NEW__">{locale === 'id' ? "+ Masukkan Nomor Lot Baru (Lot Manual)..." : "+ Enter New Lot Number (Manual Lot)..."}</option>
                                      </select>

                                      {selectedLot && (
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
                                          <span>
                                            Stok Tersedia di Lot ini: <strong style={{ color: 'var(--text-main)' }}>{selectedLot.qtyAvailable ?? selectedLot.qtyOnHand} pcs</strong>
                                            {selectedLot.expiryDate && (
                                              <span> • Kadaluwarsa: {new Date(selectedLot.expiryDate).toLocaleDateString('id-ID')}</span>
                                            )}
                                          </span>
                                        </div>
                                      )}

                                      {isExceedingStock && (
                                        <div
                                          style={{
                                            padding: '8px 10px',
                                            background: 'var(--color-warning-bg)',
                                            border: '1px solid rgba(245,158,11,0.25)',
                                            borderRadius: 'var(--radius-sm)',
                                            color: 'var(--color-warning-text)',
                                            fontSize: '11.5px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            flexWrap: 'wrap',
                                            gap: '6px',
                                          }}
                                        >
                                          <span>
                                            Qty retur ({line.qtySent}) melebihi stok yang tersedia di lot ini ({selectedLot.qtyAvailable ?? selectedLot.qtyOnHand} pcs).
                                          </span>
                                          {lots.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => handleAutoSplitLine(idx, false)}
                                              className="btn btn-warning btn-sm"
                                              style={{ padding: '2px 8px', fontSize: '11px', fontWeight: 700 }}
                                            >
                                              Pecah Lot Otomatis ({line.autoPolicy || 'FEFO/FIFO'})
                                            </button>
                                          )}
                                        </div>
                                      )}

                                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '2px', flexWrap: 'wrap' }}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReturnLines((prev) => {
                                              const copy = [...prev];
                                              copy.splice(idx + 1, 0, {
                                                productId: line.productId,
                                                variantId: line.variantId,
                                                lotId: '',
                                                qtySent: 1,
                                              });
                                              return copy;
                                            });
                                          }}
                                          className="btn btn-ghost btn-sm"
                                          style={{ fontSize: '11px', padding: '2px 6px', color: 'var(--color-primary)', fontWeight: 600 }}
                                        >
                                          {locale === 'id' ? "+ Tambah Lot Lain untuk Produk Ini (Beda Lot / Multi-Lot)" : "+ Add Another Lot for This Product (Different Lot / Multi-Lot)"}
                                        </button>
                                        {lots.length > 1 && !isExceedingStock && line.qtySent > 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleAutoSplitLine(idx, false)}
                                            className="btn btn-ghost btn-sm"
                                            style={{ fontSize: '11px', padding: '2px 6px', color: 'var(--text-muted)' }}
                                            title={locale === 'id' ? "Bagi alokasi kuantitas ini ke beberapa lot berdasarkan FEFO/FIFO" : "Split this quantity across several lots based on FEFO/FIFO"}
                                          >
                                            Auto-Split Multi-Lot
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'var(--bg-surface)',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsReturnModalOpen(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitReturn}
              className="btn btn-primary"
              style={{ background: 'var(--color-warning)', borderColor: 'var(--color-warning)', fontWeight: 700 }}
            >
              {submitting ? 'Mengajukan...' : (locale === 'id' ? 'Ajukan Retur Cabang' : 'Submit Branch Return')}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          MODAL 6: FORM VALIDASI PENERIMAAN BARANG FISIK (INPUT QTY DITERIMA & GAGAL)
         ===================================================================== */}
      <ModalPortal isOpen={isReceiveModalOpen && Boolean(receiveTransferTarget)} onClose={() => !submitting && setIsReceiveModalOpen(false)}>
        {receiveTransferTarget && (
          <div
            className="modal-card modal-card-lg"
            style={{
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '92vh',
              padding: 0,
              overflow: 'hidden',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-xl)',
              color: 'var(--text-main)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '16px', fontWeight: 700 }}>
                    {locale === 'id' ? "Validasi Fisik Penerimaan Barang Masuk" : "Physical Validation of Incoming Goods"}
                  </span>
                  <span className="badge badge-success" style={{ fontFamily: 'var(--font-mono)' }}>
                    {receiveTransferTarget.transferNumber}
                  </span>
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                  {isId ? 'Dari: ' : 'From: '}<strong>{receiveTransferTarget.fromWarehouse?.name}</strong> {isId ? 'Masuk Ke Gudang: ' : 'Into Warehouse: '}
                  <strong>{receiveTransferTarget.toWarehouse?.name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setIsReceiveModalOpen(false)}
                className="btn btn-ghost btn-sm"
                style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-info-bg)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--color-info-text)',
                  fontSize: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{locale === 'id' ? "Petunjuk Input Validasi Fisik:" : "Physical Validation Input Guide:"}</span>
                </div>
                <div>
                  Masukkan jumlah <strong>{locale === 'id' ? "Qty Diterima" : "Qty Received"}</strong> sesuai kondisi fisik barang yang benar-benar sampai. Jika terdapat barang yang rusak, pecah, atau kurang, kurangi Qty Diterima dan tuliskan alasan kendalanya.
                </div>
                <div style={{ fontSize: '11.5px', opacity: 0.9 }}>
                  {locale === 'id' ? "Penanda Qty Diterima dan Qty Gagal akan langsung tersinkronisasi ke pihak pengirim (Transfer OUT), dan stok yang gagal diterima otomatis dicatat untuk diretur ke pengirim." : "Received Qty and Failed Qty markers sync immediately to the sender (Transfer OUT), and stock that failed to be received is recorded automatically for return to the sender."}
                </div>
              </div>

              {/* Quick Actions */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  Daftar Baris Barang ({receiveTransferTarget.lines.length} SKU):
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const updated: Record<string, { qtyReceived: number; qtyFailed: number; failureReason: string }> = {};
                      receiveTransferTarget.lines.forEach((l) => {
                        updated[l.id] = {
                          qtyReceived: l.qtySent,
                          qtyFailed: 0,
                          failureReason: '',
                        };
                      });
                      setReceiveLinesData(updated);
                    }}
                    className="btn btn-secondary btn-sm"
                    style={{ fontSize: '11px', fontWeight: 600 }}
                  >
                    {locale === 'id' ? "✓ Set Semua Diterima Penuh" : "✓ Mark All Fully Received"}
                  </button>
                </div>
              </div>

              {/* Lines Table */}
              <div className="table-container" style={{ margin: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: '36px', textAlign: 'center' }}>#</th>
                      <th>{isId ? 'Produk & SKU' : 'Product & SKU'}</th>
                      <th>Lot / Batch</th>
                      <th style={{ width: '90px', textAlign: 'center' }}>{isId ? 'Qty Dikirim' : 'Sent Qty'}</th>
                      <th style={{ width: '110px', textAlign: 'center' }}>{isId ? 'Qty Diterima *' : 'Received Qty *'}</th>
                      <th style={{ width: '100px', textAlign: 'center' }}>{isId ? 'Qty Gagal' : 'Failed Qty'}</th>
                      <th>{isId ? 'Alasan Kendala / Gagal Kirim' : 'Issue / Failure Reason'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiveTransferTarget.lines.map((line, idx) => {
                      const lineState = receiveLinesData[line.id] || {
                        qtyReceived: line.qtySent,
                        qtyFailed: 0,
                        failureReason: '',
                      };
                      const hasFail = lineState.qtyFailed > 0;

                      return (
                        <tr key={line.id}>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '13px' }}>
                              {line.product?.name}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {line.product?.sku}
                              {line.variant && <span style={{ marginLeft: '6px', color: 'var(--color-warning-text)' }}>({line.variant.variantName})</span>}
                            </div>
                          </td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                            {line.lot ? `Lot #${line.lot.lotNumber}` : '-'}
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '13px' }}>
                            {line.qtySent}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="number"
                              min="0"
                              max={line.qtySent}
                              value={lineState.qtyReceived}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(line.qtySent, Number(e.target.value) || 0));
                                const failed = Math.max(0, line.qtySent - val);
                                setReceiveLinesData((prev) => ({
                                  ...prev,
                                  [line.id]: {
                                    qtyReceived: val,
                                    qtyFailed: failed,
                                    failureReason: failed === 0 ? '' : prev[line.id]?.failureReason || '',
                                  },
                                }));
                              }}
                              className="form-input"
                              style={{ width: '80px', textAlign: 'center', fontWeight: 700, fontSize: '13px', margin: '0 auto' }}
                            />
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {hasFail ? (
                              <span className="badge badge-danger" style={{ fontWeight: 700, fontSize: '12px' }}>
                                {lineState.qtyFailed}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>0</span>
                            )}
                          </td>
                          <td>
                            {hasFail ? (
                              <input
                                type="text"
                                value={lineState.failureReason}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setReceiveLinesData((prev) => ({
                                    ...prev,
                                    [line.id]: {
                                      ...(prev[line.id] || { qtyReceived: line.qtySent, qtyFailed: 0, failureReason: '' }),
                                      failureReason: val,
                                    },
                                  }));
                                }}
                                placeholder={isId ? "Contoh: Kemasan rusak / bocor / kurang..." : "e.g.: Damaged packaging / leaking / short shipment..."}
                                className="form-input"
                                style={{ width: '100%', fontSize: '12px', border: '1px solid var(--color-danger)' }}
                              />
                            ) : (
                              <span style={{ color: 'var(--color-success-text)', fontSize: '11.5px', fontWeight: 600 }}>
                                {locale === 'id' ? "✓ Diterima Baik" : "✓ Received in Good Condition"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Notes */}
              <div>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                  {locale === 'id' ? "Catatan Penerimaan / Berita Acara Fisik (Opsional)" : "Receiving Notes / Physical Report (Optional)"}
                </label>
                <input
                  type="text"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                  placeholder={isId ? "Contoh: Diterima oleh staf gudang toko, box dalam keadaan tersegel..." : "e.g.: Received by store staff, seals intact..."}
                  className="form-input"
                  style={{ width: '100%', fontSize: '12.5px' }}
                />
              </div>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '16px 24px',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--bg-surface)',
              }}
            >
              <button
                type="button"
                disabled={submitting}
                onClick={() => setIsReceiveModalOpen(false)}
                className="btn btn-secondary"
              >
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitReceive}
                className="btn btn-primary"
                style={{ fontWeight: 700 }}
              >
                {submitting ? 'Menyimpan...' : (locale === 'id' ? '✓ Konfirmasi Penerimaan & Sinkronkan Pengirim' : '✓ Confirm Receipt & Sync Sender')}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        variant={confirmModal.variant}
        confirmLabel={confirmModal.confirmLabel}
        isLoading={submitting}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => !submitting && setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
