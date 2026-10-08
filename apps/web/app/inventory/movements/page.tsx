'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';
import { useToast } from '@/lib/toast-context';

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

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  code: string;
  basePurchasePrice?: number;
  baseUomId?: string;
  isLotTracked?: boolean;
}

interface MovementItem {
  id: string;
  createdAt: string;
  movementType: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  referenceType: string;
  referenceId?: string;
  notes?: string;
  actor: string;
  product?: { id: string; name: string; sku: string; code: string; baseUom?: { name: string; code: string } };
  warehouse?: { id: string; name: string; code: string };
  lot?: { id: string; lotNumber: string; expiryDate?: string };
}

interface UserOption {
  id: string;
  email: string;
  displayName: string;
  roles?: { id: string; code: string; name: string }[];
}

export default function StockMovementsPage() {
  const { t, locale } = useI18n();
  const { activeOutlet, activeWarehouse, selectedOutletIds } = useAuth();
  const { toast } = useToast();

  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);

  // Filter States
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);

  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal State: Record Movement / Manual Adjustment
  const [modalOpen, setModalOpen] = useState(false);
  const [modalOutletId, setModalOutletId] = useState<string>('');
  const [formData, setFormData] = useState({
    warehouseId: '',
    productId: '',
    uomId: '',
    movementType: 'ADJUSTMENT_IN',
    quantity: '' as any,
    unitCost: '' as any,
    referenceType: 'MANUAL_ADJUSTMENT',
    referenceId: '',
    notes: '',
    supervisorUserId: '',
    supervisorPin: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  // Load Metadata
  const loadMeta = async () => {
    try {
      const [whRes, prdRes, outRes, usersRes] = await Promise.all([
        api.get<WarehouseOption[]>('/company/warehouses'),
        api.get<{ items: ProductOption[] }>('/catalog/products?limit=100'),
        api.get<OutletOption[]>('/company/outlets'),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      const loadedWhs = whRes || [];
      setWarehouses(loadedWhs);
      setProducts(prdRes.items || []);
      setOutlets(outRes || []);
      setUsers(usersRes || []);
    } catch (err) {
      console.warn('Could not load movement meta:', err);
    }
  };

  useEffect(() => {
    loadMeta();
  }, [activeWarehouse]);

  useEffect(() => {
    const handleOutletChanged = async () => {
      setSelectedWarehouseId('');
      await loadMeta();
      loadMovements();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Load Movements List
  const loadMovements = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);
      if (selectedProductId) params.append('productId', selectedProductId);
      if (selectedType) params.append('movementType', selectedType);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);

      const res = await api.get<{ items: MovementItem[]; total: number }>(
        `/inventory/movements?${params.toString()}`,
      );
      setMovements(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memuat daftar mutasi inventori');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMovements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, selectedWarehouseId, selectedProductId, selectedType, startDate, endDate, selectedOutletIds]);

  // Open Record Modal
  const openRecordModal = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum mencatat mutasi stok.' : 'Please select a specific outlet in the header before recording stock movement.');
      return;
    }
    const defOut = (activeOutlet && outlets.find((o) => o.id === activeOutlet.id)) || outlets[0];
    const defWh = activeWarehouse?.id || defOut?.warehouses?.[0]?.id || warehouses[0]?.id || '';
    setModalOutletId(defOut?.id || '');
    setFormData({
      warehouseId: defWh,
      productId: '',
      uomId: '',
      movementType: 'ADJUSTMENT_IN',
      quantity: '' as any,
      unitCost: '' as any,
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceId: `ADJ-${Date.now().toString().slice(-6)}`,
      notes: '',
      supervisorUserId: '',
      supervisorPin: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Handle Product Selection in Modal
  const handleSelectProduct = (prdId: string) => {
    const selected = products.find((p) => p.id === prdId);
    setFormData((prev) => ({
      ...prev,
      productId: prdId,
      unitCost: selected?.basePurchasePrice || prev.unitCost,
    }));
  };

  // Submit Stock Movement
  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.warehouseId || !formData.productId || !formData.quantity) {
      setFormError('Harap lengkapi gudang, produk, dan jumlah unit mutasi.');
      return;
    }

    // Require Supervisor & PIN if adjustment
    if (formData.movementType.includes('ADJUSTMENT')) {
      if (!formData.supervisorUserId) {
        setFormError('Harap pilih Supervisor / Manager yang memberikan otorisasi penyesuaian.');
        return;
      }
      if (!formData.supervisorPin) {
        setFormError('PIN Supervisor wajib diisi untuk otorisasi penyesuaian stok (Adjustment).');
        return;
      }
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const selectedProduct = products.find((p) => p.id === formData.productId);
      const ratio = Number((formData as any).uomRatio) || 1;
      const rawQty = Number(formData.quantity);
      const baseQty = rawQty * ratio;
      const isOutflow = formData.movementType === 'OUT' || formData.movementType === 'ADJUSTMENT_OUT' || formData.movementType === 'TRANSFER_OUT';
      const finalQuantity = isOutflow ? -Math.abs(baseQty) : Math.abs(baseQty);
      const rawUnitCost = Number(formData.unitCost) || 0;
      const baseUnitCost = ratio > 1 ? rawUnitCost / ratio : rawUnitCost;

      const supervisor = users.find((u) => u.id === formData.supervisorUserId);
      const supervisorName = supervisor ? supervisor.displayName : '';
      const notesWithAuth = formData.supervisorUserId
        ? `${formData.notes || 'Penyesuaian Manual'} (Otorisasi: ${supervisorName})`
        : (formData.notes || 'Penyesuaian Manual');

      const payload = {
        warehouseId: formData.warehouseId,
        productId: formData.productId,
        uomId: selectedProduct?.baseUomId || formData.uomId || undefined,
        movementType: formData.movementType,
        quantity: finalQuantity,
        unitCost: baseUnitCost,
        referenceType: formData.referenceType || 'MANUAL_ADJUSTMENT',
        referenceId: formData.referenceId || undefined,
        notes: notesWithAuth,
        supervisorUserId: formData.supervisorUserId || undefined,
        supervisorPin: formData.supervisorPin || undefined,
      };

      await api.post('/inventory/movements', payload);
      showNotification('success', 'Mutasi stok berhasil dicatat ke buku besar inventori!');
      setModalOpen(false);
      loadMovements();
    } catch (err: any) {
      setFormError(err.message || 'Gagal mencatat mutasi stok.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  const formatDocumentRef = (refId?: string, notes?: string) => {
    if (!refId) return '';
    if (refId.startsWith('cm') && refId.length >= 24) {
      const match = notes?.match(/(ORD-[\w-]+|SO-[\w-]+|GRN-[\w-]+|PO-[\w-]+|TRF-[\w-]+|ADJ-[\w-]+|INV-[\w-]+|VAL-[\w-]+)/i);
      if (match) return `#${match[1]}`;
      return `#${refId.slice(0, 8)}...`;
    }
    return refId.startsWith('#') ? refId : `#${refId}`;
  };

  const getBadgeClass = (type: string) => {
    if (type.includes('IN') || type === 'PO_RECEIPT') return 'badge-success';
    if (type.includes('OUT') || type === 'POS_SALE') return 'badge-danger';
    if (type.includes('TRANSFER')) return 'badge-primary';
    return 'badge-neutral';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Mutasi Stok & Penyesuaian (Movements)' : 'Stock Movements & Adjustments'}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {locale === 'id'
              ? 'Catatan buku besar mutasi transaksi inventori: memeriksa rincian transaksi barang masuk, keluar, transfer, dan penyesuaian (Adjustment).'
              : 'Detailed transaction movement ledger: audit trails for goods in, out, sales deductions, transfers, and adjustments.'}
          </p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={openRecordModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{locale === 'id' ? '+ Catat Penyesuaian Stok' : '+ Record Adjustment'}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'center' }}>

          {/* Warehouse Selector */}
          <div>
            <SearchableSelect
              options={[
                { value: '', label: '-- Semua Gudang --' },
                ...warehouses.map((w) => ({
                  value: w.id,
                  label: `📦 ${w.name}`,
                  subLabel: w.code,
                })),
              ]}
              value={selectedWarehouseId}
              onChange={(whId) => {
                setSelectedWarehouseId(whId);
                setPage(1);
              }}
              placeholder={locale === 'id' ? '-- Semua Gudang --' : '-- All Warehouses --'}
              searchPlaceholder="Cari gudang..."
            />
          </div>

          {/* Product Selector */}
          <div>
            <SearchableSelect
              options={[
                { value: '', label: '-- Semua Produk --' },
                ...products.map((p) => ({
                  value: p.id,
                  label: p.name,
                  subLabel: `SKU: ${p.sku}`,
                })),
              ]}
              value={selectedProductId}
              onChange={(pId) => {
                setSelectedProductId(pId);
                setPage(1);
              }}
              placeholder={locale === 'id' ? '-- Semua Produk --' : '-- All Products --'}
              searchPlaceholder="Cari produk / SKU..."
            />
          </div>

          {/* Movement Type */}
          <div>
            <select
              className="form-select"
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{locale === 'id' ? '-- Semua Tipe Mutasi --' : '-- All Movement Types --'}</option>
              <option value="IN">IN (Penerimaan Barang)</option>
              <option value="OUT">OUT (Pengeluaran)</option>
              <option value="PO_RECEIPT">PO_RECEIPT (Penerimaan PO)</option>
              <option value="POS_SALE">POS_SALE (Penjualan Kasir)</option>
              <option value="POS_RETURN">POS_RETURN (Retur Penjualan)</option>
              <option value="TRANSFER_IN">TRANSFER_IN (Transfer Masuk)</option>
              <option value="TRANSFER_OUT">TRANSFER_OUT (Transfer Keluar)</option>
              <option value="ADJUSTMENT_IN">ADJUSTMENT_IN (Penyesuaian Masuk)</option>
              <option value="ADJUSTMENT_OUT">ADJUSTMENT_OUT (Penyesuaian Keluar)</option>
              <option value="OPNAME_ADJUSTMENT">OPNAME_ADJUSTMENT (Hasil Opname)</option>
            </select>
          </div>

          {/* Start Date */}
          <div>
            <input
              type="date"
              className="form-input"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {/* End Date */}
          <div>
            <input
              type="date"
              className="form-input"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </div>

      {/* Movements Ledger Table */}
      <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
        <div className="table-container" style={{ border: 'none', borderRadius: '0' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{locale === 'id' ? 'Waktu & Tanggal' : 'Date & Time'}</th>
                <th>{locale === 'id' ? 'Tipe Mutasi' : 'Movement Type'}</th>
                <th>{locale === 'id' ? 'Produk & SKU' : 'Product & SKU'}</th>
                <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Perubahan Qty' : 'Qty Change'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP Unit' : 'Unit Cost'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai' : 'Total Value'}</th>
                <th>{locale === 'id' ? 'Dokumen / Referensi' : 'Document / Reference'}</th>
                <th>{locale === 'id' ? 'Lot / Batch' : 'Lot / Batch'}</th>
                <th>{locale === 'id' ? 'Pengguna / Pelaku' : 'User / Actor'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {t('common.loading')}
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Belum ada riwayat mutasi stok.
                  </td>
                </tr>
              ) : (
                movements.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <span style={{ fontSize: '13px', fontWeight: 600 }}>
                        {new Date(m.createdAt).toLocaleDateString(currencyLocale)}
                      </span>
                      <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)' }}>
                        {new Date(m.createdAt).toLocaleTimeString(currencyLocale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${getBadgeClass(m.movementType)}`}>
                        {m.movementType}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--text-main)' }}>{m.product?.name || 'Produk'}</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {m.product?.sku}
                      </div>
                    </td>
                    <td>
                      <span>{m.warehouse?.name || '-'}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <strong style={{ fontSize: '14px', color: m.quantity > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {m.product?.baseUom?.code || ''}
                      </strong>
                    </td>
                    <td style={{ textAlign: 'right', fontSize: '13px' }}>
                      Rp {Math.round(m.unitCost).toLocaleString(currencyLocale)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>
                      Rp {Math.round(m.totalCost).toLocaleString(currencyLocale)}
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{m.referenceType}</span>
                      {m.referenceId && (
                        <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {formatDocumentRef(m.referenceId, m.notes)}
                        </span>
                      )}
                      {m.notes && (
                        <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-subtle)' }}>
                          {m.notes}
                        </span>
                      )}
                    </td>
                    <td>
                      {m.lot?.lotNumber ? (
                        <span className="badge badge-neutral" style={{ fontFamily: 'var(--font-mono)' }}>
                          {m.lot.lotNumber}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                      )}
                    </td>
                    <td>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {m.actor || 'System'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={setLimit}
          itemLabel="mutasi"
        />
      </div>

      {/* Modal: Record Stock Movement / Manual Adjustment */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Catat Penyesuaian / Mutasi Stok Manual' : 'Record Manual Stock Adjustment'}</h2>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
              {formError}
            </div>
          )}

          <form onSubmit={handleSaveMovement}>
            {/* Locked Outlet -> Warehouse */}
            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {locale === 'id' ? '1. Outlet / Cabang (Mengikuti Header)' : '1. Outlet / Branch (Locked to Header)'}
              </label>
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
                <span style={{ fontWeight: 700, fontSize: '13px' }}>
                  🏬 {outlets.find((o) => o.id === modalOutletId)?.name || activeOutlet?.name || 'Outlet'}
                </span>
                <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Otomatis</span>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">{locale === 'id' ? '2. Pilih Gudang *' : '2. Select Warehouse *'}</label>
              <SearchableSelect
                options={(modalOutletId
                  ? (outlets.find((o) => o.id === modalOutletId)?.warehouses || [])
                  : warehouses
                ).map((w) => ({
                  value: w.id,
                  label: `📦 ${w.name}`,
                  subLabel: w.code,
                }))}
                value={formData.warehouseId}
                onChange={(whId) => setFormData((prev) => ({ ...prev, warehouseId: whId }))}
                placeholder={locale === 'id' ? '-- Pilih Gudang --' : '-- Select Warehouse --'}
                searchPlaceholder="Cari gudang..."
              />
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">{locale === 'id' ? 'Pilih Produk *' : 'Select Product *'}</label>
              <SearchableSelect
                options={products.map((p) => ({
                  value: p.id,
                  label: p.name,
                  subLabel: `SKU: ${p.sku} | HPP: Rp ${(p.basePurchasePrice || 0).toLocaleString(currencyLocale)}`,
                }))}
                value={formData.productId}
                onChange={(pId) => handleSelectProduct(pId)}
                placeholder={locale === 'id' ? '-- Pilih Produk --' : '-- Select Product --'}
                searchPlaceholder="Cari produk / SKU..."
              />
            </div>

            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">Jenis Mutasi *</label>
                <select
                  className="form-select"
                  value={formData.movementType}
                  onChange={(e) => setFormData((prev) => ({ ...prev, movementType: e.target.value }))}
                  required
                >
                  <option value="ADJUSTMENT_IN">ADJUSTMENT IN (+ Menambah Stok)</option>
                  <option value="ADJUSTMENT_OUT">ADJUSTMENT OUT (- Mengurangi Stok)</option>
                  <option value="IN">IN (+ Barang Masuk)</option>
                  <option value="OUT">OUT (- Barang Keluar)</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Jumlah Unit & Satuan (Qty & UoM) *</label>
                <QuantityWithUomInput
                  productId={formData.productId}
                  products={products}
                  qty={formData.quantity}
                  selectedUomId={formData.uomId}
                  onChangeQty={(q) => setFormData((prev) => ({ ...prev, quantity: q }))}
                  onChangeUom={(uomId, ratio) => setFormData((prev) => ({ ...prev, uomId, uomRatio: ratio }))}
                  min={1}
                  style={{ width: '100%' }}
                  inputStyle={{ width: '100%', textAlign: 'left' }}
                />
              </div>
            </div>

            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">HPP / Biaya Satuan (Unit Cost Rp)</label>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  value={formData.unitCost}
                  onChange={(e) => setFormData((prev) => ({ ...prev, unitCost: parseFloat(e.target.value) || 0 }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">No. Referensi / Berita Acara</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Contoh: ADJ-20260920"
                  value={formData.referenceId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, referenceId: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">Alasan / Catatan Penyesuaian</label>
              <input
                type="text"
                className="form-input"
                placeholder="Barang rusak, selisih fisik, sampling, retur, dll..."
                value={formData.notes}
                onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                required
              />
            </div>

            {/* Supervisor / Manager Authorization */}
            <div className="form-group" style={{ marginBottom: '18px', background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <label className="form-label" style={{ color: 'var(--color-warning)', fontWeight: 700, margin: 0 }}>
                  🔒 Otorisasi Supervisor / Manager *
                </label>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Wajib untuk Penyesuaian Stok (BR-009)</span>
              </div>

              <div className="grid-2" style={{ gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>
                    1. Supervisor / Manager Pengotorisasi *
                  </label>
                  <SearchableSelect
                    options={users.map((u) => ({
                      value: u.id,
                      label: u.displayName,
                      subLabel: (u.roles && u.roles.length > 0 ? (Array.isArray(u.roles) ? (typeof u.roles[0] === 'string' ? u.roles.join(', ') : u.roles.map((r: any) => r.name || r).join(', ')) : String(u.roles)) : u.email),
                    }))}
                    value={formData.supervisorUserId}
                    onChange={(val) => setFormData((prev) => ({ ...prev, supervisorUserId: val }))}
                    placeholder="-- Pilih Supervisor / Manager --"
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>
                    2. PIN Otorisasi *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    className="form-input"
                    placeholder="Masukkan 4-6 digit PIN..."
                    value={formData.supervisorPin}
                    onChange={(e) => setFormData((prev) => ({ ...prev, supervisorPin: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                    maxLength={6}
                    required={formData.movementType.includes('ADJUSTMENT')}
                  />
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
                Penyesuaian saldo inventori memerlukan otorisasi Supervisor untuk memastikan akuntabilitas audit trail (BR-009).
              </span>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn btn-secondary"
                disabled={isSubmitting}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Menyimpan...' : '✓ Simpan Mutasi'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>
    </div>
  );
}
