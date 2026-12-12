'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';

export default function ManufacturingOrdersPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, activeWarehouse, selectedOutletIds, warehouses: authWarehouses } = useAuth();
  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  const formatCurrency = (val: number | any) => {
    const num = typeof val === 'number' && !isNaN(val) ? val : Number(val) || 0;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(num)
      .replace(/\u00a0/g, ' ');
  };

  const [orders, setOrders] = useState<any[]>([]);
  const [boms, setBoms] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [confirmAction, setConfirmAction] = useState<{ type: 'COMPLETE' | 'CANCEL'; mo: any } | null>(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);

  // Create MO Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    bomId: '',
    sourceWarehouseId: '',
    destinationWarehouseId: '',
    batchCount: 1,
    notes: '',
    executeImmediately: true,
  });
  const [sameAsSource, setSameAsSource] = useState(true);
  const [enrichedBom, setEnrichedBom] = useState<any | null>(null);
  const [loadingBomDetail, setLoadingBomDetail] = useState(false);

  // Detail Modal
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);

  const loadMetadata = async () => {
    try {
      const outletParam = activeOutlet?.id && activeOutlet.id !== 'ALL' ? `?outletId=${activeOutlet.id}` : '';
      const [bomRes, whRes] = await Promise.all([
        api.get<any[]>('/bom?bomType=MANUFACTURE'),
        api.get<any[]>(`/company/warehouses${outletParam}`),
      ]);
      const bomList = Array.isArray(bomRes) ? bomRes : (bomRes as any)?.items || [];
      const whList = Array.isArray(whRes) ? whRes : (whRes as any)?.items || [];
      setBoms(bomList);
      setWarehouses(whList);
    } catch (err) {
      console.warn('Failed to load MO metadata:', err);
    }
  };

  // Strictly filter warehouses for transaction creation to the active outlet selected in the Header
  const outletWarehouses = useMemo(() => {
    const combinedMap = new Map<string, any>();
    (authWarehouses || []).forEach((w: any) => combinedMap.set(w.id, w));
    (warehouses || []).forEach((w: any) => combinedMap.set(w.id, w));
    const allWh = Array.from(combinedMap.values());
    if (!activeOutlet?.id || activeOutlet.id === 'ALL') return [];
    return allWh.filter((w: any) => (w.outletId || w.outlet?.id) === activeOutlet.id);
  }, [warehouses, authWarehouses, activeOutlet]);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter) params.append('status', statusFilter);

      const res = await api.get<any[]>(`/bom/manufacturing-orders?${params.toString()}`);
      setOrders(res || []);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat daftar Produksi Dapur (MO)' : 'Failed to load Kitchen Production (MO) list'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, [activeOutlet?.id]);

  useEffect(() => {
    loadOrders();
  }, [search, statusFilter, activeOutlet?.id, selectedOutletIds]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setModalOpen(false);
      loadMetadata();
      loadOrders();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [search, statusFilter]);

  const selectedBom = useMemo(
    () => boms.find((b) => b.id === formData.bomId) || null,
    [boms, formData.bomId],
  );

  // Fetch live enriched BoM with warehouse stock balances whenever BoM or Source Warehouse changes
  useEffect(() => {
    if (!formData.bomId) {
      setEnrichedBom(null);
      return;
    }
    let isCancelled = false;
    const fetchEnrichedBom = async () => {
      setLoadingBomDetail(true);
      try {
        const url = formData.sourceWarehouseId
          ? `/bom/${formData.bomId}?warehouseId=${formData.sourceWarehouseId}`
          : `/bom/${formData.bomId}`;
        const res = await api.get<any>(url);
        if (!isCancelled) {
          setEnrichedBom(res);
        }
      } catch (err) {
        console.warn('Failed to load enriched BoM details:', err);
      } finally {
        if (!isCancelled) setLoadingBomDetail(false);
      }
    };
    fetchEnrichedBom();
    return () => {
      isCancelled = true;
    };
  }, [formData.bomId, formData.sourceWarehouseId]);

  const openCreateModal = (presetBomId?: string) => {
    if (!activeOutlet || activeOutlet.id === 'ALL') {
      showToast(
        'error',
        locale === 'id'
          ? 'Silakan pilih cabang outlet aktif spesifik pada Header sebelum membuat Produksi Dapur (MO).'
          : 'Please select a specific active outlet in the Header before creating a Manufacturing Order.',
      );
      return;
    }
    loadMetadata();
    const initialBomId = presetBomId || boms[0]?.id || '';
    const initialWhId =
      activeWarehouse?.id && outletWarehouses.some((w: any) => w.id === activeWarehouse.id)
        ? activeWarehouse.id
        : outletWarehouses[0]?.id || '';
    setFormData({
      bomId: initialBomId,
      sourceWarehouseId: initialWhId,
      destinationWarehouseId: initialWhId,
      batchCount: 1,
      notes: '',
      executeImmediately: true,
    });
    setSameAsSource(true);
    setModalOpen(true);
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && boms.length > 0 && outletWarehouses.length > 0 && !modalOpen) {
      const params = new URLSearchParams(window.location.search);
      const qBomId = params.get('bomId');
      if (qBomId && boms.some((b) => b.id === qBomId)) {
        openCreateModal(qBomId);
        if (window.history?.replaceState) {
          window.history.replaceState({}, '', window.location.pathname);
        }
      }
    }
  }, [boms, outletWarehouses]);

  // Auto-sync default warehouse when outletWarehouses finishes loading while modal is open
  useEffect(() => {
    if (modalOpen && outletWarehouses.length > 0) {
      const isSourceValid = outletWarehouses.some((w: any) => w.id === formData.sourceWarehouseId);
      if (!isSourceValid) {
        const fallbackWhId =
          activeWarehouse?.id && outletWarehouses.some((w: any) => w.id === activeWarehouse.id)
            ? activeWarehouse.id
            : outletWarehouses[0]?.id || '';
        setFormData((prev) => ({
          ...prev,
          sourceWarehouseId: fallbackWhId,
          destinationWarehouseId: sameAsSource ? fallbackWhId : prev.destinationWarehouseId,
        }));
      }
    }
  }, [modalOpen, outletWarehouses]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.bomId || !formData.sourceWarehouseId) {
      showToast('error', (locale === 'id' ? 'Pilih Resep Produksi (BoM) dan Gudang Asal Bahan Baku terlebih dahulu' : "Select the Production Recipe (BoM) and Ingredient Source Warehouse first"));
      return;
    }

    const effectiveDestWhId = sameAsSource
      ? formData.sourceWarehouseId
      : (formData.destinationWarehouseId || formData.sourceWarehouseId);

    const sourceWh = outletWarehouses.find((w: any) => w.id === formData.sourceWarehouseId) || warehouses.find((w: any) => w.id === formData.sourceWarehouseId);
    setIsSubmitting(true);
    try {
      await api.post('/bom/manufacturing-orders', {
        bomId: formData.bomId,
        outletId: activeOutlet?.id || sourceWh?.outletId || sourceWh?.outlet?.id || '',
        warehouseId: formData.sourceWarehouseId,
        sourceWarehouseId: formData.sourceWarehouseId,
        destinationWarehouseId: effectiveDestWhId,
        batchCount: Number(formData.batchCount || 1),
        notes: formData.notes.trim() || undefined,
        executeImmediately: Boolean(formData.executeImmediately),
      });
      showToast(
        'success',
        formData.executeImmediately
          ? (locale === 'id' ? 'Produksi Dapur selesai dieksekusi! Bahan baku telah dipotong dari Gudang Asal & Hasil produksi telah disimpan di Gudang Tujuan.' : 'Kitchen production executed! Raw materials were deducted from the Source Warehouse & output stored in the Target Warehouse.')
          : 'Draft Manufacturing Order berhasil dibuat.',
      );
      setModalOpen(false);
      loadOrders();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memproses Produksi Dapur (MO)' : 'Failed to process Kitchen Production (MO)'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const paginatedOrders = useMemo(() => {
    const start = (page - 1) * pageSize;
    return orders.slice(start, start + pageSize);
  }, [orders, page, pageSize]);

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setIsConfirmLoading(true);
    try {
      const { type, mo } = confirmAction;
      if (type === 'COMPLETE') {
        await api.post(`/bom/manufacturing-orders/${mo.id}/complete`, {});
        showToast('success', (locale === 'id' ? `Produksi ${mo.moNumber} berhasil diselesaikan!` : `Production ${mo.moNumber} completed successfully!`));
      } else {
        await api.post(`/bom/manufacturing-orders/${mo.id}/cancel`, {});
        showToast('success', `Produksi ${mo.moNumber} dibatalkan`);
      }
      setConfirmAction(null);
      loadOrders();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memproses aksi produksi' : 'Failed to process production action'));
    } finally {
      setIsConfirmLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>
            {locale === 'id' ? "Produksi Dapur & WIP (Manufacturing Orders)" : "Kitchen Production & WIP (Manufacturing Orders)"}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id' ? "Eksekusi memasak bahan setengah jadi (WIP), dekonstruksi bahan multi-output, auto-generate nomor Lot kedaluwarsa, dan pencatatan bumbu meja gratis." : "Cook semi-finished goods (WIP), deconstruct multi-output ingredients, auto-generate expiry Lot numbers, and record free table condiments."}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <Link href="/inventory/bom" className="btn btn-secondary">
            {locale === 'id' ? "Kelola Master Resep (BoM)" : "Manage Recipe Master (BoM)"}
          </Link>
          <button type="button" onClick={() => openCreateModal()} className="btn btn-primary">
            {locale === 'id' ? "+ Buat Produksi Dapur (MO)" : "+ New Kitchen Production (MO)"}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            {[
              { value: '', label: (locale === 'id' ? 'Semua Status' : 'All Status') },
              { value: 'COMPLETED', label: (locale === 'id' ? "Selesai" : "Completed") },
              { value: 'DRAFT', label: 'Draft' },
              { value: 'CANCELLED', label: (locale === 'id' ? 'Dibatalkan' : 'Cancelled') },
            ].map((st) => (
              <button
                key={st.value}
                type="button"
                onClick={() => setStatusFilter(st.value)}
                className={`btn btn-sm ${statusFilter === st.value ? 'btn-primary' : 'btn-ghost'}`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            className="form-input"
            style={{ maxWidth: '340px' }}
            placeholder={locale === 'id' ? "Cari nomor MO atau nama resep..." : "Search MO number or recipe name..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* MO Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'Nomor MO & Waktu' : 'MO # & Date'}</th>
              <th>{locale === 'id' ? 'Resep Produksi (BoM)' : 'Recipe (BoM)'}</th>
              <th>{locale === 'id' ? 'Gudang & Cabang' : 'Warehouse & Outlet'}</th>
              <th>{locale === 'id' ? 'Jumlah Batch' : 'Batch Count'}</th>
              <th>{locale === 'id' ? 'Hasil Produksi & Nomor Lot' : 'Output & Lot #'}</th>
              <th>{locale === 'id' ? 'Total Biaya Bahan' : 'Total Material Cost'}</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Memuat riwayat Produksi Dapur (MO)..." : "Loading kitchen production (MO) history..."}
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  Belum ada catatan Produksi Dapur (Manufacturing Order). Klik <strong>{locale === 'id' ? "+ Buat Produksi Dapur (MO)" : "+ New Kitchen Production (MO)"}</strong> di kanan atas.
                </td>
              </tr>
            ) : (
              paginatedOrders.map((mo) => (
                <tr key={mo.id}>
                  <td>
                    <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'monospace', display: 'block' }}>
                      {mo.moNumber}
                    </strong>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {new Date(mo.createdAt).toLocaleString(currencyLocale)}
                    </span>
                  </td>

                  <td>
                    <div style={{ fontWeight: 700 }}>{mo.bom?.name}</div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                      {mo.bom?.code}
                    </span>
                    {mo.expenseOnCompletion && (
                      <div>
                        <span className="badge badge-danger" style={{ fontSize: '10px', marginTop: '3px' }}>
                          {locale === 'id' ? "Habis Pakai di Meja (Expense)" : "Table Consumable (Expense)"}
                        </span>
                      </div>
                    )}
                  </td>

                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <div style={{ fontSize: '12px' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Asal: </span>
                        <strong>{mo.sourceWarehouse?.name || mo.warehouse?.name || '-'}</strong>
                      </div>
                      {(mo.destinationWarehouse || mo.destinationWarehouseId) && (
                        <div style={{ fontSize: '11px', color: 'var(--brand-ocean)' }}>
                          <span>{locale === 'id' ? "↳ Hasil:" : "↳ Output:"} </span>
                          <span>{mo.destinationWarehouse?.name || mo.warehouse?.name}</span>
                        </div>
                      )}
                      <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>{mo.outlet?.name}</span>
                    </div>
                  </td>

                  <td>
                    <span className="badge badge-primary" style={{ fontWeight: 700 }}>
                      {mo.batchMultiplier}x Batch
                    </span>
                  </td>

                  <td>
                    {mo.expenseOnCompletion ? (
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Langsung Dibebankan (Tanpa Stok Jual)" : "Expensed Directly (No Sellable Stock)"}
                      </span>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {(mo.outputs || []).map((out: any) => (
                          <div key={out.id} style={{ fontSize: '12px' }}>
                            <strong>{out.product?.name}</strong>: {out.actualQuantity} {out.uom?.symbol || out.uom?.name}
                            {out.lotNumber && (
                              <span
                                className="badge badge-neutral"
                                style={{ fontSize: '10px', marginLeft: '6px', fontFamily: 'monospace' }}
                                title={out.expiryDate ? `Kedaluwarsa: ${new Date(out.expiryDate).toLocaleDateString(currencyLocale)}` : ''}
                              >
                                {out.lotNumber}
                                {out.expiryDate ? ` (Exp: ${new Date(out.expiryDate).toLocaleDateString(currencyLocale)})` : ''}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>

                  <td>
                    <strong>{formatCurrency(mo.totalMaterialCost)}</strong>
                  </td>

                  <td>
                    {mo.status === 'COMPLETED' ? (
                      <span className="badge badge-success">COMPLETED</span>
                    ) : mo.status === 'CANCELLED' ? (
                      <span className="badge badge-danger">CANCELLED</span>
                    ) : (
                      <span className="badge badge-warning">{mo.status}</span>
                    )}
                  </td>

                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(mo)}
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '12px' }}
                      >
                        Detail
                      </button>
                      {mo.status === 'DRAFT' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'COMPLETE', mo })}
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: '12px' }}
                          >
                            Selesaikan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'CANCEL', mo })}
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: '12px', color: 'var(--color-danger)' }}
                          >
                            {locale === 'id' ? "✕ Batal" : "✕ Cancel"}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Pagination
          currentPage={page}
          totalItems={orders.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'order produksi' : 'manufacturing orders'}
        />
      </div>

      <ConfirmationModal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        isLoading={isConfirmLoading}
        variant={confirmAction?.type === 'CANCEL' ? 'danger' : 'success'}
        title={
          confirmAction?.type === 'CANCEL'
            ? locale === 'id'
              ? 'Batalkan Draft Produksi'
              : 'Cancel Draft Manufacturing Order'
            : locale === 'id'
              ? 'Selesaikan Produksi & Potong Bahan Baku'
              : 'Complete Manufacturing & Deduct Ingredients'
        }
        message={
          confirmAction
            ? confirmAction.type === 'CANCEL'
              ? `Apakah Anda yakin ingin membatalkan draft produksi ${confirmAction.mo.moNumber}?`
              : `Selesaikan produksi ${confirmAction.mo.moNumber} (${confirmAction.mo.bom?.name}) dan potong stok bahan baku sekarang?`
            : ''
        }
        confirmLabel={
          confirmAction?.type === 'CANCEL'
            ? locale === 'id'
              ? 'Ya, Batalkan'
              : 'Yes, Cancel'
            : locale === 'id'
              ? 'Ya, Selesaikan Produksi'
              : 'Yes, Complete'
        }
        cancelLabel={locale === 'id' ? 'Tutup' : 'Close'}
      />

      {/* Modal: Create Manufacturing Order */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '840px', width: '96vw', margin: 'auto' }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '18px', margin: 0 }}>{locale === 'id' ? "Eksekusi Produksi Dapur (Manufacturing Order)" : "Run Kitchen Production (Manufacturing Order)"}</h2>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleCreateOrder} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label className="form-label" style={{ margin: 0 }}>{locale === 'id' ? "Pilih Resep Produksi (BoM Tipe MANUFACTURE) *" : "Select Production Recipe (MANUFACTURE BoM) *"}</label>
                <Link
                  href="/inventory/bom"
                  style={{ fontSize: '11px', color: 'var(--color-primary, #3b82f6)', fontWeight: 600, textDecoration: 'none' }}
                >
                  {locale === 'id' ? "+ Kelola / Buat Resep di Menu BoM" : "+ Manage / Create Recipes in BoM Menu"}
                </Link>
              </div>
              <select
                className="form-select"
                value={formData.bomId}
                onChange={(e) => setFormData((prev) => ({ ...prev, bomId: e.target.value }))}
                required
                disabled={boms.length === 0}
              >
                <option value="">
                  {boms.length === 0
                    ? (locale === 'id' ? '-- Belum ada Resep BoM MANUFACTURE (Buat di menu BoM) --' : '-- No MANUFACTURE BoM recipe yet (create in BoM menu) --')
                    : (locale === 'id' ? "-- Pilih Resep Produksi WIP --" : "-- Select WIP Production Recipe --")}
                </option>
                {boms.map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.code}] {b.name} — {locale === 'id' ? 'Estimasi' : 'Est.'} {formatCurrency(b.estimatedTotalBatchCost)}/batch
                  </option>
                ))}
              </select>
            </div>

            {boms.length === 0 && (
              <div
                style={{
                  padding: '12px 14px',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  borderRadius: '8px',
                  color: 'var(--text-main)',
                  fontSize: '12.5px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'var(--color-danger, #dc2626)' }}>
                  <span>{locale === 'id' ? "Belum Ada Resep Produksi (BoM Tipe MANUFACTURE)" : "No Production Recipes Yet (MANUFACTURE BoM)"}</span>
                </div>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '12px', lineHeight: 1.4 }}>
                  Pencatatan produksi (Manufacturing Orders) membutuhkan Resep BoM bertipe <strong>MANUFACTURE</strong> (bukan tipe KiT/Menu Langsung POS). Resep MANUFACTURE digunakan untuk mengolah bahan baku menjadi produk setengah jadi (WIP) atau produk jadi batch.
                </p>
                <div>
                  <Link
                    href="/inventory/bom"
                    className="btn btn-sm btn-primary"
                    style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <span>{locale === 'id' ? "Buka Menu Resep (BoM) untuk Membuat Resep MANUFACTURE" : "Open Recipe Menu (BoM) to Create a MANUFACTURE Recipe"}</span>
                  </Link>
                </div>
              </div>
            )}

            {/* Dual Warehouse Selection */}
            <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {locale === 'id' ? "ALOKASI GUDANG PRODUKSI" : "PRODUCTION WAREHOUSE ALLOCATION"}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: '12px' }}>
                  <span>{locale === 'id' ? "Outlet Aktif:" : "Active Outlet:"} <strong>{activeOutlet?.name || '-'}</strong></span>
                  <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
                </div>
              </div>
              <div className="grid-2" style={{ gap: '14px', alignItems: 'start' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                    {locale === 'id' ? "1. Gudang Asal Bahan Baku (Ambil Stok) *" : "1. Ingredient Source Warehouse (Take Stock) *"}
                  </label>
                  <select
                    className="form-select"
                    value={formData.sourceWarehouseId}
                    onChange={(e) => {
                      const newSource = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        sourceWarehouseId: newSource,
                        destinationWarehouseId: sameAsSource ? newSource : prev.destinationWarehouseId,
                      }));
                    }}
                    required
                  >
                    <option value="">-- {locale === 'id' ? 'Pilih Gudang Sumber' : 'Select Source Warehouse'} ({activeOutlet?.name || 'Outlet'}) --</option>
                    {outletWarehouses.map((w: any) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                    {(locale === 'id' ? "Stok bahan baku akan dipotong dari gudang cabang" : "Ingredient stock will be deducted from the warehouse of outlet")} <strong>{activeOutlet?.name || '-'}</strong>.
                  </span>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                    {locale === 'id' ? "2. Gudang Tujuan Hasil Produksi *" : "2. Production Output Warehouse *"}
                  </label>
                  <select
                    className="form-select"
                    value={sameAsSource ? formData.sourceWarehouseId : formData.destinationWarehouseId}
                    onChange={(e) => setFormData((prev) => ({ ...prev, destinationWarehouseId: e.target.value }))}
                    disabled={sameAsSource}
                    required
                  >
                    <option value="">-- {locale === 'id' ? 'Pilih Gudang Hasil' : 'Select Output Warehouse'} ({activeOutlet?.name || 'Outlet'}) --</option>
                    {outletWarehouses.map((w: any) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </option>
                    ))}
                  </select>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', marginTop: '6px', cursor: 'pointer', color: 'var(--text-main)' }}>
                    <input
                      type="checkbox"
                      checked={sameAsSource}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSameAsSource(checked);
                        if (checked) {
                          setFormData((prev) => ({ ...prev, destinationWarehouseId: prev.sourceWarehouseId }));
                        }
                      }}
                    />
                    <span>{locale === 'id' ? "Sama dengan gudang sumber bahan baku" : "Same as ingredient source warehouse"}</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Batch Count & Capacity Calculation */}
            <div className="grid-2" style={{ gap: '14px', alignItems: 'center' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>{locale === 'id' ? "Jumlah Batch Dimasak *" : "Number of Batches to Cook *"}</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    className="form-input"
                    value={formData.batchCount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        batchCount: val === '' ? ('' as any) : isNaN(Number(val)) ? prev.batchCount : Number(val),
                      }));
                    }}
                    required
                  />
                  {enrichedBom && enrichedBom.maxBatchesAvailable > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setFormData((prev) => ({ ...prev, batchCount: enrichedBom.maxBatchesAvailable }))}
                      title={locale === 'id' ? "Setel ke jumlah batch maksimal yang dapat dibuat dari stok saat ini" : "Set to the maximum batches possible from current stock"}
                      style={{ whiteSpace: 'nowrap', fontWeight: 600 }}
                    >
                      Max ({enrichedBom.maxBatchesAvailable})
                    </button>
                  )}
                </div>
              </div>

              {/* Live Capacity Card */}
              {enrichedBom && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    background: enrichedBom.maxBatchesAvailable > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                    fontSize: '12px',
                  }}
                >
                  <div style={{ fontWeight: 700, color: enrichedBom.maxBatchesAvailable > 0 ? 'var(--color-success, #059669)' : 'var(--color-danger, #dc2626)' }}>
                    {enrichedBom.maxBatchesAvailable > 0
                      ? (locale === 'id' ? `Kapasitas: Maksimal ${enrichedBom.maxBatchesAvailable} Batch` : `Capacity: Max ${enrichedBom.maxBatchesAvailable} Batches`)
                      : (locale === 'id' ? 'Stok Kurang untuk 1 Batch' : 'Insufficient Stock for 1 Batch')}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {enrichedBom.bottleneckItem
                      ? `${locale === 'id' ? 'Dibatasi oleh' : 'Limited by'}: ${enrichedBom.bottleneckItem.product?.name || (locale === 'id' ? 'Bahan' : 'Ingredient')} (${locale === 'id' ? 'sisa' : 'remaining'} ${enrichedBom.bottleneckItem.availableStock ?? 0} ${enrichedBom.bottleneckItem.uom?.code || ''})`
                      : (locale === 'id' ? 'Semua bahan baku tersedia dengan cukup.' : 'All raw materials are sufficiently available.')}
                  </div>
                </div>
              )}
            </div>

            {/* Reactive Ingredient Live Stock Balance Table */}
            {selectedBom && (
              <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {locale === 'id' ? 'Ketersediaan Bahan Baku di Gudang Sumber' : 'Raw Material Availability in Source Warehouse'} ({formData.batchCount}x Batch):
                  </div>
                  {loadingBomDetail && (
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Memeriksa saldo stok..." : "Checking stock balance..."}
                    </span>
                  )}
                </div>

                <div className="table-responsive" style={{ maxHeight: '220px', overflowY: 'auto' }}>
                  <table className="data-table" style={{ fontSize: '12px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? "Bahan Baku" : "Ingredient"}</th>
                        <th>{locale === 'id' ? 'Kebutuhan 1x' : 'Per Batch'}</th>
                        <th>{locale === 'id' ? 'Total Butuh' : 'Total Required'} ({formData.batchCount}x)</th>
                        <th>{locale === 'id' ? "Sisa Stok Tersedia" : "Available Stock"}</th>
                        <th>{locale === 'id' ? "Status Stok" : "Stock Status"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(enrichedBom?.items || selectedBom.items || []).map((it: any) => {
                        const batchCount = Number(formData.batchCount || 1);
                        const neededTotal = Number(it.quantity) * batchCount;
                        const uomCode = it.uom?.code || it.uom?.symbol || it.uom?.name || it.product?.baseUom?.code || it.product?.baseUom?.name || '-';
                        const avail = it.availableStock !== undefined ? Number(it.availableStock) : null;
                        const hasEnough = avail !== null ? avail >= neededTotal - 0.0001 : null;
                        const shortage = avail !== null && avail < neededTotal ? neededTotal - avail : 0;

                        return (
                          <tr key={it.id}>
                            <td>
                              <strong>{it.product?.name}</strong>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                                {it.product?.sku || it.product?.code}
                              </div>
                            </td>
                            <td>{it.quantity} {uomCode}</td>
                            <td><strong>{neededTotal.toFixed(2)}</strong> {uomCode}</td>
                            <td>
                              {avail !== null ? (
                                <span style={{ fontWeight: 700, color: avail <= 0 ? 'var(--color-danger)' : undefined }}>
                                  {avail.toFixed(2)} {uomCode}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>-</span>
                              )}
                            </td>
                            <td>
                              {hasEnough === null ? (
                                <span className="badge badge-neutral">-</span>
                              ) : hasEnough ? (
                                <span className="badge badge-success">{locale === 'id' ? 'Cukup' : 'Sufficient'}</span>
                              ) : (
                                <span className="badge badge-danger">
                                  {locale === 'id' ? 'Kurang' : 'Short'}: -{shortage.toFixed(2)} {uomCode}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Expected Outputs */}
                <div style={{ marginTop: '12px', borderTop: '1px solid var(--border-subtle)', paddingTop: '8px' }}>
                  <strong>{locale === 'id' ? "Hasil Produksi Masuk (MANUFACTURE_IN):" : "Production Output (MANUFACTURE_IN):"}</strong>
                  {selectedBom.expenseOnCompletion ? (
                    <div style={{ color: 'var(--color-warning, #B45309)', fontWeight: 600, marginTop: '2px' }}>
                      {locale === 'id' ? "Habis Pakai di Meja (Direct-to-Floor Expense — Tanpa menambah stok jualan)" : "Table Consumable (Direct-to-Floor Expense — does not add sellable stock)"}
                    </div>
                  ) : (
                    <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                      {(selectedBom.outputs || []).map((o: any) => {
                        const outUom = o.uom?.code || o.uom?.symbol || o.uom?.name || o.product?.baseUom?.code || o.product?.baseUom?.name || '-';
                        return (
                          <li key={o.id}>
                            {o.product?.name}: <strong>{(Number(o.targetQuantity) * Number(formData.batchCount || 1)).toFixed(2)}</strong> {outUom} (Alokasi Biaya {o.costAllocationPercent}%)
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={formData.executeImmediately}
                onChange={(e) => setFormData((prev) => ({ ...prev, executeImmediately: e.target.checked }))}
              />
              {locale === 'id' ? "Langsung Selesaikan & Potong Stok Bahan Sekarang (1-Click Complete)" : "Complete & Deduct Ingredient Stock Now (1-Click Complete)"}
            </label>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? "Catatan Dapur (Opsional)" : "Kitchen Notes (Optional)"}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? "Contoh: Batch persiapan shift pagi..." : "Example: Morning shift prep batch..."}
                value={formData.notes}
                onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button type="button" onClick={() => setModalOpen(false)} className="btn btn-secondary">
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button type="submit" disabled={isSubmitting} className="btn btn-primary">
                {isSubmitting
                  ? (locale === 'id' ? 'Memproses...' : 'Processing...')
                  : formData.executeImmediately
                  ? (locale === 'id' ? 'Eksekusi & Selesaikan Produksi' : 'Execute & Complete Production')
                  : (locale === 'id' ? 'Simpan sebagai Draft MO' : 'Save as Draft MO')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Detail Manufacturing Order */}
      <ModalPortal isOpen={Boolean(selectedOrder)} onClose={() => setSelectedOrder(null)}>
        {selectedOrder && (
          <div className="modal-card" style={{ maxWidth: '760px', width: '100%', margin: 'auto' }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '18px', margin: 0 }}>
                  Detail Produksi: {selectedOrder.moNumber}
                </h2>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <span>{locale === 'id' ? "Resep:" : "Recipe:"} <strong>{selectedOrder.bom?.name}</strong> ({selectedOrder.batchMultiplier}x Batch)</span>
                  <span>Status: <strong className="badge badge-neutral">{selectedOrder.status}</strong></span>
                  <span>{locale === 'id' ? "Gudang Asal:" : "Source Warehouse:"} <strong>{selectedOrder.sourceWarehouse?.name || selectedOrder.warehouse?.name}</strong></span>
                  <span>{locale === 'id' ? "Gudang Hasil:" : "Output Warehouse:"} <strong>{selectedOrder.destinationWarehouse?.name || selectedOrder.warehouse?.name}</strong></span>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  Rincian Bahan Baku Terpakai (Total: {formatCurrency(selectedOrder.totalMaterialCost)})
                </h4>
                <table className="data-table" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Bahan Baku' : 'Raw Material'}</th>
                      <th>{locale === 'id' ? 'Qty Dibutuhkan' : 'Required Qty'}</th>
                      <th>{locale === 'id' ? 'Qty Terpakai' : 'Consumed Qty'}</th>
                      <th>{locale === 'id' ? 'HPP / Unit' : 'Unit Cost'}</th>
                      <th>{locale === 'id' ? 'Total Biaya' : 'Total Cost'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedOrder.lines || []).map((ln: any) => (
                      <tr key={ln.id}>
                        <td><strong>{ln.product?.name}</strong></td>
                        <td>{ln.qtyRequired} {ln.uom?.symbol || ln.uom?.code || ln.uom?.name || ln.product?.baseUom?.code || '-'}</td>
                        <td>{ln.qtyConsumed} {ln.uom?.symbol || ln.uom?.code || ln.uom?.name || ln.product?.baseUom?.code || '-'}</td>
                        <td>{formatCurrency(ln.unitCost)}</td>
                        <td><strong>{formatCurrency(ln.totalCost)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  {locale === 'id' ? "Rincian Produk Hasil Produksi & Alokasi Biaya (Multi-Output)" : "Production Output Details & Cost Allocation (Multi-Output)"}
                </h4>
                <table className="data-table" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Produk Output' : 'Output Product'}</th>
                      <th>{locale === 'id' ? 'Qty Hasil' : 'Output Qty'}</th>
                      <th>{locale === 'id' ? 'Alokasi Biaya (%)' : 'Cost Allocation (%)'}</th>
                      <th>{locale === 'id' ? 'HPP / Unit Hasil' : 'Output Unit Cost'}</th>
                      <th>{locale === 'id' ? 'Total Nilai Alokasi' : 'Total Allocated Value'}</th>
                      <th>{locale === 'id' ? 'Lot & Expiry' : 'Lot & Expiry'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedOrder.outputs || []).map((out: any) => (
                      <tr key={out.id}>
                        <td><strong>{out.product?.name}</strong></td>
                        <td>{out.actualQuantity} {out.uom?.symbol || out.uom?.code || out.uom?.name || out.product?.baseUom?.code || '-'}</td>
                        <td><span className="badge badge-primary">{out.costAllocationPercent}%</span></td>
                        <td><strong>{formatCurrency(out.unitCost)}</strong></td>
                        <td>{formatCurrency(out.allocatedTotalCost)}</td>
                        <td>
                          {out.lotNumber ? (
                            <span style={{ fontFamily: 'monospace', fontSize: '11px' }}>
                              {out.lotNumber}
                              {out.expiryDate ? ` (Exp: ${new Date(out.expiryDate).toLocaleDateString(currencyLocale)})` : ''}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

