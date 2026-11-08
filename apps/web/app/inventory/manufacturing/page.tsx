'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';

export default function ManufacturingOrdersPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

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
    warehouseId: '',
    batchCount: 1,
    notes: '',
    executeImmediately: true,
  });

  // Detail Modal
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);

  const loadMetadata = async () => {
    try {
      const [bomRes, whRes] = await Promise.all([
        api.get<any[]>('/bom?bomType=MANUFACTURE'),
        api.get<any[]>('/company/warehouses'),
      ]);
      setBoms(bomRes || []);
      setWarehouses(whRes || []);
    } catch (err) {
      console.warn('Failed to load MO metadata:', err);
    }
  };

  const loadOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter) params.append('status', statusFilter);

      const res = await api.get<any[]>(`/bom/manufacturing-orders?${params.toString()}`);
      setOrders(res || []);
    } catch (err: any) {
      showToast('error', err.message || 'Gagal memuat daftar Produksi Dapur (MO)');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, []);

  useEffect(() => {
    loadOrders();
  }, [search, statusFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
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

  const openCreateModal = () => {
    setFormData({
      bomId: boms[0]?.id || '',
      warehouseId: warehouses[0]?.id || '',
      batchCount: 1,
      notes: '',
      executeImmediately: true,
    });
    setModalOpen(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.bomId || !formData.warehouseId) {
      showToast('error', 'Pilih Resep Produksi (BoM) dan Gudang Dapur terlebih dahulu');
      return;
    }

    const wh = warehouses.find((w) => w.id === formData.warehouseId);
    setIsSubmitting(true);
    try {
      await api.post('/bom/manufacturing-orders', {
        bomId: formData.bomId,
        outletId: wh?.outletId || wh?.outlet?.id || '',
        warehouseId: formData.warehouseId,
        batchCount: Number(formData.batchCount || 1),
        notes: formData.notes.trim() || undefined,
        executeImmediately: Boolean(formData.executeImmediately),
      });
      showToast(
        'success',
        formData.executeImmediately
          ? 'Produksi Dapur selesai dieksekusi! Bahan baku telah dipotong & Lot hasil produksi telah dibuat.'
          : 'Draft Manufacturing Order berhasil dibuat.',
      );
      setModalOpen(false);
      loadOrders();
    } catch (err: any) {
      showToast('error', err.message || 'Gagal memproses Produksi Dapur (MO)');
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
        showToast('success', `Produksi ${mo.moNumber} berhasil diselesaikan!`);
      } else {
        await api.post(`/bom/manufacturing-orders/${mo.id}/cancel`, {});
        showToast('success', `Produksi ${mo.moNumber} dibatalkan`);
      }
      setConfirmAction(null);
      loadOrders();
    } catch (err: any) {
      showToast('error', err.message || 'Gagal memproses aksi produksi');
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
            🍳 Produksi Dapur & WIP (Manufacturing Orders)
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Eksekusi memasak bahan setengah jadi (WIP), dekonstruksi bahan multi-output, auto-generate nomor Lot kedaluwarsa, dan pencatatan bumbu meja gratis.
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <Link href="/inventory/bom" className="btn btn-secondary">
            🍲 Kelola Master Resep (BoM)
          </Link>
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            + Buat Produksi Dapur (MO)
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            {[
              { value: '', label: 'Semua Status' },
              { value: 'COMPLETED', label: '✅ Selesai (Completed)' },
              { value: 'DRAFT', label: '📝 Draft' },
              { value: 'CANCELLED', label: '🚫 Dibatalkan' },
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
            placeholder="Cari nomor MO atau nama resep..."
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
                  Memuat riwayat Produksi Dapur (MO)...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  Belum ada catatan Produksi Dapur (Manufacturing Order). Klik <strong>+ Buat Produksi Dapur (MO)</strong> di kanan atas.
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
                          🌶️ Habis Pakai di Meja (Expense)
                        </span>
                      </div>
                    )}
                  </td>

                  <td>
                    <div style={{ fontWeight: 600 }}>{mo.warehouse?.name}</div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{mo.outlet?.name}</span>
                  </td>

                  <td>
                    <span className="badge badge-primary" style={{ fontWeight: 700 }}>
                      {mo.batchMultiplier}x Batch
                    </span>
                  </td>

                  <td>
                    {mo.expenseOnCompletion ? (
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        Langsung Dibebankan (Tanpa Stok Jual)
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
                                🏷️ {out.lotNumber}
                                {out.expiryDate ? ` (Exp: ${new Date(out.expiryDate).toLocaleDateString(currencyLocale)})` : ''}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>

                  <td>
                    <strong>Rp {Math.round(mo.totalMaterialCost || 0).toLocaleString(currencyLocale)}</strong>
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
                        👁️ Detail
                      </button>
                      {mo.status === 'DRAFT' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'COMPLETE', mo })}
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: '12px' }}
                          >
                            ✅ Selesaikan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ type: 'CANCEL', mo })}
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: '12px', color: 'var(--color-danger)' }}
                          >
                            ✕ Batal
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
        <div className="modal-card" style={{ maxWidth: '640px', width: '100%', margin: 'auto' }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '18px', margin: 0 }}>🍳 Eksekusi Produksi Dapur (Manufacturing Order)</h2>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleCreateOrder} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Pilih Resep Produksi (BoM Tipe MANUFACTURE) *</label>
              <select
                className="form-select"
                value={formData.bomId}
                onChange={(e) => setFormData((prev) => ({ ...prev, bomId: e.target.value }))}
                required
              >
                <option value="">-- Pilih Resep Produksi WIP --</option>
                {boms.map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.code}] {b.name} — Estimasi Rp {Math.round(b.estimatedTotalBatchCost || 0).toLocaleString(currencyLocale)}/batch
                  </option>
                ))}
              </select>
            </div>

            <div className="grid-2" style={{ gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Gudang Dapur / Produksi *</label>
                <select
                  className="form-select"
                  value={formData.warehouseId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, warehouseId: e.target.value }))}
                  required
                >
                  <option value="">-- Pilih Gudang --</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Jumlah Batch Dimasak *</label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  className="form-input"
                  value={formData.batchCount}
                  onChange={(e) => setFormData((prev) => ({ ...prev, batchCount: parseFloat(e.target.value) || 1 }))}
                  required
                />
              </div>
            </div>

            {/* Live Preview of Selected BoM */}
            {selectedBom && (
              <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
                <div style={{ fontWeight: 700, marginBottom: '6px', color: 'var(--brand-ocean)' }}>
                  📋 Pratinjau Konsumsi Bahan & Hasil ({formData.batchCount}x Batch):
                </div>
                <div style={{ marginBottom: '8px' }}>
                  <strong>Bahan Baku Dipotong (MANUFACTURE_OUT):</strong>
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    {(selectedBom.items || []).map((it: any) => (
                      <li key={it.id}>
                        {it.product?.name}: <strong>{(Number(it.quantity) * Number(formData.batchCount || 1)).toFixed(2)}</strong> {it.uom?.code || 'unit'}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <strong>Hasil Produksi Masuk (MANUFACTURE_IN):</strong>
                  {selectedBom.expenseOnCompletion ? (
                    <div style={{ color: '#B45309', fontWeight: 600, marginTop: '2px' }}>
                      🌶️ Habis Pakai di Meja (Direct-to-Floor Expense — Tanpa menambah stok jualan)
                    </div>
                  ) : (
                    <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                      {(selectedBom.outputs || []).map((o: any) => (
                        <li key={o.id}>
                          {o.product?.name}: <strong>{(Number(o.targetQuantity) * Number(formData.batchCount || 1)).toFixed(2)}</strong> {o.uom?.code || 'unit'} (Alokasi Biaya {o.costAllocationPercent}%)
                        </li>
                      ))}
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
              Langsung Selesaikan & Potong Stok Bahan Sekarang (1-Click Complete)
            </label>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Catatan Dapur (Opsional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Contoh: Batch persiapan shift pagi..."
                value={formData.notes}
                onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button type="button" onClick={() => setModalOpen(false)} className="btn btn-secondary">
                Batal
              </button>
              <button type="submit" disabled={isSubmitting} className="btn btn-primary">
                {isSubmitting
                  ? 'Memproses...'
                  : formData.executeImmediately
                  ? '🍳 Eksekusi & Selesaikan Produksi'
                  : 'Simpan sebagai Draft MO'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Detail Manufacturing Order */}
      <ModalPortal isOpen={Boolean(selectedOrder)} onClose={() => setSelectedOrder(null)}>
        {selectedOrder && (
          <div className="modal-card" style={{ maxWidth: '720px', width: '100%', margin: 'auto' }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '18px', margin: 0 }}>
                  Detail Produksi: {selectedOrder.moNumber}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  Resep: {selectedOrder.bom?.name} ({selectedOrder.batchMultiplier}x Batch) • Status: {selectedOrder.status}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  🥩 Rincian Bahan Baku Terpakai (Total: Rp {Math.round(selectedOrder.totalMaterialCost || 0).toLocaleString(currencyLocale)})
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
                        <td>{ln.qtyRequired} {ln.uom?.symbol || ln.uom?.name}</td>
                        <td>{ln.qtyConsumed} {ln.uom?.symbol || ln.uom?.name}</td>
                        <td>Rp {Math.round(ln.unitCost || 0).toLocaleString(currencyLocale)}</td>
                        <td><strong>Rp {Math.round(ln.totalCost || 0).toLocaleString(currencyLocale)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                  🍱 Rincian Produk Hasil Produksi & Alokasi Biaya (Multi-Output)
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
                        <td>{out.actualQuantity} {out.uom?.symbol || out.uom?.name}</td>
                        <td><span className="badge badge-primary">{out.costAllocationPercent}%</span></td>
                        <td><strong>Rp {Math.round(out.unitCost || 0).toLocaleString(currencyLocale)}</strong></td>
                        <td>Rp {Math.round(out.allocatedTotalCost || 0).toLocaleString(currencyLocale)}</td>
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

