'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';
import { useToast } from '@/lib/toast-context';

interface PurchaseReceiptLine {
  id: string;
  productId: string;
  product?: { id: string; name: string; sku: string; code: string; isLotTracked?: boolean };
  lot?: { id: string; lotNumber: string; expiryDate?: string };
  uom?: { id: string; name: string; code: string };
  qtyReceived: number;
  unitCost: number;
  subtotal: number;
}

interface PurchaseReceiptItem {
  id: string;
  receiptNumber: string;
  grnNumber?: string;
  receivedDate: string;
  purchaseOrderId?: string;
  purchaseOrder?: { poNumber: string; supplier?: { name: string } };
  supplier?: { id: string; name: string; code: string };
  warehouse?: { id: string; name: string; code: string };
  receivedBy?: { displayName?: string; email: string };
  notes?: string;
  lines: PurchaseReceiptLine[];
}

interface PurchaseOrderItem {
  id: string;
  poNumber: string;
  supplierId: string;
  warehouseId?: string;
  status?: string;
  totalAmount?: number;
  orderDate?: string;
  createdAt?: string;
  supplier?: { id: string; name: string };
  warehouse?: { id: string; name: string };
  lines?: {
    id: string;
    productId: string;
    qtyOrdered: number;
    qtyReceived: number;
    unitPrice: number;
    uomId?: string;
    uom?: { id: string; name: string; code: string };
    product?: { id: string; name: string; sku: string; code: string; isLotTracked?: boolean };
  }[];
}

interface ReceiptFormLine {
  poLineId?: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  product?: any;
  productName: string;
  sku: string;
  uomId: string;
  uomName: string;
  conversionRatio: number;
  poUomId: string;
  poUomName: string;
  poRatio: number;
  baseUomId: string;
  baseUomCode: string;
  qtyOrdered: number;
  alreadyReceived: number;
  remainingQty: number;
  qtyReceived: number;
  unitCost: number;
  isLotTracked: boolean;
  lotNumber: string;
  expiryDate: string;
  sequence: number;
}

