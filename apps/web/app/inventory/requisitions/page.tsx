'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ActionMenu } from '@/components/common/ActionMenu';
import { Pagination } from '@/components/common/Pagination';
import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';
import { useI18n } from '@/lib/i18n';
import { StatCard, StatGrid } from '@/components/common/StatCard';

interface RequisitionLine {
  id?: string;
  productId: string;
  variantId?: string | null;
  uomId?: string | null;
  qtyRequested: number;
  qtyApproved: number;
  notes?: string | null;
  product?: {
    id: string;
    name: string;
    sku: string;
    barcode?: string | null;
    hasVariants?: boolean;
    variants?: Array<{ id: string; variantName: string; sku: string }>;
    baseUomId?: string;
    baseUom?: { id: string; name: string; symbol?: string | null };
  };
  variant?: {
    id: string;
    variantName: string;
    sku: string;
  } | null;
  uom?: {
    id: string;
    name: string;
    symbol?: string | null;
  } | null;
}

interface StockRequisition {
  id: string;
  requisitionNumber: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  toOutletId: string;
  requestDate: string;
  neededDate?: string | null;
  status:
    | 'DRAFT'
    | 'WAITING_REQUESTER_APPROVAL'
    | 'WAITING_SENDER_APPROVAL'
    | 'APPROVED'
    | 'PARTIALLY_FULFILLED'
    | 'FULFILLED'
    | 'REJECTED'
    | 'CANCELLED';
  notes?: string | null;
  createdById: string;
  approvedRequesterById?: string | null;
  approvedRequesterAt?: string | null;
  approvedSenderById?: string | null;
  approvedSenderAt?: string | null;
  rejectedById?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  fromWarehouse: { id: string; name: string; code: string };
  toWarehouse: { id: string; name: string; code: string };
  toOutlet: { id: string; name: string; code: string };
  createdBy: { id: string; displayName: string; email: string };
  approvedRequesterBy?: { id: string; displayName: string } | null;
  approvedSenderBy?: { id: string; displayName: string } | null;
  rejectedBy?: { id: string; displayName: string } | null;
  lines: RequisitionLine[];
  transfers?: Array<{
    id: string;
    transferNumber: string;
    direction: 'OUT' | 'IN';
    status: string;
    deliveryFailed?: boolean;
  }>;
}

