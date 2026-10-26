'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';

interface TransferSummary {
  id: string;
  transferNumber: string;
  direction: 'OUT' | 'IN';
  status: string;
  deliveryFailed?: boolean;
  toWarehouse: { id: string; name: string; code: string };
  requisition?: {
    id: string;
    requisitionNumber: string;
    toOutlet?: { name: string };
  } | null;
  lines: Array<{
    id: string;
    productId: string;
    qtySent: number;
    qtyReceived: number;
    qtyFailed: number;
    product?: { name: string; sku: string };
    variant?: { variantName: string; sku: string } | null;
  }>;
}

interface DeliveryBatch {
  id: string;
  batchNumber: string;
  sourceWarehouseId: string;
  vehicleType: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone?: string | null;
  helperName?: string | null;
  status: 'DRAFT' | 'READY_TO_DISPATCH' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';
  departureTime?: string | null;
  estimatedArrival?: string | null;
  completedTime?: string | null;
  notes?: string | null;
  createdById: string;
  dispatchedById?: string | null;
  createdAt: string;
  sourceWarehouse: { id: string; name: string; code: string };
  createdBy: { id: string; displayName: string };
  dispatchedBy?: { id: string; displayName: string } | null;
  transfers: TransferSummary[];
}

export default function DeliveryBatchesPage() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [batches, setBatches] = useState<DeliveryBatch[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Master warehouses
  const [warehouses, setWarehouses] = useState<any[]>([]);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<DeliveryBatch | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Available transfers to add to batch
  const [availableTransfers, setAvailableTransfers] = useState<any[]>([]);
  const [isAddTransferModalOpen, setIsAddTransferModalOpen] = useState(false);
  const [selectedTransferIdsToAdd, setSelectedTransferIdsToAdd] = useState<string[]>([]);

  // Form Create State
  const [formSourceWhId, setFormSourceWhId] = useState('');
  const [formVehicleType, setFormVehicleType] = useState('Truk Box CDE');
  const [formVehicleNumber, setFormVehicleNumber] = useState('');
  const [formDriverName, setFormDriverName] = useState('');
  const [formDriverPhone, setFormDriverPhone] = useState('');
  const [formHelperName, setFormHelperName] = useState('');
  const [formEta, setFormEta] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formInitialTransferIds, setFormInitialTransferIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Load master data
  const loadWarehouses = useCallback(async () => {
    try {
      const whs = await api.get<any[]>('/company/warehouses').catch(() => []);
      setWarehouses(whs || []);
      if (whs && whs.length > 0 && !formSourceWhId) {
        setFormSourceWhId(whs[0].id);
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat daftar gudang', 'error');
    }
  }, [formSourceWhId, showToast]);

  // Load batches
  const fetchBatches = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get<{ items: DeliveryBatch[]; total: number }>(
        `/inventory/delivery-batches?${params.toString()}`,
      );
      setBatches(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat batch pengiriman', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter, search, showToast]);

  useEffect(() => {
    loadWarehouses();
  }, [loadWarehouses]);

  useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  // Load unassigned ready transfers
  const loadAvailableTransfers = async (whId: string) => {
    try {
      const res = await api.get<{ items: any[] }>(
        `/inventory/transfers?direction=OUT&status=READY_TO_DISPATCH&warehouseId=${whId}&limit=100`,
      );
      // Filter out those already in a batch
      const unassigned = (res.items || []).filter((t: any) => !t.deliveryBatchId);
      setAvailableTransfers(unassigned);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat dokumen transfer siap kirim', 'error');
    }
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    const dcWh = warehouses.find((w) => w.code.includes('DC') || w.code.includes('HUB')) || warehouses[0];
    const initialWhId = dcWh?.id || '';
    setFormSourceWhId(initialWhId);
    setFormVehicleType('Truk Box CDE');
    setFormVehicleNumber('');
    setFormDriverName('');
    setFormDriverPhone('');
    setFormHelperName('');
    setFormEta('');
    setFormNotes('');
    setFormInitialTransferIds([]);

    if (initialWhId) {
      loadAvailableTransfers(initialWhId);
    }
    setIsCreateOpen(true);
  };

  // Submit Create Batch
  const handleSubmitBatch = async () => {
    if (!formSourceWhId) {
      showToast('Pilih gudang sumber DC.', 'warning');
      return;
    }
    if (!formVehicleNumber.trim()) {
      showToast('Wajib memasukkan nomor polisi / plat kendaraan armada.', 'warning');
      return;
    }
    if (!formDriverName.trim()) {
      showToast('Wajib memasukkan nama pengemudi / sopir.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/inventory/delivery-batches', {
        sourceWarehouseId: formSourceWhId,
        vehicleType: formVehicleType,
        vehicleNumber: formVehicleNumber.trim(),
        driverName: formDriverName.trim(),
        driverPhone: formDriverPhone.trim() || undefined,
        helperName: formHelperName.trim() || undefined,
        estimatedArrival: formEta ? new Date(formEta).toISOString() : undefined,
        notes: formNotes.trim() || undefined,
        transferIds: formInitialTransferIds.length > 0 ? formInitialTransferIds : undefined,
      });

      showToast('Batch pengiriman armada berhasil dibuat.', 'success');
      setIsCreateOpen(false);
      fetchBatches();
    } catch (err: any) {
      showToast(err.message || 'Gagal membuat batch pengiriman', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Detail
  const handleOpenDetail = async (batchItem: DeliveryBatch) => {
    try {
      const full = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${batchItem.id}`);
      setDetailItem(full);
      setIsDetailOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat detail batch pengiriman', 'error');
    }
  };

  // Open Add Transfers Modal inside Detail
  const handleOpenAddTransfers = async () => {
    if (!detailItem) return;
    setSelectedTransferIdsToAdd([]);
    await loadAvailableTransfers(detailItem.sourceWarehouseId);
    setIsAddTransferModalOpen(true);
  };

  // Confirm Assign Transfers to Batch
  const handleConfirmAssignTransfers = async () => {
    if (!detailItem || selectedTransferIdsToAdd.length === 0) return;
    setSubmitting(true);
    try {
      await api.post(`/inventory/delivery-batches/${detailItem.id}/assign-transfers`, {
        transferIds: selectedTransferIdsToAdd,
      });

      showToast(`${selectedTransferIdsToAdd.length} dokumen transfer berhasil dimasukkan ke batch.`, 'success');
      setIsAddTransferModalOpen(false);

      const refreshed = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchBatches();
    } catch (err: any) {
      showToast(err.message || 'Gagal menambahkan transfer ke batch', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Remove Transfer from Batch
  const handleRemoveTransfer = async (transferId: string) => {
    if (!detailItem) return;
    try {
      await api.delete(`/inventory/delivery-batches/${detailItem.id}/transfers/${transferId}`);
      showToast('Dokumen transfer berhasil dikeluarkan dari batch.', 'info');

      const refreshed = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchBatches();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengeluarkan dokumen dari batch', 'error');
    }
  };

  // Dispatch Batch
  const handleDispatchBatch = async () => {
    if (!detailItem) return;
    if (!detailItem.transfers || detailItem.transfers.length === 0) {
      showToast('Batch wajib berisi minimal 1 dokumen transfer sebelum dikirim.', 'warning');
      return;
    }

    if (
      !confirm(
        `Konfirmasi pengiriman armada ${detailItem.vehicleNumber} (${detailItem.driverName})?\n\nSemua ${detailItem.transfers.length} dokumen transfer OUT akan otomatis di-dispatch dan stok DC akan terpotong secara serentak.`,
      )
    ) {
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/inventory/delivery-batches/${detailItem.id}/dispatch`);
      showToast(`Batch ${detailItem.batchNumber} berhasil dikirim! Seluruh transfer sekarang IN_TRANSIT.`, 'success');

      const refreshed = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchBatches();
    } catch (err: any) {
      showToast(err.message || 'Gagal mengirim armada batch', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Complete Batch
  const handleCompleteBatch = async () => {
    if (!detailItem) return;
    if (!confirm(`Selesaikan perjalanan pengiriman untuk batch ${detailItem.batchNumber}?`)) return;

    setSubmitting(true);
    try {
      await api.post(`/inventory/delivery-batches/${detailItem.id}/complete`);
      showToast(`Perjalanan batch ${detailItem.batchNumber} selesai.`, 'success');

      const refreshed = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${detailItem.id}`);
      setDetailItem(refreshed);
      fetchBatches();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyelesaikan batch', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Status Badge UI
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'DRAFT':
        return <span className="badge badge-secondary">Draft / Muat</span>;
      case 'READY_TO_DISPATCH':
        return <span className="badge badge-warning">Siap Berangkat</span>;
      case 'IN_TRANSIT':
        return <span className="badge badge-primary animate-pulse">🚚 Dalam Perjalanan</span>;
      case 'COMPLETED':
        return <span className="badge badge-success">✓ Selesai Terkirim</span>;
      case 'CANCELLED':
        return <span className="badge badge-danger">Dibatalkan</span>;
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
              Manajemen Batch Pengiriman Armada & Sopir
            </h1>
            <span className="badge badge-primary text-xs font-semibold px-2 py-0.5">
              Logistik DC
            </span>
          </div>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Pengelompokan rute pengiriman dokumen Transfer OUT ke berbagai outlet cabang dalam satu unit armada kendaraan dan sopir.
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
            + Buat Batch Pengiriman Baru
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          {[
            { id: 'ALL', label: 'Semua Status' },
            { id: 'DRAFT', label: 'Draft / Persiapan Muat' },
            { id: 'IN_TRANSIT', label: '🚚 Dalam Perjalanan' },
            { id: 'COMPLETED', label: '✓ Selesai Terkirim' },
            { id: 'CANCELLED', label: 'Dibatalkan' },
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
              placeholder="Cari nomor batch (BATCH), plat nomor polisi, nama pengemudi / sopir..."
              className="input pl-10 w-full text-sm"
            />
          </div>
          <button
            onClick={() => fetchBatches()}
            className="btn btn-secondary px-4 text-xs font-medium whitespace-nowrap"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* Batches Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table w-full text-left text-sm">
            <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)] font-medium text-xs">
              <tr>
                <th className="py-3 px-4">Nomor Batch</th>
                <th className="py-3 px-4">DC Asal</th>
                <th className="py-3 px-4">Unit Armada & Plat Polisi</th>
                <th className="py-3 px-4">Sopir / Pengemudi</th>
                <th className="py-3 px-4 text-center">Dokumen & Toko</th>
                <th className="py-3 px-4">Status Pengiriman</th>
                <th className="py-3 px-4">Jadwal Keberangkatan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    <div className="inline-block animate-spin w-6 h-6 border-2 border-[var(--brand-ocean)] border-t-transparent rounded-full mb-2"></div>
                    <div>Memuat batch armada pengiriman...</div>
                  </td>
                </tr>
              ) : batches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                    <p className="text-base font-medium text-[var(--text-main)]">Belum ada batch pengiriman armada</p>
                    <p className="text-xs mt-1">Klik "+ Buat Batch Pengiriman Baru" untuk mengelompokkan dokumen jalan transfer.</p>
                  </td>
                </tr>
              ) : (
                batches.map((batch) => {
                  return (
                    <tr
                      key={batch.id}
                      className="hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
                      onClick={() => handleOpenDetail(batch)}
                    >
                      <td className="py-3.5 px-4 font-mono font-semibold text-[var(--brand-ocean)]">
                        {batch.batchNumber}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[var(--text-main)]">
                        {batch.sourceWarehouse?.name}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-xs text-[var(--text-main)]">{batch.vehicleNumber}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{batch.vehicleType}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-xs text-[var(--text-main)]">{batch.driverName}</div>
                        {batch.driverPhone && (
                          <div className="text-[11px] text-[var(--text-muted)] font-mono">{batch.driverPhone}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="font-bold text-xs text-[var(--text-main)]">
                          {batch.transfers?.length || 0} Surat Jalan
                        </span>
                      </td>
                      <td className="py-3.5 px-4">{renderStatusBadge(batch.status)}</td>
                      <td className="py-3.5 px-4 text-xs text-[var(--text-muted)]">
                        {batch.departureTime ? (
                          <div>
                            Berangkat:{' '}
                            <span className="text-[var(--text-main)] font-medium">
                              {new Date(batch.departureTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        ) : batch.estimatedArrival ? (
                          <div>
                            ETA:{' '}
                            <span className="text-[var(--text-main)]">
                              {new Date(batch.estimatedArrival).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        ) : (
                          <span>Belum Dijadwalkan</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleOpenDetail(batch)}
                          className="btn btn-secondary py-1 px-2.5 text-xs font-medium"
                        >
                          👁️ Manifes & Aksi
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
              Menampilkan {Math.min(total, (page - 1) * limit + 1)} - {Math.min(total, page * limit)} dari {total} batch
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
          MODAL 1: FORM BUAT BATCH PENGIRIMAN BARU
         ===================================================================== */}
      <ModalPortal isOpen={isCreateOpen} onClose={() => !submitting && setIsCreateOpen(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <div>
              <h2 className="text-lg font-bold">Buat Batch Pengiriman Armada & Sopir</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Alokasi armada kendaraan dan sopir untuk mengantarkan transfer barang ke outlet-outlet cabang.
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Gudang Sumber (DC) *
                </label>
                <select
                  value={formSourceWhId}
                  onChange={(e) => {
                    setFormSourceWhId(e.target.value);
                    loadAvailableTransfers(e.target.value);
                  }}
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
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Tipe Armada Kendaraan *
                </label>
                <select
                  value={formVehicleType}
                  onChange={(e) => setFormVehicleType(e.target.value)}
                  className="input w-full text-xs font-medium"
                >
                  <option value="Truk Box CDE">Truk Box CDE (4 Roda)</option>
                  <option value="Grand Max Blind Van">Grand Max Blind Van</option>
                  <option value="Pick Up Box">Pick Up Box</option>
                  <option value="Truk Box CDD">Truk Box CDD (6 Roda)</option>
                  <option value="Truk Fuso">Truk Fuso</option>
                  <option value="Motor Roda 3">Motor Roda 3 / Kurir Instan</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Nomor Polisi / Plat Kendaraan *
                </label>
                <input
                  type="text"
                  value={formVehicleNumber}
                  onChange={(e) => setFormVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="Contoh: B 9481 PXZ"
                  className="input w-full text-xs font-mono font-bold tracking-wider uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Nama Sopir / Pengemudi *
                </label>
                <input
                  type="text"
                  value={formDriverName}
                  onChange={(e) => setFormDriverName(e.target.value)}
                  placeholder="Nama lengkap sopir..."
                  className="input w-full text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  No. Telepon / WhatsApp Sopir
                </label>
                <input
                  type="text"
                  value={formDriverPhone}
                  onChange={(e) => setFormDriverPhone(e.target.value)}
                  placeholder="081234567890"
                  className="input w-full text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Nama Kernet / Helper (Opsional)
                </label>
                <input
                  type="text"
                  value={formHelperName}
                  onChange={(e) => setFormHelperName(e.target.value)}
                  placeholder="Nama asisten / kernet..."
                  className="input w-full text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Estimasi Waktu Tiba (ETA)
                </label>
                <input
                  type="datetime-local"
                  value={formEta}
                  onChange={(e) => setFormEta(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Catatan Rute / Instruksi Pengiriman
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Contoh: Rute Jakarta Selatan - BSD..."
                  className="input w-full text-xs"
                />
              </div>
            </div>

            {/* Transfer OUT Selection */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                  <span>📦 Pilih Dokumen Transfer OUT untuk Dimasukkan ke Rute Ini:</span>
                  <span className="badge badge-primary text-xs">{formInitialTransferIds.length} Dipilih</span>
                </label>
              </div>

              {availableTransfers.length === 0 ? (
                <div className="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-center text-[var(--text-muted)]">
                  Tidak ada dokumen Transfer OUT berstatus SIAP KIRIM (*READY_TO_DISPATCH*) yang belum masuk batch pada gudang ini.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto border border-[var(--border-subtle)] rounded-lg divide-y divide-[var(--border-subtle)]">
                  {availableTransfers.map((t) => {
                    const isChecked = formInitialTransferIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className={`p-3 flex items-center justify-between text-xs cursor-pointer hover:bg-[var(--bg-surface)] transition-colors ${
                          isChecked ? 'bg-blue-50/20 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setFormInitialTransferIds((prev) => [...prev, t.id]);
                              } else {
                                setFormInitialTransferIds((prev) => prev.filter((id) => id !== t.id));
                              }
                            }}
                            className="checkbox"
                          />
                          <div>
                            <span className="font-mono font-bold text-[var(--brand-ocean)]">{t.transferNumber}</span>
                            <span className="text-[var(--text-muted)] ml-2">
                              Tujuan: <b className="text-[var(--text-main)]">{t.toWarehouse?.name}</b>
                            </span>
                          </div>
                        </div>
                        <div className="text-[var(--text-muted)] text-[11px]">
                          {t.lines?.length || 0} Item
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <button
              disabled={submitting}
              onClick={() => setIsCreateOpen(false)}
              className="btn btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              disabled={submitting}
              onClick={handleSubmitBatch}
              className="btn btn-primary text-xs font-bold px-4 shadow-sm"
            >
              {submitting ? 'Memproses...' : '✓ Simpan Batch Pengiriman'}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* =====================================================================
          MODAL 2: DETAIL BATCH, MANIFEST & DISPATCH ACTION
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
                    {detailItem.batchNumber}
                  </span>
                  {renderStatusBadge(detailItem.status)}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Gudang DC: <span className="font-medium text-[var(--text-main)]">{detailItem.sourceWarehouse?.name}</span> • Dibuat: {new Date(detailItem.createdAt).toLocaleString('id-ID')}
                </p>
              </div>
              <button onClick={() => setIsDetailOpen(false)} className="text-[var(--text-muted)] hover:text-[var(--text-main)] text-xl font-bold p-1">
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {/* Fleet & Driver KPI Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs">
                <div>
                  <div className="text-[var(--text-muted)]">Unit Kendaraan</div>
                  <div className="font-mono font-bold text-sm text-[var(--text-main)] mt-0.5">{detailItem.vehicleNumber}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{detailItem.vehicleType}</div>
                </div>

                <div>
                  <div className="text-[var(--text-muted)]">Sopir / Driver</div>
                  <div className="font-bold text-sm text-[var(--text-main)] mt-0.5">{detailItem.driverName}</div>
                  <div className="text-[11px] text-[var(--text-muted)] font-mono">{detailItem.driverPhone || 'No telp -'}</div>
                </div>

                <div>
                  <div className="text-[var(--text-muted)]">Waktu Keberangkatan</div>
                  <div className="font-semibold text-sm text-[var(--text-main)] mt-0.5">
                    {detailItem.departureTime ? new Date(detailItem.departureTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'Belum Berangkat'}
                  </div>
                  {detailItem.dispatchedBy && (
                    <div className="text-[11px] text-[var(--text-muted)]">Oleh: {detailItem.dispatchedBy.displayName}</div>
                  )}
                </div>

                <div>
                  <div className="text-[var(--text-muted)]">Muatan Surat Jalan</div>
                  <div className="font-bold text-sm text-[var(--brand-ocean)] mt-0.5">
                    {detailItem.transfers?.length || 0} Dokumen OUT
                  </div>
                </div>
              </div>

              {/* Manifest Transfer OUT Documents List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <span>📋 Manifes Surat Jalan Transfer OUT dalam Batch Ini</span>
                  </h3>
                  {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                    <button
                      onClick={handleOpenAddTransfers}
                      className="btn btn-secondary py-1 px-3 text-xs font-medium"
                    >
                      + Tambah Dokumen Transfer OUT
                    </button>
                  )}
                </div>

                {(!detailItem.transfers || detailItem.transfers.length === 0) ? (
                  <div className="p-6 text-center text-xs text-[var(--text-muted)] border border-dashed rounded-lg">
                    Batch ini belum memiliki dokumen Transfer OUT. Klik "+ Tambah Dokumen Transfer OUT" di atas untuk memasukkan muatan.
                  </div>
                ) : (
                  <div className="border border-[var(--border-subtle)] rounded-lg overflow-hidden">
                    <table className="table w-full text-left text-xs">
                      <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        <tr>
                          <th className="py-2.5 px-3">No. Transfer OUT</th>
                          <th className="py-2.5 px-3">Tujuan (Toko/Outlet)</th>
                          <th className="py-2.5 px-3">Permintaan Asal</th>
                          <th className="py-2.5 px-3 text-center">Total Item</th>
                          <th className="py-2.5 px-3">Status</th>
                          {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                            <th className="py-2.5 px-3 text-right">Aksi</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {detailItem.transfers.map((t) => (
                          <tr key={t.id} className="hover:bg-[var(--bg-surface)]">
                            <td className="py-2.5 px-3 font-mono font-bold text-[var(--brand-ocean)]">
                              {t.transferNumber}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[var(--text-main)]">
                              {t.toWarehouse?.name}
                            </td>
                            <td className="py-2.5 px-3 text-[var(--text-muted)]">
                              {t.requisition?.requisitionNumber || 'Transfer Manual'}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold">
                              {t.lines?.length || 0} SKU
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={`badge ${t.status === 'RECEIVED' ? 'badge-success' : 'badge-warning'} text-[11px]`}>
                                {t.status}
                              </span>
                            </td>
                            {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  onClick={() => handleRemoveTransfer(t.id)}
                                  className="text-red-500 hover:text-red-700 font-semibold p-1"
                                  title="Keluarkan dari batch"
                                >
                                  ✕ Lepas
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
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

              <div className="flex items-center gap-2">
                {/* Print Manifest button */}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn btn-secondary text-xs font-medium"
                >
                  🖨️ Cetak Manifes Jalan (A4)
                </button>

                {/* Dispatch Batch Action */}
                {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                  <button
                    disabled={submitting || !detailItem.transfers?.length}
                    onClick={handleDispatchBatch}
                    className="btn btn-primary text-xs font-bold px-4 shadow-sm"
                  >
                    🚀 Kirim Armada (Dispatch Sekaligus)
                  </button>
                )}

                {/* Complete Batch Action */}
                {detailItem.status === 'IN_TRANSIT' && (
                  <button
                    disabled={submitting}
                    onClick={handleCompleteBatch}
                    className="btn btn-success text-xs font-bold px-4 shadow-sm"
                  >
                    ✓ Selesaikan Perjalanan Batch
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* =====================================================================
          SUB-MODAL: TAMBAH DOKUMEN TRANSFER OUT KE BATCH
         ===================================================================== */}
      <ModalPortal isOpen={isAddTransferModalOpen} onClose={() => setIsAddTransferModalOpen(false)}>
        <div
          className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-[var(--text-main)] animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b pb-3 border-[var(--border-subtle)]">
            <h3 className="font-bold text-base">Tambah Dokumen Transfer ke Batch</h3>
            <button onClick={() => setIsAddTransferModalOpen(false)} className="text-xl font-bold p-1">
              ✕
            </button>
          </div>

          <p className="text-xs text-[var(--text-muted)]">
            Centang dokumen Transfer OUT yang ingin dimasukkan ke dalam rute armada ini:
          </p>

          {availableTransfers.length === 0 ? (
            <div className="p-4 rounded-lg bg-[var(--bg-surface)] text-xs text-center text-[var(--text-muted)]">
              Tidak ada dokumen Transfer OUT siap kirim yang tersedia.
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-subtle)] border rounded-lg">
              {availableTransfers.map((t) => {
                const isChecked = selectedTransferIdsToAdd.includes(t.id);
                return (
                  <label
                    key={t.id}
                    className={`p-3 flex items-center justify-between text-xs cursor-pointer hover:bg-[var(--bg-surface)] ${
                      isChecked ? 'bg-blue-50/20 dark:bg-blue-950/20' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedTransferIdsToAdd((prev) => [...prev, t.id]);
                          } else {
                            setSelectedTransferIdsToAdd((prev) => prev.filter((id) => id !== t.id));
                          }
                        }}
                        className="checkbox"
                      />
                      <div>
                        <div className="font-mono font-bold text-[var(--brand-ocean)]">{t.transferNumber}</div>
                        <div className="text-[var(--text-muted)]">Tujuan: {t.toWarehouse?.name}</div>
                      </div>
                    </div>
                    <div className="text-[var(--text-muted)] font-medium">
                      {t.lines?.length || 0} SKU
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button onClick={() => setIsAddTransferModalOpen(false)} className="btn btn-secondary text-xs">
              Batal
            </button>
            <button
              disabled={submitting || selectedTransferIdsToAdd.length === 0}
              onClick={handleConfirmAssignTransfers}
              className="btn btn-primary text-xs font-bold px-4"
            >
              Tambahkan {selectedTransferIdsToAdd.length} Dokumen
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