export default function GoodsReceiptPage() {
  const { activeOutlet, activeWarehouse } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const initialPoId = searchParams.get('poId');
  const hasAutoOpenedPoRef = useRef(false);

  const [receipts, setReceipts] = useState<PurchaseReceiptItem[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderItem[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableSearch, setTableSearch] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State: Create Goods Receipt (GRN)
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [outletId, setOutletId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [deliveryOrderNumber, setDeliveryOrderNumber] = useState('');
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
  const [receiptNotes, setReceiptNotes] = useState('');
  const [formLines, setFormLines] = useState<ReceiptFormLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Detail Modal State
  const [selectedReceipt, setSelectedReceipt] = useState<PurchaseReceiptItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // Helper to generate default lot number: SKU-YYYYMMDD-sequence based on Expiry Date or Receipt Date
  const generateLotNumber = (sku: string, dateStr: string, seq: number) => {
    const cleanSku = (sku || 'LOT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const d = dateStr ? new Date(dateStr) : new Date();
    const yyyymmdd = isNaN(d.getTime())
      ? new Date().toISOString().slice(0, 10).replace(/-/g, '')
      : `${d.getFullYear()}${(d.getMonth() + 1).toString().padStart(2, '0')}${d.getDate().toString().padStart(2, '0')}`;
    const seqStr = seq.toString().padStart(2, '0');
    return `${cleanSku}-${yyyymmdd}-${seqStr}`;
  };

  // Helper for default expiry date (1 year from now)
  const getDefaultExpiryDate = () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  };

  const latestReqIdRef = useRef(0);

  // Load GRNs, Open POs, Outlets, and Products
  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [grnRes, poRes, outletsRes, prodsRes] = await Promise.all([
        api.get<PurchaseReceiptItem[]>('/procurement/purchase-receipts'),
        api.get<PurchaseOrderItem[]>('/procurement/purchase-orders'),
        api.get<any[]>('/company/outlets'),
        api.get<any>('/catalog/products?limit=100&canBePurchased=true'),
      ]);

      if (reqId === latestReqIdRef.current) {
        setReceipts(grnRes || []);
        const approvedPos = (poRes || []).filter((p) => ['SUBMITTED', 'PARTIALLY_RECEIVED'].includes(p.status as any));
        setPurchaseOrders(approvedPos);
        setOutlets(outletsRes || []);
        setProducts(prodsRes?.items || prodsRes || []);

        if (initialPoId && !hasAutoOpenedPoRef.current && approvedPos && approvedPos.length > 0) {
          const found = approvedPos.find((p) => p.id === initialPoId);
          if (found) {
            hasAutoOpenedPoRef.current = true;
            openCreateModal(found.id);
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }
        }
      }
    } catch (err) {
      if (reqId === latestReqIdRef.current) {
        console.warn('Could not load GRN data:', err);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPoId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [tableSearch]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setModalOpen(false);
      setDetailModalOpen(false);
      setSelectedReceipt(null);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // When PO selection changes, load lines & auto-match outlet/warehouse
  const handlePoChange = async (poId: string) => {
    setSelectedPoId(poId);
    if (!poId) {
      setFormLines([]);
      return;
    }

    const po = purchaseOrders.find((p) => p.id === poId);
    if (po) {
      setSupplierId(po.supplierId || po.supplier?.id || '');
      if (po.warehouseId) {
        if (!activeOutlet?.id || activeOutlet.id === 'ALL') {
          const foundOutlet = outlets.find((o) =>
            o.warehouses?.some((w: any) => w.id === po.warehouseId)
          );
          if (foundOutlet) {
            setOutletId(foundOutlet.id);
          }
        }
        setWarehouseId(po.warehouseId);
      }
    }

    try {
      const poDetail = await api.get<PurchaseOrderItem>(`/procurement/purchase-orders/${poId}`);
      if (poDetail) {
        setSupplierId(poDetail.supplierId || poDetail.supplier?.id || '');
        const whId = poDetail.warehouseId || poDetail.warehouse?.id || '';
        if (whId) {
          if (!activeOutlet?.id || activeOutlet.id === 'ALL') {
            const foundOutlet = outlets.find((o) =>
              o.warehouses?.some((w: any) => w.id === whId)
            );
            if (foundOutlet) {
              setOutletId(foundOutlet.id);
            }
          }
          setWarehouseId(whId);
        }

        const defaultExp = getDefaultExpiryDate();
        const lines: ReceiptFormLine[] = (poDetail.lines || []).map((l: any) => {
          const variantName = l.variant?.variantName || l.variantName;
          const sku = l.variant?.sku || l.product?.sku || l.product?.code || 'SKU';
          const remaining = Math.max(0, l.qtyOrdered - (l.qtyReceived || 0));
          const isLotTracked = l.product?.isLotTracked === true;
          const baseUomId = l.product?.baseUomId || l.product?.baseUom?.id || '';
          const baseUomCode = l.product?.baseUom?.code || l.product?.baseUom?.name || 'Unit';
          const poUomId = l.uomId || l.uom?.id || baseUomId;
          const poUomName = l.uom?.code || l.uom?.name || baseUomCode;

          // Find ratio of the PO line's UoM to product.baseUom
          let poRatio = 1;
          const allConversions = l.product?.uomConversions || products.find((p) => p.id === l.productId)?.uomConversions || [];
          if (poUomId !== baseUomId) {
            const conv = allConversions.find((c: any) => c.fromUomId === poUomId || c.fromUom?.id === poUomId);
            poRatio = Number(conv?.conversionRatio) || 1;
          }

          // Ensure product object has full uomConversions
          const fullProduct = l.product || products.find((p) => p.id === l.productId);
          if (fullProduct && (!fullProduct.uomConversions || fullProduct.uomConversions.length === 0)) {
            const foundP = products.find((p) => p.id === l.productId);
            if (foundP?.uomConversions) {
              fullProduct.uomConversions = foundP.uomConversions;
            }
          }

          return {
            poLineId: l.id,
            productId: l.productId,
            variantId: l.variantId || undefined,
            variantName,
            product: fullProduct,
            productName: variantName ? `${l.product?.name || 'Produk'} (${variantName})` : (l.product?.name || 'Produk'),
            sku,
            uomId: poUomId,
            uomName: poUomName,
            conversionRatio: poRatio,
            poUomId,
            poUomName,
            poRatio,
            baseUomId,
            baseUomCode,
            qtyOrdered: l.qtyOrdered,
            alreadyReceived: l.qtyReceived || 0,
            remainingQty: remaining,
            qtyReceived: remaining > 0 ? remaining : 0,
            unitCost: l.unitPrice || 0,
            isLotTracked,
            lotNumber: isLotTracked ? generateLotNumber(sku, defaultExp, 1) : '',
            expiryDate: isLotTracked ? defaultExp : '',
            sequence: 1,
          };
        });
        setFormLines(lines);
      }
    } catch (err: any) {
      setFormError((locale === 'id' ? 'Gagal memuat detail item Purchase Order' : 'Failed to load Purchase Order items'));
    }
  };

  // Close Create GRN Modal
  const closeCreateModal = () => {
    setModalOpen(false);
    setSelectedPoId('');
    setFormLines([]);
    setFormError(null);
    hasAutoOpenedPoRef.current = true;
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  // Open Create GRN Modal
  const openCreateModal = (poId?: string) => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast((locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum membuat Penerimaan Barang.' : 'Please select a specific outlet in the header (not All Outlets) before creating a Goods Receipt.'), 'error');
      return;
    }
    const targetPoId = poId || '';
    setSelectedPoId(targetPoId);
    const defOutlet = (activeOutlet && outlets.find((o) => o.id === activeOutlet.id)) || outlets[0];
    const outletWhs = defOutlet?.warehouses || [];
    setOutletId(defOutlet?.id || activeOutlet?.id || '');
    setWarehouseId(
      (activeWarehouse?.id && outletWhs.some((w: any) => w.id === activeWarehouse.id))
        ? activeWarehouse.id
        : (outletWhs[0]?.id || ''),
    );
    setFormLines([]);
    setReceiptDate(new Date().toISOString().slice(0, 10));
    setDeliveryOrderNumber(`SJ-${Date.now().toString().slice(-4)}`);
    setReceiptNotes('');
    setFormError(null);
    setModalOpen(true);
    if (targetPoId) {
      handlePoChange(targetPoId);
    }
  };

  // Split / Add extra Lot Batch for the same product line
  const handleAddSplitLot = (index: number) => {
    setFormLines((prev) => {
      const baseLine = prev[index];
      if (!baseLine) return prev;

      // Batches for this same product
      const existingBatches = prev.filter((l) => (l.poLineId ? l.poLineId === baseLine.poLineId : l.productId === baseLine.productId));
      const nextSeq = existingBatches.length + 1;
      const defaultExp = getDefaultExpiryDate();

      // Calculate total allocated in Base UoM
      const totalAllocatedBase = existingBatches.reduce((acc, b) => {
        const r = Number(b.conversionRatio) || 1;
        return acc + (Number(b.qtyReceived) || 0) * r;
      }, 0);

      // Remaining PO quantity converted to Base UoM
      const remainingBase = baseLine.remainingQty * (baseLine.poRatio || 1);
      const unallocatedBase = Math.max(0, remainingBase - totalAllocatedBase);

      // Converted into baseLine's current selected UoM
      const currentRatio = Number(baseLine.conversionRatio) || 1;
      const unallocatedInCurrentUom = currentRatio > 0 ? Number((unallocatedBase / currentRatio).toFixed(4)) : 0;

      const newLine: ReceiptFormLine = {
        ...baseLine,
        sequence: nextSeq,
        qtyReceived: unallocatedInCurrentUom,
        expiryDate: defaultExp,
        lotNumber: generateLotNumber(baseLine.sku, defaultExp, nextSeq),
      };

      // Insert directly after the last batch of this product
      let lastIndex = index;
      for (let i = prev.length - 1; i >= 0; i--) {
        const l = prev[i]!;
        if (l.poLineId ? l.poLineId === baseLine.poLineId : l.productId === baseLine.productId) {
          lastIndex = i;
          break;
        }
      }

      const next = [...prev];
      next.splice(lastIndex + 1, 0, newLine);
      return next;
    });
  };

  // Remove a split batch row
  const handleRemoveSplitLot = (index: number) => {
    setFormLines((prev) => {
      if (prev.length <= 1) return prev;
      const targetLine = prev[index];
      if (!targetLine) return prev;
      const siblings = prev.filter((l) => (l.poLineId ? l.poLineId === targetLine.poLineId : l.productId === targetLine.productId));
      if (siblings.length <= 1) {
        showToast(locale === 'id' ? 'Minimal harus ada 1 baris penerimaan untuk produk ini.' : 'At least 1 receiving line is required for this product.', 'warning');
        return prev;
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  // Toggle lot tracking for a line item
  const handleToggleLotTracked = (index: number) => {
    setFormLines((prev) => {
      const next = [...prev];
      const target = next[index];
      if (target) {
        const nowLotTracked = !target.isLotTracked;
        const defaultExp = getDefaultExpiryDate();
        next[index] = {
          ...target,
          isLotTracked: nowLotTracked,
          lotNumber: nowLotTracked
            ? (target.lotNumber && target.lotNumber !== '-' ? target.lotNumber : generateLotNumber(target.sku, defaultExp, 1))
            : '',
          expiryDate: nowLotTracked ? (target.expiryDate || defaultExp) : '',
        };
      }
      return next;
    });
  };

  // Update line UoM selection & auto recalculate quantity based on conversion ratio
  const handleUpdateLineUom = (index: number, newUomId: string, newRatio: number) => {
    setFormLines((prev) => {
      const next = [...prev];
      const target = next[index];
      if (!target) return prev;

      const oldRatio = Number(target.conversionRatio) || 1;
      const oldQty = Number(target.qtyReceived) || 0;

      // Convert quantity to preserve the physical amount
      let convertedQty = oldQty;
      if (oldQty > 0 && oldRatio !== newRatio && newRatio > 0) {
        const baseQty = oldQty * oldRatio;
        convertedQty = Number((baseQty / newRatio).toFixed(4));
      }

      // Convert unit cost
      let convertedCost = target.unitCost;
      if (target.unitCost > 0 && oldRatio !== newRatio && oldRatio > 0) {
        const baseCost = target.unitCost / oldRatio;
        convertedCost = Number((baseCost * newRatio).toFixed(2));
      }

      const allConversions = target.product?.uomConversions || [];
      const foundConv = allConversions.find(
        (c: any) => c.fromUomId === newUomId || c.fromUom?.id === newUomId,
      );
      const uomName = foundConv?.fromUom?.code || foundConv?.fromUom?.name || (newUomId === target.baseUomId ? target.baseUomCode : target.uomName);

      next[index] = {
        ...target,
        uomId: newUomId,
        uomName,
        conversionRatio: newRatio,
        qtyReceived: convertedQty,
        unitCost: convertedCost,
      };
      return next;
    });
  };

  // Update specific line field (with auto lot-number recalculation on expiry change)
  const handleLineChange = (index: number, field: keyof ReceiptFormLine, value: any) => {
    setFormLines((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      const current = { ...next[index]!, [field]: value } as ReceiptFormLine;

      // If expiry date changed, automatically regenerate the lot number using the new expiry date
      if (field === 'expiryDate') {
        current.lotNumber = generateLotNumber(current.sku, value, current.sequence);
      }

      next[index] = current;
      return next;
    });
  };

  // Submit Goods Receipt
  const handleSaveGRN = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPoId) {
      setFormError((locale === 'id' ? 'Pilih Purchase Order terlebih dahulu.' : 'Select a Purchase Order first.'));
      return;
    }

    if (!warehouseId) {
      setFormError((locale === 'id' ? 'Pilih Gudang Penerimaan terlebih dahulu.' : 'Select the Receiving Warehouse first.'));
      return;
    }

    // Filter lines that have qtyReceived > 0
    const validLines = formLines.filter((l) => Number(l.qtyReceived) > 0);
    if (validLines.length === 0) {
      setFormError((locale === 'id' ? 'Harap masukkan jumlah penerimaan (Qty Diterima > 0) minimal untuk satu item.' : 'Please enter a received quantity (Qty Received > 0) for at least one item.'));
      return;
    }

    // Validation: Total qtyReceived per product must NOT exceed remainingQty in Base UoM
    for (const group of groupedFormLines) {
      const remainingBase = group.baseLine.remainingQty * (group.baseLine.poRatio || 1);
      if (group.totalReceivedBase > remainingBase + 0.001) {
        const overInPoUom = Number(((group.totalReceivedBase - remainingBase) / (group.baseLine.poRatio || 1)).toFixed(4));
        setFormError(
          `Total Qty Diterima untuk "${group.baseLine.productName}" (${group.totalReceivedInPoUom} ${group.baseLine.poUomName}) melebihi sisa pesanan PO (${group.baseLine.remainingQty} ${group.baseLine.poUomName}). Kelebihan: +${overInPoUom} ${group.baseLine.poUomName}. Silakan sesuaikan jumlah qty pada setiap lot.`,
        );
        return;
      }
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const payload = {
        purchaseOrderId: selectedPoId,
        supplierId,
        warehouseId,
        notes: `DO: ${deliveryOrderNumber}. ${receiptNotes || ''}`,
        lines: validLines.map((l) => ({
          poLineId: l.poLineId,
          productId: l.productId,
          variantId: l.variantId || undefined,
          lotNumber: l.isLotTracked
            ? (l.lotNumber || generateLotNumber(l.sku, l.expiryDate || receiptDate, l.sequence))
            : undefined,
          expiryDate: l.isLotTracked && l.expiryDate ? l.expiryDate : undefined,
          uomId: l.uomId,
          qtyReceived: Number(l.qtyReceived),
          unitCost: Number(l.unitCost),
        })),
      };

      const res = await api.post<any>('/procurement/purchase-receipts', payload);
      showToast((locale === 'id' ? `Penerimaan barang #${res.receiptNumber || 'GRN'} berhasil diposting ke stok gudang!` : `Goods receipt #${res.receiptNumber || 'GRN'} posted to warehouse stock!`), 'success');
      closeCreateModal();
      loadData();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal mencatat penerimaan barang.' : 'Failed to record goods receipt.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // View Receipt Detail Modal
  const openDetailModal = (receipt: PurchaseReceiptItem) => {
    setSelectedReceipt(receipt);
    setDetailModalOpen(true);
  };

  const formatCurrency = (val?: number | null) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(val || 0)
      .replace(/\u00a0/g, ' ');
  };

  const filteredReceipts = receipts.filter((grn) => {
    const resolvedPoNo = grn.purchaseOrder?.poNumber || purchaseOrders.find((p) => p.id === grn.purchaseOrderId)?.poNumber || '';
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    const grnNo = (grn.receiptNumber || grn.grnNumber || '').toLowerCase();
    const poNo = (resolvedPoNo || grn.purchaseOrderId || '').toLowerCase();
    const supp = (grn.purchaseOrder?.supplier?.name || grn.supplier?.name || '').toLowerCase();
    const wh = (grn.warehouse?.name || '').toLowerCase();
    const notes = (grn.notes || '').toLowerCase();
    return grnNo.includes(q) || poNo.includes(q) || supp.includes(q) || wh.includes(q) || notes.includes(q);
  });

  const paginatedReceipts = filteredReceipts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Group formLines by unique PO line / product variant with UOM conversion awareness
  const groupedFormLines = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        baseLine: ReceiptFormLine;
        items: { line: ReceiptFormLine; idx: number }[];
        totalReceivedBase: number;
        totalReceivedInPoUom: number;
      }
    >();

    formLines.forEach((line, idx) => {
      const key = line.poLineId || `${line.productId}_${line.variantId || ''}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          baseLine: line,
          items: [],
          totalReceivedBase: 0,
          totalReceivedInPoUom: 0,
        });
      }
      const group = map.get(key)!;
      group.items.push({ line, idx });
      const itemRatio = Number(line.conversionRatio) || 1;
      group.totalReceivedBase += (Number(line.qtyReceived) || 0) * itemRatio;
    });

    const list = Array.from(map.values());
    list.forEach((g) => {
      const poRatio = Number(g.baseLine.poRatio) || 1;
      g.totalReceivedInPoUom = Number((g.totalReceivedBase / poRatio).toFixed(4));
    });

    return list;
  }, [formLines]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('procurement.grnTitle')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id' ? "Penerimaan pengiriman barang dari vendor/supplier ke gudang penyimpanan fisik dengan assignment lot batch per-item dan tanggal expired berbeda." : "Receive vendor/supplier deliveries into physical storage warehouses with per-item lot batch assignment and different expiry dates."}
          </p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={() => openCreateModal()} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('procurement.createGrn')}</span>
          </button>
        </div>
      </div>

      {/* Goods Receipts Table & Search Bar */}
      <div className="card">
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px' }}>{locale === 'id' ? 'Riwayat Dokumen Penerimaan Barang (GRN)' : 'Goods Receipt Notes (GRN) History'}</h3>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Total: {filteredReceipts.length} {locale === 'id' ? 'dokumen GRN' : 'GRN documents'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: '260px' }}>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Cari No GRN, PO, Supplier...' : 'Search GRN #, PO #, Supplier...'}
                value={tableSearch}
                onChange={(e) => {
                  setTableSearch(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ paddingLeft: '10px', height: '34px', fontSize: '13px' }}
              />
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadData} style={{ height: '34px' }}>
              Refresh
            </button>
          </div>
        </div>

        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'No. GRN' : 'GRN #'}</th>
                <th>{locale === 'id' ? 'Referensi PO' : 'PO Reference'}</th>
                <th>{locale === 'id' ? 'Supplier' : 'Supplier'}</th>
                <th>{locale === 'id' ? 'Gudang Penerima' : 'Receiving Warehouse'}</th>
                <th>{locale === 'id' ? 'Tanggal Terima' : 'Received Date'}</th>
                <th>{locale === 'id' ? 'Total Item' : 'Total Items'}</th>
                <th>{locale === 'id' ? 'Catatan / Surat Jalan' : 'Notes / Delivery Order'}</th>
                <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Memuat data penerimaan barang..." : "Loading goods receipts..."}
                  </td>
                </tr>
              ) : filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Belum ada penerimaan barang (GRN) tercatat. Klik 'Catat Penerimaan Barang' untuk memproses PO masuk." : "No goods receipts (GRN) recorded yet. Click 'Record Goods Receipt' to process incoming POs."}
                  </td>
                </tr>
              ) : (
                paginatedReceipts.map((grn) => {
                  const poNumber = grn.purchaseOrder?.poNumber || purchaseOrders.find((p) => p.id === grn.purchaseOrderId)?.poNumber;
                  const supplierName = grn.purchaseOrder?.supplier?.name || grn.supplier?.name || '-';

                  return (
                    <tr key={grn.id}>
                      <td>
                        <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                          {grn.receiptNumber || grn.grnNumber}
                        </strong>
                      </td>
                      <td>
                        {poNumber ? (
                          <span style={{ fontWeight: 700, color: 'var(--color-primary)', fontFamily: 'var(--font-mono)' }}>
                            {poNumber}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            {locale === 'id' ? "Non-PO (Penerimaan Langsung)" : "Non-PO (Direct Receipt)"}
                          </span>
                        )}
                      </td>
                      <td>
                        <span>{supplierName}</span>
                      </td>
                      <td>
                        <span>{grn.warehouse?.name || '-'}</span>
                      </td>
                      <td>
                        <span style={{ fontSize: '13px' }}>
                          {new Date(grn.receivedDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span className="badge badge-neutral" style={{ width: 'fit-content' }}>
                            {grn.lines?.length || 0} Item/Lot
                          </span>
                          {grn.lines && grn.lines.length > 0 && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {grn.lines.map((l) => `${l.qtyReceived} ${l.uom?.code || (l.product as any)?.baseUom?.code || 'Pcs'}`).slice(0, 2).join(', ')}
                              {grn.lines.length > 2 ? ` (+${grn.lines.length - 2})` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {grn.notes || '-'}
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-success">{locale === 'id' ? "✓ Posted Stok" : "✓ Stock Posted"}</span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <ActionMenu
                          size="sm"
                          align="right"
                          actions={[
                            {
                              label: 'Detail Lot',
                              onClick: () => openDetailModal(grn),
                              icon: (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                  <circle cx="12" cy="12" r="3" />
                                </svg>
                              ),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredReceipts.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="GRN"
        />
      </div>

      {/* Modal: Create Goods Receipt (GRN) with per-item, per-lot support */}
      <ModalPortal isOpen={modalOpen} onClose={closeCreateModal}>
        <div className="modal-card" style={{ maxWidth: '1120px', width: '96vw' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{locale === 'id' ? 'Penerimaan Barang (Goods Receipt / GRN)' : 'Goods Receipt (GRN)'}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Pilih referensi PO untuk memuat item pesanan dan alokasikan nomor lot serta tanggal kedaluwarsa." : "Select a PO reference to load the ordered items and assign lot numbers and expiry dates."}
              </p>
            </div>
            <button type="button" onClick={closeCreateModal} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
              {formError}
            </div>
          )}

          <form onSubmit={handleSaveGRN}>
            {/* Header Info Grid */}
            <div className="grid-2" style={{ gap: '16px', marginBottom: '16px' }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? "1. Pilih Referensi Purchase Order (PO) *" : "1. Select Purchase Order (PO) Reference *"}
                </label>
                <SearchableSelect
                  options={purchaseOrders
                    .filter((po: any) => {
                      const targetOutId = outletId || activeOutlet?.id;
                      if (!targetOutId || targetOutId === 'ALL') return true;
                      const poOutId =
                        po.outletId ||
                        po.outlet?.id ||
                        po.warehouse?.outletId ||
                        outlets.find((o) => o.warehouses?.some((w: any) => w.id === po.warehouseId))?.id;
                      return !poOutId || poOutId === targetOutId;
                    })
                    .map((po) => {
                      const orderDateStr = new Date(po.orderDate || po.createdAt || Date.now()).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US');
                      const totalValStr = (po.totalAmount || 0) > 0 ? ` | ${formatCurrency(po.totalAmount)}` : '';
                      return {
                        value: po.id,
                        label: `${po.poNumber} — ${po.supplier?.name || 'Vendor'}`,
                        subLabel: `Status: ${po.status || 'SUBMITTED'} | Tgl: ${orderDateStr}${totalValStr}`,
                      };
                    })}
                  value={selectedPoId}
                  onChange={(val) => handlePoChange(val)}
                  placeholder={locale === 'id' ? "-- Pilih Purchase Order --" : "-- Select Purchase Order --"}
                  searchPlaceholder={locale === 'id' ? "Cari No. PO atau Supplier..." : 'Search PO No. or Supplier...'}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>{locale === 'id' ? 'Tanggal Terima Barang *' : 'Received Date *'}</label>
                <input
                  type="date"
                  className="form-input"
                  value={receiptDate}
                  onChange={(e) => setReceiptDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">No. Surat Jalan / DO Vendor</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "Contoh: SJ-2026/09/0012" : "Example: SJ-2026/09/0012"}
                  value={deliveryOrderNumber}
                  onChange={(e) => setDeliveryOrderNumber(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? "Catatan Tambahan Penerimaan" : "Additional Receipt Notes"}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "Kondisi barang, nama kurir, atau keterangan..." : "Goods condition, courier name, or remarks..."}
                  value={receiptNotes}
                  onChange={(e) => setReceiptNotes(e.target.value)}
                />
              </div>
            </div>

            {/* Selected PO Reference Info Summary Card */}
            {(() => {
              const activePo = purchaseOrders.find((p) => p.id === selectedPoId);
              if (!activePo) return null;
              const totalUnits = formLines.reduce((acc, l) => acc + (l.qtyOrdered || 0), 0);
              const orderDateStr = new Date(activePo.orderDate || activePo.createdAt || Date.now()).toLocaleDateString('id-ID');
              const targetWhName = activePo.warehouse?.name || (outlets.flatMap((o) => o.warehouses || []).find((w: any) => w.id === activePo.warehouseId)?.name);

              return (
                <div
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '12px 16px',
                    marginBottom: '16px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Referensi PO Terpilih
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--brand-ocean)' }}>
                      {activePo.poNumber}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Tgl Order: {orderDateStr}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Supplier / Vendor
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>
                      {activePo.supplier?.name || 'Vendor'}
                    </div>
                    <div style={{ fontSize: '12px' }}>
                      Status: <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '1px 6px' }}>{activePo.status || 'SUBMITTED'}</span>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      {locale === 'id' ? "Gudang Tujuan PO" : "PO Destination Warehouse"}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>
                      {targetWhName || (locale === 'id' ? 'Pilih di bawah' : 'Select below')}
                    </div>
                    <div style={{ fontSize: '11px', color: targetWhName ? 'var(--color-success)' : 'var(--text-muted)', fontWeight: 600 }}>
                      {targetWhName ? (locale === 'id' ? '✓ Otomatis terpilih di bawah' : '✓ Auto-selected below') : (locale === 'id' ? 'Pilih gudang penerima' : 'Select receiving warehouse')}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                      {locale === 'id' ? "Rincian Pesanan" : "Order Details"}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '13px' }}>
                      {formLines.length} Item ({totalUnits} Unit)
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--color-primary)', fontWeight: 600 }}>
                      Total: {formatCurrency(activePo.totalAmount || formLines.reduce((acc, l) => acc + (l.qtyOrdered * l.unitCost), 0))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Lokasi Gudang Penerima */}
            <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                {locale === 'id' ? "LOKASI GUDANG PENERIMA" : "RECEIVING WAREHOUSE LOCATION"}
              </div>
              <div className="grid-2" style={{ gap: '16px', alignItems: 'center' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                    {locale === 'id' ? "1. Outlet / Cabang (Mengikuti Header)" : "1. Outlet (Follows Header)"}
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
                      {outlets.find((o) => o.id === outletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
                  </div>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>
                    {locale === 'id' ? "2. Gudang Penerima *" : "2. Receiving Warehouse *"}
                  </label>
                  <SearchableSelect
                    options={(outlets.find((o) => o.id === outletId)?.warehouses || []).map((w: any) => ({
                      value: w.id,
                      label: `${w.name}`,
                      subLabel: w.code,
                    }))}
                    value={warehouseId}
                    onChange={(whId) => setWarehouseId(whId)}
                    placeholder={locale === 'id' ? "-- Pilih Gudang Penerima --" : "-- Select Receiving Warehouse --"}
                    searchPlaceholder="Cari nama gudang..."
                    disabled={!outletId}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Line Items Table with Per-Item & Per-Lot Entry */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600 }}>
                  Daftar Item & Assignment Batch Lot / Expiry Date
                </h3>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Format default Lot: <code>SKU+YYYYMMDD+Sequence</code>
                </span>
              </div>

              {formLines.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Pilih Purchase Order di atas untuk memuat daftar produk yang dipesan." : "Select a Purchase Order above to load the ordered products."}
                </div>
              ) : (
                <div className="table-responsive" style={{ maxHeight: '420px', overflowY: 'auto', overflowX: 'auto', width: '100%', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <table className="data-table" style={{ fontSize: '12px', minWidth: '920px', width: '100%' }}>
                    <thead>
                      <tr>
                        <th style={{ minWidth: '220px' }}>{locale === 'id' ? 'Nama Produk & SKU' : 'Product Name & SKU'}</th>
                        <th style={{ width: '110px' }}>{locale === 'id' ? 'Pesanan PO' : 'PO Ordered'}</th>
                        <th style={{ width: '110px' }}>{locale === 'id' ? 'Sisa PO' : 'PO Remaining'}</th>
                        <th style={{ minWidth: '170px' }}>{locale === 'id' ? 'Qty Diterima & Satuan *' : 'Qty Received & UoM *'}</th>
                        <th style={{ minWidth: '180px' }}>{locale === 'id' ? 'No. Lot / Batch *' : 'Lot / Batch No. *'}</th>
                        <th style={{ minWidth: '130px' }}>{locale === 'id' ? 'Tgl Kadaluarsa (Expired)' : 'Expiry Date'}</th>
                        <th style={{ width: '90px' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupedFormLines.map((group) => {
                        const { baseLine, items, totalReceivedInPoUom, totalReceivedBase } = group;
                        const rowCount = items.length;
                        const remainingInPoUom = baseLine.remainingQty;
                        const poRatio = Number(baseLine.poRatio) || 1;
                        const remainingBase = remainingInPoUom * poRatio;
                        const diffBase = remainingBase - totalReceivedBase;
                        const diffInPoUom = Number((diffBase / poRatio).toFixed(4));
                        const displayPoUom = baseLine.poUomName || baseLine.uomName;

                        // Status badge styling & text
                        let statusColor = 'var(--text-muted)';
                        let badgeBg = 'var(--bg-canvas)';
                        let badgeBorder = 'var(--border-subtle)';
                        let badgeText = '';

                        if (totalReceivedBase === 0) {
                          statusColor = 'var(--text-muted)';
                          badgeBg = 'var(--bg-canvas)';
                          badgeBorder = 'var(--border-subtle)';
                          badgeText = locale === 'id'
                            ? `Belum Diterima (0 / ${remainingInPoUom} ${displayPoUom})`
                            : `Not Received (0 / ${remainingInPoUom} ${displayPoUom})`;
                        } else if (Math.abs(diffBase) < 0.001) {
                          statusColor = 'var(--color-success, #10b981)';
                          badgeBg = 'var(--color-success-bg)';
                          badgeBorder = 'rgba(16, 185, 129, 0.35)';
                          badgeText = locale === 'id'
                            ? `✓ Pas (${totalReceivedInPoUom} / ${remainingInPoUom} ${displayPoUom})`
                            : `✓ Matched (${totalReceivedInPoUom} / ${remainingInPoUom} ${displayPoUom})`;
                        } else if (diffBase > 0) {
                          statusColor = 'var(--color-warning, #d97706)';
                          badgeBg = 'var(--color-warning-bg)';
                          badgeBorder = 'rgba(245, 158, 11, 0.35)';
                          badgeText = locale === 'id'
                            ? `Kurang ${diffInPoUom} ${displayPoUom} (${totalReceivedInPoUom} / ${remainingInPoUom})`
                            : `Short by ${diffInPoUom} ${displayPoUom} (${totalReceivedInPoUom} / ${remainingInPoUom})`;
                        } else {
                          statusColor = 'var(--color-danger, #ef4444)';
                          badgeBg = 'var(--color-danger-bg)';
                          badgeBorder = 'rgba(239, 68, 68, 0.35)';
                          badgeText = locale === 'id'
                            ? `Melebihi PO (+${Math.abs(diffInPoUom)} ${displayPoUom})`
                            : `Over PO (+${Math.abs(diffInPoUom)} ${displayPoUom})`;
                        }

                        return items.map(({ line, idx }, itemIndex) => {
                          const isFirst = itemIndex === 0;
                          const isLast = itemIndex === rowCount - 1;
                          const borderBottomStyle = isLast ? '2px solid var(--border-subtle)' : '1px dashed var(--border-subtle)';

                          return (
                            <tr
                              key={`${line.productId}-${line.sequence}-${idx}`}
                              style={{
                                borderBottom: borderBottomStyle,
                                backgroundColor: rowCount > 1 ? (itemIndex % 2 === 0 ? 'var(--bg-surface)' : 'var(--bg-subtle)') : undefined,
                              }}
                            >
                              {/* 1. NAMA PRODUK & SKU (Rowspan across all lots of this product) */}
                              {isFirst && (
                                <td
                                  rowSpan={rowCount}
                                  style={{
                                    verticalAlign: 'top',
                                    borderRight: '1px solid var(--border-subtle)',
                                    background: 'var(--bg-surface)',
                                    padding: '10px 12px',
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: '13px' }}>{baseLine.productName}</strong>
                                    {baseLine.isLotTracked ? (
                                      <span
                                        className="badge badge-sand"
                                        style={{ fontSize: '10px', padding: '1px 6px', fontWeight: 700 }}
                                      >
                                        {rowCount > 1 ? `${rowCount} Lots` : 'Lot-Tracked'}
                                      </span>
                                    ) : (
                                      <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '1px 5px' }}>
                                        Non-Lot
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                                    {baseLine.sku}
                                  </div>

                                  {/* Allocation Summary Badge */}
                                  <div style={{ marginTop: '8px' }}>
                                    <div
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        padding: '3px 8px',
                                        borderRadius: '6px',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        backgroundColor: badgeBg,
                                        color: statusColor,
                                        border: `1px solid ${badgeBorder}`,
                                      }}
                                    >
                                      {badgeText}
                                    </div>
                                  </div>
                                </td>
                              )}

                              {/* 2. PESANAN PO (Rowspan across all lots of this product) */}
                              {isFirst && (
                                <td
                                  rowSpan={rowCount}
                                  style={{
                                    verticalAlign: 'top',
                                    borderRight: '1px solid var(--border-subtle)',
                                    background: 'var(--bg-surface)',
                                    padding: '10px 12px',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  <span style={{ fontWeight: 700, fontSize: '13px' }}>{baseLine.qtyOrdered}</span>{' '}
                                  <span className="badge badge-neutral" style={{ fontSize: '11px' }}>{baseLine.poUomName || baseLine.uomName}</span>
                                </td>
                              )}

                              {/* 3. SISA PO (Rowspan across all lots of this product) */}
                              {isFirst && (
                                <td
                                  rowSpan={rowCount}
                                  style={{
                                    verticalAlign: 'top',
                                    borderRight: '1px solid var(--border-subtle)',
                                    background: 'var(--bg-surface)',
                                    padding: '10px 12px',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  <strong className={baseLine.remainingQty > 0 ? 'text-primary' : 'text-muted'} style={{ fontSize: '13px' }}>
                                    {baseLine.remainingQty}
                                  </strong>{' '}
                                  <span className="badge badge-neutral" style={{ fontSize: '11px' }}>{baseLine.poUomName || baseLine.uomName}</span>
                                </td>
                              )}

                              {/* 4. QTY DITERIMA & SATUAN (Per Lot Line) */}
                              <td style={{ verticalAlign: 'middle', padding: '8px 10px' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                  {rowCount > 1 && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <span
                                        style={{
                                          fontSize: '10px',
                                          fontWeight: 700,
                                          padding: '1px 6px',
                                          borderRadius: '4px',
                                          background: 'var(--color-info-bg)',
                                          color: 'var(--brand-ocean, #2563eb)',
                                          border: '1px solid rgba(59, 130, 246, 0.3)',
                                        }}
                                      >
                                        ↳ Lot #{itemIndex + 1}
                                      </span>
                                    </div>
                                  )}
                                  <QuantityWithUomInput
                                    productId={line.productId}
                                    product={line.product}
                                    products={products}
                                    qty={line.qtyReceived === ('' as any) ? '' : line.qtyReceived}
                                    selectedUomId={line.uomId}
                                    onChangeQty={(q) => handleLineChange(idx, 'qtyReceived', q === '' ? ('' as any) : parseFloat(q) || 0)}
                                    onChangeUom={(newUomId, ratio) => handleUpdateLineUom(idx, newUomId, ratio)}
                                    min={0}
                                    size="sm"
                                  />
                                </div>
                              </td>

                              {/* 5. NO. LOT / BATCH (Per Lot Line) */}
                              <td style={{ verticalAlign: 'middle', padding: '8px 10px' }}>
                                <input
                                  type="text"
                                  className="form-input form-input-sm"
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    backgroundColor: !line.isLotTracked ? 'var(--bg-canvas)' : undefined,
                                    borderColor: line.isLotTracked ? 'var(--color-primary)' : undefined,
                                    width: '100%',
                                  }}
                                  value={line.lotNumber || ''}
                                  onChange={(e) => handleLineChange(idx, 'lotNumber', e.target.value.toUpperCase())}
                                  placeholder={line.isLotTracked ? 'Nomor Lot / Batch...' : 'Klik + Aktifkan Lot'}
                                  disabled={!line.isLotTracked}
                                  required={line.isLotTracked}
                                />
                              </td>

                              {/* 6. TGL KADALUARSA (Per Lot Line) */}
                              <td style={{ verticalAlign: 'middle', padding: '8px 10px' }}>
                                <input
                                  type="date"
                                  className="form-input form-input-sm"
                                  style={{
                                    backgroundColor: !line.isLotTracked ? 'var(--bg-canvas)' : undefined,
                                    width: '100%',
                                  }}
                                  value={line.expiryDate || ''}
                                  onChange={(e) => handleLineChange(idx, 'expiryDate', e.target.value)}
                                  disabled={!line.isLotTracked}
                                />
                              </td>

                              {/* 7. AKSI */}
                              <td style={{ verticalAlign: 'middle', padding: '8px 10px', textAlign: 'center' }}>
                                {line.isLotTracked ? (
                                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center', justifyContent: 'center' }}>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-xs"
                                      onClick={() => handleAddSplitLot(idx)}
                                      title={locale === 'id' ? 'Tambah pecahan lot/batch baru untuk produk ini' : 'Split / Add new batch lot for this product'}
                                    >
                                      + Lot
                                    </button>
                                    {rowCount > 1 ? (
                                      <button
                                        type="button"
                                        className="btn btn-danger-outline btn-xs"
                                        onClick={() => handleRemoveSplitLot(idx)}
                                        title={locale === 'id' ? 'Hapus baris lot ini' : 'Remove this lot line'}
                                      >
                                        ✕
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-xs text-muted"
                                        onClick={() => handleToggleLotTracked(idx)}
                                        title={locale === 'id' ? 'Nonaktifkan tracking lot untuk baris ini' : 'Disable lot tracking'}
                                      >
                                        {locale === 'id' ? "Tutup" : "Close"}
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-xs"
                                    style={{ color: 'var(--color-primary)', fontWeight: 600, fontSize: '11px', whiteSpace: 'nowrap' }}
                                    onClick={() => handleToggleLotTracked(idx)}
                                    title={locale === 'id' ? 'Aktifkan pencatatan Nomor Lot & Tanggal Expired' : 'Enable lot tracking & expiry date'}
                                  >
                                    + Aktifkan Lot
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button
                type="button"
                onClick={closeCreateModal}
                className="btn btn-secondary"
                disabled={isSubmitting}
              >
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting || formLines.length === 0}
              >
                {isSubmitting ? (locale === 'id' ? "Memproses Posting Stok..." : "Posting stock...") : (locale === 'id' ? "✓ Simpan & Posting Stok (GRN)" : "✓ Save & Post Stock (GRN)")}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Receipt Detail Viewer */}
      <ModalPortal isOpen={detailModalOpen && !!selectedReceipt} onClose={() => setDetailModalOpen(false)}>
        {selectedReceipt && (
          <div className="modal-card" style={{ maxWidth: '880px', width: '96vw' }}>
            <div className="card-header">
              <div>
                <h2 style={{ fontSize: '18px' }}>
                  Detail Penerimaan Barang #{selectedReceipt.receiptNumber || selectedReceipt.grnNumber}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Gudang: <strong>{selectedReceipt.warehouse?.name || '-'}</strong> • Supplier: <strong>{selectedReceipt.supplier?.name || selectedReceipt.purchaseOrder?.supplier?.name || '-'}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setDetailModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div className="grid-2" style={{ gap: '8px', background: 'var(--bg-canvas)', padding: '12px', borderRadius: 'var(--radius-md)', marginBottom: '14px', fontSize: '13px' }}>
                <div><strong>No PO:</strong> {selectedReceipt.purchaseOrder?.poNumber || purchaseOrders.find((p) => p.id === selectedReceipt.purchaseOrderId)?.poNumber || '-'}</div>
                <div><strong>Tanggal Terima:</strong> {new Date(selectedReceipt.receivedDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')}</div>
                <div><strong>{locale === 'id' ? "Diterima Oleh:" : "Received By:"}</strong> {selectedReceipt.receivedBy?.displayName || selectedReceipt.receivedBy?.email || 'Staff Gudang'}</div>
                <div><strong>{locale === 'id' ? "Catatan:" : "Notes:"}</strong> {selectedReceipt.notes || '-'}</div>
              </div>

              <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>{locale === 'id' ? "Rincian Item & Lot Batch yang Diterima:" : "Received Items & Lot Batch Details:"}</h4>
              <div className="table-responsive" style={{ overflowX: 'auto', width: '100%', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                <table className="data-table" style={{ fontSize: '12px', minWidth: '780px', width: '100%' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Nama Produk' : 'Product Name'}</th>
                      <th>{locale === 'id' ? 'Satuan' : 'UoM'}</th>
                      <th>{locale === 'id' ? 'Jumlah (Qty)' : 'Quantity'}</th>
                      <th>{locale === 'id' ? 'Nomor Lot / Batch' : 'Lot / Batch No.'}</th>
                      <th>{locale === 'id' ? 'Tanggal Kadaluarsa (Expired)' : 'Expiry Date'}</th>
                      <th>{locale === 'id' ? 'Biaya Satuan' : 'Unit Cost'}</th>
                      <th>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const lines = selectedReceipt.lines || [];
                      const grpMap = new Map<string, typeof lines>();
                      lines.forEach((l) => {
                        const k = l.productId || l.id;
                        if (!grpMap.has(k)) grpMap.set(k, []);
                        grpMap.get(k)!.push(l);
                      });

                      return Array.from(grpMap.values()).map((pLines) => {
                        const pRowSpan = pLines.length;
                        const firstLine = pLines[0]!;
                        const totalGroupQty = pLines.reduce((acc, l) => acc + Number(l.qtyReceived || 0), 0);
                        const firstUom = firstLine.uom?.name || firstLine.uom?.code || (firstLine.product as any)?.baseUom?.name || (firstLine.product as any)?.baseUom?.code || 'Unit';

                        return pLines.map((line, pIdx) => {
                          const isFirst = pIdx === 0;
                          const uomLabel = line.uom?.name || line.uom?.code || (line.product as any)?.baseUom?.name || (line.product as any)?.baseUom?.code || 'Unit';
                          return (
                            <tr
                              key={line.id || pIdx}
                              style={{
                                borderBottom: pIdx === pRowSpan - 1 ? '2px solid var(--border-subtle)' : '1px dashed var(--border-subtle)',
                                backgroundColor: pRowSpan > 1 ? (pIdx % 2 === 0 ? 'var(--bg-surface)' : 'var(--bg-subtle)') : undefined,
                              }}
                            >
                              {isFirst && (
                                <td
                                  rowSpan={pRowSpan}
                                  style={{
                                    verticalAlign: 'top',
                                    borderRight: '1px solid var(--border-subtle)',
                                    background: 'var(--bg-surface)',
                                    padding: '10px 12px',
                                  }}
                                >
                                  <strong>{firstLine.product?.name || 'Produk'}</strong>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                    {firstLine.product?.sku || firstLine.product?.code}
                                  </div>
                                  {pRowSpan > 1 && (
                                    <div style={{ marginTop: '6px' }}>
                                      <span
                                        className="badge badge-sand"
                                        style={{ fontSize: '10px', padding: '2px 6px', fontWeight: 700 }}
                                      >
                                        {pRowSpan} Lots • Total: {totalGroupQty} {firstUom}
                                      </span>
                                    </div>
                                  )}
                                </td>
                              )}
                              <td style={{ verticalAlign: 'middle' }}>
                                <span className="badge badge-neutral">{uomLabel}</span>
                              </td>
                              <td style={{ verticalAlign: 'middle' }}>
                                <strong style={{ color: 'var(--brand-ocean)' }}>{line.qtyReceived}</strong>{' '}
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{uomLabel}</span>
                              </td>
                              <td style={{ verticalAlign: 'middle' }}>
                                {line.lot?.lotNumber ? (
                                  <span className="badge badge-sand" style={{ fontFamily: 'var(--font-mono)' }}>
                                    {line.lot.lotNumber}
                                  </span>
                                ) : (
                                  <span style={{ color: 'var(--text-muted)' }}>Non-Lot</span>
                                )}
                              </td>
                              <td style={{ verticalAlign: 'middle' }}>
                                {line.lot?.expiryDate ? (
                                  new Date(line.lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')
                                ) : (
                                  <span style={{ color: 'var(--text-muted)' }}>-</span>
                                )}
                              </td>
                              <td style={{ verticalAlign: 'middle' }}>{formatCurrency(line.unitCost)}</td>
                              <td style={{ verticalAlign: 'middle' }}><strong>{formatCurrency(line.subtotal || line.qtyReceived * line.unitCost)}</strong></td>
                            </tr>
                          );
                        });
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                className="btn btn-secondary"
              >
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
