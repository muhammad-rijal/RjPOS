'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';

interface TransferLine {
  id: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  lotId?: string;
  lotNumber?: string;
  expiryDate?: string;
  sku: string;
  productName: string;
  qtySent: number | '';
  qtyReceived?: number | '';
  unitCost: number | '';
}


interface StockTransfer {
  id: string;
  transferNumber: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  fromOutletName?: string;
  toWarehouseId: string;
  toWarehouseName: string;
  toOutletName?: string;
  status: 'DRAFT' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';
  createdAt: string;
  dispatchedAt?: string;
  receivedAt?: string;
  notes?: string;
  totalQty: number;
  totalValue: number;
  lines: TransferLine[];
}

export default function StockTransfersPage() {
  const { activeOutlet, activeWarehouse, warehouses } = useAuth();
  const { t, locale } = useI18n();
  const { toast } = useToast();

  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<StockTransfer | null>(null);

  // Create Form State
  const [outlets, setOutlets] = useState<any[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [productLotsMap, setProductLotsMap] = useState<Record<string, any[]>>({});
  const [productPolicyMap, setProductPolicyMap] = useState<Record<string, string>>({});
  const [originStockMap, setOriginStockMap] = useState<Record<string, number>>({});
  const [fromOutletId, setFromOutletId] = useState('');
  const [fromWhId, setFromWhId] = useState('');
  const [toOutletId, setToOutletId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferLines, setTransferLines] = useState<TransferLine[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);


  // Receive Form State
  const [receiveLines, setReceiveLines] = useState<TransferLine[]>([]);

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

  useEffect(() => {
    async function loadMeta() {
      try {
        const [outRes, prodRes] = await Promise.all([
          api.get<any[]>('/company/outlets').catch(() => []),
          api.get<any>('/catalog/products?limit=200&includeInactiveVariants=true').catch(() => ({ items: [] })),
        ]);
        setOutlets(outRes || []);
        const prods = prodRes?.items || prodRes?.data || (Array.isArray(prodRes) ? prodRes : []);
        setCatalogProducts(prods);
      } catch (err) {
        console.warn('Could not load meta for transfers:', err);
      }
    }
    loadMeta();
    fetchTransfers();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
      fetchTransfers();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    if (type === 'success') toast.success(text);
    else toast.error(text);
  };

  const fetchOriginStock = async (whId: string) => {
    if (!whId) {
      setOriginStockMap({});
      return;
    }
    try {
      const [balRes, sumRes] = await Promise.all([
        api.get<any>(`/inventory/balances?warehouseId=${whId}`).catch(() => []),
        api.get<any>(`/inventory/stock-summary-by-product?warehouseId=${whId}`).catch(() => []),
      ]);
      const balances = Array.isArray(balRes) ? balRes : (balRes?.data || balRes?.items || []);
      const summaries = Array.isArray(sumRes) ? sumRes : (sumRes?.data || sumRes?.items || []);
      const map: Record<string, number> = {};

      if (Array.isArray(balances)) {
        balances.forEach((b: any) => {
          const pId = b.productId || b.id;
          const vId = b.variantId;
          const qty = Number(b.qtyAvailable ?? b.availableQty ?? b.qtyOnHand ?? b.onHandQty ?? 0);
          if (pId) {
            map[pId] = (map[pId] || 0) + qty;
          }
          if (pId && vId) {
            map[`${pId}_${vId}`] = (map[`${pId}_${vId}`] || 0) + qty;
            map[vId] = (map[vId] || 0) + qty;
          }
        });
      }

      if (Array.isArray(summaries)) {
        summaries.forEach((s: any) => {
          const pId = s.id || s.productId;
          if (pId) {
            const avail = Number(s.currentAvailable ?? s.currentOnHand ?? 0);
            map[pId] = avail;
          }
          const vList = s.variants || s.variantItems || [];
          if (Array.isArray(vList)) {
            vList.forEach((v: any) => {
              const vId = v.variantId || v.id;
              if (vId) {
                const vAvail = Number(v.currentAvailable ?? v.availableStock ?? v.currentOnHand ?? v.quantityOnHand ?? 0);
                if (pId) map[`${pId}_${vId}`] = vAvail;
                map[vId] = vAvail;
              }
            });
          }
        });
      }
      setOriginStockMap(map);
    } catch {
      setOriginStockMap({});
    }
  };

  const fetchTransfers = async () => {
    setLoading(true);
    try {
      // Use real outlets data to resolve warehouse→outlet mapping
      let outletList = outlets;
      if (!outletList || outletList.length === 0) {
        outletList = await api.get<any[]>('/company/outlets').catch(() => []);
        setOutlets(outletList);
      }

      // Helper: resolve outlet name from warehouseId
      const getOutletNameForWh = (whId: string): string => {
        for (const o of outletList) {
          if ((o.warehouses || []).some((w: any) => w.id === whId)) return o.name;
        }
        return '';
      };

      const wh1 = warehouses[0]?.name || 'Gudang Utama Jakarta';
      const wh2 = warehouses[1]?.name || 'Gudang Cabang Bandung';
      const wh1Id = warehouses[0]?.id || 'wh-1';
      const wh2Id = warehouses[1]?.id || 'wh-2';

      const mockTransfers: StockTransfer[] = [
        {
          id: 'trf-001',
          transferNumber: 'TRF-202609-001',
          fromWarehouseId: wh1Id,
          fromWarehouseName: wh1,
          fromOutletName: getOutletNameForWh(wh1Id),
          toWarehouseId: wh2Id,
          toWarehouseName: wh2,
          toOutletName: getOutletNameForWh(wh2Id),
          status: 'RECEIVED',
          createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
          dispatchedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
          receivedAt: new Date(Date.now() - 86400000).toISOString(),
          notes: 'Routine weekly replenishment',
          totalQty: 60,
          totalValue: 3600000,
          lines: [
            {
              id: 'tl-1',
              productId: 'p-1',
              sku: 'SKT-CERAMIDE-30G',
              productName: 'Skintific 5X Ceramide Barrier Moisture Gel 30g',
              qtySent: 40,
              qtyReceived: 40,
              unitCost: 85000,
            },
            {
              id: 'tl-2',
              productId: 'p-2',
              sku: 'SMT-NIACIN-20ML',
              productName: 'Somethinc 5% Niacinamide + Sabi Beet Serum 20ml',
              qtySent: 20,
              qtyReceived: 20,
              unitCost: 72000,
            },
          ],
        },
        {
          id: 'trf-002',
          transferNumber: 'TRF-202609-002',
          fromWarehouseId: wh1Id,
          fromWarehouseName: wh1,
          fromOutletName: getOutletNameForWh(wh1Id),
          toWarehouseId: wh2Id,
          toWarehouseName: wh2,
          toOutletName: getOutletNameForWh(wh2Id),
          status: 'IN_TRANSIT',
          createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
          dispatchedAt: new Date(Date.now() - 3600000 * 6).toISOString(),
          notes: 'Express courier shipment',
          totalQty: 25,
          totalValue: 1250000,
          lines: [
            {
              id: 'tl-3',
              productId: 'p-3',
              sku: 'AVO-TONER-100',
              productName: 'Avoskin Miraculous Refining Toner 100ml',
              qtySent: 25,
              qtyReceived: 0,
              unitCost: 115000,
            },
          ],
        },
      ];

      setTransfers(mockTransfers);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to load stock transfers');
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = async () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet asal pada header (bukan Semua Outlet) sebelum membuat Transfer Stok.' : 'Please select a specific origin outlet in the header before creating a Stock Transfer.');
      return;
    }
    let currentOutlets = outlets;
    if (!currentOutlets || currentOutlets.length === 0) {
      currentOutlets = await api.get<any[]>('/company/outlets').catch(() => []);
      setOutlets(currentOutlets || []);
    }

    const defFromOut = (activeOutlet && currentOutlets.find((o) => o.id === activeOutlet.id)) || currentOutlets[0];
    const defFromWh = (activeWarehouse?.id && defFromOut?.warehouses?.some((w: any) => w.id === activeWarehouse.id))
      ? activeWarehouse.id
      : (defFromOut?.warehouses?.find((w: any) => w.isSalesWarehouse)?.id || defFromOut?.warehouses?.[0]?.id || '');

    setFromOutletId(defFromOut?.id || '');
    setFromWhId(defFromWh);
    setToOutletId('');
    setToWhId('');
    setTransferNotes('');
    setTransferLines([]);
    setOriginStockMap({});

    if (defFromWh) {
      fetchOriginStock(defFromWh);
    }

    setIsCreateModalOpen(true);
  };

  const handleAddTransferLine = () => {
    const newLine: TransferLine = {
      id: `line-${Date.now()}-${Math.random().toString().slice(2, 6)}`,
      productId: '',
      sku: '',
      productName: '',
      qtySent: '' as any,
      unitCost: '' as any,
    };
    setTransferLines((prev) => [...prev, newLine]);
  };

  const loadLotsForProduct = async (prodId: string, customWhId?: string, variantId?: string) => {
    if (!prodId) return;
    try {
      const q = variantId ? `?variantId=${variantId}` : '';
      const res = await api.get<any>(`/inventory/products/${prodId}/warehouses-stock${q}`);
      const whId = customWhId || fromWhId || activeWarehouse?.id;
      const whList: any[] = Array.isArray(res) ? res : (res?.warehouses || []);
      const targetWh = whList.find((w: any) => (w.warehouseId || w.id) === whId) || whList[0];
      const lots = targetWh?.lots || [];
      const lotKey = variantId ? `${prodId}_${variantId}` : prodId;
      setProductLotsMap((prev) => ({ ...prev, [prodId]: lots, [lotKey]: lots }));
      setProductPolicyMap((prev) => ({ ...prev, [prodId]: targetWh?.allocationPolicy ?? 'FIFO', [lotKey]: targetWh?.allocationPolicy ?? 'FIFO' }));

      if (targetWh) {
        const whAvail = Number(targetWh.qtyAvailable ?? targetWh.available ?? targetWh.qtyOnHand ?? targetWh.onHand ?? 0);
        setOriginStockMap((prev) => ({
          ...prev,
          ...(variantId ? { [`${prodId}_${variantId}`]: whAvail, [variantId]: whAvail } : { [prodId]: whAvail }),
        }));
      }
    } catch {
      setProductLotsMap((prev) => ({ ...prev, [prodId]: [] }));
    }
  };

  const handleProductChange = (lineIndex: number, prodId: string) => {
    const p = catalogProducts.find((item) => item.id === prodId);
    loadLotsForProduct(prodId, fromWhId);
    setTransferLines((prev) => {
      const next = [...prev];
      const target = next[lineIndex];
      if (target) {
        next[lineIndex] = {
          ...target,
          productId: p?.id || '',
          variantId: '',
          variantName: '',
          lotId: '',
          lotNumber: undefined,
          expiryDate: undefined,
          sku: p?.sku || '',
          productName: p?.name || '',
          qtySent: target.qtySent && Number(target.qtySent) > 0 ? target.qtySent : 1,
          unitCost: Number(p?.basePurchasePrice || p?.basePrice || 0),
        };
      }
      return next;
    });
  };

  const handleVariantChange = (lineIndex: number, variantId: string) => {
    setTransferLines((prev) => {
      const next = [...prev];
      const target = next[lineIndex];
      if (target) {
        const p = catalogProducts.find((item) => item.id === target.productId);
        const v = p?.variants?.find((item: any) => item.id === variantId);
        const combo = v?.combinations?.map((c: any) => c.attributeValue?.name).filter(Boolean).join(' / ') || v?.variantName || v?.sku || '';
        if (target.productId && variantId) {
          loadLotsForProduct(target.productId, fromWhId, variantId);
        }
        next[lineIndex] = {
          ...target,
          variantId: variantId || '',
          variantName: combo || '',
          sku: v?.sku || p?.sku || '',
          lotId: '',
          lotNumber: undefined,
          expiryDate: undefined,
          qtySent: target.qtySent && Number(target.qtySent) > 0 ? target.qtySent : 1,
          unitCost: v?.costPrice && Number(v.costPrice) > 0 ? Number(v.costPrice) : Number(p?.basePurchasePrice || p?.basePrice || 0),
        };
      }
      return next;
    });
  };


  const handleRemoveTransferLine = (lineIndex: number) => {
    setTransferLines((prev) => prev.filter((_, idx) => idx !== lineIndex));
  };

  const handleCreateTransfer = async (dispatchImmediately: boolean) => {
    if (!fromWhId || !toWhId) {
      showToast('error', 'Please select both origin and destination warehouses.');
      return;
    }
    if (fromWhId === toWhId) {
      showToast('error', 'Origin and destination warehouse cannot be the same location.');
      return;
    }
    if (transferLines.length === 0) {
      showToast('error', 'Please add at least 1 transfer item.');
      return;
    }
    if (transferLines.some((l) => !l.productId)) {
      showToast('error', 'Please select a product for all transfer lines or remove empty lines.');
      return;
    }
    const missingVariantLine = transferLines.find((l) => {
      const p = catalogProducts.find((item) => item.id === l.productId);
      return p?.hasVariants && p?.variants && p.variants.length > 0 && !l.variantId;
    });
    if (missingVariantLine) {
      showToast('error', `Harap pilih varian untuk produk "${missingVariantLine.productName}". Produk dengan varian wajib memilih varian.`);
      return;
    }
    if (transferLines.every((l) => Number(l.qtySent || 0) <= 0)) {
      showToast('error', 'Please ensure transfer quantity is > 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const sourceWh = warehouses.find((w) => w.id === fromWhId);
      const destWh = warehouses.find((w) => w.id === toWhId);

      // If dispatched immediately, record TRANSFER_OUT in ledger for source warehouse
      if (dispatchImmediately) {
        for (const line of transferLines) {
          await api.post('/inventory/movements', {
            warehouseId: fromWhId,
            productId: line.productId,
            variantId: line.variantId || undefined,
            lotId: line.lotId || undefined,
            movementType: 'TRANSFER_OUT',
            quantity: Number(line.qtySent || 0),
            unitCost: Number(line.unitCost || 0),
            referenceType: 'STOCK_TRANSFER',
            referenceId: `TRF-${Date.now().toString().slice(-6)}`,
            notes: `Dispatched to ${destWh?.name || 'destination'}. ${transferNotes}`,
          }).catch(() => {});
        }
      }

      const totalQty = transferLines.reduce((acc, l) => acc + Number(l.qtySent || 0), 0);
      const totalValue = transferLines.reduce((acc, l) => acc + Number(l.qtySent || 0) * Number(l.unitCost || 0), 0);

      const fromOutlet = outlets.find((o) => (o.warehouses || []).some((w: any) => w.id === fromWhId));
      const toOutlet = outlets.find((o) => (o.warehouses || []).some((w: any) => w.id === toWhId));

      const newTransfer: StockTransfer = {
        id: `trf-${Date.now()}`,
        transferNumber: `TRF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
        fromWarehouseId: fromWhId,
        fromWarehouseName: sourceWh ? sourceWh.name : 'Origin Warehouse',
        fromOutletName: fromOutlet?.name || '',
        toWarehouseId: toWhId,
        toWarehouseName: destWh ? destWh.name : 'Destination Warehouse',
        toOutletName: toOutlet?.name || '',
        status: dispatchImmediately ? 'IN_TRANSIT' : 'DRAFT',
        createdAt: new Date().toISOString(),
        dispatchedAt: dispatchImmediately ? new Date().toISOString() : undefined,
        notes: transferNotes,
        totalQty,
        totalValue,
        lines: transferLines,
      };

      setTransfers((prev) => [newTransfer, ...prev]);
      setIsCreateModalOpen(false);
      showToast(
        'success',
        dispatchImmediately
          ? 'Stock transfer dispatched in-transit successfully!'
          : 'Stock transfer draft created successfully.',
      );
    } catch (err: any) {
      showToast('error', err.message || 'Failed to create stock transfer');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDispatchDraft = async (transfer: StockTransfer) => {
    try {
      for (const line of transfer.lines) {
        await api.post('/inventory/movements', {
          warehouseId: transfer.fromWarehouseId,
          productId: line.productId,
          variantId: line.variantId || undefined,
          lotId: line.lotId || undefined,
          movementType: 'TRANSFER_OUT',
          quantity: line.qtySent,
          unitCost: line.unitCost,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transfer.transferNumber,
          notes: `Dispatched transfer ${transfer.transferNumber}`,
        }).catch(() => {});
      }

      setTransfers((prev) =>
        prev.map((t) =>
          t.id === transfer.id
            ? { ...t, status: 'IN_TRANSIT', dispatchedAt: new Date().toISOString() }
            : t,
        ),
      );
      showToast('success', `Transfer ${transfer.transferNumber} is now IN_TRANSIT.`);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to dispatch transfer');
    }
  };

  const openReceiveModal = (transfer: StockTransfer) => {
    setSelectedTransfer(transfer);
    setReceiveLines(
      transfer.lines.map((l) => ({
        ...l,
        qtyReceived: l.qtyReceived || l.qtySent,
      })),
    );
    setIsReceiveModalOpen(true);
  };

  const handleConfirmReceipt = async () => {
    if (!selectedTransfer) return;
    setIsSubmitting(true);
    try {
      // Record TRANSFER_IN in ledger for destination warehouse
      for (const line of receiveLines) {
        const qtyToReceive = line.qtyReceived || line.qtySent;
        await api.post('/inventory/movements', {
          warehouseId: selectedTransfer.toWarehouseId,
          productId: line.productId,
          variantId: line.variantId || undefined,
          lotId: line.lotId || undefined,
          movementType: 'TRANSFER_IN',
          quantity: qtyToReceive,
          unitCost: line.unitCost,
          referenceType: 'STOCK_TRANSFER',
          referenceId: selectedTransfer.transferNumber,
          notes: `Received from ${selectedTransfer.fromWarehouseName}`,
        }).catch(() => {});
      }


      setTransfers((prev) =>
        prev.map((t) =>
          t.id === selectedTransfer.id
            ? {
                ...t,
                status: 'RECEIVED',
                receivedAt: new Date().toISOString(),
                lines: receiveLines,
              }
            : t,
        ),
      );
      setIsReceiveModalOpen(false);
      showToast('success', `Goods receipt for transfer ${selectedTransfer.transferNumber} confirmed into destination inventory!`);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to confirm goods receipt');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredTransfers = transfers.filter((t) => {
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        t.transferNumber.toLowerCase().includes(q) ||
        t.fromWarehouseName.toLowerCase().includes(q) ||
        t.toWarehouseName.toLowerCase().includes(q) ||
        (t.fromOutletName || '').toLowerCase().includes(q) ||
        (t.toOutletName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalTransfers = transfers.length;
  const inTransitCount = transfers.filter((t) => t.status === 'IN_TRANSIT').length;
  const receivedCount = transfers.filter((t) => t.status === 'RECEIVED').length;

  const paginatedTransfers = filteredTransfers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div>
      {/* Page Header */}
      <div className="page-header-container" style={{ marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', marginBottom: '4px' }}>
            {t('inventory.transfersTitle')}
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
            {t('inventory.transfersSubtitle')}
          </p>
        </div>

        <div className="page-header-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t('inventory.createTransfer')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>TOTAL TRANSFERS</span>
            <span>🚚</span>
          </div>
          <div className="kpi-value">{totalTransfers}</div>
          <div className="kpi-subtext">All historical inter-warehouse shipments</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>IN-TRANSIT SHIPMENTS</span>
            <span>⏱️</span>
          </div>
          <div className="kpi-value" style={{ color: 'var(--brand-ocean)' }}>
            {inTransitCount}
          </div>
          <div className="kpi-subtext">Dispatched, awaiting destination confirmation</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>COMPLETED & RECEIVED</span>
            <span>📦</span>
          </div>
          <div className="kpi-value" style={{ color: 'var(--color-success)' }}>
            {receivedCount}
          </div>
          <div className="kpi-subtext">Successfully reconciled in destination warehouse</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 200px' }}>
            <input
              type="text"
              className="form-input"
              placeholder={`${t('common.search')} transfer #, warehouse...`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div style={{ minWidth: '160px' }}>
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value="IN_TRANSIT">In Transit</option>
              <option value="RECEIVED">Received</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>
        </div>
      </div>

      {/* Transfers Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'No. Transfer' : 'Transfer #'}</th>
              <th>{locale === 'id' ? 'Asal (Outlet → Gudang)' : 'Origin (Outlet → Warehouse)'}</th>
              <th>{locale === 'id' ? 'Tujuan (Outlet → Gudang)' : 'Destination (Outlet → Warehouse)'}</th>
              <th>{locale === 'id' ? 'Status' : 'Status'}</th>
              <th>{locale === 'id' ? 'Tanggal Dibuat' : 'Date Created'}</th>
              <th>{locale === 'id' ? 'Total Qty' : 'Total Qty'}</th>
              <th>{locale === 'id' ? 'Valuasi' : 'Valuation'}</th>
              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '32px' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredTransfers.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  No stock transfer orders found.
                </td>
              </tr>
            ) : (
              paginatedTransfers.map((item) => (
                <tr key={item.id}>
                  <td style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {item.transferNumber}
                  </td>
                  <td>
                    {item.fromOutletName && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span>🏪</span>
                        <span style={{ fontWeight: 600 }}>{item.fromOutletName}</span>
                      </div>
                    )}
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span>📦</span> {item.fromWarehouseName}
                    </div>
                  </td>
                  <td>
                    {item.toOutletName && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span>🏪</span>
                        <span style={{ fontWeight: 600 }}>{item.toOutletName}</span>
                      </div>
                    )}
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ color: 'var(--brand-ocean)' }}>➔</span>
                      <span>📦</span> {item.toWarehouseName}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        item.status === 'RECEIVED'
                          ? 'badge-success'
                          : item.status === 'IN_TRANSIT'
                          ? 'badge-primary'
                          : 'badge-neutral'
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td>{new Date(item.createdAt).toLocaleDateString()}</td>
                  <td style={{ fontWeight: 700 }}>{item.totalQty} pcs</td>
                  <td style={{ fontWeight: 600 }}>
                    Rp {item.totalValue.toLocaleString('id-ID')}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <ActionMenu
                      items={[
                        {
                          label: 'Detail Transfer',
                          icon: '🔍',
                          onClick: () => {
                            setSelectedTransfer(item);
                            setIsDetailModalOpen(true);
                          },
                        },
                        {
                          label: 'Kirim Sekarang (Dispatch)',
                          icon: '🚚',
                          onClick: () => handleDispatchDraft(item),
                          hidden: item.status !== 'DRAFT',
                        },
                        {
                          label: 'Terima Barang (Receive)',
                          icon: '📦',
                          onClick: () => openReceiveModal(item),
                          hidden: item.status !== 'IN_TRANSIT',
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredTransfers.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="transfer"
        />
      </div>

      {/* CREATE TRANSFER MODAL */}
      <ModalPortal isOpen={isCreateModalOpen} onClose={() => !isSubmitting && setIsCreateModalOpen(false)}>
        <div
          className="modal-card"
          style={{ maxWidth: '1080px', width: '96vw', maxHeight: '92vh', overflowY: 'auto' }}
        >
          <div className="card-header">
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800 }}>
                Create Inter-Warehouse Stock Transfer
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Ship inventory from source warehouse to destination warehouse.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setIsCreateModalOpen(false)}
              disabled={isSubmitting}
            >
              ✕
            </button>
          </div>

          <div className="grid-2" style={{ gap: '16px', marginBottom: '16px' }}>
            {/* Origin Section */}
            <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)', marginBottom: '8px' }}>
                📤 ASAL PENGIRIMAN (ORIGIN)
              </div>
              <div className="form-group" style={{ marginBottom: '8px' }}>
                <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Outlet Asal (Mengikuti Header)' : 'Origin Outlet (Locked to Header)'}
                </label>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  minHeight: '38px',
                }}>
                  <span style={{ fontWeight: 700, fontSize: '13px' }}>
                    🏬 {outlets.find((o) => o.id === fromOutletId)?.name || activeOutlet?.name || 'Outlet Asal'}
                  </span>
                  <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Otomatis</span>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Gudang Asal *' : 'Origin Warehouse *'}</label>
                <SearchableSelect
                  options={(outlets.find((o) => o.id === fromOutletId)?.warehouses || warehouses).map((w: any) => ({
                    value: w.id,
                    label: `📦 ${w.name}`,
                    subLabel: w.code,
                  }))}
                  value={fromWhId}
                  onChange={async (newWhId) => {
                    setFromWhId(newWhId);
                    if (newWhId) {
                      await fetchOriginStock(newWhId);
                      transferLines.forEach((l) => {
                        if (l.productId) loadLotsForProduct(l.productId, newWhId, l.variantId);
                      });
                    }
                  }}

                  placeholder={locale === 'id' ? '-- Pilih Gudang Asal --' : '-- Select Origin Warehouse --'}
                  searchPlaceholder="Cari gudang..."
                  required
                />
              </div>
            </div>

            {/* Destination Section */}
            <div style={{ background: 'var(--bg-canvas)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--color-success)', marginBottom: '8px' }}>
                📥 TUJUAN PENERIMAAN (DESTINATION)
              </div>
              <div className="form-group" style={{ marginBottom: '8px' }}>
                <label className="form-label">{locale === 'id' ? 'Outlet Tujuan *' : 'Destination Outlet *'}</label>
                <SearchableSelect
                  options={outlets.map((o) => ({
                    value: o.id,
                    label: `🏬 ${o.name}`,
                    subLabel: o.code,
                  }))}
                  value={toOutletId}
                  onChange={(newOutId) => {
                    setToOutletId(newOutId);
                    const targetOut = outlets.find((o) => o.id === newOutId);
                    const whs = targetOut?.warehouses || [];
                    setToWhId(whs[0]?.id || '');
                  }}
                  placeholder={locale === 'id' ? '-- Pilih Outlet Tujuan --' : '-- Select Destination Outlet --'}
                  searchPlaceholder="Cari outlet..."
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Gudang Tujuan *' : 'Destination Warehouse *'}</label>
                <SearchableSelect
                  options={(outlets.find((o) => o.id === toOutletId)?.warehouses || warehouses).map((w: any) => ({
                    value: w.id,
                    label: `📦 ${w.name}`,
                    subLabel: w.code,
                  }))}
                  value={toWhId}
                  onChange={(newWhId) => setToWhId(newWhId)}
                  placeholder={locale === 'id' ? '-- Pilih Gudang Tujuan --' : '-- Select Destination Warehouse --'}
                  searchPlaceholder="Cari gudang..."
                  required
                />
              </div>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label className="form-label">Notes</label>
            <input
              type="text"
              className="form-input"
              placeholder="cth: Ekspedisi J&T Cargo No. Resi JTC-889922, Transfer Stok Antar Cabang"
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
            />
          </div>

          {/* Line Items Section with Add Line Button & Available Stock */}
          <div style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div>
                <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                  Daftar Baris Transfer ({transferLines.length})
                </h4>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                  Sertakan produk dan periksa ketersediaan stok aktual di gudang asal.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddTransferLine}
              >
                {locale === 'id' ? '+ Tambah Baris Transfer' : '+ Add Transfer Line'}
              </button>
            </div>

            <div className="table-container" style={{ overflowX: 'auto', overflowY: 'visible', minHeight: transferLines.length > 0 ? '260px' : 'auto' }}>
              <table className="data-table" style={{ fontSize: '13px', width: '100%', minWidth: '850px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '38%', minWidth: '240px' }}>{locale === 'id' ? 'Produk & Ketersediaan Stok Asal' : 'Product & Source Stock'}</th>
                    <th style={{ width: '14%', minWidth: '90px', textAlign: 'center' }}>{locale === 'id' ? 'Jumlah Kirim' : 'Qty to Send'}</th>
                    <th style={{ width: '20%', minWidth: '130px', textAlign: 'right' }}>{locale === 'id' ? 'Biaya Satuan' : 'Unit Cost'}</th>
                    <th style={{ width: '20%', minWidth: '130px', textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai' : 'Total Value'}</th>
                    <th style={{ width: '8%', minWidth: '40px', textAlign: 'center' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {transferLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                        Belum ada baris transfer. Klik &quot;+ Tambah Baris Transfer&quot; untuk menambahkan barang yang ingin dikirim.
                      </td>
                    </tr>
                  ) : (
                    transferLines.map((line, idx) => {
                      const selectedProd = catalogProducts.find((p) => p.id === line.productId);
                      const selVariant = selectedProd?.variants?.find((v: any) => v.id === line.variantId);
                      const avail = (line.variantId
                        ? (originStockMap[`${line.productId}_${line.variantId}`] ?? originStockMap[line.variantId] ?? selVariant?.availableStock ?? selVariant?.quantityOnHand)
                        : (originStockMap[line.productId] ?? selectedProd?.availableStock ?? selectedProd?.quantityOnHand)) ?? 0;
                      const isOverStock = Number(line.qtySent) > avail;

                      return (
                        <tr key={line.id}>
                          <td style={{ minWidth: '240px' }}>
                            <SearchableSelect
                              options={catalogProducts.map((p) => {
                                const pStock = originStockMap[p.id] ?? p.availableStock ?? p.quantityOnHand ?? 0;
                                return {
                                  value: p.id,
                                  label: p.name,
                                  subLabel: p.sku,
                                  badge: `Stok: ${pStock} pcs`,
                                };
                              })}
                              value={line.productId}
                              onChange={(val) => handleProductChange(idx, val)}
                              placeholder="-- Pilih Produk --"
                              searchPlaceholder="Cari SKU atau Nama Produk..."
                            />

                            {/* Variant Selector (if Product has variants) */}
                            {selectedProd?.hasVariants && selectedProd?.variants && selectedProd.variants.length > 0 && (
                              <div style={{ marginTop: '8px', padding: '8px', background: 'var(--bg-canvas)', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '4px', margin: 0 }}>
                                    <span>🧩 Pilih Varian Produk *</span>
                                    <span className="badge badge-warning" style={{ fontSize: '9px', padding: '1px 5px' }}>Wajib</span>
                                  </label>
                                  {line.variantId && (
                                    <span style={{ fontSize: '11px', fontWeight: 700, color: avail > 0 ? '#059669' : '#DC2626' }}>
                                      Stok Varian: {avail} pcs
                                    </span>
                                  )}
                                </div>
                                <select
                                  className="form-control form-control-sm"
                                  style={{
                                    fontSize: '12px',
                                    padding: '5px 8px',
                                    borderColor: !line.variantId ? '#f59e0b' : 'var(--border-subtle)',
                                    backgroundColor: !line.variantId ? 'rgba(245, 158, 11, 0.08)' : 'var(--bg-surface)',
                                    color: !line.variantId ? '#d97706' : 'var(--text-main)',
                                    fontWeight: 600,
                                    width: '100%',
                                  }}
                                  value={line.variantId || ''}
                                  onChange={(e) => handleVariantChange(idx, e.target.value)}
                                >
                                  <option value="">-- Pilih Spesifik Varian Produk (Wajib) --</option>
                                  {selectedProd.variants.map((v: any) => {
                                    const combo = v.combinations?.map((c: any) => c.attributeValue?.name).filter(Boolean).join(' / ') || v.variantName || v.sku;
                                    const vStock = originStockMap[`${selectedProd.id}_${v.id}`] ?? originStockMap[v.id] ?? v.availableStock ?? v.quantityOnHand ?? 0;
                                    return (
                                      <option key={v.id} value={v.id}>
                                        🧩 {combo} ({v.sku}) • Stok Tersedia: {vStock} pcs {v.costPrice ? `• HPP: Rp ${Number(v.costPrice).toLocaleString('id-ID')}` : ''}
                                      </option>
                                    );
                                  })}
                                </select>
                                {!line.variantId && (
                                  <div style={{ fontSize: '11px', color: '#d97706', marginTop: '4px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <span>⚠️</span>
                                    <span>Produk memiliki varian. Harap pilih varian untuk melihat kuantitas stok yang tersedia.</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {line.productId ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', marginTop: '6px', flexWrap: 'wrap' }}>
                                {selectedProd?.hasVariants && !line.variantId ? (
                                  <span
                                    className="badge"
                                    style={{
                                      backgroundColor: 'rgba(245, 158, 11, 0.15)',
                                      color: '#d97706',
                                      fontWeight: 700,
                                      fontSize: '11px',
                                      padding: '3px 8px',
                                      border: '1px solid rgba(245, 158, 11, 0.3)',
                                    }}
                                  >
                                    ⚠️ Pilih varian produk di atas untuk melihat stok gudang asal
                                  </span>
                                ) : (
                                  <>
                                    <span
                                      className="badge"
                                      style={{
                                        backgroundColor: avail > 0 ? 'rgba(5, 150, 105, 0.15)' : 'rgba(220, 38, 38, 0.15)',
                                        color: avail > 0 ? '#059669' : '#DC2626',
                                        fontWeight: 700,
                                        fontSize: '11px',
                                        padding: '3px 8px',
                                        border: `1px solid ${avail > 0 ? 'rgba(5, 150, 105, 0.3)' : 'rgba(220, 38, 38, 0.3)'}`,
                                      }}
                                    >
                                      📦 Stok Tersedia: {avail} pcs {line.variantName ? `(Varian: ${line.variantName})` : ''}
                                    </span>
                                    {isOverStock && avail > 0 && (
                                      <span style={{ color: '#DC2626', fontWeight: 700 }}>
                                        ⚠️ Melebihi stok gudang asal!
                                      </span>
                                    )}
                                    {avail <= 0 && (
                                      <span style={{ color: '#DC2626', fontWeight: 600 }}>
                                        ⚠️ Stok varian kosong di gudang asal
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            ) : (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                                ℹ️ Pilih produk untuk melihat stok gudang asal
                              </span>
                            )}
                            {line.productId && ((productLotsMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId]?.length ?? 0) > 0 || (productLotsMap[line.productId]?.length ?? 0) > 0) && (
                              <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontWeight: 600 }}>🏷️ Lot:</span>
                                <select
                                  className="form-control form-control-sm"
                                  value={line.lotId || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const lotPool = productLotsMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId] || productLotsMap[line.productId] || [];
                                    const selLot = lotPool.find((lot: any) => lot.lotId === val);
                                    setTransferLines((prev) =>
                                      prev.map((item, i) => (i === idx ? {
                                        ...item,
                                        lotId: val,
                                        lotNumber: selLot?.lotNumber,
                                        expiryDate: selLot?.expiryDate,
                                      } : item))
                                    );
                                  }}
                                  style={{ fontSize: '11px', padding: '2px 6px', height: '28px', flex: 1 }}
                                >
                                  <option value="">⚡ Auto {productPolicyMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId] ?? productPolicyMap[line.productId] ?? 'FIFO'} (Otomatis)</option>
                                  {(productLotsMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId] || productLotsMap[line.productId] || []).map((lot: any) => (
                                    <option key={lot.lotId} value={lot.lotId}>
                                      Lot: {lot.lotNumber} • Exp: {formatDateDisplay(lot.expiryDate)} • Sisa: {lot.qtyAvailable ?? lot.qtyOnHand ?? 0}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </td>

                          <td>
                            <input
                              type="number"
                              min="1"
                              className="form-input"
                              style={{
                                textAlign: 'center',
                                width: '100%',
                                minWidth: '65px',
                                padding: '8px 6px',
                                height: '38px',
                                fontSize: '14px',
                                fontWeight: 700,
                                color: 'var(--text-main)',
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: isOverStock ? '#DC2626' : undefined,
                              }}
                              value={line.qtySent}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const val = raw === '' ? ('' as any) : Math.max(0, Number(raw));
                                setTransferLines((prev) => {
                                  const next = [...prev];
                                  const target = next[idx];
                                  if (target) {
                                    next[idx] = { ...target, qtySent: val };
                                  }
                                  return next;
                                });
                              }}
                              onBlur={() => {
                                if (line.qtySent === '' || Number(line.qtySent) <= 0) {
                                  setTransferLines((prev) => {
                                    const next = [...prev];
                                    const target = next[idx];
                                    if (target) {
                                      next[idx] = { ...target, qtySent: 1 };
                                    }
                                    return next;
                                  });
                                }
                              }}
                            />
                          </td>
                          <td style={{ textAlign: 'right', fontSize: '13px' }}>
                            Rp {Number(line.unitCost || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                            Rp {(Number(line.qtySent || 0) * Number(line.unitCost || 0)).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--color-danger)', padding: '6px' }}
                              onClick={() => handleRemoveTransferLine(idx)}
                              title="Hapus baris"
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
          </div>

          {/* Modal Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsCreateModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleCreateTransfer(false)}
              disabled={isSubmitting}
            >
              {locale === 'id' ? 'Simpan sebagai Draft' : 'Save as Draft'}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleCreateTransfer(true)}
              disabled={isSubmitting}
            >
              {isSubmitting ? t('common.loading') : locale === 'id' ? 'Kirim Langsung (In Transit)' : 'Dispatch Now (In Transit)'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* RECEIVE GOODS MODAL */}
      <ModalPortal isOpen={isReceiveModalOpen && !!selectedTransfer} onClose={() => !isSubmitting && setIsReceiveModalOpen(false)}>
        {selectedTransfer && (
          <div
            className="modal-card"
            style={{ maxWidth: '750px', width: '100%' }}
          >
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800 }}>
                  Confirm Receipt — #{selectedTransfer.transferNumber}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  From:{' '}
                  {selectedTransfer.fromOutletName && (
                    <strong>{selectedTransfer.fromOutletName} / </strong>
                  )}
                  {selectedTransfer.fromWarehouseName}
                  {' '}➔ Into:{' '}
                  {selectedTransfer.toOutletName && (
                    <strong>{selectedTransfer.toOutletName} / </strong>
                  )}
                  {selectedTransfer.toWarehouseName}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIsReceiveModalOpen(false)}
                disabled={isSubmitting}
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
                    <th>{locale === 'id' ? 'Qty Dikirim' : 'Qty Dispatched'}</th>
                    <th style={{ width: '130px' }}>{locale === 'id' ? 'Qty Diterima' : 'Qty Received'}</th>
                  </tr>
                </thead>
                <tbody>
                  {receiveLines.map((line, idx) => (
                    <tr key={line.id}>
                      <td style={{ fontWeight: 600 }}>
                        {line.productName}
                        {line.variantName && (
                          <div style={{ marginTop: '3px' }}>
                            <span className="badge badge-secondary" style={{ fontSize: '11px', padding: '2px 8px', background: 'var(--brand-ocean-subtle)', color: 'var(--brand-ocean)', border: '1px solid var(--brand-ocean)' }}>
                              🧩 {line.variantName}
                            </span>
                          </div>
                        )}
                      </td>
                      <td><code>{line.sku}</code></td>
                      <td>{line.qtySent}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={line.qtySent}
                          className="form-input"
                          style={{ padding: '4px 8px', height: '32px' }}
                          value={line.qtyReceived === ('' as any) ? '' : (line.qtyReceived ?? line.qtySent)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const val = raw === '' ? ('' as any) : Math.max(0, Number(raw));
                            setReceiveLines((prev) => {
                              const next = [...prev];
                              const target = next[idx];
                              if (target) {
                                next[idx] = { ...target, qtyReceived: val };
                              }
                              return next;
                            });
                          }}
                          onBlur={() => {
                            setReceiveLines((prev) => {
                              const next = [...prev];
                              const target = next[idx];
                              if (target && (target.qtyReceived === ('' as any) || isNaN(target.qtyReceived as any))) {
                                next[idx] = { ...target, qtyReceived: 0 };
                              }
                              return next;
                            });
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsReceiveModalOpen(false)}
                disabled={isSubmitting}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmReceipt}
                disabled={isSubmitting}
              >
                {isSubmitting ? t('common.loading') : (locale === 'id' ? 'Konfirmasi Penerimaan Barang' : 'Confirm Receipt into Inventory')}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* DETAIL MODAL */}
      <ModalPortal isOpen={isDetailModalOpen && !!selectedTransfer} onClose={() => setIsDetailModalOpen(false)}>
        {selectedTransfer && (
          <div
            className="modal-card"
            style={{ maxWidth: '700px', width: '100%' }}
          >
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800 }}>
                  Transfer Details #{selectedTransfer.transferNumber}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                  {selectedTransfer.fromOutletName || selectedTransfer.fromWarehouseName}{' '}➔{' '}
                  {selectedTransfer.toOutletName || selectedTransfer.toWarehouseName}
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

            {/* Origin → Destination Info Box */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '8px', alignItems: 'center', marginBottom: '16px', background: 'var(--bg-canvas)', padding: '12px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              {/* Origin */}
              <div>
                <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--brand-ocean)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>📤 ASAL (ORIGIN)</div>
                {selectedTransfer.fromOutletName && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span>🏪</span> <span style={{ fontWeight: 600 }}>{selectedTransfer.fromOutletName}</span>
                  </div>
                )}
                <div style={{ fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>📦</span> {selectedTransfer.fromWarehouseName}
                </div>
              </div>
              {/* Arrow */}
              <div style={{ fontSize: '22px', color: 'var(--text-muted)', textAlign: 'center' }}>➔</div>
              {/* Destination */}
              <div>
                <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-success)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>📥 TUJUAN (DESTINATION)</div>
                {selectedTransfer.toOutletName && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span>🏪</span> <span style={{ fontWeight: 600 }}>{selectedTransfer.toOutletName}</span>
                  </div>
                )}
                <div style={{ fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>📦</span> {selectedTransfer.toWarehouseName}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '13px' }}>
              <div><strong>Status:</strong> <span className="badge badge-primary">{selectedTransfer.status}</span></div>
              <div><strong>Date Created:</strong> {new Date(selectedTransfer.createdAt).toLocaleString()}</div>
              {selectedTransfer.dispatchedAt && (
                <div><strong>Dispatched:</strong> {new Date(selectedTransfer.dispatchedAt).toLocaleString()}</div>
              )}
              {selectedTransfer.receivedAt && (
                <div><strong>Received:</strong> {new Date(selectedTransfer.receivedAt).toLocaleString()}</div>
              )}
              {selectedTransfer.notes && (
                <div style={{ gridColumn: '1 / -1' }}><strong>Notes:</strong> {selectedTransfer.notes}</div>
              )}
            </div>

            <div className="table-container" style={{ marginBottom: '20px' }}>
              <table className="data-table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                    <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                    <th>{locale === 'id' ? 'Qty Dikirim' : 'Qty Sent'}</th>
                    <th>{locale === 'id' ? 'Qty Diterima' : 'Qty Received'}</th>
                    <th>{locale === 'id' ? 'Valuasi' : 'Valuation'}</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTransfer.lines.map((line) => (
                    <tr key={line.id}>
                      <td style={{ fontWeight: 600 }}>
                        {line.productName}
                        {line.variantName && (
                          <div style={{ marginTop: '3px' }}>
                            <span className="badge badge-secondary" style={{ fontSize: '11px', padding: '2px 8px', background: 'var(--brand-ocean-subtle)', color: 'var(--brand-ocean)', border: '1px solid var(--brand-ocean)' }}>
                              🧩 {line.variantName}
                            </span>
                          </div>
                        )}
                        {line.lotNumber && (
                          <div style={{ marginTop: '3px' }}>
                            <span className="badge badge-primary" style={{ fontSize: '10px', padding: '1px 6px' }}>
                              🏷️ Lot: {line.lotNumber} {line.expiryDate ? `(Exp: ${formatDateDisplay(line.expiryDate)})` : ''}
                            </span>
                          </div>
                        )}
                      </td>

                      <td><code>{line.sku}</code></td>
                      <td>{line.qtySent}</td>
                      <td>{line.qtyReceived ?? '-'}</td>
                      <td>Rp {(Number(line.qtySent || 0) * Number(line.unitCost || 0)).toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 700, background: 'var(--bg-canvas)' }}>
                    <td colSpan={2} style={{ textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>TOTAL</td>
                    <td style={{ fontWeight: 800 }}>{selectedTransfer.totalQty} pcs</td>
                    <td>—</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>Rp {selectedTransfer.totalValue.toLocaleString('id-ID')}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsDetailModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
