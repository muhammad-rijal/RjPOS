'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';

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
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [requisitions, setRequisitions] = useState<StockRequisition[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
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
  const [formSourceWhId, setFormSourceWhId] = useState('');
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

  // 1. Load initial master data & active outlet
  const loadMasterData = useCallback(async () => {
    try {
      const [outletsRes, whsRes, prodsRes] = await Promise.all([
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any>('/catalog/products?limit=250&includeInactiveVariants=true').catch(() => ({ items: [] })),
      ]);

      setOutlets(outletsRes || []);
      setWarehouses(whsRes || []);
      setProducts(prodsRes?.items || []);

      // Resolve active outlet from localStorage or default
      const savedOutletId = typeof window !== 'undefined' ? localStorage.getItem('activeOutletId') : null;
      const defaultOutlet = (outletsRes || []).find((o: any) => o.id === savedOutletId) || (outletsRes || [])[0];
      if (defaultOutlet) {
        setCurrentOutletId(defaultOutlet.id);
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat master data', 'error');
    }
  }, [showToast]);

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
      showToast(err.message || 'Gagal memuat daftar permintaan barang', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter, search, showToast]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    fetchRequisitions();
  }, [fetchRequisitions]);

  // Source DC Warehouses: warehouses that don't belong to current outlet or is central warehouse
  const dcWarehouses = useMemo(() => {
    return warehouses.filter((w) => w.outletId !== currentOutletId || w.code.includes('DC') || w.code.includes('HUB'));
  }, [warehouses, currentOutletId]);

  // Current Store Warehouses
  const storeWarehouses = useMemo(() => {
    return warehouses.filter((w) => w.outletId === currentOutletId);
  }, [warehouses, currentOutletId]);

  // Open Create Form with defaults
  const handleOpenCreate = () => {
    const defaultStoreWh = storeWarehouses[0]?.id || '';
    const defaultDcWh = dcWarehouses[0]?.id || '';
    setFormSourceWhId(defaultDcWh);
    setFormTargetWhId(defaultStoreWh);
    setFormNeededDate('');
    setFormNotes('');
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
      showToast('Permintaan minimal wajib berisi 1 baris item.', 'warning');
      return;
    }
    setFormLines((prev) => prev.filter((_, i) => i !== idx));
  };

  // Update line field
  const handleLineChange = (idx: number, field: string, value: any) => {
    setFormLines((prev) => {
      const updated = [...prev];
      const cur = updated[idx];
      if (!cur) return prev;
      const modified = { ...cur, [field]: value };

      if (field === 'productId') {
        const prod = products.find((p) => p.id === value);
        modified.variantId = '';
        modified.uomId = prod?.baseUomId || '';
      }

      updated[idx] = modified;
      return updated;
    });
  };

  // Submit Requisition
  const handleSubmitRequisition = async (isDraft: boolean) => {
    if (!formSourceWhId) {
      showToast('Pilih gudang sumber (Distribution Center).', 'warning');
      return;
    }
    if (!formTargetWhId) {
      showToast('Gudang toko peminta tidak terdefinisi.', 'warning');
      return;
    }

    const validLines = formLines.filter((l) => l.productId && Number(l.qtyRequested) > 0);
    if (validLines.length === 0) {
      showToast('Wajib memilih produk dan kuantitas valid minimal 1 baris.', 'warning');
      return;
    }

    // Check variant required
    for (const l of validLines) {
      const p = products.find((prod) => prod.id === l.productId);
      if (p?.hasVariants && !l.variantId) {
        showToast(`Produk '${p.name}' memiliki varian. Silakan pilih varian yang diminta.`, 'warning');
        return;
      }
    }

    setSubmitting(true);
    try {
      await api.post('/inventory/requisitions', {
        fromWarehouseId: formSourceWhId,
        toWarehouseId: formTargetWhId,
        toOutletId: currentOutletId,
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
          : 'Pengajuan permintaan barang berhasil dikirim ke supervisor toko.',
        'success',
      );
      setIsCreateOpen(false);
      fetchRequisitions();
    } catch (err: any) {
      showToast(err.message || 'Gagal membuat permintaan barang', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Detail
  const handleOpenDetail = async (reqItem: StockRequisition) => {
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
      showToast(err.message || 'Gagal memuat detail permintaan', 'error');
    }
  };

  // Approval Level 1: Supervisor Toko
  const handleApproveRequester = async () => {
    if (!detailItem) return;
    setSubmitting(true);
    try {
      await api.post(`/inventory/requisitions/${detailItem.id}/approve-requester`, {
        notes: apprRequesterNotes.trim() || undefined,
        supervisorPin: apprRequesterPin.trim() || undefined,
      });

      showToast(`Persetujuan Toko (Level 1) untuk ${detailItem.requisitionNumber} berhasil disetujui.`, 'success');
      setIsApprRequesterModal(false);
      setApprRequesterPin('');
      setApprRequesterNotes('');

      // Refresh detail
      const refreshed = await api.get<StockRequisition>(`/inventory/requisitions/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchRequisitions();
    } catch (err: any) {
      showToast(err.message || 'Gagal memproses persetujuan toko', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Approval Level 2: DC Sender (Generates Dual Documents)
  const handleApproveSender = async () => {
    if (!detailItem) return;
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

      showToast(res.message || 'Permintaan disetujui dan dokumen transfer OUT & IN berhasil diterbitkan!', 'success');
      setIsApprSenderModal(false);
      setApprSenderNotes('');

      const refreshed = await api.get<StockRequisition>(`/inventory/requisitions/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchRequisitions();
    } catch (err: any) {
      showToast(err.message || 'Gagal memproses persetujuan pengirim DC', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Reject
  const handleReject = async () => {
    if (!detailItem || !rejectionReason.trim()) {
      showToast('Wajib mengisi alasan penolakan permintaan.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/inventory/requisitions/${detailItem.id}/reject`, {
        reason: rejectionReason.trim(),
      });

      showToast(`Permintaan ${detailItem.requisitionNumber} telah ditolak.`, 'info');
      setIsRejectModal(false);
      setRejectionReason('');

      const refreshed = await api.get<StockRequisition>(`/inventory/requisitions/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchRequisitions();
    } catch (err: any) {
      showToast(err.message || 'Gagal menolak permintaan', 'error');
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
        return <span className="badge badge-warning">⏳ Menunggu Otorisasi Toko</span>;
      case 'WAITING_SENDER_APPROVAL':
        return <span className="badge badge-info">🏢 Menunggu Persetujuan DC</span>;
      case 'APPROVED':
        return <span className="badge badge-primary">✓ Disetujui (Dual Doc Terbit)</span>;
      case 'PARTIALLY_FULFILLED':
        return <span className="badge badge-warning">Sebagian Terpenuhi</span>;
      case 'FULFILLED':
        return <span className="badge badge-success">✓ Selesai Terpenuhi</span>;
      case 'REJECTED':
        return <span className="badge badge-danger">Ditolak</span>;
      case 'CANCELLED':
        return <span className="badge badge-secondary">Dibatalkan</span>;
      default:
        return <span className="badge badge-outline">{status}</span>;
    }
  };

  return (
    <div className="page-container p-6 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-5 border-[var(--border-subtle)]">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-main)]">
              Permintaan Barang Toko ke DC
            </h1>
            <span className="badge badge-primary text-xs font-semibold px-2 py-0.5">
              Pull-System SSoT
            </span>
          </div>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Pengajuan stok dari toko ke Distribution Center dengan otorisasi ganda (*Dual Role Approval*) dan penerbitan dokumen berpasangan (*Dual Document*).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleOpenCreate}
            className="btn btn-primary flex items-center gap-2 shadow-sm font-medium"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            + Buat Permintaan Barang Baru
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="card p-4 space-y-4">
        {/* Status Pills */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          {[
            { id: 'ALL', label: 'Semua Status' },
            { id: 'WAITING_REQUESTER_APPROVAL', label: '⏳ Menunggu Otorisasi Toko' },
            { id: 'WAITING_SENDER_APPROVAL', label: '🏢 Menunggu Otorisasi DC' },
            { id: 'APPROVED', label: '✓ Disetujui' },
            { id: 'FULFILLED', label: '✓ Selesai' },
            { id: 'DRAFT', label: 'Draft' },
            { id: 'REJECTED', label: 'Ditolak' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setStatusFilter(tab.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                statusFilter === tab.id
                  ? 'bg-[var(--brand-ocean)] text-white shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search input */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <svg
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nomor permintaan (REQ), nama toko peminta, gudang DC, atau catatan..."
              className="input pl-10 w-full text-sm"
            />
          </div>
          <button
            onClick={() => fetchRequisitions()}
            className="btn btn-secondary px-4 text-xs font-medium whitespace-nowrap"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* Requisitions Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table w-full text-left text-sm">
            <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)] font-medium text-xs">
              <tr>
                <th className="py-3 px-4">Nomor Permintaan</th>
                <th className="py-3 px-4">Tanggal & Kebutuhan</th>
                <th className="py-3 px-4">Outlet Peminta</th>
                <th className="py-3 px-4">Sumber (DC)</th>
                <th className="py-3 px-4 text-center">Item</th>
                <th className="py-3 px-4">Status Otorisasi</th>
                <th className="py-3 px-4">Dokumen Transfer</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    <div className="inline-block animate-spin w-6 h-6 border-2 border-[var(--brand-ocean)] border-t-transparent rounded-full mb-2"></div>
                    <div>Memuat daftar permintaan barang...</div>
                  </td>
                </tr>
              ) : requisitions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    <p className="text-base font-medium text-[var(--text-main)]">Belum ada dokumen permintaan barang</p>
                    <p className="text-xs mt-1">Klik "+ Buat Permintaan Barang Baru" untuk memulai pengajuan stok toko.</p>
                  </td>
                </tr>
              ) : (
                requisitions.map((reqItem) => {
                  const totalQty = reqItem.lines.reduce((acc, l) => acc + (Number(l.qtyRequested) || 0), 0);
                  return (
                    <tr
                      key={reqItem.id}
                      className="hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
                      onClick={() => handleOpenDetail(reqItem)}
                    >
                      <td className="py-3.5 px-4 font-mono font-semibold text-[var(--brand-ocean)]">
                        {reqItem.requisitionNumber}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-[var(--text-main)] text-xs font-medium">
                          {new Date(reqItem.requestDate).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        {reqItem.neededDate && (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Butuh: {new Date(reqItem.neededDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[var(--text-main)] text-xs">{reqItem.toOutlet?.name || '-'}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{reqItem.toWarehouse?.name || '-'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[var(--text-main)]">
                        {reqItem.fromWarehouse?.name || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="font-semibold text-xs text-[var(--text-main)]">
                          {reqItem.lines.length} SKU
                        </span>
                        <div className="text-[11px] text-[var(--text-muted)]">({totalQty} pcs)</div>
                      </td>
                      <td className="py-3.5 px-4">{renderStatusBadge(reqItem.status)}</td>
                      <td className="py-3.5 px-4 text-xs font-mono">
                        {reqItem.transfers && reqItem.transfers.length > 0 ? (
                          <div className="space-y-1">
                            {reqItem.transfers.map((t) => (
                              <span
                                key={t.id}
                                className={`inline-block px-1.5 py-0.5 rounded text-[11px] ${
                                  t.direction === 'OUT' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                                }`}
                              >
                                {t.transferNumber}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)] text-[11px]">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleOpenDetail(reqItem)}
                          className="btn btn-secondary py-1 px-2.5 text-xs font-medium"
                        >
                          👁️ Periksa & Otorisasi
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > limit && (
          <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-muted)]">
            <div>
              Menampilkan {Math.min(total, (page - 1) * limit + 1)} - {Math.min(total, page * limit)} dari {total} data
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn btn-secondary py-1 px-3 text-xs disabled:opacity-40"
              >
                ← Sebelumnya
              </button>
              <span className="font-medium text-[var(--text-main)]">
                {page} / {Math.ceil(total / limit)}
              </span>
              <button
                disabled={page >= Math.ceil(total / limit)}
                onClick={() => setPage((p) => p + 1)}
                className="btn btn-secondary py-1 px-3 text-xs disabled:opacity-40"
              >
                Selanjutnya →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
          MODAL 1: FORM BUAT PERMINTAAN BARANG BARU (SSoT CONTEXT)
         ===================================================================== */}
      <ModalPortal isOpen={isCreateOpen} onClose={() => !submitting && setIsCreateOpen(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <div>
              <h2 className="text-lg font-bold">Formulir Permintaan Barang Toko ke DC</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Alur pengajuan tarikan stok berbasis kebutuhan toko peminta (*SSoT Context Locked*).
              </p>
            </div>
            <button
              disabled={submitting}
              onClick={() => setIsCreateOpen(false)}
              className="text-[var(--text-muted)] hover:text-[var(--text-main)] text-xl font-bold p-1"
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            {/* Top Config Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Outlet Peminta (Toko Anda)
                </label>
                <input
                  type="text"
                  disabled
                  value={outlets.find((o) => o.id === currentOutletId)?.name || 'Outlet Aktif'}
                  className="input w-full text-xs bg-[var(--bg-card)] opacity-85 cursor-not-allowed font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Gudang Toko Penerima
                </label>
                <select
                  value={formTargetWhId}
                  onChange={(e) => setFormTargetWhId(e.target.value)}
                  className="input w-full text-xs font-medium"
                >
                  {storeWarehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Gudang Sumber (Distribution Center) *
                </label>
                <select
                  value={formSourceWhId}
                  onChange={(e) => setFormSourceWhId(e.target.value)}
                  className="input w-full text-xs font-medium border-[var(--brand-ocean)]"
                >
                  <option value="">-- Pilih Distribution Center --</option>
                  {dcWarehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      🏢 {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Estimasi Tanggal Kebutuhan
                </label>
                <input
                  type="date"
                  value={formNeededDate}
                  onChange={(e) => setFormNeededDate(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Catatan Kebutuhan / Keterangan Toko
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Contoh: Stok menipis menjelang promo akhir pekan / etalase kosong"
                  className="input w-full text-xs"
                />
              </div>
            </div>

            {/* Line items dynamic table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <span>📦 Rincian Barang yang Diminta</span>
                  <span className="badge badge-secondary text-xs">{formLines.length} Item</span>
                </h3>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="btn btn-secondary py-1 px-3 text-xs font-medium flex items-center gap-1.5"
                >
                  <span>+ Tambah Baris Produk</span>
                </button>
              </div>

              <div className="border border-[var(--border-subtle)] rounded-lg overflow-hidden">
                <table className="table w-full text-left text-xs">
                  <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2.5 px-3 w-8 text-center">#</th>
                      <th className="py-2.5 px-3">Produk & SKU</th>
                      <th className="py-2.5 px-3">Pilihan Varian</th>
                      <th className="py-2.5 px-3 w-24 text-center">Satuan</th>
                      <th className="py-2.5 px-3 w-28 text-center">Qty Diminta</th>
                      <th className="py-2.5 px-3">Catatan Khusus</th>
                      <th className="py-2.5 px-3 w-10 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {formLines.map((line, idx) => {
                      const selectedProd = products.find((p) => p.id === line.productId);
                      const hasVariants = selectedProd?.hasVariants && selectedProd?.variants?.length > 0;

                      return (
                        <tr key={idx} className="hover:bg-[var(--bg-surface)] transition-colors">
                          <td className="py-2.5 px-3 text-center text-[var(--text-muted)] font-mono">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <select
                              value={line.productId}
                              onChange={(e) => handleLineChange(idx, 'productId', e.target.value)}
                              className="input w-full text-xs py-1"
                            >
                              <option value="">-- Pilih Produk --</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku || p.barcode || 'NO-SKU'})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3">
                            {hasVariants ? (
                              <select
                                value={line.variantId}
                                onChange={(e) => handleLineChange(idx, 'variantId', e.target.value)}
                                className="input w-full text-xs py-1 border-amber-500 font-medium"
                              >
                                <option value="">-- Wajib Pilih Varian --</option>
                                {selectedProd.variants.map((v: any) => (
                                  <option key={v.id} value={v.id}>
                                    {v.variantName} ({v.sku})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[var(--text-muted)] italic text-[11px]">Bukan Produk Varian</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-medium">
                            {selectedProd?.baseUom?.symbol || selectedProd?.baseUom?.name || 'PCS'}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={line.qtyRequested}
                              onChange={(e) => handleLineChange(idx, 'qtyRequested', Math.max(1, Number(e.target.value)))}
                              className="input w-full text-xs py-1 text-center font-semibold text-[var(--brand-ocean)]"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={line.notes}
                              onChange={(e) => handleLineChange(idx, 'notes', e.target.value)}
                              placeholder="Catatan..."
                              className="input w-full text-xs py-1"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(idx)}
                              className="text-red-500 hover:text-red-700 font-bold p-1"
                              title="Hapus Baris"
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
          <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsCreateOpen(false)}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitRequisition(true)}
                className="btn btn-secondary text-xs font-medium"
              >
                Simpan Sebagai Draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitRequisition(false)}
                className="btn btn-primary text-xs font-bold px-4 shadow-sm"
              >
                {submitting ? 'Memproses...' : '🚀 Kirim Permintaan ke Supervisor'}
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
            className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-[var(--brand-ocean)]">
                    {detailItem.requisitionNumber}
                  </span>
                  {renderStatusBadge(detailItem.status)}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Diajukan oleh: <span className="font-medium text-[var(--text-main)]">{detailItem.createdBy?.displayName}</span> •{' '}
                  {new Date(detailItem.requestDate).toLocaleString('id-ID')}
                </p>
              </div>
              <button onClick={() => setIsDetailOpen(false)} className="text-[var(--text-muted)] hover:text-[var(--text-main)] text-xl font-bold p-1">
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {/* Visual Step Wizard */}
              <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-center text-xs">
                  {/* Step 1: Inisiasi */}
                  <div
                    className={`p-3 rounded-lg border ${
                      ['WAITING_REQUESTER_APPROVAL', 'WAITING_SENDER_APPROVAL', 'APPROVED', 'FULFILLED'].includes(detailItem.status)
                        ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]'
                    }`}
                  >
                    <div className="text-base mb-1">📝</div>
                    <div>1. Draf / Pengajuan</div>
                    <div className="text-[10px] opacity-75 font-normal mt-0.5">Toko Peminta</div>
                  </div>

                  {/* Step 2: Approval Toko */}
                  <div
                    className={`p-3 rounded-lg border ${
                      detailItem.approvedRequesterAt
                        ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 font-semibold'
                        : detailItem.status === 'WAITING_REQUESTER_APPROVAL'
                        ? 'border-amber-500 bg-amber-50/30 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 font-bold animate-pulse'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]'
                    }`}
                  >
                    <div className="text-base mb-1">🛡️</div>
                    <div>2. Otorisasi Toko</div>
                    <div className="text-[10px] opacity-75 font-normal mt-0.5">
                      {detailItem.approvedRequesterBy ? `✓ ${detailItem.approvedRequesterBy.displayName}` : 'Supervisor Toko'}
                    </div>
                  </div>

                  {/* Step 3: Approval DC Sender */}
                  <div
                    className={`p-3 rounded-lg border ${
                      detailItem.approvedSenderAt
                        ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 font-semibold'
                        : detailItem.status === 'WAITING_SENDER_APPROVAL'
                        ? 'border-blue-500 bg-blue-50/30 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 font-bold animate-pulse'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]'
                    }`}
                  >
                    <div className="text-base mb-1">🏢</div>
                    <div>3. Otorisasi DC</div>
                    <div className="text-[10px] opacity-75 font-normal mt-0.5">
                      {detailItem.approvedSenderBy ? `✓ ${detailItem.approvedSenderBy.displayName}` : 'Kepala Gudang DC'}
                    </div>
                  </div>

                  {/* Step 4: Dual Document */}
                  <div
                    className={`p-3 rounded-lg border ${
                      detailItem.status === 'FULFILLED'
                        ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 font-semibold'
                        : detailItem.status === 'APPROVED'
                        ? 'border-blue-500/40 bg-blue-50/20 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]'
                    }`}
                  >
                    <div className="text-base mb-1">🚚</div>
                    <div>4. Dual Document</div>
                    <div className="text-[10px] opacity-75 font-normal mt-0.5">Transfer OUT & IN</div>
                  </div>
                </div>
              </div>

              {/* Summary Metadata */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs">
                <div>
                  <div className="text-[var(--text-muted)]">Outlet Peminta</div>
                  <div className="font-semibold text-sm mt-0.5 text-[var(--text-main)]">{detailItem.toOutlet?.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{detailItem.toWarehouse?.name}</div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Gudang Sumber (DC)</div>
                  <div className="font-semibold text-sm mt-0.5 text-[var(--text-main)]">{detailItem.fromWarehouse?.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Kode: {detailItem.fromWarehouse?.code}</div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Estimasi Kebutuhan</div>
                  <div className="font-semibold text-sm mt-0.5 text-[var(--text-main)]">
                    {detailItem.neededDate
                      ? new Date(detailItem.neededDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                      : 'Segera / Fleksibel'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Total Barang</div>
                  <div className="font-semibold text-sm mt-0.5 text-[var(--brand-ocean)]">
                    {detailItem.lines.length} Baris SKU
                  </div>
                </div>
              </div>

              {/* Rejection Alert if Rejected */}
              {detailItem.status === 'REJECTED' && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <span>⚠️ Permintaan Ini Telah Ditolak</span>
                  </div>
                  <div>Alasan: {detailItem.rejectionReason || 'Tidak ada alasan terdata.'}</div>
                  {detailItem.rejectedBy && (
                    <div className="text-[11px] opacity-80">Oleh: {detailItem.rejectedBy.displayName} pada {new Date(detailItem.rejectedAt || '').toLocaleString('id-ID')}</div>
                  )}
                </div>
              )}

              {/* Items Table with Approved Qty adjustment support */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <span>📋 Daftar Item Permintaan</span>
                  </h3>
                  {detailItem.status === 'WAITING_SENDER_APPROVAL' && (
                    <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                      💡 Kepala Gudang DC dapat menyesuaikan kuantitas yang disetujui (Approved Qty) di bawah ini.
                    </span>
                  )}
                </div>

                <div className="border border-[var(--border-subtle)] rounded-lg overflow-hidden">
                  <table className="table w-full text-left text-xs">
                    <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                      <tr>
                        <th className="py-2.5 px-3 w-8 text-center">#</th>
                        <th className="py-2.5 px-3">Produk</th>
                        <th className="py-2.5 px-3">Varian</th>
                        <th className="py-2.5 px-3 w-24 text-center">Satuan</th>
                        <th className="py-2.5 px-3 w-28 text-center">Qty Diminta</th>
                        <th className="py-2.5 px-3 w-32 text-center">Qty Disetujui (DC)</th>
                        <th className="py-2.5 px-3">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {detailItem.lines.map((line, idx) => (
                        <tr key={line.id || idx} className="hover:bg-[var(--bg-surface)]">
                          <td className="py-2.5 px-3 text-center text-[var(--text-muted)]">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-medium text-[var(--text-main)]">
                            {line.product?.name}
                            <div className="text-[11px] text-[var(--text-muted)] font-mono">{line.product?.sku}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            {line.variant ? (
                              <span className="font-semibold text-amber-600 dark:text-amber-400">
                                {line.variant.variantName}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)] italic">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">{line.uom?.name || 'PCS'}</td>
                          <td className="py-2.5 px-3 text-center font-bold text-[var(--text-main)]">
                            {line.qtyRequested}
                          </td>
                          <td className="py-2.5 px-3 text-center">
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
                                className="input text-xs py-1 text-center font-bold text-emerald-600 w-24 mx-auto"
                              />
                            ) : (
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                {line.qtyApproved || line.qtyRequested}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[var(--text-muted)]">{line.notes || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Linked Dual Documents */}
              {detailItem.transfers && detailItem.transfers.length > 0 && (
                <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 space-y-3">
                  <h4 className="text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                    <span>🚚 Dokumen Transfer Berpasangan (Dual Document) yang Diterbitkan</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {detailItem.transfers.map((t) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-between"
                      >
                        <div>
                          <div className="text-[10px] text-[var(--text-muted)] uppercase font-semibold">
                            {t.direction === 'OUT' ? 'Gudang DC Pengirim' : 'Outlet Toko Penerima'}
                          </div>
                          <div className="font-mono font-bold text-sm text-[var(--brand-ocean)]">{t.transferNumber}</div>
                        </div>
                        <div className="text-right">
                          <span className={`badge ${t.status === 'RECEIVED' ? 'badge-success' : 'badge-warning'} text-xs`}>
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
            <div className="p-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-secondary text-xs"
              >
                Tutup
              </button>

              <div className="flex items-center gap-2">
                {/* Approval 1 Action */}
                {detailItem.status === 'WAITING_REQUESTER_APPROVAL' && (
                  <button
                    onClick={() => setIsApprRequesterModal(true)}
                    className="btn btn-primary text-xs font-bold px-4 shadow-sm"
                  >
                    🛡️ Setujui Permintaan (Otorisasi Toko)
                  </button>
                )}

                {/* Approval 2 Action */}
                {detailItem.status === 'WAITING_SENDER_APPROVAL' && (
                  <>
                    <button
                      onClick={() => setIsRejectModal(true)}
                      className="btn btn-danger text-xs font-medium"
                    >
                      Tolak Permintaan
                    </button>
                    <button
                      onClick={() => setIsApprSenderModal(true)}
                      className="btn btn-success text-xs font-bold px-4 shadow-sm"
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
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4 text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold text-lg">
              🛡️
            </div>
            <div>
              <h3 className="font-bold text-base">Otorisasi Permintaan (Toko)</h3>
              <p className="text-xs text-[var(--text-muted)]">Approval Level 1: Supervisor Outlet Peminta</p>
            </div>
          </div>

          <p className="text-xs text-[var(--text-muted)]">
            Pastikan kuantitas barang yang diminta sesuai dengan kapasitas toko dan proyeksi penjualan.
          </p>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Catatan Otorisasi (Opsional)
              </label>
              <textarea
                rows={2}
                value={apprRequesterNotes}
                onChange={(e) => setApprRequesterNotes(e.target.value)}
                placeholder="Catatan supervisor toko..."
                className="input w-full text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                PIN Otorisasi Supervisor (Opsional)
              </label>
              <input
                type="password"
                maxLength={6}
                value={apprRequesterPin}
                onChange={(e) => setApprRequesterPin(e.target.value)}
                placeholder="Masukkan 6-digit PIN supervisor..."
                className="input w-full text-xs font-mono text-center tracking-widest"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              disabled={submitting}
              onClick={() => setIsApprRequesterModal(false)}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleApproveRequester}
              className="btn btn-primary text-xs font-bold px-4"
            >
              {submitting ? 'Memproses...' : 'Ya, Setujui Permintaan'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: APPROVAL LEVEL 2 (KEPALA GUDANG DC)
         ===================================================================== */}
      <ModalPortal isOpen={isApprSenderModal} onClose={() => !submitting && setIsApprSenderModal(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4 text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-bold text-lg">
              🏢
            </div>
            <div>
              <h3 className="font-bold text-base">Konfirmasi Otorisasi DC</h3>
              <p className="text-xs text-[var(--text-muted)]">Approval Level 2 & Penerbitan Dokumen</p>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs space-y-1 text-[var(--text-muted)]">
            <div className="font-semibold text-[var(--text-main)]">Eksekusi Atomik Sistem:</div>
            <div>• Dokumen <b>Transfer OUT</b> akan diterbitkan di Gudang DC.</div>
            <div>• Dokumen <b>Transfer IN</b> akan diterbitkan di Outlet Toko.</div>
            <div>• Keduanya otomatis berpasangan dan siap dijadwalkan ke armada pengiriman.</div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Catatan Pengirim DC (Opsional)
            </label>
            <textarea
              rows={2}
              value={apprSenderNotes}
              onChange={(e) => setApprSenderNotes(e.target.value)}
              placeholder="Contoh: Disetujui sesuai ketersediaan stok fisik gudang pusat..."
              className="input w-full text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              disabled={submitting}
              onClick={() => setIsApprSenderModal(false)}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleApproveSender}
              className="btn btn-success text-xs font-bold px-4"
            >
              {submitting ? 'Menerbitkan...' : '✓ Setujui & Terbitkan Dokumen'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: REJECT MODAL
         ===================================================================== */}
      <ModalPortal isOpen={isRejectModal} onClose={() => !submitting && setIsRejectModal(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4 text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center font-bold text-lg">
              ✕
            </div>
            <div>
              <h3 className="font-bold text-base text-red-600 dark:text-red-400">Tolak Permintaan Barang</h3>
              <p className="text-xs text-[var(--text-muted)]">Pembatalan pengajuan stok toko</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Alasan Penolakan Wajib *
            </label>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Tuliskan alasan penolakan secara jelas (contoh: stok DC habis / jadwal rute toko ditutup)..."
              className="input w-full text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              disabled={submitting}
              onClick={() => setIsRejectModal(false)}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleReject}
              className="btn btn-danger text-xs font-bold px-4"
            >
              {submitting ? 'Menolak...' : 'Konfirmasi Tolak Permintaan'}
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
