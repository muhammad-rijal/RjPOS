'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ActionMenu } from '@/components/common/ActionMenu';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useI18n } from '@/lib/i18n';

interface TransferSummary {
  id: string;
  transferNumber: string;
  direction: 'OUT' | 'IN';
  status: string;
  deliveryFailed?: boolean;
  toWarehouseId?: string;
  toWarehouse: {
    id: string;
    name: string;
    code: string;
    outlet?: { id: string; name: string; code: string } | null;
  };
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
  sourceWarehouse: {
    id: string;
    name: string;
    code: string;
    outlet?: { id: string; name: string; code: string } | null;
  };
  createdBy: { id: string; displayName: string };
  dispatchedBy?: { id: string; displayName: string } | null;
  transfers: TransferSummary[];
}

export default function DeliveryBatchesPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, activeWarehouse, selectedOutletIds } = useAuth();

  const [loading, setLoading] = useState(true);
  const [batches, setBatches] = useState<DeliveryBatch[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Master data
  const [outlets, setOutlets] = useState<any[]>([]);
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
  const [formSourceOutletId, setFormSourceOutletId] = useState('');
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

  // Confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant?: 'primary' | 'danger' | 'warning' | 'success';
    confirmLabel?: string;
    onConfirm: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Load master data
  const loadWarehouses = useCallback(async () => {
    try {
      const [whsRes, outletsRes] = await Promise.all([
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
      ]);

      const fetchedWhs = whsRes || [];
      let fetchedOutlets = outletsRes || [];
      const whMap = new Map<string, any>();
      fetchedOutlets.forEach((o: any) => {
        if (Array.isArray(o.warehouses)) {
          o.warehouses.forEach((w: any) => whMap.set(w.id, { ...w, outletId: w.outletId || o.id }));
        }
      });
      fetchedWhs.forEach((w: any) => whMap.set(w.id, w));
      const allWhs = Array.from(whMap.values());

      if (fetchedOutlets.length === 0 && allWhs.length > 0) {
        const map = new Map<string, any>();
        allWhs.forEach((w: any) => {
          if (w.outlet) map.set(w.outlet.id, w.outlet);
        });
        fetchedOutlets = Array.from(map.values());
      }

      setWarehouses(allWhs);
      setOutlets(fetchedOutlets);
      const targetOutletId = activeOutlet?.id || fetchedOutlets[0]?.id || '';
      const outletWhs = allWhs.filter((w: any) => (w.outletId || w.outlet?.id) === targetOutletId);
      const defaultWh =
        (activeWarehouse?.id && outletWhs.find((w: any) => w.id === activeWarehouse.id)) ||
        outletWhs.find((w: any) => Boolean(w.isDistributionCenter)) ||
        outletWhs[0];
      if (targetOutletId) {
        setFormSourceOutletId(targetOutletId);
        setFormSourceWhId(defaultWh?.id || '');
      }
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat daftar gudang', 'error');
    }
  }, [activeOutlet?.id, activeWarehouse?.id, showToast]);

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
  }, [fetchBatches, activeOutlet?.id, selectedOutletIds]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setIsCreateOpen(false);
      loadWarehouses();
      fetchBatches();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [loadWarehouses, fetchBatches]);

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
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast('Silakan pilih cabang outlet aktif spesifik pada Header sebelum membuat Batch Pengiriman.', 'error');
      return;
    }
    const initialOutletId = activeOutlet?.id || outlets[0]?.id || '';
    const outletWhs = warehouses.filter((w) => (w.outletId || w.outlet?.id) === initialOutletId);
    const preferredWh =
      (activeWarehouse?.id && outletWhs.find((w) => w.id === activeWarehouse.id)) ||
      outletWhs.find((w) => Boolean(w.isDistributionCenter)) ||
      outletWhs[0];
    const initialWhId = preferredWh?.id || '';

    setFormSourceOutletId(initialOutletId);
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
    } else {
      setAvailableTransfers([]);
    }
    setIsCreateOpen(true);
  };

  // Submit Create Batch
  const handleSubmitBatch = async () => {
    if (!formSourceOutletId || !formSourceWhId) {
      showToast('Pilih outlet dan gudang sumber (DC).', 'warning');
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
  const handleDispatchBatch = () => {
    if (!detailItem) return;
    if (!detailItem.transfers || detailItem.transfers.length === 0) {
      showToast('Batch wajib berisi minimal 1 dokumen transfer sebelum dikirim.', 'warning');
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Konfirmasi Keberangkatan Armada Batch',
      message: `Konfirmasi pengiriman armada ${detailItem.vehicleNumber} (${detailItem.driverName})?\n\nSemua ${detailItem.transfers.length} dokumen transfer OUT akan otomatis di-dispatch dan stok DC akan terpotong secara serentak.`,
      variant: 'primary',
      confirmLabel: '🚀 Ya, Kirim Sekarang',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await api.post(`/inventory/delivery-batches/${detailItem.id}/dispatch`);
          showToast(`Batch ${detailItem.batchNumber} berhasil dikirim! Seluruh transfer sekarang IN_TRANSIT.`, 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));

          const refreshed = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${detailItem.id}`);
          setDetailItem(refreshed);
          fetchBatches();
        } catch (err: any) {
          showToast(err.message || 'Gagal mengirim armada batch', 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  // Complete Batch
  const handleCompleteBatch = () => {
    if (!detailItem) return;
    setConfirmModal({
      isOpen: true,
      title: 'Selesaikan Perjalanan Pengiriman',
      message: `Selesaikan perjalanan pengiriman untuk batch ${detailItem.batchNumber}? Status batch akan berubah menjadi COMPLETED.`,
      variant: 'success',
      confirmLabel: '✓ Ya, Selesaikan Batch',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await api.post(`/inventory/delivery-batches/${detailItem.id}/complete`);
          showToast(`Perjalanan batch ${detailItem.batchNumber} selesai.`, 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));

          const refreshed = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${detailItem.id}`);
          setDetailItem(refreshed);
          fetchBatches();
        } catch (err: any) {
          showToast(err.message || 'Gagal menyelesaikan batch', 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  // Quick row action helpers
  const handleRowDispatch = (batch: DeliveryBatch) => {
    if (!batch.transfers || batch.transfers.length === 0) {
      showToast('Batch wajib berisi minimal 1 dokumen transfer sebelum dikirim.', 'warning');
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: 'Konfirmasi Keberangkatan Armada Batch',
      message: `Konfirmasi kirim (dispatch) armada ${batch.vehicleNumber} (${batch.driverName})?\n\nSemua ${batch.transfers.length} dokumen transfer OUT akan otomatis di-dispatch dan memotong stok gudang DC.`,
      variant: 'primary',
      confirmLabel: '🚀 Ya, Kirim Sekarang',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await api.post(`/inventory/delivery-batches/${batch.id}/dispatch`);
          showToast(`Batch ${batch.batchNumber} berhasil diberangkatkan! Seluruh transfer kini IN_TRANSIT.`, 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          fetchBatches();
        } catch (err: any) {
          showToast(err.message || 'Gagal mengirim armada batch', 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const handleRowComplete = (batch: DeliveryBatch) => {
    setConfirmModal({
      isOpen: true,
      title: 'Selesaikan Perjalanan Pengiriman',
      message: `Selesaikan perjalanan pengiriman armada batch ${batch.batchNumber}?`,
      variant: 'success',
      confirmLabel: '✓ Ya, Selesaikan Batch',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await api.post(`/inventory/delivery-batches/${batch.id}/complete`);
          showToast(`Perjalanan batch ${batch.batchNumber} selesai.`, 'success');
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          fetchBatches();
        } catch (err: any) {
          showToast(err.message || 'Gagal menyelesaikan batch', 'error');
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const handleRowAddTransfers = async (batch: DeliveryBatch) => {
    try {
      const full = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${batch.id}`);
      setDetailItem(full);
      setSelectedTransferIdsToAdd([]);
      await loadAvailableTransfers(full.sourceWarehouseId);
      setIsAddTransferModalOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat batch', 'error');
    }
  };

  const handleRowPrint = async (batch: DeliveryBatch) => {
    try {
      const full = await api.get<DeliveryBatch>(`/inventory/delivery-batches/${batch.id}`);
      setDetailItem(full);
      setIsDetailOpen(true);
      setTimeout(() => {
        window.print();
      }, 300);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat batch', 'error');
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
        return <span className="badge badge-primary font-medium animate-pulse">🚚 Dalam Perjalanan</span>;
      case 'COMPLETED':
        return <span className="badge badge-success font-medium">✓ Selesai Terkirim</span>;
      case 'CANCELLED':
        return <span className="badge badge-danger">Dibatalkan</span>;
      default:
        return <span className="badge badge-outline">{status}</span>;
    }
  };

  // Computed KPIs
  const totalReady = batches.filter((b) => ['DRAFT', 'READY_TO_DISPATCH'].includes(b.status)).length;
  const totalInTransit = batches.filter((b) => b.status === 'IN_TRANSIT').length;
  const totalCompleted = batches.filter((b) => b.status === 'COMPLETED').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>Inventori & Pergudangan</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>Batch Pengiriman Armada</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Manajemen Batch Pengiriman Armada & Sopir
            </h1>
            <span className="badge badge-primary" style={{ fontSize: '11px' }}>
              Logistik DC
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
            Pengelompokan rute pengiriman dokumen Transfer OUT ke berbagai outlet cabang dalam satu unit armada kendaraan dan sopir.
          </p>
        </div>

        <div className="page-header-actions">
          <Link href="/inventory/transfers" className="btn btn-secondary">
            ⇄ Dokumen Transfer
          </Link>
          <Link href="/inventory/requisitions" className="btn btn-secondary">
            📋 Permintaan Toko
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
            <span>+ Buat Batch Pengiriman Baru</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="kpi-grid">
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.05em' }}>
              Total Batch Armada
            </span>
            <span style={{ fontSize: '16px' }}>📋</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '6px' }}>
            {total}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
            {batches.length} batch terdaftar pada filter ini
          </div>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--warning-text, #f59e0b)', fontWeight: 700, letterSpacing: '0.05em' }}>
              📦 Siap Berangkat / Muat
            </span>
            <span style={{ fontSize: '16px' }}>⏳</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--warning-text, #f59e0b)', marginTop: '6px' }}>
            {totalReady}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Draft & persiapan manifes muatan
          </div>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--brand-ocean)', fontWeight: 700, letterSpacing: '0.05em' }}>
              🚚 Sedang di Jalan (In Transit)
            </span>
            <span style={{ fontSize: '16px' }}>🚚</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '6px' }}>
            {totalInTransit}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Armada sedang kirim ke outlet cabang
          </div>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--success-text, #10b981)', fontWeight: 700, letterSpacing: '0.05em' }}>
              ✓ Selesai Terkirim
            </span>
            <span style={{ fontSize: '16px' }}>✓</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--success-text, #10b981)', marginTop: '6px' }}>
            {totalCompleted}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Seluruh surat jalan tuntas diterima
          </div>
        </div>
      </div>

      {/* Filter Card */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 260px' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={locale === 'id' ? '🔍 Cari nomor batch (BATCH), nomor plat polisi, nama pengemudi / sopir...' : '🔍 Search batch number (BATCH), license plate, driver name...'}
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
              <option value="ALL">{locale === 'id' ? 'Semua Status Pengiriman' : 'All Shipping Status'}</option>
              <option value="DRAFT">Draft / Persiapan Muat</option>
              <option value="READY_TO_DISPATCH">Siap Berangkat</option>
              <option value="IN_TRANSIT">🚚 Dalam Perjalanan</option>
              <option value="COMPLETED">✓ Selesai Terkirim</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => fetchBatches()}
            className="btn btn-secondary btn-sm"
          >
            🔄 Muat Ulang
          </button>
        </div>
      </div>

      {/* Batches Table Container */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'Nomor Batch' : 'Batch Number'}</th>
              <th>{locale === 'id' ? 'DC Asal' : 'Origin DC'}</th>
              <th>{locale === 'id' ? 'Unit Armada & Plat Polisi' : 'Fleet & Plate No.'}</th>
              <th>{locale === 'id' ? 'Sopir / Pengemudi' : 'Driver'}</th>
              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Dokumen & Toko' : 'Documents & Stores'}</th>
              <th>{locale === 'id' ? 'Status Pengiriman' : 'Shipment Status'}</th>
              <th>{locale === 'id' ? 'Jadwal Keberangkatan' : 'Departure Schedule'}</th>
              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '28px', marginBottom: '8px', animation: 'spin 1.5s infinite linear' }}>🔄</div>
                  <p style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '13px', margin: 0 }}>
                    Memuat daftar batch armada pengiriman...
                  </p>
                </td>
              </tr>
            ) : batches.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '36px', marginBottom: '8px' }}>🚚</div>
                  <p style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '14px', marginBottom: '4px' }}>
                    Belum ada batch pengiriman armada
                  </p>
                  <p style={{ fontSize: '12px', margin: 0, color: 'var(--text-muted)' }}>
                    Klik "+ Buat Batch Pengiriman Baru" di atas untuk mengelompokkan dokumen jalan transfer ke satu armada kendaraan.
                  </p>
                </td>
              </tr>
            ) : (
              batches.map((batch) => {
                return (
                  <tr
                    key={batch.id}
                    onClick={() => handleOpenDetail(batch)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                        {batch.batchNumber}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--text-main)', fontSize: '13px', display: 'block' }}>
                        {batch.sourceWarehouse?.name || '-'}
                      </strong>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {batch.sourceWarehouse?.code || '-'}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>
                        {batch.vehicleNumber}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {batch.vehicleType}
                      </div>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--text-main)', fontSize: '13px', display: 'block' }}>
                        {batch.driverName}
                      </strong>
                      {batch.driverPhone && (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {batch.driverPhone}
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="badge badge-primary" style={{ fontSize: '11px', fontWeight: 700 }}>
                        {batch.transfers?.length || 0} Surat Jalan
                      </span>
                    </td>
                    <td>{renderStatusBadge(batch.status)}</td>
                    <td>
                      {batch.departureTime ? (
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Berangkat: </span>
                          <strong style={{ color: 'var(--text-main)', fontSize: '12px' }}>
                            {new Date(batch.departureTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </strong>
                        </div>
                      ) : batch.estimatedArrival ? (
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>ETA: </span>
                          <span style={{ color: 'var(--text-main)', fontSize: '12px' }}>
                            {new Date(batch.estimatedArrival).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '11px', fontStyle: 'italic' }}>
                          Belum Dijadwalkan
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <ActionMenu
                        size="sm"
                        align="right"
                        actions={[
                          {
                            label: 'Detail & Manifes Jalan',
                            icon: <span>👁️</span>,
                            onClick: () => handleOpenDetail(batch),
                          },
                          ...(['DRAFT', 'READY_TO_DISPATCH'].includes(batch.status) ? [{
                            label: 'Tambah Dokumen Transfer OUT',
                            icon: <span>➕</span>,
                            onClick: () => handleRowAddTransfers(batch),
                          }] : []),
                          ...(['DRAFT', 'READY_TO_DISPATCH'].includes(batch.status) ? [{
                            label: 'Kirim Armada (Dispatch OUT)',
                            icon: <span>🚀</span>,
                            variant: 'primary' as const,
                            onClick: () => handleRowDispatch(batch),
                          }] : []),
                          ...(batch.status === 'IN_TRANSIT' ? [{
                            label: 'Selesaikan Pengiriman',
                            icon: <span>✓</span>,
                            variant: 'success' as const,
                            onClick: () => handleRowComplete(batch),
                          }] : []),
                          {
                            label: 'Cetak Manifes Jalan (A4)',
                            icon: <span>🖨️</span>,
                            onClick: () => handleRowPrint(batch),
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
          itemLabel="batch"
        />
      </div>

      {/* =====================================================================
          MODAL 1: FORM BUAT BATCH PENGIRIMAN BARU
         ===================================================================== */}
      <ModalPortal isOpen={isCreateOpen} onClose={() => !submitting && setIsCreateOpen(false)}>
        <div
          className="modal-card modal-card-lg"
          style={{
            width: '100%',
            maxWidth: '820px',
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
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                Buat Batch Pengiriman Armada & Sopir
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                Alokasi armada kendaraan dan sopir untuk mengantarkan transfer barang ke outlet-outlet cabang.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsCreateOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 12px', minHeight: 'unset', height: '32px' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px', flex: 1 }}>
            {/* Origin Outlet & Warehouse Card */}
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                <span>🏢 Lokasi Asal Pengiriman (Outlet & Gudang DC)</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Outlet Sumber (Mengikuti Header Aktif) *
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
                      🏬 {outlets.find((o) => o.id === formSourceOutletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                      🔒 Otomatis
                    </span>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Gudang Sumber (DC / Cabang Aktif) *
                  </label>
                  <select
                    value={formSourceWhId}
                    onChange={(e) => {
                      const nextWhId = e.target.value;
                      setFormSourceWhId(nextWhId);
                      setFormInitialTransferIds([]);
                      if (nextWhId) {
                        loadAvailableTransfers(nextWhId);
                      } else {
                        setAvailableTransfers([]);
                      }
                    }}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                    disabled={!formSourceOutletId}
                  >
                    {warehouses.filter((w) => (w.outletId || w.outlet?.id) === formSourceOutletId).length === 0 ? (
                      <option value="">-- Tidak ada gudang di outlet ini --</option>
                    ) : (
                      warehouses
                        .filter((w) => (w.outletId || w.outlet?.id) === formSourceOutletId)
                        .map((wh) => (
                          <option key={wh.id} value={wh.id}>
                            {wh.name} ({wh.code})
                          </option>
                        ))
                    )}
                  </select>
                </div>
              </div>
            </div>

            {/* Armada & Driver Details Card */}
            <div
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>
                <span>🚚 Identitas Armada & Pengemudi</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Tipe Armada Kendaraan *
                  </label>
                  <select
                    value={formVehicleType}
                    onChange={(e) => setFormVehicleType(e.target.value)}
                    className="form-select"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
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
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Nomor Polisi / Plat Kendaraan *
                  </label>
                  <input
                    type="text"
                    value={formVehicleNumber}
                    onChange={(e) => setFormVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="Contoh: B 9481 PXZ"
                    className="form-input"
                    style={{ width: '100%', fontSize: '13px', fontFamily: 'var(--font-mono)', fontWeight: 700, letterSpacing: '0.05em' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Nama Sopir / Pengemudi *
                  </label>
                  <input
                    type="text"
                    value={formDriverName}
                    onChange={(e) => setFormDriverName(e.target.value)}
                    placeholder="Nama lengkap sopir..."
                    className="form-input"
                    style={{ width: '100%', fontSize: '13px', fontWeight: 600 }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    No. Telepon / WhatsApp Sopir
                  </label>
                  <input
                    type="text"
                    value={formDriverPhone}
                    onChange={(e) => setFormDriverPhone(e.target.value)}
                    placeholder="081234567890"
                    className="form-input"
                    style={{ width: '100%', fontSize: '13px', fontFamily: 'var(--font-mono)' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Nama Kernet / Helper (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formHelperName}
                    onChange={(e) => setFormHelperName(e.target.value)}
                    placeholder="Nama asisten / kernet..."
                    className="form-input"
                    style={{ width: '100%', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Estimasi Waktu Tiba (ETA)
                  </label>
                  <input
                    type="datetime-local"
                    value={formEta}
                    onChange={(e) => setFormEta(e.target.value)}
                    className="form-input"
                    style={{ width: '100%', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                  Catatan Rute / Instruksi Pengiriman
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Contoh: Rute Jakarta Selatan - BSD..."
                  className="form-input"
                  style={{ width: '100%', fontSize: '13px' }}
                />
              </div>
            </div>

            {/* Transfer OUT Selection Card */}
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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ fontSize: '13px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                  <span>📦 Muatan Dokumen Transfer OUT Siap Kirim</span>
                  <span className="badge badge-primary" style={{ fontSize: '11px' }}>{formInitialTransferIds.length} Dipilih</span>
                </label>
              </div>

              {availableTransfers.length === 0 ? (
                <div
                  style={{
                    padding: '20px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface)',
                    border: '1px dashed var(--border-subtle)',
                    fontSize: '12.5px',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  Tidak ada dokumen Transfer OUT berstatus SIAP KIRIM (<i>READY_TO_DISPATCH</i>) pada gudang ini.
                </div>
              ) : (
                <div
                  style={{
                    maxHeight: '220px',
                    overflowY: 'auto',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  {availableTransfers.map((t) => {
                    const isChecked = formInitialTransferIds.includes(t.id);
                    const toOutletName = t.toWarehouse?.outlet?.name || warehouses.find((w) => w.id === t.toWarehouseId)?.outlet?.name;
                    return (
                      <label
                        key={t.id}
                        style={{
                          padding: '12px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '12.5px',
                          cursor: 'pointer',
                          borderBottom: '1px solid var(--border-subtle)',
                          background: isChecked ? 'var(--brand-gradient-subtle)' : 'transparent',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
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
                          />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                                {t.transferNumber}
                              </span>
                              {t.requisition?.requisitionNumber && (
                                <span className="badge" style={{ fontSize: '10px' }}>
                                  Req: {t.requisition.requisitionNumber}
                                </span>
                              )}
                            </div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '11.5px', marginTop: '2px' }}>
                              Tujuan: <b style={{ color: 'var(--text-main)' }}>{toOutletName ? `${toOutletName} — ` : ''}{t.toWarehouse?.name}</b>
                            </div>
                          </div>
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '11.5px', fontWeight: 600 }}>
                          {t.lines?.length || 0} SKU
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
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
              onClick={() => setIsCreateOpen(false)}
              className="btn btn-secondary"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitBatch}
              className="btn btn-primary"
              style={{ fontWeight: 700 }}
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
            className="modal-card modal-card-lg"
            style={{
              width: '100%',
              maxWidth: '920px',
              maxHeight: '92vh',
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
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                    {detailItem.batchNumber}
                  </span>
                  {renderStatusBadge(detailItem.status)}
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                  Asal Pengiriman: <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{detailItem.sourceWarehouse?.outlet?.name ? `${detailItem.sourceWarehouse.outlet.name} — ` : ''}{detailItem.sourceWarehouse?.name}</span> • Dibuat: {new Date(detailItem.createdAt).toLocaleString('id-ID')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-ghost btn-sm"
                style={{ padding: '6px 12px', minHeight: 'unset', height: '32px' }}
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="no-print" style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px', flex: 1 }}>
              {/* Fleet & Driver KPI Card */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '16px',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '12.5px',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 600 }}>Unit Kendaraan</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '14px', color: 'var(--text-main)', marginTop: '2px' }}>
                    {detailItem.vehicleNumber}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{detailItem.vehicleType}</div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 600 }}>Sopir / Driver</div>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', marginTop: '2px' }}>{detailItem.driverName}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{detailItem.driverPhone || 'No telp -'}</div>
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 600 }}>Waktu Keberangkatan</div>
                  <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-main)', marginTop: '2px' }}>
                    {detailItem.departureTime ? new Date(detailItem.departureTime).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'Belum Berangkat'}
                  </div>
                  {detailItem.dispatchedBy && (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Oleh: {detailItem.dispatchedBy.displayName}</div>
                  )}
                </div>

                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', fontWeight: 600 }}>Muatan Surat Jalan</div>
                  <div style={{ fontWeight: 800, fontSize: '14px', color: 'var(--brand-ocean)', marginTop: '2px' }}>
                    {detailItem.transfers?.length || 0} Dokumen OUT
                  </div>
                </div>
              </div>

              {/* Manifest Transfer OUT Documents List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <h3 style={{ fontSize: '14px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>📋 Manifes Surat Jalan Transfer OUT dalam Batch Ini</span>
                  </h3>
                  {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                    <button
                      type="button"
                      onClick={handleOpenAddTransfers}
                      className="btn btn-secondary btn-sm"
                    >
                      + Tambah Dokumen Transfer OUT
                    </button>
                  )}
                </div>

                {(!detailItem.transfers || detailItem.transfers.length === 0) ? (
                  <div
                    style={{
                      padding: '24px',
                      textAlign: 'center',
                      fontSize: '12.5px',
                      color: 'var(--text-muted)',
                      border: '1px dashed var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    Batch ini belum memiliki dokumen Transfer OUT. Klik "+ Tambah Dokumen Transfer OUT" di atas untuk memasukkan muatan.
                  </div>
                ) : (
                  <div className="table-container" style={{ margin: 0 }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'No. Transfer OUT' : 'Transfer OUT #'}</th>
                          <th>{locale === 'id' ? 'Outlet Tujuan' : 'Destination Outlet'}</th>
                          <th>{locale === 'id' ? 'Gudang Tujuan' : 'Destination Warehouse'}</th>
                          <th>{locale === 'id' ? 'Permintaan Asal' : 'Requisition Ref'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Total Item' : 'Total Items'}</th>
                          <th>Status</th>
                          {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {detailItem.transfers.map((t) => {
                          const toOutlet = t.toWarehouse?.outlet?.name || warehouses.find((w) => w.id === t.toWarehouse?.id)?.outlet?.name || '-';
                          return (
                            <tr key={t.id}>
                              <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                                {t.transferNumber}
                              </td>
                              <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                                {toOutlet}
                              </td>
                              <td style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                                {t.toWarehouse?.name || '-'}
                              </td>
                              <td style={{ color: 'var(--text-muted)' }}>
                                {t.requisition?.requisitionNumber || 'Transfer Manual'}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: 800 }}>
                                {t.lines?.length || 0} SKU
                              </td>
                              <td>
                                <span
                                  className="badge"
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    background: t.status === 'RECEIVED' ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                                    color: t.status === 'RECEIVED' ? 'var(--color-success-text)' : 'var(--color-warning-text)',
                                  }}
                                >
                                  {t.status}
                                </span>
                              </td>
                              {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                                <td style={{ textAlign: 'right' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTransfer(t.id)}
                                    className="btn btn-ghost btn-sm"
                                    style={{ color: 'var(--color-danger-text)', padding: '4px 8px', height: '28px', minHeight: 'unset', fontSize: '11px' }}
                                    title="Keluarkan dari batch"
                                  >
                                    ✕ Lepas
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* DEDICATED OFFICIAL A4 DELIVERY MANIFEST / SURAT JALAN (PRINT ONLY) */}
            <div className="printable-a4 print-only" style={{ display: 'none', background: '#ffffff', color: '#000000', padding: '16px' }}>
              {/* Kop Surat Logistik */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2.5px solid #000', paddingBottom: '10px', marginBottom: '14px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: 900, margin: '0 0 2px', textTransform: 'uppercase' }}>
                    {detailItem.sourceWarehouse?.outlet?.name || 'PUSAT DISTRIBUSI LOGISTIK'}
                  </h2>
                  <p style={{ margin: 0, fontSize: '9pt', color: '#475569' }}>
                    Gudang Pengirim: <b>{detailItem.sourceWarehouse?.name}</b>
                  </p>
                  <p style={{ margin: 0, fontSize: '8.5pt', color: '#64748b' }}>
                    Waktu Cetak: {new Date().toLocaleString('id-ID')}
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '17px', fontWeight: 900, letterSpacing: '0.5px' }}>
                    SURAT JALAN & MANIFES PENGIRIMAN
                  </div>
                  <div style={{ fontSize: '11pt', fontWeight: 700, fontFamily: 'monospace', marginTop: '2px' }}>
                    BATCH #{detailItem.batchNumber}
                  </div>
                  <div style={{ fontSize: '8.5pt', color: '#64748b', marginTop: '2px' }}>
                    Status: <b style={{ textTransform: 'uppercase' }}>{detailItem.status}</b>
                  </div>
                </div>
              </div>

              {/* Info Armada & Pengemudi */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '8.5pt', marginBottom: '14px' }}>
                <div>
                  <span style={{ color: '#64748b' }}>Kendaraan / Plat No:</span>
                  <div style={{ fontWeight: 800, fontSize: '10pt', fontFamily: 'monospace' }}>{detailItem.vehicleNumber} ({detailItem.vehicleType})</div>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Sopir / Kurir:</span>
                  <div style={{ fontWeight: 700 }}>{detailItem.driverName} ({detailItem.driverPhone || 'No telp -'})</div>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Waktu Berangkat:</span>
                  <div style={{ fontWeight: 600 }}>
                    {detailItem.departureTime ? new Date(detailItem.departureTime).toLocaleString('id-ID') : 'Menunggu Keberangkatan'}
                  </div>
                </div>
              </div>

              {/* Tabel Manifes Surat Jalan per Toko/Gudang */}
              <div style={{ marginBottom: '14px' }}>
                <div style={{ fontWeight: 700, fontSize: '9.5pt', marginBottom: '6px' }}>
                  Daftar Muatan Dokumen Transfer ({detailItem.transfers?.length || 0} Surat Jalan):
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.5pt' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
                      <th style={{ padding: '6px', textAlign: 'center', width: '30px' }}>No</th>
                      <th style={{ padding: '6px', textAlign: 'left', width: '130px' }}>{locale === 'id' ? 'No. Transfer' : 'Transfer #'}</th>
                      <th style={{ padding: '6px', textAlign: 'left' }}>{locale === 'id' ? 'Outlet / Gudang Tujuan' : 'Destination Outlet/Warehouse'}</th>
                      <th style={{ padding: '6px', textAlign: 'center', width: '70px' }}>{locale === 'id' ? 'Jumlah SKU' : 'SKU Count'}</th>
                      <th style={{ padding: '6px', textAlign: 'center', width: '90px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailItem.transfers?.map((t: any, idx: number) => (
                      <tr key={t.id || idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px', textAlign: 'center' }}>{idx + 1}</td>
                        <td style={{ padding: '6px', fontFamily: 'monospace', fontWeight: 700 }}>{t.transferNumber}</td>
                        <td style={{ padding: '6px' }}>
                          <b>{t.toWarehouse?.outlet?.name ? `${t.toWarehouse.outlet.name} — ` : ''}{t.toWarehouse?.name}</b>
                        </td>
                        <td style={{ padding: '6px', textAlign: 'center', fontWeight: 600 }}>{t.lines?.length || 0} SKU</td>
                        <td style={{ padding: '6px', textAlign: 'center', fontSize: '8pt' }}>{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Rincian Muatan Fisik Barang */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontWeight: 700, fontSize: '9.5pt', marginBottom: '6px' }}>
                  Rincian Fisik Barang dalam Armada:
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ padding: '5px', textAlign: 'center', width: '25px' }}>#</th>
                      <th style={{ padding: '5px', textAlign: 'left' }}>{locale === 'id' ? 'Nama Produk' : 'Product Name'}</th>
                      <th style={{ padding: '5px', textAlign: 'left', width: '100px' }}>SKU</th>
                      <th style={{ padding: '5px', textAlign: 'center', width: '80px' }}>{locale === 'id' ? 'No. Transfer' : 'Transfer #'}</th>
                      <th style={{ padding: '5px', textAlign: 'center', width: '70px' }}>{locale === 'id' ? 'Qty Muat' : 'Loaded Qty'}</th>
                      <th style={{ padding: '5px', textAlign: 'center', width: '70px' }}>{locale === 'id' ? 'Cek Toko [v]' : 'Store Check [v]'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      let counter = 0;
                      return detailItem.transfers?.flatMap((t: any) =>
                        (t.lines || []).map((l: any) => {
                          counter++;
                          return (
                            <tr key={l.id || counter} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '4px', textAlign: 'center' }}>{counter}</td>
                              <td style={{ padding: '4px' }}><b>{l.product?.name || '-'}</b></td>
                              <td style={{ padding: '4px', fontFamily: 'monospace' }}>{l.product?.sku || '-'}</td>
                              <td style={{ padding: '4px', textAlign: 'center', fontSize: '7.5pt' }}>{t.transferNumber}</td>
                              <td style={{ padding: '4px', textAlign: 'center', fontWeight: 700 }}>
                                {Number(l.quantitySent || l.quantityRequested || 0).toLocaleString()} {(l as any).uom?.code || (l as any).uom?.name || l.product?.baseUom?.code || l.product?.baseUom?.name || 'Unit'}
                              </td>
                              <td style={{ padding: '4px', textAlign: 'center' }}>[ &nbsp; ]</td>
                            </tr>
                          );
                        })
                      );
                    })()}
                  </tbody>
                </table>
              </div>

              {/* 3 Kolom Tanda Tangan Resmi */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', textAlign: 'center', marginTop: '28px', fontSize: '8.5pt' }}>
                <div>
                  <div>Petugas Gudang Asal (DC),</div>
                  <div style={{ height: '50px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( Bagian Gudang DC )</div>
                </div>
                <div>
                  <div>Pengemudi / Sopir Ekspedisi,</div>
                  <div style={{ height: '50px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( {detailItem.driverName} )</div>
                </div>
                <div>
                  <div>Petugas Penerima Outlet/Toko,</div>
                  <div style={{ height: '50px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( Kepala Toko / Penerima )</div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div
              className="no-print"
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
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="btn btn-secondary"
              >
                Tutup
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn btn-secondary"
                >
                  🖨️ Cetak Manifes Jalan (A4)
                </button>

                {['DRAFT', 'READY_TO_DISPATCH'].includes(detailItem.status) && (
                  <button
                    type="button"
                    disabled={submitting || !detailItem.transfers?.length}
                    onClick={handleDispatchBatch}
                    className="btn btn-primary"
                    style={{ fontWeight: 700 }}
                  >
                    🚀 Kirim Armada (Dispatch Sekaligus)
                  </button>
                )}

                {detailItem.status === 'IN_TRANSIT' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCompleteBatch}
                    className="btn btn-primary"
                    style={{ background: 'var(--color-success)', borderColor: 'var(--color-success)', fontWeight: 700 }}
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
          className="modal-card"
          style={{
            width: '100%',
            maxWidth: '580px',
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
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                Tambah Dokumen Transfer ke Batch
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                Centang dokumen Transfer OUT yang ingin dimasukkan ke dalam rute armada ini
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddTransferModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ padding: '6px 10px', height: '32px', minHeight: 'unset' }}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', flex: 1 }}>
            {availableTransfers.length === 0 ? (
              <div
                style={{
                  padding: '24px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface)',
                  border: '1px dashed var(--border-subtle)',
                  fontSize: '12.5px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                }}
              >
                Tidak ada dokumen Transfer OUT siap kirim yang tersedia pada DC ini.
              </div>
            ) : (
              <div
                style={{
                  maxHeight: '300px',
                  overflowY: 'auto',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                {availableTransfers.map((t) => {
                  const isChecked = selectedTransferIdsToAdd.includes(t.id);
                  const toOutletName = t.toWarehouse?.outlet?.name || warehouses.find((w) => w.id === t.toWarehouseId)?.outlet?.name;
                  return (
                    <label
                      key={t.id}
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12.5px',
                        cursor: 'pointer',
                        borderBottom: '1px solid var(--border-subtle)',
                        background: isChecked ? 'rgba(37,99,235,0.06)' : 'transparent',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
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
                        />
                        <div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                            {t.transferNumber}
                          </div>
                          <div style={{ color: 'var(--text-muted)', fontSize: '11.5px', marginTop: '2px' }}>
                            Tujuan: <b style={{ color: 'var(--text-main)' }}>{toOutletName ? `${toOutletName} — ` : ''}{t.toWarehouse?.name}</b>
                          </div>
                        </div>
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: '11.5px' }}>
                        {t.lines?.length || 0} SKU
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div
            style={{
              padding: '16px 20px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              background: 'var(--bg-surface)',
            }}
          >
            <button
              type="button"
              onClick={() => setIsAddTransferModalOpen(false)}
              className="btn btn-secondary"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={submitting || selectedTransferIdsToAdd.length === 0}
              onClick={handleConfirmAssignTransfers}
              className="btn btn-primary"
              style={{ fontWeight: 700 }}
            >
              Tambahkan {selectedTransferIdsToAdd.length} Dokumen
            </button>
          </div>
        </div>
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