export default function StockRequisitionsPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, activeWarehouse, selectedOutletIds } = useAuth();

  const [loading, setLoading] = useState(true);
  const [requisitions, setRequisitions] = useState<StockRequisition[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Master data
  const [outlets, setOutlets] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  // Active Outlet Context (SSoT)
  const [currentOutletId, setCurrentOutletId] = useState<string>('');

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<StockRequisition | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Approval / Reject sub-modals
  const [isApprRequesterModal, setIsApprRequesterModal] = useState(false);
  const [apprRequesterPin, setApprRequesterPin] = useState('');
  const [apprRequesterNotes, setApprRequesterNotes] = useState('');

  const [isApprSenderModal, setIsApprSenderModal] = useState(false);
  const [senderApprovedLines, setSenderApprovedLines] = useState<Record<string, number>>({});
  const [apprSenderNotes, setApprSenderNotes] = useState('');

  const [isRejectModal, setIsRejectModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  // Form Create State
  const [formSourceOutletId, setFormSourceOutletId] = useState('');
  const [formSourceWhId, setFormSourceWhId] = useState('');
  const [formTargetOutletId, setFormTargetOutletId] = useState('');
  const [formTargetWhId, setFormTargetWhId] = useState('');
  const [formNeededDate, setFormNeededDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formLines, setFormLines] = useState<
    Array<{
      productId: string;
      variantId: string;
      uomId: string;
      qtyRequested: number;
      notes: string;
    }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // 1. Load initial master data & active outlet
  const loadMasterData = useCallback(async () => {
    try {
      const [outletsRes, whsRes, prodsRes] = await Promise.all([
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any>('/catalog/products?limit=250&includeInactiveVariants=true').catch(() => ({ items: [] })),
      ]);

      const loadedOutlets = outletsRes || [];
      setOutlets(loadedOutlets);

      // Merge warehouses embedded in outletsRes with whsRes so both active outlet and DC warehouses are always present
      const whMap = new Map<string, any>();
      loadedOutlets.forEach((o: any) => {
        if (Array.isArray(o.warehouses)) {
          o.warehouses.forEach((w: any) => whMap.set(w.id, { ...w, outletId: w.outletId || o.id }));
        }
      });
      (whsRes || []).forEach((w: any) => whMap.set(w.id, w));
      setWarehouses(Array.from(whMap.values()));

      setProducts(prodsRes?.items || []);

      const defaultOutlet =
        (activeOutlet?.id && loadedOutlets.find((o: any) => o.id === activeOutlet.id)) ||
        loadedOutlets[0];
      if (defaultOutlet) {
        setCurrentOutletId(defaultOutlet.id);
      }
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat master data' : 'Failed to load master data'), 'error');
    }
  }, [showToast, activeOutlet?.id]);

  // 2. Load requisitions
  const fetchRequisitions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get<{ items: StockRequisition[]; total: number }>(
        `/inventory/requisitions?${params.toString()}`,
      );
      setRequisitions(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat daftar permintaan barang' : 'Failed to load stock requisitions'), 'error');
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter, search, showToast]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    fetchRequisitions();
  }, [fetchRequisitions, activeOutlet?.id, selectedOutletIds]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setIsCreateOpen(false);
      loadMasterData();
      fetchRequisitions();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [loadMasterData, fetchRequisitions]);

  // Outlets that possess at least one Distribution Center warehouse OR is marked as Headquarters
  const dcOutlets = useMemo(() => {
    const dcOutletIdSet = new Set(
      warehouses
        .filter((w) => Boolean(w.isDistributionCenter))
        .map((w) => w.outletId)
    );
    const filtered = outlets.filter((o) => o.isHeadquarters || dcOutletIdSet.has(o.id));
    return filtered.length > 0 ? filtered : outlets;
  }, [outlets, warehouses]);

  // DC Warehouses filtered by the selected Source Outlet
  const sourceDcWarehouses = useMemo(() => {
    if (!formSourceOutletId) {
      return warehouses.filter((w) => Boolean(w.isDistributionCenter));
    }
    const underOutlet = warehouses.filter((w) => (w.outletId || w.outlet?.id) === formSourceOutletId);
    const dcOnly = underOutlet.filter((w) => Boolean(w.isDistributionCenter));
    return dcOnly.length > 0 ? dcOnly : underOutlet;
  }, [warehouses, formSourceOutletId]);

  // Target Warehouses strictly filtered by the active Target Outlet
  const targetStoreWarehouses = useMemo(() => {
    const targetOutlet = formTargetOutletId || activeOutlet?.id || currentOutletId;
    if (!targetOutlet) return [];
    return warehouses.filter((w) => (w.outletId || w.outlet?.id) === targetOutlet);
  }, [warehouses, formTargetOutletId, activeOutlet?.id, currentOutletId]);

  // Open Create Form with defaults locked to activeOutlet
  const handleOpenCreate = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast((locale === 'id' ? 'Silakan pilih cabang outlet aktif spesifik pada Header sebelum membuat Permintaan Barang.' : 'Please select a specific active outlet in the Header before creating a Stock Requisition.'), 'error');
      return;
    }
    const initialTargetOutlet = activeOutlet?.id || currentOutletId || outlets[0]?.id || '';
    setFormTargetOutletId(initialTargetOutlet);
    setCurrentOutletId(initialTargetOutlet);

    const initialTargetWhs = warehouses.filter((w) => (w.outletId || w.outlet?.id) === initialTargetOutlet);
    const preferredWhId =
      activeWarehouse?.id && initialTargetWhs.some((w) => w.id === activeWarehouse.id)
        ? activeWarehouse.id
        : initialTargetWhs[0]?.id || '';
    setFormTargetWhId(preferredWhId);

    // Source DC Outlet: pick a DC outlet (prefer different from target outlet if possible)
    const initialSourceOutlet = dcOutlets.find((o) => o.id !== initialTargetOutlet)?.id || dcOutlets[0]?.id || outlets[0]?.id || '';
    setFormSourceOutletId(initialSourceOutlet);

    const initialSourceWhs = warehouses.filter((w) => w.outletId === initialSourceOutlet && Boolean(w.isDistributionCenter));
    const fallbackSourceWhs = warehouses.filter((w) => w.outletId === initialSourceOutlet);
    setFormSourceWhId(initialSourceWhs[0]?.id || fallbackSourceWhs[0]?.id || '');

    setFormNeededDate('');
    setFormNotes('');
    setFormError('');
    setFormLines([
      {
        productId: '',
        variantId: '',
        uomId: '',
        qtyRequested: 1,
        notes: '',
      },
    ]);
    setIsCreateOpen(true);
  };

  // Add line
  const handleAddLine = () => {
    setFormLines((prev) => [
      ...prev,
      {
        productId: '',
        variantId: '',
        uomId: '',
        qtyRequested: 1,
        notes: '',
      },
    ]);
  };

  // Remove line
  const handleRemoveLine = (idx: number) => {
    if (formLines.length === 1) {
      showToast((locale === 'id' ? 'Permintaan minimal wajib berisi 1 baris item.' : 'A requisition must contain at least 1 item row.'), 'warning');
      return;
    }
    setFormLines((prev) => prev.filter((_, i) => i !== idx));
  };

  // Update line field
  const handleLineChange = (idx: number, field: string, value: any, ratio?: number) => {
    setFormLines((prev) => {
      const updated = [...prev];
      const cur = updated[idx];
      if (!cur) return prev;
      const modified = { ...cur, [field]: value };

      if (field === 'productId') {
        const prod = products.find((p) => p.id === value);
        modified.variantId = '';
        modified.uomId = prod?.baseUomId || '';
        (modified as any).uomRatio = 1;
      } else if (field === 'uomId') {
        const prod = products.find((p) => p.id === cur.productId);
        const oldRatio = (cur as any).uomRatio || (prod?.uomConversions?.find((c: any) => c.fromUomId === cur.uomId)?.conversionRatio) || 1;
        const newRatio = ratio || (prod?.uomConversions?.find((c: any) => c.fromUomId === value)?.conversionRatio) || 1;
        if (cur.qtyRequested && oldRatio !== newRatio) {
          const baseQty = Number(cur.qtyRequested) * oldRatio;
          modified.qtyRequested = Math.max(1, Math.round(baseQty / newRatio));
        }
        (modified as any).uomRatio = newRatio;
      }

      updated[idx] = modified;
      return updated;
    });
  };

  // Submit Requisition
  const handleSubmitRequisition = async (isDraft: boolean) => {
    setFormError('');
    if (!formSourceWhId) {
      setFormError((locale === 'id' ? 'Pilih gudang sumber (Distribution Center).' : 'Select the source warehouse (Distribution Center).'));
      showToast((locale === 'id' ? 'Pilih gudang sumber (Distribution Center).' : 'Select the source warehouse (Distribution Center).'), 'warning');
      return;
    }
    if (!formTargetWhId) {
      setFormError((locale === 'id' ? 'Gudang toko peminta tidak terdefinisi.' : 'Requesting store warehouse is not defined.'));
      showToast((locale === 'id' ? 'Gudang toko peminta tidak terdefinisi.' : 'Requesting store warehouse is not defined.'), 'warning');
      return;
    }
    if (formSourceWhId === formTargetWhId) {
      setFormError((locale === 'id' ? 'Gudang sumber dan gudang tujuan tidak boleh sama. Harap pilih gudang atau outlet yang berbeda.' : 'Source and target warehouses cannot be the same. Please choose a different warehouse or outlet.'));
      showToast((locale === 'id' ? 'Gudang sumber dan gudang tujuan tidak boleh sama.' : 'Source and target warehouses cannot be the same.'), 'warning');
      return;
    }

    const validLines = formLines.filter((l) => l.productId && Number(l.qtyRequested) > 0);
    if (validLines.length === 0) {
      setFormError((locale === 'id' ? 'Wajib memilih produk dan kuantitas valid minimal 1 baris.' : 'Select a product and valid quantity for at least 1 row.'));
      showToast((locale === 'id' ? 'Wajib memilih produk dan kuantitas valid minimal 1 baris.' : 'Select a product and valid quantity for at least 1 row.'), 'warning');
      return;
    }

    // Check variant required
    for (const l of validLines) {
      const p = products.find((prod) => prod.id === l.productId);
      if (p?.hasVariants && !l.variantId) {
        setFormError(`Produk '${p.name}' memiliki varian. Silakan pilih varian yang diminta.`);
        showToast(`Produk '${p.name}' memiliki varian. Silakan pilih varian yang diminta.`, 'warning');
        return;
      }
    }

    const effectiveTargetOutletId = formTargetOutletId || currentOutletId;
    setSubmitting(true);
    try {
      await api.post('/inventory/requisitions', {
        fromWarehouseId: formSourceWhId,
        toWarehouseId: formTargetWhId,
        toOutletId: effectiveTargetOutletId,
        neededDate: formNeededDate ? new Date(formNeededDate).toISOString() : undefined,
        notes: formNotes.trim() || undefined,
        isDraft,
        lines: validLines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId || undefined,
          uomId: l.uomId || undefined,
          qtyRequested: Number(l.qtyRequested),
          notes: l.notes?.trim() || undefined,
        })),
      });

      showToast(
        isDraft
          ? 'Draft permintaan barang berhasil disimpan.'
          : (locale === 'id' ? 'Pengajuan permintaan barang berhasil dikirim ke supervisor toko.' : 'Stock requisition submitted to the store supervisor.'),
        'success',
      );
      setIsCreateOpen(false);
      setFormError('');
      fetchRequisitions();
    } catch (err: any) {
      const msg = err.message || (locale === 'id' ? 'Gagal membuat permintaan barang' : 'Failed to create stock requisition');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Detail
  const handleOpenDetail = async (reqItem: StockRequisition) => {
    setFormError('');
    try {
      const full = await api.get<StockRequisition>(`/inventory/requisitions/${reqItem.id}`);
      setDetailItem(full);

      // Pre-fill approved quantities with requested quantities
      const initialApproved: Record<string, number> = {};
      full.lines.forEach((l) => {
        initialApproved[l.id || ''] = l.qtyApproved > 0 ? l.qtyApproved : l.qtyRequested;
      });
      setSenderApprovedLines(initialApproved);

      setIsDetailOpen(true);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat detail permintaan' : 'Failed to load requisition details'), 'error');
    }
  };

  // Approval Level 1: Supervisor Toko
  const handleApproveRequester = async () => {
    if (!detailItem) return;
    setFormError('');
    setSubmitting(true);
    try {
      await api.post(`/inventory/requisitions/${detailItem.id}/approve-requester`, {
        notes: apprRequesterNotes.trim() || undefined,
        supervisorPin: apprRequesterPin.trim() || undefined,
      });

      showToast((locale === 'id' ? `Persetujuan Toko (Level 1) untuk ${detailItem.requisitionNumber} berhasil disetujui.` : `Store approval (Level 1) for ${detailItem.requisitionNumber} approved.`), 'success');
      setIsApprRequesterModal(false);
      setApprRequesterPin('');
      setApprRequesterNotes('');
      setFormError('');

      // Refresh detail
      const refreshed = await api.get<StockRequisition>(`/inventory/requisitions/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchRequisitions();
    } catch (err: any) {
      const msg = err.message || (locale === 'id' ? 'Gagal memproses persetujuan toko' : 'Failed to process store approval');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Approval Level 2: DC Sender (Generates Dual Documents)
  const handleApproveSender = async () => {
    if (!detailItem) return;
    setFormError('');
    setSubmitting(true);
    try {
      const linesPayload = detailItem.lines.map((l) => ({
        lineId: l.id || '',
        qtyApproved: senderApprovedLines[l.id || ''] !== undefined ? senderApprovedLines[l.id || ''] : l.qtyRequested,
      }));

      const res = await api.post<any>(`/inventory/requisitions/${detailItem.id}/approve-sender`, {
        notes: apprSenderNotes.trim() || undefined,
        lines: linesPayload,
      });

      showToast(res.message || (locale === 'id' ? 'Permintaan disetujui dan dokumen transfer OUT & IN berhasil diterbitkan!' : 'Requisition approved and transfer OUT & IN documents issued!'), 'success');
      setIsApprSenderModal(false);
      setApprSenderNotes('');
      setFormError('');

      const refreshed = await api.get<StockRequisition>(`/inventory/requisitions/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchRequisitions();
    } catch (err: any) {
      const msg = err.message || (locale === 'id' ? 'Gagal memproses persetujuan pengirim DC' : 'Failed to process DC sender approval');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Reject
  const handleReject = async () => {
    if (!detailItem || !rejectionReason.trim()) {
      setFormError((locale === 'id' ? 'Wajib mengisi alasan penolakan permintaan.' : 'A rejection reason is required.'));
      showToast((locale === 'id' ? 'Wajib mengisi alasan penolakan permintaan.' : 'A rejection reason is required.'), 'warning');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await api.post(`/inventory/requisitions/${detailItem.id}/reject`, {
        reason: rejectionReason.trim(),
      });

      showToast(`Permintaan ${detailItem.requisitionNumber} telah ditolak.`, 'info');
      setIsRejectModal(false);
      setRejectionReason('');
      setFormError('');

      const refreshed = await api.get<StockRequisition>(`/inventory/requisitions/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchRequisitions();
    } catch (err: any) {
      const msg = err.message || (locale === 'id' ? 'Gagal menolak permintaan' : 'Failed to reject requisition');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Status Badge UI
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'DRAFT':
        return <span className="badge badge-secondary">Draft</span>;
      case 'WAITING_REQUESTER_APPROVAL':
        return <span className="badge badge-warning">{locale === 'id' ? "Menunggu Otorisasi Toko" : "Awaiting Store Approval"}</span>;
      case 'WAITING_SENDER_APPROVAL':
        return <span className="badge badge-info">{locale === 'id' ? "Menunggu Persetujuan DC" : "Awaiting DC Approval"}</span>;
      case 'APPROVED':
        return <span className="badge badge-primary">{locale === 'id' ? "✓ Disetujui (Dual Doc Terbit)" : "✓ Approved (Dual Doc Issued)"}</span>;
      case 'PARTIALLY_FULFILLED':
        return <span className="badge badge-warning">{locale === 'id' ? "Sebagian Terpenuhi" : "Partially Fulfilled"}</span>;
      case 'FULFILLED':
        return <span className="badge badge-success">{locale === 'id' ? "✓ Selesai Terpenuhi" : "✓ Fulfilled"}</span>;
      case 'REJECTED':
        return <span className="badge badge-danger">{locale === 'id' ? "Ditolak" : "Rejected"}</span>;
      case 'CANCELLED':
        return <span className="badge badge-secondary">{locale === 'id' ? "Dibatalkan" : "Cancelled"}</span>;
      default:
        return <span className="badge badge-outline">{status}</span>;
    }
  };

  const currentOutlet = outlets.find((o) => o.id === currentOutletId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              {locale === 'id' ? 'Permintaan Barang Toko ke DC' : 'Store-to-DC Stock Requisitions'}
            </h1>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
            {locale === 'id' ? 'Pengajuan stok dari toko ke Distribution Center dengan persetujuan dua tingkat dan dokumen transfer otomatis.' : 'Store stock requests to the Distribution Center with two-level approval and automatic transfer documents.'}
          </p>
        </div>

        <div className="page-header-actions">
          <Link href="/inventory/transfers" className="btn btn-secondary">
            {locale === 'id' ? 'Dokumen Transfer' : 'Transfer Documents'}
          </Link>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="btn btn-primary"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{locale === 'id' ? 'Buat Permintaan Barang' : 'New Requisition'}</span>
          </button>
        </div>
      </div>

      {/* KPI Metric Summary Cards */}
      <StatGrid>
        <StatCard
          label={locale === 'id' ? 'Total Permintaan' : 'Total Requests'}
          value={total}
          hint={locale === 'id' ? 'Dokumen permintaan toko' : 'Store requisition documents'}
        />
        <StatCard
          label={locale === 'id' ? 'Menunggu SPV Toko (L1)' : 'Awaiting Store SPV (L1)'}
          value={requisitions.filter((r) => r.status === 'WAITING_REQUESTER_APPROVAL').length}
          hint={locale === 'id' ? 'Otorisasi supervisor toko peminta' : 'Requesting store supervisor approval'}
          tone="warning"
        />
        <StatCard
          label={locale === 'id' ? 'Menunggu Gudang DC (L2)' : 'Awaiting DC Warehouse (L2)'}
          value={requisitions.filter((r) => r.status === 'WAITING_SENDER_APPROVAL').length}
          hint={locale === 'id' ? 'Verifikasi fisik & persetujuan DC' : 'Physical check & DC approval'}
        />
        <StatCard
          label={locale === 'id' ? 'Disetujui & Selesai' : 'Approved & Completed'}
          value={requisitions.filter((r) => ['APPROVED', 'FULFILLED', 'PARTIALLY_FULFILLED'].includes(r.status)).length}
          hint={locale === 'id' ? 'Terbit dokumen OUT & IN' : 'OUT & IN documents issued'}
          tone="success"
        />
      </StatGrid>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 240px' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={locale === 'id' ? 'Cari nomor permintaan (REQ), nama toko peminta, gudang DC, atau catatan...' : 'Search requisition# (REQ), requesting store, DC warehouse, or notes...'}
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
              <option value="ALL">{locale === 'id' ? 'Semua Status Otorisasi' : 'All Approval Statuses'}</option>
              <option value="WAITING_REQUESTER_APPROVAL">{locale === 'id' ? 'Menunggu Otorisasi Toko (L1)' : 'Awaiting Store Approval (L1)'}</option>
              <option value="WAITING_SENDER_APPROVAL">{locale === 'id' ? 'Menunggu Otorisasi DC (L2)' : 'Awaiting DC Approval (L2)'}</option>
              <option value="APPROVED">{locale === 'id' ? 'Disetujui' : 'Approved'}</option>
              <option value="FULFILLED">{locale === 'id' ? 'Selesai Terpenuhi' : 'Fulfilled'}</option>
              <option value="DRAFT">Draft</option>
              <option value="REJECTED">{locale === 'id' ? "Ditolak" : "Rejected"}</option>
            </select>
          </div>

          {currentOutlet && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', background: 'var(--bg-surface)', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
              <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Toko:' : 'Store:'}</span>
              <strong style={{ color: 'var(--brand-ocean)' }}>{currentOutlet.name}</strong>
              <span className="badge badge-success" style={{ fontSize: '9px' }}>SSoT Kunci</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchRequisitions()}
            className="btn btn-secondary btn-sm"
          >
            {locale === 'id' ? 'Muat Ulang' : 'Reload'}
          </button>
        </div>
      </div>

      {/* Requisitions Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'Nomor Permintaan' : 'Requisition #'}</th>
              <th>{locale === 'id' ? 'Tanggal & Kebutuhan' : 'Date & Need By'}</th>
              <th>{locale === 'id' ? 'Outlet Peminta' : 'Requesting Outlet'}</th>
              <th>{locale === 'id' ? 'Sumber (DC)' : 'Source (DC)'}</th>
              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Item Diminta' : 'Requested Items'}</th>
              <th>{locale === 'id' ? 'Status Otorisasi' : 'Approval Status'}</th>
              <th>{locale === 'id' ? 'Dokumen Transfer' : 'Transfer Document'}</th>
              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Memuat daftar permintaan barang..." : "Loading requisitions..."}
                </td>
              </tr>
            ) : requisitions.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  <p style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>{locale === 'id' ? 'Belum ada dokumen permintaan barang' : 'No requisitions yet'}</p>
                  <p style={{ fontSize: '12px', margin: 0 }}>{locale === 'id' ? 'Klik "Buat Permintaan Barang" untuk memulai pengajuan stok toko.' : 'Click "New Requisition" to start a store stock request.'}</p>
                </td>
              </tr>
            ) : (
              requisitions.map((reqItem) => {
                const totalQty = reqItem.lines.reduce((acc, l) => acc + (Number(l.qtyRequested) || 0), 0);
                return (
                  <tr
                    key={reqItem.id}
                    onClick={() => handleOpenDetail(reqItem)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                        {reqItem.requisitionNumber}
                      </span>
                    </td>
                    <td>
                      <div style={{ color: 'var(--text-main)', fontSize: '13px', fontWeight: 500 }}>
                        {new Date(reqItem.requestDate).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      {reqItem.neededDate && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          Butuh: {new Date(reqItem.neededDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                        </div>
                      )}
                    </td>
                    <td>
                      <strong style={{ color: 'var(--text-main)', fontSize: '13px', display: 'block' }}>{reqItem.toOutlet?.name || '-'}</strong>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{reqItem.toWarehouse?.name || '-'}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: '13px', fontWeight: 500 }}>{reqItem.fromWarehouse?.name || '-'}</span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <strong style={{ fontSize: '13px' }}>
                        {reqItem.lines.length} SKU
                      </strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>({totalQty} pcs)</div>
                    </td>
                    <td>{renderStatusBadge(reqItem.status)}</td>
                    <td>
                      {reqItem.transfers && reqItem.transfers.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {reqItem.transfers.map((t) => (
                            <span
                              key={t.id}
                              className={`badge ${t.direction === 'OUT' ? 'badge-primary' : 'badge-success'}`}
                              style={{ fontSize: '10.5px', fontFamily: 'var(--font-mono)' }}
                            >
                              {t.direction === 'OUT' ? 'OUT: ' : 'IN: '}{t.transferNumber}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>-</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        size="sm"
                        align="right"
                        actions={[
                          {
                            label: (locale === 'id' ? 'Detail Permintaan' : 'Requisition Details'),
                            icon: <span>👁️</span>,
                            onClick: () => handleOpenDetail(reqItem),
                          },
                          ...(reqItem.status === 'WAITING_REQUESTER_APPROVAL' ? [{
                            label: 'Otorisasi Level 1 (SPV Toko)',
                            icon: <span>✅</span>,
                            variant: 'success' as const,
                            onClick: () => {
                              setDetailItem(reqItem);
                              setIsApprRequesterModal(true);
                            },
                          }] : []),
                          ...(reqItem.status === 'WAITING_SENDER_APPROVAL' ? [{
                            label: 'Otorisasi Level 2 (DC Sender)',
                            icon: <span>🏢</span>,
                            variant: 'primary' as const,
                            onClick: () => {
                              setDetailItem(reqItem);
                              const initLines: Record<string, number> = {};
                              reqItem.lines.forEach((l) => {
                                initLines[l.id || ''] = Number(l.qtyRequested);
                              });
                              setSenderApprovedLines(initLines);
                              setIsApprSenderModal(true);
                            },
                          }] : []),
                          ...(['WAITING_REQUESTER_APPROVAL', 'WAITING_SENDER_APPROVAL'].includes(reqItem.status) ? [{
                            label: (locale === 'id' ? 'Tolak Permintaan' : 'Reject Requisition'),
                            icon: <span>❌</span>,
                            variant: 'danger' as const,
                            onClick: () => {
                              setDetailItem(reqItem);
                              setIsRejectModal(true);
                            },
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

        {/* Standard Pagination */}
        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={(p) => setPage(p)}
          onPageSizeChange={(s) => {
            setLimit(s);
            setPage(1);
          }}
          pageSizeOptions={[10, 25, 50, 100]}
          itemLabel={locale === 'id' ? 'permintaan' : 'requisitions'}
        />
      </div>

      {/* =====================================================================
          MODAL 1: FORM BUAT PERMINTAAN BARANG BARU (SSoT CONTEXT)
         ===================================================================== */}
      <ModalPortal isOpen={isCreateOpen} onClose={() => !submitting && setIsCreateOpen(false)}>
        <div
          className="modal-card modal-card-xl"
          style={{
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            padding: 0,
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '20px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? "Formulir Permintaan Barang Toko ke DC" : "Store-to-DC Requisition Form"}
                </h2>
                <span className="badge badge-primary" style={{ fontSize: '11px' }}>SSoT Requisition</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                {locale === 'id' ? "Pilih outlet toko peminta dan gudang penerima, serta outlet DC sumber dan gudang Distribution Center." : "Select the requesting store outlet and receiving warehouse, plus the source DC outlet and Distribution Center warehouse."}
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsCreateOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {formError && (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                  fontSize: '13px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 600 }}>{formError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFormError('')}
                  style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Hierarchical Outlet & Warehouse Selection */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
              {/* Box Toko Peminta */}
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
                  <span>{locale === 'id' ? "Cabang & Gudang Peminta (Toko Penerima)" : "Requesting Outlet & Warehouse (Receiving Store)"}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Outlet Peminta (Toko Aktif Header) *" : "Requesting Outlet (Active Header Store) *"}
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
                      {outlets.find((o) => o.id === formTargetOutletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                      {locale === 'id' ? "Otomatis" : "Automatic"}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Gudang Toko Penerima *" : "Receiving Store Warehouse *"}
                  </label>
                  <select
                    value={formTargetWhId}
                    onChange={(e) => setFormTargetWhId(e.target.value)}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                    disabled={!formTargetOutletId}
                  >
                    {targetStoreWarehouses.length === 0 ? (
                      <option value="">{locale === 'id' ? "-- Belum ada gudang di outlet ini --" : "-- No warehouse in this outlet yet --"}</option>
                    ) : (
                      targetStoreWarehouses.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.name} ({wh.code})
                        </option>
                      ))
                    )}
                  </select>
                  {targetStoreWarehouses.length === 0 && (
                    <span style={{ fontSize: '11px', color: 'var(--color-danger-text)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? "Belum ada gudang terdaftar pada outlet peminta ini." : "No warehouse registered for this requesting outlet yet."}
                    </span>
                  )}
                </div>
              </div>

              {/* Box DC Sumber */}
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
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '13px', color: 'var(--brand-deep, var(--brand-ocean))' }}>
                  <span>{locale === 'id' ? "Cabang & Gudang Sumber (Pusat / DC)" : "Source Outlet & Warehouse (Head Office / DC)"}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    Outlet Sumber (Pusat / DC) *
                  </label>
                  <select
                    value={formSourceOutletId}
                    onChange={(e) => {
                      const nextOutletId = e.target.value;
                      setFormSourceOutletId(nextOutletId);
                      const whs = warehouses.filter((w) => w.outletId === nextOutletId);
                      const dcWh = whs.find((w) => Boolean(w.isDistributionCenter));
                      setFormSourceWhId(dcWh?.id || whs[0]?.id || '');
                    }}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  >
                    {dcOutlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.isHeadquarters ? '[HQ] ' : ''}{o.name} ({o.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                    {locale === 'id' ? "Gudang Sumber (Distribution Center) *" : "Source Warehouse (Distribution Center) *"}
                  </label>
                  <select
                    value={formSourceWhId}
                    onChange={(e) => setFormSourceWhId(e.target.value)}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                    disabled={!formSourceOutletId}
                  >
                    {sourceDcWarehouses.length === 0 ? (
                      <option value="">{locale === 'id' ? "-- Tidak ada gudang DC di outlet ini --" : "-- No DC warehouse in this outlet --"}</option>
                    ) : (
                      sourceDcWarehouses.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.isDistributionCenter ? '[DC] ' : ''}{wh.name} ({wh.code})
                        </option>
                      ))
                    )}
                  </select>
                  {sourceDcWarehouses.length === 0 && (
                    <span style={{ fontSize: '11px', color: 'var(--color-danger-text)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id' ? "Belum ada gudang DC pada outlet sumber ini." : "No DC warehouse at this source outlet yet."}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {formSourceWhId && formTargetWhId && formSourceWhId === formTargetWhId && (
              <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-sm)', background: 'var(--color-danger-bg)', border: '1px solid rgba(239,68,68,0.25)', color: 'var(--color-danger-text)', fontSize: '12px', fontWeight: 600 }}>
                {locale === 'id' ? "Gudang sumber (DC) dan gudang toko penerima tidak boleh sama. Harap pilih gudang atau outlet yang berbeda." : "The source (DC) warehouse and receiving store warehouse cannot be the same. Please select a different warehouse or outlet."}
              </div>
            )}

            {/* Info Kebutuhan & Catatan Card */}
            <div
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '14px',
              }}
            >
              <div>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                  {locale === 'id' ? "Estimasi Tanggal Kebutuhan" : "Estimated Need Date"}
                </label>
                <input
                  type="date"
                  value={formNeededDate}
                  onChange={(e) => setFormNeededDate(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', fontSize: '13px' }}
                />
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '12px' }}>
                  {locale === 'id' ? "Catatan Kebutuhan / Keterangan Toko" : "Store Needs / Notes"}
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={locale === 'id' ? "Contoh: Stok menipis menjelang promo akhir pekan / etalase kosong..." : "Example: Stock running low before the weekend promo / empty display..."}
                  className="form-input"
                  style={{ width: '100%', fontSize: '13px' }}
                />
              </div>
            </div>

            {/* Line items dynamic table */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>{locale === 'id' ? "Rincian Barang yang Diminta" : "Requested Items"}</span>
                  <span className="badge badge-neutral" style={{ fontSize: '11px' }}>{formLines.length} Item</span>
                </h3>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="btn btn-secondary btn-sm"
                >
                  {locale === 'id' ? "+ Tambah Baris Produk" : "+ Add Product Row"}
                </button>
              </div>

              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: '40px', textAlign: 'center' }}>#</th>
                      <th>{locale === 'id' ? 'Produk & SKU *' : 'Product & SKU *'}</th>
                      <th style={{ width: '220px' }}>{locale === 'id' ? 'Pilihan Varian' : 'Variant Option'}</th>
                      <th style={{ width: '180px', textAlign: 'center' }}>{locale === 'id' ? 'Jumlah & Satuan *' : 'Quantity & Unit *'}</th>
                      <th>{locale === 'id' ? 'Catatan Khusus' : 'Special Notes'}</th>
                      <th style={{ width: '50px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {formLines.map((line, idx) => {
                      const selectedProd = products.find((p) => p.id === line.productId);
                      const hasVariants = selectedProd?.hasVariants && selectedProd?.variants?.length > 0;

                      return (
                        <tr key={idx}>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            {idx + 1}
                          </td>
                          <td>
                            <select
                              value={line.productId}
                              onChange={(e) => handleLineChange(idx, 'productId', e.target.value)}
                              className="form-select"
                              style={{ fontSize: '12.5px' }}
                            >
                              <option value="">{locale === 'id' ? "-- Pilih Produk --" : "-- Select Product --"}</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku || p.barcode || 'NO-SKU'})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            {hasVariants ? (
                              <select
                                value={line.variantId}
                                onChange={(e) => handleLineChange(idx, 'variantId', e.target.value)}
                                className="form-select"
                                style={{ borderColor: 'var(--color-warning)', fontWeight: 600, fontSize: '12.5px' }}
                              >
                                <option value="">{locale === 'id' ? "-- Wajib Pilih Varian --" : "-- Variant Required --"}</option>
                                {selectedProd.variants.map((v: any) => (
                                  <option key={v.id} value={v.id}>
                                    {v.variantName} ({v.sku})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', fontSize: '11.5px' }}>
                                {locale === 'id' ? "Bukan Produk Varian" : "Not a Variant Product"}
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <QuantityWithUomInput
                              productId={line.productId}
                              products={products}
                              qty={line.qtyRequested}
                              selectedUomId={line.uomId}
                              min={1}
                              onChangeQty={(newQty) => handleLineChange(idx, 'qtyRequested', Math.max(1, Number(newQty) || 1))}
                              onChangeUom={(newUomId, ratio) => handleLineChange(idx, 'uomId', newUomId, ratio)}
                              size="sm"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              value={line.notes}
                              onChange={(e) => handleLineChange(idx, 'notes', e.target.value)}
                              placeholder={locale === 'id' ? "Catatan..." : "Notes..."}
                              className="form-input"
                            />
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(idx)}
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--color-danger)', padding: '4px 8px', fontWeight: 700 }}
                              title={locale === 'id' ? "Hapus Baris" : "Remove Row"}
                            >
                              ✕
                            </button>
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
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsCreateOpen(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitRequisition(true)}
                className="btn btn-secondary"
              >
                {locale === 'id' ? "Simpan Sebagai Draft" : "Save as Draft"}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitRequisition(false)}
                className="btn btn-primary"
                style={{ fontWeight: 700 }}
              >
                {submitting ? 'Memproses...' : (locale === 'id' ? 'Kirim Permintaan ke Supervisor' : 'Send Requisition to Supervisor')}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          MODAL 2: DETAIL PERMINTAAN & DUAL ROLE APPROVAL INSPECTOR
         ===================================================================== */}
      <ModalPortal isOpen={isDetailOpen && Boolean(detailItem)} onClose={() => setIsDetailOpen(false)}>
        {detailItem && (
          <div
            className="modal-card modal-card-xl"
            style={{
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              padding: 0,
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '20px 24px',
                borderBottom: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {detailItem.requisitionNumber}
                  </span>
                  {renderStatusBadge(detailItem.status)}
                </div>
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                  Diajukan oleh: <strong style={{ color: 'var(--text-main)' }}>{detailItem.createdBy?.displayName}</strong> •{' '}
                  {new Date(detailItem.requestDate).toLocaleString('id-ID')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-ghost btn-sm"
                style={{ padding: '6px 10px', fontSize: '16px' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {formError && (
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--color-danger-bg)',
                    border: '1px solid var(--color-danger)',
                    color: 'var(--color-danger)',
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 600 }}>{formError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormError('')}
                    style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Visual Step Wizard */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                    gap: '12px',
                    textAlign: 'center',
                    fontSize: '12px',
                  }}
                >
                  {/* Step 1: Inisiasi */}
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--color-success)',
                      background: 'var(--color-success-bg)',
                      color: 'var(--color-success)',
                      fontWeight: 700,
                    }}
                  >
                    <div style={{ fontSize: '18px', marginBottom: '4px' }}>📝</div>
                    <div>1. Draf / Pengajuan</div>
                    <div style={{ fontSize: '10.5px', opacity: 0.8, fontWeight: 500, marginTop: '2px' }}>{locale === 'id' ? "Toko Peminta" : "Requesting Store"}</div>
                  </div>

                  {/* Step 2: Approval Toko */}
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      border: detailItem.approvedRequesterAt
                        ? '1px solid var(--color-success)'
                        : detailItem.status === 'WAITING_REQUESTER_APPROVAL'
                        ? '1px solid var(--color-warning)'
                        : '1px solid var(--border-subtle)',
                      background: detailItem.approvedRequesterAt
                        ? 'var(--color-success-bg)'
                        : detailItem.status === 'WAITING_REQUESTER_APPROVAL'
                        ? 'var(--color-warning-bg)'
                        : 'var(--bg-surface)',
                      color: detailItem.approvedRequesterAt
                        ? 'var(--color-success)'
                        : detailItem.status === 'WAITING_REQUESTER_APPROVAL'
                        ? 'var(--color-warning-text)'
                        : 'var(--text-muted)',
                      fontWeight: detailItem.approvedRequesterAt || detailItem.status === 'WAITING_REQUESTER_APPROVAL' ? 700 : 500,
                    }}
                  >
                    <div style={{ fontSize: '18px', marginBottom: '4px' }}>🛡️</div>
                    <div>{locale === 'id' ? "2. Otorisasi Toko" : "2. Store Approval"}</div>
                    <div style={{ fontSize: '10.5px', opacity: 0.8, fontWeight: 500, marginTop: '2px' }}>
                      {detailItem.approvedRequesterBy ? `✓ ${detailItem.approvedRequesterBy.displayName}` : 'Supervisor Toko'}
                    </div>
                  </div>

                  {/* Step 3: Approval DC Sender */}
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      border: detailItem.approvedSenderAt
                        ? '1px solid var(--color-success)'
                        : detailItem.status === 'WAITING_SENDER_APPROVAL'
                        ? '1px solid var(--brand-ocean)'
                        : '1px solid var(--border-subtle)',
                      background: detailItem.approvedSenderAt
                        ? 'var(--color-success-bg)'
                        : detailItem.status === 'WAITING_SENDER_APPROVAL'
                        ? 'var(--color-info-bg)'
                        : 'var(--bg-surface)',
                      color: detailItem.approvedSenderAt
                        ? 'var(--color-success)'
                        : detailItem.status === 'WAITING_SENDER_APPROVAL'
                        ? 'var(--brand-ocean)'
                        : 'var(--text-muted)',
                      fontWeight: detailItem.approvedSenderAt || detailItem.status === 'WAITING_SENDER_APPROVAL' ? 700 : 500,
                    }}
                  >
                    <div style={{ fontSize: '18px', marginBottom: '4px' }}>🏢</div>
                    <div>3. Otorisasi DC</div>
                    <div style={{ fontSize: '10.5px', opacity: 0.8, fontWeight: 500, marginTop: '2px' }}>
                      {detailItem.approvedSenderBy ? `✓ ${detailItem.approvedSenderBy.displayName}` : (locale === 'id' ? 'Kepala Gudang DC' : 'DC Warehouse Head')}
                    </div>
                  </div>

                  {/* Step 4: Dual Document */}
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      border: detailItem.status === 'FULFILLED'
                        ? '1px solid var(--color-success)'
                        : detailItem.status === 'APPROVED'
                        ? '1px solid var(--brand-ocean)'
                        : '1px solid var(--border-subtle)',
                      background: detailItem.status === 'FULFILLED'
                        ? 'var(--color-success-bg)'
                        : detailItem.status === 'APPROVED'
                        ? 'var(--color-info-bg)'
                        : 'var(--bg-surface)',
                      color: detailItem.status === 'FULFILLED'
                        ? 'var(--color-success)'
                        : detailItem.status === 'APPROVED'
                        ? 'var(--brand-ocean)'
                        : 'var(--text-muted)',
                      fontWeight: ['APPROVED', 'FULFILLED'].includes(detailItem.status) ? 700 : 500,
                    }}
                  >
                    <div style={{ fontSize: '18px', marginBottom: '4px' }}>🚚</div>
                    <div>4. Dual Document</div>
                    <div style={{ fontSize: '10.5px', opacity: 0.8, fontWeight: 500, marginTop: '2px' }}>Transfer OUT & IN</div>
                  </div>
                </div>
              </div>

              {/* Summary Metadata */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '16px',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '12.5px',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Outlet Peminta</div>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', marginTop: '2px' }}>
                    {detailItem.toOutlet?.name}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{detailItem.toWarehouse?.name}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Gudang Sumber (DC)" : "Source Warehouse (DC)"}</div>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', marginTop: '2px' }}>
                    {detailItem.fromWarehouse?.name}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Kode: {detailItem.fromWarehouse?.code}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Estimasi Kebutuhan</div>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', marginTop: '2px' }}>
                    {detailItem.neededDate
                      ? new Date(detailItem.neededDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                      : 'Segera / Fleksibel'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Total Permintaan</div>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--brand-ocean)', marginTop: '2px' }}>
                    {detailItem.lines.length} Baris SKU
                  </div>
                </div>
              </div>

              {/* Rejection Alert if Rejected */}
              {detailItem.status === 'REJECTED' && (
                <div
                  style={{
                    padding: '14px 18px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--color-danger-bg)',
                    border: '1px solid var(--color-danger)',
                    color: 'var(--color-danger)',
                    fontSize: '13px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}
                >
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{locale === 'id' ? "Permintaan Ini Telah Ditolak" : "This Request Has Been Rejected"}</span>
                  </div>
                  <div>Alasan: {detailItem.rejectionReason || (locale === 'id' ? 'Tidak ada alasan terdata.' : 'No reason recorded.')}</div>
                  {detailItem.rejectedBy && (
                    <div style={{ fontSize: '11px', opacity: 0.85, marginTop: '2px' }}>
                      Oleh: {detailItem.rejectedBy.displayName} pada {new Date(detailItem.rejectedAt || '').toLocaleString('id-ID')}
                    </div>
                  )}
                </div>
              )}

              {/* Items Table with Approved Qty adjustment support */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                    Daftar Item Permintaan
                  </h3>
                  {detailItem.status === 'WAITING_SENDER_APPROVAL' && (
                    <span style={{ fontSize: '12px', color: 'var(--color-warning-text)', fontWeight: 600 }}>
                      {locale === 'id' ? "Kepala Gudang DC dapat menyesuaikan kuantitas yang disetujui (Approved Qty) di bawah ini." : "The DC Warehouse Head can adjust the approved quantity (Approved Qty) below."}
                    </span>
                  )}
                </div>

                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px', textAlign: 'center' }}>#</th>
                        <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                        <th>{locale === 'id' ? 'Varian' : 'Variant'}</th>
                        <th style={{ width: '90px', textAlign: 'center' }}>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                        <th style={{ width: '110px', textAlign: 'center' }}>{locale === 'id' ? 'Qty Diminta' : 'Requested Qty'}</th>
                        <th style={{ width: '140px', textAlign: 'center' }}>{locale === 'id' ? 'Qty Disetujui (DC)' : 'Approved Qty (DC)'}</th>
                        <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailItem.lines.map((line, idx) => (
                        <tr key={line.id || idx}>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{idx + 1}</td>
                          <td>
                            <strong style={{ color: 'var(--text-main)' }}>{line.product?.name}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {line.product?.sku}
                            </div>
                          </td>
                          <td>
                            {line.variant ? (
                              <span style={{ fontWeight: 600, color: 'var(--color-warning-text)' }}>
                                {line.variant.variantName}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>-</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>{line.uom?.name || (line.uom as any)?.symbol || (line.product as any)?.baseUom?.code || (line.product as any)?.baseUom?.name || 'Unit'}</td>
                          <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-main)' }}>
                            {line.qtyRequested}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {detailItem.status === 'WAITING_SENDER_APPROVAL' ? (
                              <input
                                type="number"
                                min="0"
                                max={line.qtyRequested}
                                value={
                                  senderApprovedLines[line.id || ''] !== undefined
                                    ? senderApprovedLines[line.id || '']
                                    : line.qtyRequested
                                }
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value));
                                  setSenderApprovedLines((prev) => ({
                                    ...prev,
                                    [line.id || '']: val,
                                  }));
                                }}
                                className="form-input"
                                style={{ width: '90px', textAlign: 'center', fontWeight: 700, color: 'var(--color-success)', margin: '0 auto' }}
                              />
                            ) : (
                              <span style={{ fontWeight: 700, color: 'var(--color-success)' }}>
                                {line.qtyApproved || line.qtyRequested}
                              </span>
                            )}
                          </td>
                          <td style={{ color: 'var(--text-muted)' }}>{line.notes || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Linked Dual Documents */}
              {detailItem.transfers && detailItem.transfers.length > 0 && (
                <div
                  style={{
                    padding: '16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--color-info-bg)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <h4 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{locale === 'id' ? "Dokumen Transfer Berpasangan (Dual Document) yang Diterbitkan" : "Issued Paired Transfer Documents (Dual Document)"}</span>
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                    {detailItem.transfers.map((t) => (
                      <div
                        key={t.id}
                        style={{
                          padding: '12px 16px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                            {t.direction === 'OUT' ? (locale === 'id' ? 'Gudang DC Pengirim' : 'Sending DC Warehouse') : 'Outlet Toko Penerima'}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '14px', color: 'var(--brand-ocean)' }}>
                            {t.transferNumber}
                          </div>
                        </div>
                        <div>
                          <span className={`badge ${t.status === 'RECEIVED' ? 'badge-success' : 'badge-warning'}`}>
                            {t.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Actions Footer */}
            <div
              style={{
                padding: '16px 24px',
                borderTop: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-secondary"
              >
                {locale === 'id' ? "Tutup" : "Close"}
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {/* Approval 1 Action */}
                {detailItem.status === 'WAITING_REQUESTER_APPROVAL' && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormError('');
                      setIsApprRequesterModal(true);
                    }}
                    className="btn btn-primary"
                    style={{ fontWeight: 700 }}
                  >
                    {locale === 'id' ? "Setujui Permintaan (Otorisasi Toko)" : "Approve Request (Store Approval)"}
                  </button>
                )}

                {/* Approval 2 Action */}
                {detailItem.status === 'WAITING_SENDER_APPROVAL' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setIsRejectModal(true);
                      }}
                      className="btn btn-danger"
                    >
                      Tolak Permintaan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setIsApprSenderModal(true);
                      }}
                      className="btn btn-success"
                      style={{ fontWeight: 700 }}
                    >
                      ✓ Setujui & Terbitkan Dual Document
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: APPROVAL LEVEL 1 (SUPERVISOR TOKO)
         ===================================================================== */}
      <ModalPortal isOpen={isApprRequesterModal} onClose={() => !submitting && setIsApprRequesterModal(false)}>
        <div
          className="modal-card"
          style={{
            maxWidth: '480px',
            padding: 0,
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: 'var(--color-warning-bg)',
                  color: 'var(--color-warning-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                }}
              >
                🛡️
              </div>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>{locale === 'id' ? "Otorisasi Permintaan (Toko)" : "Approve Request (Store)"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>{locale === 'id' ? "Approval Level 1: Supervisor Toko" : "Approval Level 1: Store Supervisor"}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsApprRequesterModal(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 10px', fontSize: '16px' }}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>{formError}</span>
              </div>
            )}

            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
              {locale === 'id' ? "Pastikan kuantitas barang yang diminta telah sesuai dengan kapasitas rak toko dan proyeksi penjualan." : "Make sure the requested quantities match store shelf capacity and sales projections."}
            </p>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? "Catatan Otorisasi (Opsional)" : "Approval Notes (Optional)"}</label>
              <textarea
                rows={2}
                value={apprRequesterNotes}
                onChange={(e) => setApprRequesterNotes(e.target.value)}
                placeholder={locale === 'id' ? "Catatan supervisor toko..." : "Store supervisor notes..."}
                className="form-textarea"
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? "PIN Otorisasi Supervisor (Opsional)" : "Supervisor Authorization PIN (Optional)"}</label>
              <input
                type="password"
                maxLength={6}
                value={apprRequesterPin}
                onChange={(e) => setApprRequesterPin(e.target.value)}
                placeholder={locale === 'id' ? "Masukkan 6-digit PIN..." : 'Enter 6-digit PIN...'}
                className="form-input"
                style={{ fontFamily: 'var(--font-mono)', textAlign: 'center', letterSpacing: '4px' }}
              />
            </div>
          </div>

          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsApprRequesterModal(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleApproveRequester}
              className="btn btn-primary"
              style={{ fontWeight: 700 }}
            >
              {submitting ? 'Memproses...' : (locale === 'id' ? 'Ya, Setujui Permintaan' : 'Yes, Approve Requisition')}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: APPROVAL LEVEL 2 (KEPALA GUDANG DC)
         ===================================================================== */}
      <ModalPortal isOpen={isApprSenderModal} onClose={() => !submitting && setIsApprSenderModal(false)}>
        <div
          className="modal-card"
          style={{
            maxWidth: '520px',
            padding: 0,
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: 'var(--color-success-bg)',
                  color: 'var(--color-success)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                }}
              >
                🏢
              </div>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>Konfirmasi Otorisasi DC</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>Approval Level 2 & Penerbitan Dual Document</p>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsApprSenderModal(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 10px', fontSize: '16px' }}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>{formError}</span>
              </div>
            )}

            <div
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                fontSize: '12.5px',
                color: 'var(--text-muted)',
                lineHeight: 1.5,
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>{locale === 'id' ? "Eksekusi Atomik Sistem:" : "Atomic System Execution:"}</div>
              <div>{locale === 'id' ? "• Dokumen" : "• Document"} <strong>Transfer OUT</strong> {locale === 'id' ? "akan diterbitkan di Gudang DC." : "will be issued at the DC Warehouse."}</div>
              <div>{locale === 'id' ? "• Dokumen" : "• Document"} <strong>Transfer IN</strong> {locale === 'id' ? "akan diterbitkan di Outlet Toko." : "will be issued at the Store Outlet."}</div>
              <div>{locale === 'id' ? "• Keduanya otomatis berpasangan dan siap dialokasikan ke batch armada pengiriman." : "• Both are paired automatically and ready to be allocated to a fleet delivery batch."}</div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? "Catatan Pengirim DC (Opsional)" : "DC Sender Notes (Optional)"}</label>
              <textarea
                rows={2}
                value={apprSenderNotes}
                onChange={(e) => setApprSenderNotes(e.target.value)}
                placeholder={locale === 'id' ? "Contoh: Disetujui sesuai ketersediaan stok fisik gudang pusat..." : "Example: Approved based on head office physical stock availability..."}
                className="form-textarea"
              />
            </div>
          </div>

          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsApprSenderModal(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleApproveSender}
              className="btn btn-success"
              style={{ fontWeight: 700 }}
            >
              {submitting ? 'Menerbitkan...' : (locale === 'id' ? '✓ Setujui & Terbitkan Dokumen' : '✓ Approve & Issue Documents')}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: REJECT MODAL
         ===================================================================== */}
      <ModalPortal isOpen={isRejectModal} onClose={() => !submitting && setIsRejectModal(false)}>
        <div
          className="modal-card"
          style={{
            maxWidth: '480px',
            padding: 0,
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: 'var(--color-danger-bg)',
                  color: 'var(--color-danger)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  fontWeight: 700,
                }}
              >
                ✕
              </div>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--color-danger)' }}>
                  {locale === 'id' ? "Tolak Permintaan Barang" : "Reject Stock Request"}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                  {locale === 'id' ? "Pembatalan pengajuan stok dari toko" : "Cancellation of store stock request"}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsRejectModal(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 10px', fontSize: '16px' }}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span>{formError}</span>
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">
                Alasan Penolakan Wajib <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder={locale === 'id' ? "Tuliskan alasan penolakan secara jelas (contoh: stok fisik DC habis / jadwal rute armada ditutup)..." : "Write the rejection reason clearly (e.g. DC physical stock is out / fleet route schedule closed)..."}
                className="form-textarea"
                required
              />
            </div>
          </div>

          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsRejectModal(false)}
              className="btn btn-secondary"
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleReject}
              className="btn btn-danger"
              style={{ fontWeight: 700 }}
            >
              {submitting ? 'Menolak...' : (locale === 'id' ? 'Konfirmasi Tolak Permintaan' : 'Confirm Reject Requisition')}
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
