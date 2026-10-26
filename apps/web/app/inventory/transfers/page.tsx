'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';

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
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Master data
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [activeBatches, setActiveBatches] = useState<any[]>([]);

  // Modals
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<StockTransfer | null>(null);

  // Manual Transfer Modal
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualFromWhId, setManualFromWhId] = useState('');
  const [manualToWhId, setManualToWhId] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualLines, setManualLines] = useState<
    Array<{ productId: string; variantId: string; lotId: string; qtySent: number }>
  >([]);

  // Return Modal
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returnFromWhId, setReturnFromWhId] = useState('');
  const [returnToWhId, setReturnToWhId] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnLines, setReturnLines] = useState<
    Array<{ productId: string; variantId: string; lotId: string; qtySent: number }>
  >([]);

  // Failure Report Modal
  const [isFailureModalOpen, setIsFailureModalOpen] = useState(false);
  const [isFullFailure, setIsFullFailure] = useState(true);
  const [failureReason, setFailureReason] = useState('');
  const [partialFailureLines, setPartialFailureLines] = useState<Record<string, { qty: number; reason: string }>>({});

  // Assign to Batch Modal
  const [isAssignBatchModalOpen, setIsAssignBatchModalOpen] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState('');

  const [submitting, setSubmitting] = useState(false);

  // 1. Load Master Data
  const loadMasterData = useCallback(async () => {
    try {
      const [whsRes, prodsRes, batchesRes] = await Promise.all([
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any>('/catalog/products?limit=250&includeInactiveVariants=true').catch(() => ({ items: [] })),
        api.get<any>('/inventory/delivery-batches?status=DRAFT&limit=50').catch(() => ({ items: [] })),
      ]);

      setWarehouses(whsRes || []);
      setProducts(prodsRes?.items || []);
      setActiveBatches(batchesRes?.items || []);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat master data', 'error');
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
      showToast(err.message || 'Gagal memuat daftar transfer', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, limit, directionFilter, statusFilter, search, showToast]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    fetchTransfers();
  }, [fetchTransfers]);

  // Open Detail
  const handleOpenDetail = async (transfer: StockTransfer) => {
    try {
      const full = await api.get<StockTransfer>(`/inventory/transfers/${transfer.id}`);
      setDetailItem(full);
      setIsDetailOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat detail transfer', 'error');
    }
  };

  // Open Manual Transfer Modal
  const handleOpenManual = () => {
    const fromWh = warehouses[0]?.id || '';
    const toWh = warehouses[1]?.id || '';
    setManualFromWhId(fromWh);
    setManualToWhId(toWh);
    setManualNotes('');
    setManualLines([{ productId: '', variantId: '', lotId: '', qtySent: 1 }]);
    setIsManualModalOpen(true);
  };

  // Submit Manual Transfer
  const handleSubmitManual = async () => {
    if (!manualFromWhId || !manualToWhId) {
      showToast('Pilih gudang asal dan gudang tujuan.', 'warning');
      return;
    }
    if (manualFromWhId === manualToWhId) {
      showToast('Gudang asal dan tujuan tidak boleh sama.', 'warning');
      return;
    }
    const validLines = manualLines.filter((l) => l.productId && l.qtySent > 0);
    if (validLines.length === 0) {
      showToast('Wajib memasukkan minimal 1 baris item.', 'warning');
      return;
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
          qtySent: Number(l.qtySent),
        })),
      });

      showToast('Dokumen transfer manual berhasil dibuat.', 'success');
      setIsManualModalOpen(false);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal membuat transfer manual', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Return Modal
  const handleOpenReturn = () => {
    const fromWh = warehouses[1]?.id || warehouses[0]?.id || '';
    const toWh = warehouses.find((w) => w.code.includes('DC') || w.code.includes('HUB'))?.id || warehouses[0]?.id || '';
    setReturnFromWhId(fromWh);
    setReturnToWhId(toWh);
    setReturnNotes('');
    setReturnLines([{ productId: '', variantId: '', lotId: '', qtySent: 1 }]);
    setIsReturnModalOpen(true);
  };

  // Submit Return Transfer
  const handleSubmitReturn = async () => {
    if (!returnFromWhId || !returnToWhId) {
      showToast('Pilih gudang toko dan gudang DC tujuan retur.', 'warning');
      return;
    }
    const validLines = returnLines.filter((l) => l.productId && l.qtySent > 0);
    if (validLines.length === 0) {
      showToast('Pilih minimal 1 item retur.', 'warning');
      return;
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
          qtySent: Number(l.qtySent),
        })),
      });

      showToast('Pengajuan retur cabang berhasil dibuat. Menunggu validasi keluar toko.', 'success');
      setIsReturnModalOpen(false);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengajukan retur', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Dispatch Action
  const handleDispatch = async () => {
    if (!detailItem) return;
    if (!confirm(`Konfirmasi pengiriman Transfer OUT ${detailItem.transferNumber}?\n\nStok gudang asal (${detailItem.fromWarehouse?.name}) akan dipotong secara permanen.`)) return;

    setSubmitting(true);
    try {
      await api.post(`/inventory/transfers/${detailItem.id}/dispatch`);
      showToast(`Transfer OUT ${detailItem.transferNumber} berhasil dikirim (IN_TRANSIT).`, 'success');

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengirim transfer', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Receive Action
  const handleReceive = async () => {
    if (!detailItem) return;
    if (!confirm(`Konfirmasi validasi penerimaan barang di toko (${detailItem.toWarehouse?.name})?\n\nStok fisik toko akan langsung bertambah.`)) return;

    setSubmitting(true);
    try {
      await api.post(`/inventory/transfers/${detailItem.id}/receive`);
      showToast(`Transfer IN ${detailItem.transferNumber} berhasil diterima dan stok bertambah!`, 'success');

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal memvalidasi penerimaan', 'error');
    } finally {
      setSubmitting(false);
    }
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
      showToast('Wajib memasukkan alasan kendala pengiriman.', 'warning');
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
          showToast('Masukkan kuantitas gagal minimal pada 1 item.', 'warning');
          setSubmitting(false);
          return;
        }
      }

      const res = await api.post<any>(`/inventory/transfers/${detailItem.id}/report-failure`, payload);
      showToast(res.message || 'Laporan gagal kirim berhasil diproses dan saldo DC dipulihkan.', 'success');
      setIsFailureModalOpen(false);

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal melaporkan kendala pengiriman', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Validate Return OUT (Toko)
  const handleValidateReturnOut = async () => {
    if (!detailItem) return;
    if (!confirm('Validasi pengeluaran fisik barang retur dari toko?')) return;

    setSubmitting(true);
    try {
      const res = await api.post<any>(`/inventory/transfers/${detailItem.id}/validate-return-out`);
      showToast(res.message || 'Fisik retur berhasil divalidasi keluar toko.', 'success');

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal memvalidasi keluar retur', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Validate Return IN (DC)
  const handleValidateReturnIn = async () => {
    if (!detailItem) return;
    if (!confirm('Validasi fisik barang retur tiba di gudang pusat DC?')) return;

    setSubmitting(true);
    try {
      const res = await api.post<any>(`/inventory/transfers/${detailItem.id}/validate-return-in`);
      showToast(res.message || 'Fisik retur diterima di DC dan stok bertambah.', 'success');

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal memvalidasi terima retur', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Assign to Batch
  const handleAssignToBatch = async () => {
    if (!detailItem || !selectedBatchId) {
      showToast('Pilih batch armada pengiriman.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/inventory/delivery-batches/${selectedBatchId}/assign-transfers`, {
        transferIds: [detailItem.id],
      });
      showToast('Transfer OUT berhasil dimasukkan ke batch pengiriman.', 'success');
      setIsAssignBatchModalOpen(false);

      const refreshed = await api.get<StockTransfer>(`/inventory/transfers/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchTransfers();
    } catch (err: any) {
      showToast(err.message || 'Gagal memasukkan ke batch', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Status Badge UI
  const renderStatusBadge = (status: string, isFailed?: boolean) => {
    if (isFailed) {
      return <span className="badge badge-danger">⚠️ Gagal Kirim</span>;
    }
    switch (status) {
      case 'DRAFT':
        return <span className="badge badge-secondary">Draft</span>;
      case 'WAITING_APPROVAL':
        return <span className="badge badge-warning">Menunggu Validasi Retur</span>;
      case 'READY_TO_DISPATCH':
        return <span className="badge badge-info font-medium">Siap Kirim</span>;
      case 'IN_TRANSIT':
        return <span className="badge badge-primary animate-pulse font-medium">🚚 Dalam Perjalanan</span>;
      case 'RECEIVED':
        return <span className="badge badge-success font-medium">✓ Diterima</span>;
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
              Transfer Stok Antar-Cabang & Dual Document
            </h1>
            <span className="badge badge-primary text-xs font-semibold px-2 py-0.5">
              Dual Document SSoT
            </span>
          </div>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Pengelolaan mutasi stok fisik berpasangan (Transfer OUT di pengirim & Transfer IN di penerima), penanganan gagal kirim, dan retur dual validasi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleOpenReturn}
            className="btn btn-secondary flex items-center gap-2 text-xs font-medium"
          >
            <span>🔄 + Retur Cabang ke DC</span>
          </button>
          <button
            onClick={handleOpenManual}
            className="btn btn-primary flex items-center gap-2 shadow-sm font-medium text-xs"
          >
            <span>+ Buat Transfer Manual</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="card p-4 space-y-4">
        {/* Direction & Return Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          {[
            { id: 'ALL', label: 'Semua Transfer' },
            { id: 'OUT', label: '📤 Transfer OUT (Keluar / Pengirim)' },
            { id: 'IN', label: '📥 Transfer IN (Masuk / Penerima)' },
            { id: 'RETURN', label: '🔄 Retur Antar-Cabang' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setDirectionFilter(tab.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                directionFilter === tab.id
                  ? 'bg-[var(--brand-ocean)] text-white shadow-sm'
                  : 'bg-[var(--bg-card)] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Status Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: 'Semua Status' },
            { id: 'READY_TO_DISPATCH', label: 'Siap Kirim' },
            { id: 'IN_TRANSIT', label: 'Dalam Perjalanan' },
            { id: 'RECEIVED', label: 'Selesai Diterima' },
            { id: 'CANCELLED', label: 'Dibatalkan / Gagal' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setStatusFilter(tab.id);
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded text-xs transition-colors ${
                statusFilter === tab.id
                  ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900 font-bold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Input */}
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
              placeholder="Cari nomor dokumen (TRF/RET), nama gudang asal, gudang tujuan, atau catatan..."
              className="input pl-10 w-full text-sm"
            />
          </div>
          <button
            onClick={() => fetchTransfers()}
            className="btn btn-secondary px-4 text-xs font-medium whitespace-nowrap"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table w-full text-left text-sm">
            <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)] font-medium text-xs">
              <tr>
                <th className="py-3 px-4">Nomor Transfer</th>
                <th className="py-3 px-4">Arah Dokumen</th>
                <th className="py-3 px-4">Gudang Asal</th>
                <th className="py-3 px-4">Gudang Tujuan</th>
                <th className="py-3 px-4 text-center">Item</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Permintaan / Batch</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    <div className="inline-block animate-spin w-6 h-6 border-2 border-[var(--brand-ocean)] border-t-transparent rounded-full mb-2"></div>
                    <div>Memuat daftar transfer stok...</div>
                  </td>
                </tr>
              ) : transfers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    <p className="text-base font-medium text-[var(--text-main)]">Tidak ada dokumen transfer yang cocok</p>
                    <p className="text-xs mt-1">Dokumen transfer otomatis diterbitkan saat Permintaan Barang disetujui DC, atau dapat dibuat manual di atas.</p>
                  </td>
                </tr>
              ) : (
                transfers.map((t) => {
                  const totalQty = t.lines.reduce((acc, l) => acc + (Number(l.qtySent) || 0), 0);
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
                      onClick={() => handleOpenDetail(t)}
                    >
                      <td className="py-3.5 px-4 font-mono font-semibold text-[var(--brand-ocean)]">
                        {t.transferNumber}
                        {t.isReturnTransfer && (
                          <span className="badge badge-warning text-[10px] ml-2">Retur</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`badge text-[11px] font-bold ${
                            t.direction === 'OUT'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                          }`}
                        >
                          {t.direction === 'OUT' ? '📤 Transfer OUT' : '📥 Transfer IN'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[var(--text-main)]">
                        {t.fromWarehouse?.name}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[var(--text-main)]">
                        {t.toWarehouse?.name}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="font-bold text-xs">{t.lines.length} SKU</span>
                        <div className="text-[11px] text-[var(--text-muted)]">({totalQty} pcs)</div>
                      </td>
                      <td className="py-3.5 px-4">{renderStatusBadge(t.status, t.deliveryFailed)}</td>
                      <td className="py-3.5 px-4 text-xs">
                        {t.requisition?.requisitionNumber && (
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            Req: {t.requisition.requisitionNumber}
                          </div>
                        )}
                        {t.deliveryBatch?.batchNumber && (
                          <div className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                            Batch: {t.deliveryBatch.batchNumber}
                          </div>
                        )}
                        {!t.requisition && !t.deliveryBatch && (
                          <span className="text-[var(--text-muted)] italic text-[11px]">Transfer Langsung</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleOpenDetail(t)}
                          className="btn btn-secondary py-1 px-2.5 text-xs font-medium"
                        >
                          👁️ Periksa
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {total > limit && (
          <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-muted)]">
            <div>
              Menampilkan {Math.min(total, (page - 1) * limit + 1)} - {Math.min(total, page * limit)} dari {total} transfer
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
          MODAL: DETAIL TRANSFER & DUAL DOCUMENT ACTION INSPECTOR
         ===================================================================== */}
      <ModalPortal isOpen={isDetailOpen && Boolean(detailItem)} onClose={() => setIsDetailOpen(false)}>
        {detailItem && (
          <div
            className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-[var(--brand-ocean)]">
                    {detailItem.transferNumber}
                  </span>
                  <span
                    className={`badge text-xs font-bold ${
                      detailItem.direction === 'OUT'
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                    }`}
                  >
                    {detailItem.direction === 'OUT' ? '📤 Dokumen Transfer OUT' : '📥 Dokumen Transfer IN'}
                  </span>
                  {renderStatusBadge(detailItem.status, detailItem.deliveryFailed)}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Dibuat pada: {new Date(detailItem.createdAt).toLocaleString('id-ID')}
                </p>
              </div>
              <button onClick={() => setIsDetailOpen(false)} className="text-xl font-bold p-1">
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {/* Linked Pair Notification Banner */}
              {detailItem.linkedTransfer && (
                <div className="p-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[var(--text-muted)]">Dokumen Pasangan (Dual Document): </span>
                    <span className="font-mono font-bold text-[var(--brand-ocean)]">
                      {detailItem.linkedTransfer.transferNumber}
                    </span>{' '}
                    ({detailItem.linkedTransfer.direction === 'OUT' ? 'Gudang Pengirim' : 'Toko Penerima'})
                  </div>
                  <div>
                    Status Pasangan: <b>{detailItem.linkedTransfer.status}</b>
                  </div>
                </div>
              )}

              {/* Failure Alert Banner */}
              {detailItem.deliveryFailed && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <span>⚠️ Kendala Pengiriman Terdata (Gagal Kirim)</span>
                  </div>
                  <div>Alasan: {detailItem.failureReason || 'Kendala armada di jalan'}</div>
                  {detailItem.failedAt && (
                    <div className="text-[11px] opacity-80">Waktu: {new Date(detailItem.failedAt).toLocaleString('id-ID')}</div>
                  )}
                </div>
              )}

              {/* Origin and Destination Details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs">
                <div>
                  <div className="text-[var(--text-muted)]">Gudang Asal (Pengirim)</div>
                  <div className="font-bold text-sm text-[var(--text-main)] mt-0.5">{detailItem.fromWarehouse?.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Kode: {detailItem.fromWarehouse?.code}</div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Gudang Tujuan (Penerima)</div>
                  <div className="font-bold text-sm text-[var(--text-main)] mt-0.5">{detailItem.toWarehouse?.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Kode: {detailItem.toWarehouse?.code}</div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Waktu Pengiriman</div>
                  <div className="font-medium text-xs mt-0.5">
                    {detailItem.dispatchDate ? new Date(detailItem.dispatchDate).toLocaleString('id-ID') : 'Belum Berangkat'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Waktu Penerimaan</div>
                  <div className="font-medium text-xs mt-0.5">
                    {detailItem.receiveDate ? new Date(detailItem.receiveDate).toLocaleString('id-ID') : 'Belum Diterima'}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <span>📦 Rincian Barang Fisik</span>
                  <span className="badge badge-secondary text-xs">{detailItem.lines.length} Baris SKU</span>
                </h3>

                <div className="border border-[var(--border-subtle)] rounded-lg overflow-hidden">
                  <table className="table w-full text-left text-xs">
                    <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                      <tr>
                        <th className="py-2.5 px-3 w-8 text-center">#</th>
                        <th className="py-2.5 px-3">Produk & SKU</th>
                        <th className="py-2.5 px-3">Varian</th>
                        <th className="py-2.5 px-3">Lot / Batch</th>
                        <th className="py-2.5 px-3 w-24 text-center">Qty Dikirim</th>
                        <th className="py-2.5 px-3 w-24 text-center">Qty Diterima</th>
                        <th className="py-2.5 px-3 w-24 text-center">Qty Gagal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {detailItem.lines.map((line, idx) => (
                        <tr key={line.id} className="hover:bg-[var(--bg-surface)]">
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
                          <td className="py-2.5 px-3 font-mono">
                            {line.lot ? line.lot.lotNumber : <span className="text-[var(--text-muted)]">-</span>}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-[var(--text-main)]">
                            {line.qtySent}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-emerald-600">
                            {line.qtyReceived || 0}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-red-500">
                            {line.qtyFailed || 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="p-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-secondary text-xs"
              >
                Tutup
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {/* 1. Transfer OUT Actions */}
                {detailItem.direction === 'OUT' && !detailItem.isReturnTransfer && (
                  <>
                    {/* Add to batch if ready and not yet in batch */}
                    {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && !detailItem.deliveryBatchId && (
                      <button
                        onClick={() => setIsAssignBatchModalOpen(true)}
                        className="btn btn-secondary text-xs font-medium"
                      >
                        🚚 Masukkan ke Batch Armada
                      </button>
                    )}

                    {/* Dispatch Transfer OUT */}
                    {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                      <button
                        disabled={submitting}
                        onClick={handleDispatch}
                        className="btn btn-primary text-xs font-bold px-4 shadow-sm"
                      >
                        🚀 Kirim Sekarang (Dispatch OUT)
                      </button>
                    )}

                    {/* Report Failure if In Transit */}
                    {detailItem.status === 'IN_TRANSIT' && !detailItem.deliveryFailed && (
                      <button
                        onClick={handleOpenFailureModal}
                        className="btn btn-danger text-xs font-medium"
                      >
                        ⚠️ Lapor Gagal Kirim
                      </button>
                    )}
                  </>
                )}

                {/* 2. Transfer IN Actions */}
                {detailItem.direction === 'IN' && !detailItem.isReturnTransfer && (
                  <>
                    {['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(detailItem.status) && (
                      <button
                        disabled={submitting}
                        onClick={handleReceive}
                        className="btn btn-success text-xs font-bold px-4 shadow-sm"
                      >
                        ✓ Validasi Terima Barang (Toko)
                      </button>
                    )}
                  </>
                )}

                {/* 3. Retur Antar-Cabang Dual Validation Actions */}
                {detailItem.isReturnTransfer && (
                  <>
                    {detailItem.direction === 'OUT' && detailItem.status === 'WAITING_APPROVAL' && (
                      <button
                        disabled={submitting}
                        onClick={handleValidateReturnOut}
                        className="btn btn-primary text-xs font-bold px-4"
                      >
                        🛡️ Validasi Keluar Retur (Toko)
                      </button>
                    )}

                    {detailItem.direction === 'IN' && detailItem.status === 'IN_TRANSIT' && (
                      <button
                        disabled={submitting}
                        onClick={handleValidateReturnIn}
                        className="btn btn-success text-xs font-bold px-4"
                      >
                        🏢 Validasi Terima Retur (DC)
                      </button>
                    )}
                  </>
                )}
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
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center font-bold text-lg">
              ⚠️
            </div>
            <div>
              <h3 className="font-bold text-base text-red-600 dark:text-red-400">Lapor Kendala Pengiriman (Gagal Kirim)</h3>
              <p className="text-xs text-[var(--text-muted)]">Pengembalian saldo stok DC otomatis</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="radio"
                  name="failureMode"
                  checked={isFullFailure}
                  onChange={() => setIsFullFailure(true)}
                  className="radio"
                />
                Gagal Kirim Total (Seluruh Pengiriman Dibatalkan)
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="radio"
                  name="failureMode"
                  checked={!isFullFailure}
                  onChange={() => setIsFullFailure(false)}
                  className="radio"
                />
                Gagal Kirim Parsial (Sebagian Item Rusak / Hilang)
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Alasan Kendala Pengiriman Wajib *
              </label>
              <textarea
                rows={2}
                value={failureReason}
                onChange={(e) => setFailureReason(e.target.value)}
                placeholder="Contoh: Armada mengalami kendala mesin / barang basah / toko tutup..."
                className="input w-full text-xs"
              />
            </div>

            {/* Partial breakdown */}
            {!isFullFailure && detailItem && (
              <div className="space-y-2 border-t pt-2 border-[var(--border-subtle)]">
                <label className="text-xs font-bold text-[var(--text-main)]">
                  Input Kuantitas Gagal per Baris:
                </label>
                <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-subtle)] border rounded-lg">
                  {detailItem.lines.map((l) => (
                    <div key={l.id} className="p-2.5 flex items-center justify-between text-xs gap-3">
                      <div className="flex-1">
                        <div className="font-medium">{l.product?.name}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">Dikirim: {l.qtySent} pcs</div>
                      </div>
                      <div className="w-24">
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
                          className="input w-full text-xs text-center font-bold text-red-500 py-1"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              disabled={submitting}
              onClick={() => setIsFailureModalOpen(false)}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleSubmitFailure}
              className="btn btn-danger text-xs font-bold px-4"
            >
              {submitting ? 'Memproses...' : 'Konfirmasi Lapor Gagal Kirim'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: MASUKKAN KE BATCH ARMADA
         ===================================================================== */}
      <ModalPortal isOpen={isAssignBatchModalOpen} onClose={() => setIsAssignBatchModalOpen(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4 text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <h3 className="font-bold text-base">Masukkan Dokumen OUT ke Batch Armada</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Pilih batch pengiriman aktif yang sedang dalam persiapan muat:
          </p>

          <div>
            <select
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="input w-full text-xs font-medium"
            >
              <option value="">-- Pilih Batch Armada Aktif --</option>
              {activeBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} - {b.vehicleNumber} ({b.driverName})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button onClick={() => setIsAssignBatchModalOpen(false)} className="btn btn-secondary text-xs">
              Batal
            </button>
            <button
              disabled={submitting || !selectedBatchId}
              onClick={handleAssignToBatch}
              className="btn btn-primary text-xs font-bold px-4"
            >
              Simpan ke Batch
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: FORM TRANSFER MANUAL
         ===================================================================== */}
      <ModalPortal isOpen={isManualModalOpen} onClose={() => !submitting && setIsManualModalOpen(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <h2 className="text-base font-bold">Buat Dokumen Transfer Stok Manual</h2>
            <button onClick={() => setIsManualModalOpen(false)} className="text-xl font-bold p-1">
              ✕
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Gudang Asal *</label>
                <select
                  value={manualFromWhId}
                  onChange={(e) => setManualFromWhId(e.target.value)}
                  className="input w-full text-xs font-medium"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Gudang Tujuan *</label>
                <select
                  value={manualToWhId}
                  onChange={(e) => setManualToWhId(e.target.value)}
                  className="input w-full text-xs font-medium"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Catatan</label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Catatan transfer manual..."
                  className="input w-full text-xs"
                />
              </div>
            </div>

            {/* Lines */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold">Baris Produk:</label>
                <button
                  type="button"
                  onClick={() => setManualLines((prev) => [...prev, { productId: '', variantId: '', lotId: '', qtySent: 1 }])}
                  className="btn btn-secondary py-0.5 px-2 text-xs"
                >
                  + Tambah Baris
                </button>
              </div>

              <div className="space-y-2">
                {manualLines.map((line, idx) => {
                  const prod = products.find((p) => p.id === line.productId);
                  return (
                    <div key={idx} className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
                      <div className="flex items-center gap-2">
                        <select
                          value={line.productId}
                          onChange={(e) => {
                            setManualLines((prev) => {
                              const updated = [...prev];
                              const cur = updated[idx];
                              if (cur) {
                                cur.productId = e.target.value;
                                cur.variantId = '';
                              }
                              return updated;
                            });
                          }}
                          className="input flex-1 text-xs"
                        >
                          <option value="">-- Pilih Produk --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          value={line.qtySent}
                          onChange={(e) => {
                            setManualLines((prev) => {
                              const updated = [...prev];
                              const cur = updated[idx];
                              if (cur) {
                                cur.qtySent = Math.max(1, Number(e.target.value));
                              }
                              return updated;
                            });
                          }}
                          className="input w-24 text-xs text-center font-bold"
                          placeholder="Qty"
                        />
                        <button
                          type="button"
                          onClick={() => setManualLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-500 font-bold p-1"
                        >
                          ✕
                        </button>
                      </div>

                      {prod?.hasVariants && (
                        <div className="pl-2 border-l-2 border-amber-500">
                          <select
                            value={line.variantId}
                            onChange={(e) => {
                              setManualLines((prev) => {
                                const updated = [...prev];
                                const cur = updated[idx];
                                if (cur) {
                                  cur.variantId = e.target.value;
                                }
                                return updated;
                              });
                            }}
                            className="input w-full text-xs"
                          >
                            <option value="">-- Pilih Varian Wajib --</option>
                            {prod.variants?.map((v: any) => (
                              <option key={v.id} value={v.id}>
                                {v.variantName} ({v.sku})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <button onClick={() => setIsManualModalOpen(false)} className="btn btn-secondary text-xs">
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleSubmitManual}
              className="btn btn-primary text-xs font-bold px-4"
            >
              {submitting ? 'Memproses...' : 'Terbitkan Dokumen Transfer'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: FORM PENGAJUAN RETUR CABANG
         ===================================================================== */}
      <ModalPortal isOpen={isReturnModalOpen} onClose={() => !submitting && setIsReturnModalOpen(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <div>
              <h2 className="text-base font-bold text-amber-600 dark:text-amber-400">Pengajuan Retur Stok Cabang ke DC</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Wajib melalui validasi ganda toko dan pusat (*Dual Validation*).</p>
            </div>
            <button onClick={() => setIsReturnModalOpen(false)} className="text-xl font-bold p-1">
              ✕
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Gudang Toko Pengirim Retur *</label>
                <select
                  value={returnFromWhId}
                  onChange={(e) => setReturnFromWhId(e.target.value)}
                  className="input w-full text-xs font-medium"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Gudang DC Tujuan Retur *</label>
                <select
                  value={returnToWhId}
                  onChange={(e) => setReturnToWhId(e.target.value)}
                  className="input w-full text-xs font-medium"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Alasan Retur Barang *</label>
                <input
                  type="text"
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  placeholder="Contoh: Kelebihan alokasi stok / retur mendekati expired..."
                  className="input w-full text-xs"
                />
              </div>
            </div>

            {/* Lines */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold">Item yang Diretur:</label>
                <button
                  type="button"
                  onClick={() => setReturnLines((prev) => [...prev, { productId: '', variantId: '', lotId: '', qtySent: 1 }])}
                  className="btn btn-secondary py-0.5 px-2 text-xs"
                >
                  + Tambah Baris
                </button>
              </div>

              <div className="space-y-2">
                {returnLines.map((line, idx) => {
                  const prod = products.find((p) => p.id === line.productId);
                  return (
                    <div key={idx} className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
                      <div className="flex items-center gap-2">
                        <select
                          value={line.productId}
                          onChange={(e) => {
                            setReturnLines((prev) => {
                              const updated = [...prev];
                              const cur = updated[idx];
                              if (cur) {
                                cur.productId = e.target.value;
                                cur.variantId = '';
                              }
                              return updated;
                            });
                          }}
                          className="input flex-1 text-xs"
                        >
                          <option value="">-- Pilih Produk --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          value={line.qtySent}
                          onChange={(e) => {
                            setReturnLines((prev) => {
                              const updated = [...prev];
                              const cur = updated[idx];
                              if (cur) {
                                cur.qtySent = Math.max(1, Number(e.target.value));
                              }
                              return updated;
                            });
                          }}
                          className="input w-24 text-xs text-center font-bold text-amber-600"
                          placeholder="Qty"
                        />
                        <button
                          type="button"
                          onClick={() => setReturnLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-500 font-bold p-1"
                        >
                          ✕
                        </button>
                      </div>

                      {prod?.hasVariants && (
                        <div className="pl-2 border-l-2 border-amber-500">
                          <select
                            value={line.variantId}
                            onChange={(e) => {
                              setReturnLines((prev) => {
                                const updated = [...prev];
                                const cur = updated[idx];
                                if (cur) {
                                  cur.variantId = e.target.value;
                                }
                                return updated;
                              });
                            }}
                            className="input w-full text-xs"
                          >
                            <option value="">-- Pilih Varian Wajib --</option>
                            {prod.variants?.map((v: any) => (
                              <option key={v.id} value={v.id}>
                                {v.variantName} ({v.sku})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <button onClick={() => setIsReturnModalOpen(false)} className="btn btn-secondary text-xs">
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleSubmitReturn}
              className="btn btn-warning text-xs font-bold px-4"
            >
              {submitting ? 'Mengajukan...' : 'Ajukan Retur Cabang'}
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
