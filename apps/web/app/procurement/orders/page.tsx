'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect, SearchableMultiSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';

interface SupplierOption {
  id: string;
  code: string;
  name: string;
}

import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';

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

interface TaxOption {
  id: string;
  name: string;
  rate: number;
  scope?: 'SALES' | 'PURCHASE' | 'BOTH';
  isDefault?: boolean;
}

interface VariantOption {
  id: string;
  sku: string;
  barcode?: string;
  name?: string;
  price?: number;
  costPrice?: number;
  combinations?: Array<{
    attributeValue?: {
      name: string;
      attribute?: { name: string };
    };
  }>;
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  hasVariants?: boolean;
  variants?: VariantOption[];
  basePurchasePrice?: number;
  baseUomId?: string;
  baseUom?: { id: string; code: string; name: string };
  uomConversions?: Array<{
    id?: string;
    fromUomId: string;
    toUomId?: string;
    conversionRatio: number;
    fromUom?: { id: string; code: string; name: string };
    toUom?: { id: string; code: string; name: string };
  }>;
  purchaseTaxIds?: string[];
}

interface PoLineItem {
  productId: string;
  productName?: string;
  variantId?: string | null;
  variantName?: string;
  sku?: string;
  uomId?: string;
  conversionRatio?: number;
  qty: number | '';
  unitPrice: number | '';
  subtotal: number;
  taxIds: string[];
}

interface PurchaseOrderItem {
  id: string;
  poNumber: string;
  orderDate: string;
  expectedDate?: string;
  status: string;
  totalAmount: number;
  taxAmount: number;
  supplier?: { id: string; name: string; code: string };
  warehouse?: { id: string; name: string; code: string };
  lines?: PoLineItem[];
}

export default function PurchaseOrdersPage() {
  const { activeOutlet, activeWarehouse } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<PurchaseOrderItem[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [targetOutletId, setTargetOutletId] = useState<string>('');
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [taxes, setTaxes] = useState<TaxOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Table Filters & Pagination
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State: Create PO
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState<{
    poNumber: string;
    supplierId: string;
    warehouseId: string;
    orderDate: string;
    expectedDate: string;
    lines: PoLineItem[];
    notes: string;
  }>({
    poNumber: '',
    supplierId: '',
    warehouseId: '',
    orderDate: new Date().toISOString().slice(0, 10),
    expectedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    lines: [],
    notes: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const latestReqIdRef = useRef(0);

  // Load Metadata & POs
  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [poRes, suppRes, outletsRes, prodRes, taxesRes] = await Promise.all([
        api.get<PurchaseOrderItem[]>('/procurement/purchase-orders'),
        api.get<{ items: SupplierOption[] }>('/contacts/suppliers?limit=100'),
        api.get<any[]>('/company/outlets'),
        api.get<{ items: ProductOption[] }>('/catalog/products?limit=200&canBePurchased=true'),
        api.get<TaxOption[]>('/company/taxes'),
      ]);

      if (reqId === latestReqIdRef.current) {
        setOrders(poRes || []);
        setSuppliers(suppRes.items || (Array.isArray(suppRes) ? suppRes : []));
        setOutlets(Array.isArray(outletsRes) ? outletsRes : []);
        setProducts(prodRes.items || []);
        setTaxes(Array.isArray(taxesRes) ? taxesRes : []);
      }
    } catch (err) {
      if (reqId === latestReqIdRef.current) {
        console.warn('Could not load PO data:', err);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [tableSearch, statusFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setModalOpen(false);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Filter Purchase Taxes only
  const purchaseTaxes = taxes.filter(
    (tax) => !tax.scope || tax.scope === 'PURCHASE' || tax.scope === 'BOTH',
  );

  // Default Purchase Tax IDs (taxes marked as isDefault)
  const defaultPurchaseTaxIds = purchaseTaxes
    .filter((tax) => tax.isDefault)
    .map((tax) => tax.id);

  // Open Create PO Modal
  const openCreateModal = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast(locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum membuat Purchase Order.' : 'Please select a specific outlet in the header before creating a Purchase Order.', 'error');
      return;
    }
    const defOutlet = (activeOutlet && outlets.find((o) => o.id === activeOutlet.id)) || outlets[0];
    const defWh = activeWarehouse?.id || defOutlet?.warehouses?.[0]?.id || '';
    setTargetOutletId(defOutlet?.id || '');
    setFormData({
      poNumber: `PO-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${Date.now().toString().slice(-4)}`,
      supplierId: '',
      warehouseId: defWh,
      orderDate: new Date().toISOString().slice(0, 10),
      expectedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      lines: [],
      notes: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Add new blank line item (starts with empty/null product)
  const handleAddLine = () => {
    setFormData((prev) => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          productId: '',
          productName: '',
          variantId: null,
          variantName: undefined,
          sku: '',
          qty: '' as any,
          unitPrice: '' as any,
          subtotal: 0,
          taxIds: [],
        },
      ],
    }));
  };

  // Update line item
  const handleUpdateLine = (index: number, field: 'productId' | 'qty' | 'unitPrice' | 'uomId' | 'variantId', value: any, ratio?: number) => {
    setFormData((prev) => {
      const nextLines = [...prev.lines];
      const current = nextLines[index];
      if (!current) return prev;

      const target: PoLineItem = { ...current };

      if (field === 'productId') {
        const p = products.find((prod) => prod.id === value);
        target.productId = value || '';
        target.productName = p?.name || '';
        target.variantId = null;
        target.variantName = undefined;
        target.sku = p?.sku || '';
        target.uomId = p?.baseUom?.id || p?.baseUomId || '';
        target.conversionRatio = 1;
        target.unitPrice = p?.basePurchasePrice || 0;
        target.taxIds = (p?.purchaseTaxIds && p.purchaseTaxIds.length > 0)
          ? p.purchaseTaxIds
          : defaultPurchaseTaxIds;
      } else if (field === 'variantId') {
        target.variantId = value || null;
        const p = products.find((prod) => prod.id === target.productId);
        const v = p?.variants?.find((varItem) => varItem.id === value);
        if (v) {
          target.variantName = v.combinations?.map((c) => c.attributeValue?.name).filter(Boolean).join(' / ') || v.name || v.sku;
          if (v.costPrice && Number(v.costPrice) > 0) {
            target.unitPrice = Number(v.costPrice);
          }
        } else {
          target.variantName = undefined;
        }
      } else if (field === 'qty') {
        target.qty = value === '' ? ('' as any) : Math.max(0, Number(value));
      } else if (field === 'unitPrice') {
        target.unitPrice = value === '' ? ('' as any) : Math.max(0, Number(value));
      } else if (field === 'uomId') {
        const p = products.find((prod) => prod.id === target.productId);
        const oldRatio = target.conversionRatio || 1;
        const newRatio = ratio || 1;
        target.uomId = value;
        target.conversionRatio = newRatio;
        if (p?.basePurchasePrice) {
          target.unitPrice = p.basePurchasePrice * newRatio;
        }
        // Auto convert quantity when unit changes so the requested base quantity is preserved
        if (typeof target.qty === 'number' && target.qty > 0 && oldRatio !== newRatio) {
          const baseQty = target.qty * oldRatio;
          const convertedQty = baseQty / newRatio;
          target.qty = Number(convertedQty.toFixed(4));
        }
      }

      const calcQty = typeof target.qty === 'number' ? target.qty : 0;
      const calcPrice = typeof target.unitPrice === 'number' ? target.unitPrice : 0;
      target.subtotal = calcQty * calcPrice;
      nextLines[index] = target;
      return { ...prev, lines: nextLines };
    });
  };

  // Update multi-tax IDs for a line
  const handleUpdateLineTaxIds = (lineIndex: number, taxIds: string[]) => {
    setFormData((prev) => {
      const nextLines = [...prev.lines];
      const target = nextLines[lineIndex];
      if (target) {
        nextLines[lineIndex] = { ...target, taxIds };
      }
      return { ...prev, lines: nextLines };
    });
  };

  const [confirmModalState, setConfirmModalState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant: 'primary' | 'danger' | 'warning' | 'success';
    confirmLabel?: string;
    onConfirm: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'primary',
    onConfirm: () => {},
  });

  // Remove line item
  const handleRemoveLine = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      lines: prev.lines.filter((_, idx) => idx !== index),
    }));
  };

  const handleApprovePO = (poId: string, poNum: string) => {
    setConfirmModalState({
      isOpen: true,
      title: locale === 'id' ? 'Setujui Purchase Order' : 'Approve Purchase Order',
      message: locale === 'id'
        ? `Setujui Purchase Order ${poNum}? Dokumen akan dikonfirmasi dan siap untuk proses penerimaan barang (GRN).`
        : `Approve Purchase Order ${poNum}? The document will be confirmed and ready for goods receipt (GRN).`,
      variant: 'success',
      confirmLabel: locale === 'id' ? 'Setujui PO' : 'Approve PO',
      onConfirm: async () => {
        try {
          await api.post(`/procurement/purchase-orders/${poId}/approve`, {});
          showToast(locale === 'id' ? `Purchase Order '${poNum}' berhasil disetujui!` : `Purchase Order '${poNum}' approved successfully!`, 'success');
          loadData();
        } catch (err: any) {
          showToast(err.message || (locale === 'id' ? 'Gagal menyetujui PO.' : 'Failed to approve PO.'), 'error');
        } finally {
          setConfirmModalState((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  const handleRejectPO = (poId: string, poNum: string) => {
    setConfirmModalState({
      isOpen: true,
      title: locale === 'id' ? 'Tolak / Batalkan PO' : 'Reject Purchase Order',
      message: locale === 'id'
        ? `Apakah Anda yakin ingin menolak / membatalkan Purchase Order ${poNum}?`
        : `Are you sure you want to reject / cancel Purchase Order ${poNum}?`,
      variant: 'danger',
      confirmLabel: locale === 'id' ? 'Tolak PO' : 'Reject PO',
      onConfirm: async () => {
        try {
          await api.post(`/procurement/purchase-orders/${poId}/cancel`, {});
          showToast(locale === 'id' ? `Purchase Order '${poNum}' berhasil ditolak/dibatalkan.` : `Purchase Order '${poNum}' rejected/cancelled.`, 'info');
          loadData();
        } catch (err: any) {
          showToast(err.message || (locale === 'id' ? 'Gagal membatalkan PO.' : 'Failed to cancel PO.'), 'error');
        } finally {
          setConfirmModalState((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  // Submit PO
  const handleSavePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.supplierId || !formData.warehouseId || formData.lines.length === 0) {
      setFormError('Harap pilih supplier, gudang tujuan, dan tambahkan minimal 1 baris produk.');
      return;
    }

    if (formData.lines.some((l) => !l.productId)) {
      setFormError('Terdapat baris produk yang belum dipilih. Harap pilih produk untuk semua baris atau hapus baris yang kosong.');
      return;
    }

    if (formData.lines.some((l) => Number(l.qty || 0) <= 0)) {
      setFormError('Pastikan jumlah Qty pada semua baris produk lebih dari 0.');
      return;
    }

    const missingVariant = formData.lines.find((l) => {
      const prod = products.find((p) => p.id === l.productId);
      return prod?.hasVariants && prod?.variants && prod.variants.length > 0 && !l.variantId;
    });
    if (missingVariant) {
      setFormError(`Harap pilih varian untuk produk "${missingVariant.productName}".`);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const res: any = await api.post('/procurement/purchase-orders', {
        poNumber: formData.poNumber,
        supplierId: formData.supplierId,
        warehouseId: formData.warehouseId,
        orderDate: formData.orderDate,
        expectedDeliveryDate: formData.expectedDate,
        notes: formData.notes,
        lines: formData.lines.map((l) => {
          const prod = products.find((p) => p.id === l.productId);
          const ratio = Number(l.conversionRatio) || 1;
          const rawQty = Number(l.qty || 1);
          const baseQty = rawQty * ratio;
          const rawUnitPrice = Number(l.unitPrice || 0);
          const baseUnitPrice = ratio > 1 ? rawUnitPrice / ratio : rawUnitPrice;
          const lineTaxRate = (l.taxIds || []).reduce((rateAcc, taxId) => {
            const foundTax = taxes.find((t) => t.id === taxId);
            return rateAcc + (foundTax?.rate || 0);
          }, 0);
          return {
            productId: l.productId,
            variantId: l.variantId || undefined,
            uomId: prod?.baseUomId || l.uomId || undefined,
            qtyOrdered: baseQty,
            qty: baseQty,
            unitPrice: baseUnitPrice,
            taxRate: lineTaxRate,
            taxIds: l.taxIds || [],
          };
        }),
      });

      showToast(`Purchase Order '${res?.poNumber || formData.poNumber}' berhasil dibuat (Status: Draft). Silakan setujui untuk memproses.`, 'success');
      setModalOpen(false);

      // Reload PO list
      const updated = await api.get<PurchaseOrderItem[]>('/procurement/purchase-orders');
      setOrders(updated || []);
    } catch (err: any) {
      setFormError(err.message || 'Gagal membuat Purchase Order.');
    } finally {
      setIsSaving(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  // Filtered orders for table
  const filteredOrders = orders.filter((po) => {
    if (statusFilter !== 'ALL' && po.status !== statusFilter) return false;
    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase();
      const matchPo = po.poNumber?.toLowerCase().includes(q);
      const matchSupp = po.supplier?.name?.toLowerCase().includes(q) || po.supplier?.code?.toLowerCase().includes(q);
      const matchWh = po.warehouse?.name?.toLowerCase().includes(q);
      return matchPo || matchSupp || matchWh;
    }
    return true;
  });

  const paginatedOrders = filteredOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Modal Totals Calculation (aggregating multi-taxes per line)
  const subtotalAmount = formData.lines.reduce((acc, l) => acc + (l.subtotal || 0), 0);
  const totalTaxAmount = formData.lines.reduce((acc, l) => {
    const lineTaxRate = (l.taxIds || []).reduce((rateAcc, taxId) => {
      const foundTax = taxes.find((t) => t.id === taxId);
      return rateAcc + (foundTax?.rate || 0);
    }, 0);
    return acc + ((l.subtotal || 0) * lineTaxRate) / 100;
  }, 0);
  const grandTotal = subtotalAmount + totalTaxAmount;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('procurement.poTitle')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('procurement.poSubtitle')}</p>
        </div>

        <div className="page-header-actions">
          <Link href="/procurement/receipts" className="btn btn-secondary">
            📦 {t('procurement.grnTitle')} →
          </Link>
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('procurement.createPo')}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 240px' }}>
            <input
              type="text"
              className="form-input"
              placeholder="🔍 Cari nomor PO, supplier, atau gudang..."
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value);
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
              <option value="ALL">{locale === 'id' ? 'Semua Status PO' : 'All PO Statuses'}</option>
              <option value="SUBMITTED">Dikonfirmasi (Submitted)</option>
              <option value="PARTIALLY_RECEIVED">Sebagian Diterima</option>
              <option value="RECEIVED">Diterima Lengkap</option>
              <option value="DRAFT">Draft (Belum Disetujui)</option>
              <option value="CANCELLED">Dibatalkan / Ditolak</option>
            </select>
          </div>
        </div>
      </div>

      {/* Purchase Orders Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('procurement.poNumber')}</th>
              <th>{locale === 'id' ? 'Supplier / Vendor' : 'Supplier / Vendor'}</th>
              <th>{locale === 'id' ? 'Gudang Tujuan' : 'Destination Warehouse'}</th>
              <th>{t('procurement.orderDate')}</th>
              <th>{t('procurement.expectedDate')}</th>
              <th>{locale === 'id' ? 'Status' : 'Status'}</th>
              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai Pesanan' : 'Total Order Value'}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  Belum ada Purchase Order. Klik 'Buat Purchase Order' untuk membuat pesanan ke supplier.
                </td>
              </tr>
            ) : (
              paginatedOrders.map((po) => (
                <tr key={po.id}>
                  <td>
                    <Link
                      href={`/procurement/orders/${po.id}`}
                      style={{ color: 'var(--brand-ocean)', fontWeight: 700, textDecoration: 'none' }}
                    >
                      {po.poNumber}
                    </Link>
                  </td>
                  <td>
                    <strong style={{ color: 'var(--text-main)', display: 'block' }}>
                      {po.supplier?.name || '-'}
                    </strong>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{po.supplier?.code}</span>
                  </td>
                  <td>
                    <span>{po.warehouse?.name || '-'}</span>
                  </td>
                  <td>
                    <span style={{ fontSize: '13px' }}>
                      {new Date(po.orderDate).toLocaleDateString(currencyLocale)}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                      {po.expectedDate ? new Date(po.expectedDate).toLocaleDateString(currencyLocale) : '-'}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        po.status === 'RECEIVED' ? 'badge-success'
                          : po.status === 'PARTIALLY_RECEIVED' ? 'badge-warning'
                          : po.status === 'CANCELLED' ? 'badge-danger'
                          : po.status === 'DRAFT' ? 'badge-neutral'
                          : 'badge-primary'
                      }`}
                    >
                      {po.status === 'DRAFT' ? 'Draft'
                        : po.status === 'SUBMITTED' ? 'Dikonfirmasi'
                        : po.status === 'PARTIALLY_RECEIVED' ? 'Sebagian Diterima'
                        : po.status === 'RECEIVED' ? 'Diterima'
                        : po.status === 'CANCELLED' ? 'Dibatalkan'
                        : po.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <strong style={{ color: 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                      Rp {Number(po.totalAmount || 0).toLocaleString(currencyLocale)}
                    </strong>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      size="sm"
                      align="right"
                      actions={[
                        {
                          label: 'Lihat Detail',
                          href: `/procurement/orders/${po.id}`,
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          ),
                        },
                        ...(po.status === 'DRAFT'
                          ? [
                              {
                                label: 'Setujui PO (Approve)',
                                onClick: () => handleApprovePO(po.id, po.poNumber),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                ),
                              },
                              {
                                label: 'Tolak PO (Reject)',
                                onClick: () => handleRejectPO(po.id, po.poNumber),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                  </svg>
                                ),
                              },
                            ]
                          : []),
                        ...(['SUBMITTED', 'PARTIALLY_RECEIVED'].includes(po.status)
                          ? [
                              {
                                label: 'Terima Barang (GRN)',
                                href: `/procurement/receipts?poId=${po.id}`,
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                    <polyline points="7 10 12 15 17 10" />
                                    <line x1="12" y1="15" x2="12" y2="3" />
                                  </svg>
                                ),
                              },
                              {
                                label: 'Tolak / Batalkan PO',
                                onClick: () => handleRejectPO(po.id, po.poNumber),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                  </svg>
                                ),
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

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredOrders.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="Purchase Orders"
        />
      </div>

      {/* Modal: Create Purchase Order */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '1080px', width: '96vw', maxHeight: '92vh', overflowY: 'auto' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                <span>📑</span> {t('procurement.createPo')}
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                Supplier, Gudang Tujuan, Produk, dan Pajak Pembelian Multi-Tax dapat dicari secara langsung.
              </p>
            </div>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger)',
                color: 'var(--color-danger)',
                fontSize: '13px',
                marginBottom: '16px',
              }}
            >
              ⚠️ {formError}
            </div>
          )}

          <form onSubmit={handleSavePO}>
            <div className="grid-2" style={{ gap: '16px', marginBottom: '16px' }}>
              <div className="form-group">
                <label className="form-label">{t('procurement.poNumber')}</label>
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
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 600, color: 'var(--brand-ocean)' }}>
                    {formData.poNumber || 'PO-Otomatis (Draft)'}
                  </span>
                  <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>⚡ Auto-Generate</span>
                </div>
              </div>

              {/* Searchable Supplier / Vendor */}
              <div className="form-group">
                <label className="form-label">
                  Supplier / Vendor *
                </label>
                <SearchableSelect
                  options={suppliers.map((s) => ({
                    value: s.id,
                    label: s.name,
                    subLabel: s.code,
                  }))}
                  value={formData.supplierId}
                  onChange={(val) => setFormData((p) => ({ ...p, supplierId: val }))}
                  placeholder={locale === 'id' ? '-- Pilih Supplier / Vendor --' : '-- Select Supplier / Vendor --'}
                  searchPlaceholder="Cari nama atau kode supplier..."
                  required
                />
              </div>
            </div>

            {/* Lokasi Tujuan Penerimaan Barang */}
            <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>📍</span> LOKASI TUJUAN PENERIMAAN BARANG
              </div>
              <div className="grid-2" style={{ gap: '16px', alignItems: 'center' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                    1. Cabang Outlet (Mengikuti Header Aktif)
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
                      🏬 {outlets.find((o) => o.id === targetOutletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Otomatis</span>
                  </div>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>
                    {locale === 'id' ? '2. Gudang Penerima *' : '2. Receiving Warehouse *'}
                  </label>
                  <SearchableSelect
                    options={(outlets.find((o) => o.id === targetOutletId)?.warehouses || []).map((w: any) => ({
                      value: w.id,
                      label: `📦 ${w.name}`,
                      subLabel: w.code,
                    }))}
                    value={formData.warehouseId}
                    onChange={(whId) => setFormData((p) => ({ ...p, warehouseId: whId }))}
                    placeholder="-- Pilih Gudang Penerima --"
                    searchPlaceholder="Cari nama gudang..."
                    disabled={!targetOutletId}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="grid-2" style={{ marginBottom: '16px' }}>
              <div className="form-group">
                <label className="form-label">{t('procurement.orderDate')} *</label>
                <input
                  type="date"
                  className="form-input"
                  value={formData.orderDate}
                  onChange={(e) => setFormData((p) => ({ ...p, orderDate: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('procurement.expectedDate')}</label>
                <input
                  type="date"
                  className="form-input"
                  value={formData.expectedDate}
                  onChange={(e) => setFormData((p) => ({ ...p, expectedDate: e.target.value }))}
                />
              </div>
            </div>

            {/* Order Line Items Section */}
            <div style={{ marginTop: '12px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <label className="form-label" style={{ marginBottom: '2px', fontWeight: 700, fontSize: '14px' }}>
                    Rincian Item Produk Pesanan ({formData.lines.length})
                  </label>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Pajak per baris mendukung Multi-Tax (dapat dicari dan dipilih lebih dari satu jenis pajak).
                  </span>
                </div>
                <button type="button" onClick={handleAddLine} className="btn btn-secondary btn-sm" style={{ padding: '6px 14px' }}>
                  + Tambah Baris Item
                </button>
              </div>

              <div className="table-container" style={{ overflowX: 'auto', overflowY: 'visible', minHeight: formData.lines.length > 0 ? '280px' : 'auto' }}>
                <table className="data-table" style={{ width: '100%', minWidth: '920px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '30%', minWidth: '240px' }}>{locale === 'id' ? 'Produk' : 'Product'}</th>
                      <th style={{ width: '10%', minWidth: '85px', textAlign: 'center' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                      <th style={{ width: '18%', minWidth: '135px', textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan (Rp)' : 'Unit Price (Rp)'}</th>
                      <th style={{ width: '22%', minWidth: '180px' }}>{locale === 'id' ? 'Pajak (Multi-Tax)' : 'Taxes (Multi-Tax)'}</th>
                      <th style={{ width: '15%', minWidth: '130px', textAlign: 'right' }}>{locale === 'id' ? 'Subtotal (Rp)' : 'Subtotal (Rp)'}</th>
                      <th style={{ width: '5%', minWidth: '40px', textAlign: 'center' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.lines.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          <div style={{ marginBottom: '8px' }}>Belum ada rincian item produk dalam pesanan.</div>
                          <button
                            type="button"
                            onClick={handleAddLine}
                            className="btn btn-primary btn-sm"
                          >
                            + Tambah Baris Produk
                          </button>
                        </td>
                      </tr>
                    ) : (
                      formData.lines.map((line, idx) => {
                        const lineTaxRate = (line.taxIds || []).reduce((rateAcc, taxId) => {
                          const foundTax = taxes.find((t) => t.id === taxId);
                          return rateAcc + (foundTax?.rate || 0);
                        }, 0);
                        const lineTaxVal = ((line.subtotal || 0) * lineTaxRate) / 100;

                        return (
                          <tr key={idx}>
                            <td style={{ minWidth: '240px' }}>
                              <SearchableSelect
                                options={products.map((p) => ({
                                  value: p.id,
                                  label: p.name,
                                  subLabel: p.sku,
                                  badge: p.basePurchasePrice ? `Rp ${p.basePurchasePrice.toLocaleString(currencyLocale)}` : undefined,
                                }))}
                                value={line.productId}
                                onChange={(val) => handleUpdateLine(idx, 'productId', val)}
                                placeholder="-- Pilih Produk --"
                                searchPlaceholder="Cari SKU atau Nama Produk..."
                              />
                              {(() => {
                                const selectedProd = products.find((p) => p.id === line.productId);
                                if (!selectedProd?.hasVariants || !selectedProd?.variants || selectedProd.variants.length === 0) return null;
                                return (
                                  <div style={{ marginTop: '6px' }}>
                                    <select
                                      className="form-select"
                                      style={{
                                        fontSize: '12px',
                                        padding: '4px 8px',
                                        borderColor: !line.variantId ? '#f59e0b' : 'var(--border-color)',
                                        backgroundColor: !line.variantId ? 'rgba(245, 158, 11, 0.08)' : 'var(--bg-surface)',
                                        color: !line.variantId ? '#d97706' : 'var(--text-main)',
                                        fontWeight: 500,
                                        width: '100%',
                                      }}
                                      value={line.variantId || ''}
                                      onChange={(e) => handleUpdateLine(idx, 'variantId', e.target.value)}
                                    >
                                      <option value="">-- Pilih Varian (Wajib) --</option>
                                      {selectedProd.variants.map((v) => {
                                        const comboText = v.combinations?.map((c) => c.attributeValue?.name).filter(Boolean).join(' / ') || v.name || v.sku;
                                        return (
                                          <option key={v.id} value={v.id}>
                                            🧩 {comboText} {v.sku ? `(${v.sku})` : ''} {v.costPrice ? `- HPP: Rp ${v.costPrice.toLocaleString(currencyLocale)}` : ''}
                                          </option>
                                        );
                                      })}
                                    </select>
                                    {!line.variantId && (
                                      <div style={{ fontSize: '11px', color: '#d97706', marginTop: '2px', fontWeight: 500 }}>
                                        ⚠️ Produk memiliki varian. Harap pilih varian.
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td>
                              <QuantityWithUomInput
                                productId={line.productId}
                                products={products}
                                qty={line.qty}
                                selectedUomId={line.uomId}
                                onChangeQty={(newQty) => handleUpdateLine(idx, 'qty', newQty)}
                                onChangeUom={(newUomId, ratio) => handleUpdateLine(idx, 'uomId', newUomId, ratio)}
                                onBlur={() => {
                                  if (line.qty === '' || Number(line.qty) <= 0) {
                                    handleUpdateLine(idx, 'qty', 1);
                                  }
                                }}
                              />
                              {line.conversionRatio && line.conversionRatio !== 1 && typeof line.qty === 'number' && line.qty > 0 && (
                                <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', marginTop: '4px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                  ⚖️ = {(line.qty * line.conversionRatio).toLocaleString(currencyLocale)} {products.find((p) => p.id === line.productId)?.baseUom?.code || 'Pcs'} (Utama)
                                </div>
                              )}
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                className="form-input"
                                style={{
                                  textAlign: 'right',
                                  width: '100%',
                                  minWidth: '110px',
                                  padding: '8px 10px',
                                  height: '38px',
                                  fontSize: '13px',
                                  color: 'var(--text-main)',
                                  backgroundColor: 'var(--bg-surface)',
                                }}
                                value={line.unitPrice}
                                onChange={(e) => handleUpdateLine(idx, 'unitPrice', e.target.value)}
                                onBlur={() => {
                                  if (line.unitPrice === '' || Number(line.unitPrice) < 0) {
                                    handleUpdateLine(idx, 'unitPrice', 0);
                                  }
                                }}
                              />
                            </td>
                            <td style={{ minWidth: '180px' }}>
                              <SearchableMultiSelect
                                options={purchaseTaxes.map((tax) => ({
                                  value: tax.id,
                                  label: tax.name,
                                  badge: `${tax.rate}%`,
                                }))}
                                values={line.taxIds || []}
                                onChange={(taxIds) => handleUpdateLineTaxIds(idx, taxIds)}
                                placeholder="Pilih Pajak..."
                                searchPlaceholder="Cari nama pajak..."
                              />
                              {lineTaxVal > 0 && (
                                <span style={{ fontSize: '10px', color: '#A16207', display: 'block', marginTop: '3px', fontWeight: 600 }}>
                                  Pajak: +Rp {Math.round(lineTaxVal).toLocaleString(currencyLocale)} ({lineTaxRate}%)
                                </span>
                              )}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                              <div>Rp {Number(line.subtotal).toLocaleString(currencyLocale)}</div>
                              {lineTaxVal > 0 && (
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 400 }}>
                                  Total: Rp {Math.round(line.subtotal + lineTaxVal).toLocaleString(currencyLocale)}
                                </span>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(idx)}
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--color-danger)', padding: '6px' }}
                                title="Hapus Baris"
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

              {/* Calculation Summary Box */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  gap: '6px',
                  marginTop: '16px',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '300px', fontSize: '13px' }}>
                  <span>Subtotal Pesanan:</span>
                  <strong>Rp {subtotalAmount.toLocaleString(currencyLocale)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '300px', fontSize: '13px' }}>
                  <span>Total Pajak Pembelian (Multi-Tax):</span>
                  <span style={{ color: '#A16207', fontWeight: 600 }}>Rp {Math.round(totalTaxAmount).toLocaleString(currencyLocale)}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    width: '300px',
                    fontSize: '16px',
                    borderTop: '1px solid var(--border-strong)',
                    paddingTop: '8px',
                    marginTop: '4px',
                  }}
                >
                  <span>Grand Total:</span>
                  <strong style={{ color: 'var(--brand-ocean)' }}>Rp {Math.round(grandTotal).toLocaleString(currencyLocale)}</strong>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn btn-secondary"
                disabled={isSaving}
              >
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSaving}>
                {isSaving ? t('common.loading') : 'Buat Purchase Order'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmModalState.isOpen}
        onClose={() => setConfirmModalState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmModalState.onConfirm}
        title={confirmModalState.title}
        message={confirmModalState.message}
        variant={confirmModalState.variant}
        confirmLabel={confirmModalState.confirmLabel}
      />
    </div>
  );
}
