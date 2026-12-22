'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { useI18n } from '@/lib/i18n';
import { roundFactor, type UomStandardConversion } from '@/lib/uom-standard';

interface UomOption {
  id: string;
  code: string;
  name: string;
}

interface Props {
  uoms: UomOption[];
}

/**
 * Master faktor konversi standar (mis. 1 KG = 1000 GRAM).
 * Dipakai form konversi produk untuk mengisi rasio otomatis & memberi peringatan bila rasio berbeda.
 */
export function UomStandardConversionsSection({ uoms }: Props) {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const isId = locale === 'id';

  const [items, setItems] = useState<UomStandardConversion[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UomStandardConversion | null>(null);
  const [form, setForm] = useState({ fromUomId: '', toUomId: '', factor: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [toDelete, setToDelete] = useState<UomStandardConversion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<UomStandardConversion[]>('/catalog/uom-standard-conversions');
      setItems(Array.isArray(res) ? res : []);
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal memuat konversi standar' : 'Failed to load standard conversions'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const uomById = useMemo(() => new Map(uoms.map((u) => [u.id, u])), [uoms]);
  const code = (id: string, fallback?: { code: string }) => uomById.get(id)?.code || fallback?.code || '?';
  const paginated = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const openCreate = () => {
    setEditing(null);
    setForm({ fromUomId: '', toUomId: '', factor: '' });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (item: UomStandardConversion) => {
    setEditing(item);
    setForm({ fromUomId: item.fromUomId, toUomId: item.toUomId, factor: String(item.factor) });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const factor = Number(form.factor);
    if (!editing && (!form.fromUomId || !form.toUomId)) {
      setFormError(isId ? 'Pilih satuan asal dan tujuan.' : 'Select the source and target units.');
      return;
    }
    if (!editing && form.fromUomId === form.toUomId) {
      setFormError(isId ? 'Satuan asal dan tujuan tidak boleh sama.' : 'Source and target units must differ.');
      return;
    }
    if (!(factor > 0)) {
      setFormError(isId ? 'Faktor harus lebih dari 0.' : 'Factor must be greater than 0.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await api.put(`/catalog/uom-standard-conversions/${editing.id}`, { factor });
        showToast('success', isId ? 'Konversi standar diperbarui' : 'Standard conversion updated');
      } else {
        await api.post('/catalog/uom-standard-conversions', { fromUomId: form.fromUomId, toUomId: form.toUomId, factor });
        showToast('success', isId ? 'Konversi standar ditambahkan' : 'Standard conversion added');
      }
      setModalOpen(false);
      load();
    } catch (err: any) {
      setFormError(err?.message || (isId ? 'Gagal menyimpan konversi standar' : 'Failed to save standard conversion'));
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      const res = await api.post<{ createdCount: number; created: string[] }>('/catalog/uom-standard-conversions/seed-defaults', {});
      if (res?.createdCount) {
        showToast('success', isId ? `${res.createdCount} faktor umum ditambahkan: ${res.created.join(', ')}` : `${res.createdCount} common factors added: ${res.created.join(', ')}`);
      } else {
        showToast('info', isId ? 'Tidak ada faktor umum baru. Semua pasangan satuan yang dikenali sudah terdaftar.' : 'No new common factors. All recognized unit pairs are already registered.');
      }
      load();
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal menambahkan faktor umum' : 'Failed to add common factors'));
    } finally {
      setSeeding(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/catalog/uom-standard-conversions/${toDelete.id}`);
      showToast('success', isId ? 'Konversi standar dihapus' : 'Standard conversion deleted');
      setToDelete(null);
      load();
    } catch (err: any) {
      showToast('error', err?.message || (isId ? 'Gagal menghapus konversi standar' : 'Failed to delete standard conversion'));
    } finally {
      setDeleting(false);
    }
  };

  const previewFactor = Number(form.factor);
  const previewFrom = code(form.fromUomId);
  const previewTo = code(form.toUomId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
            {isId ? 'Konversi Standar' : 'Standard Conversions'}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            {isId
              ? 'Faktor acuan antar satuan (mis. 1 KG = 1000 GRAM). Dipakai untuk mengisi rasio otomatis dan memberi peringatan di form konversi produk. Konversi stok tetap diatur per produk.'
              : 'Reference factors between units (e.g. 1 KG = 1000 GRAM). Used to auto-fill ratios and warn in the product conversion form. Stock conversions are still set per product.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="btn btn-secondary" onClick={handleSeedDefaults} disabled={seeding}>
            {seeding ? (isId ? 'Memproses...' : 'Processing...') : (isId ? 'Isi Faktor Umum' : 'Add Common Factors')}
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            {isId ? '+ Tambah Konversi Standar' : '+ Add Standard Conversion'}
          </button>
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{isId ? 'Konversi' : 'Conversion'}</th>
              <th>{isId ? 'Arah Sebaliknya' : 'Reverse'}</th>
              <th style={{ textAlign: 'right', width: '90px' }}>{isId ? 'Aksi' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={3} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                  <span className="spinner spinner-sm" />
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={3} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                  {isId
                    ? 'Belum ada konversi standar. Klik "Isi Faktor Umum" untuk menambahkan KG/GRAM, LITER/ML, dan lainnya secara otomatis.'
                    : 'No standard conversions yet. Click "Add Common Factors" to add KG/GRAM, LITER/ML, and more automatically.'}
                </td>
              </tr>
            ) : (
              paginated.map((c) => (
                <tr key={c.id}>
                  <td style={{ fontWeight: 600 }}>
                    1 {code(c.fromUomId, c.fromUom)} = {roundFactor(c.factor)} {code(c.toUomId, c.toUom)}
                  </td>
                  <td style={{ color: 'var(--text-muted)' }}>
                    1 {code(c.toUomId, c.toUom)} = {roundFactor(1 / c.factor)} {code(c.fromUomId, c.fromUom)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      actions={[
                        { label: isId ? 'Ubah Faktor' : 'Edit Factor', onClick: () => openEdit(c) },
                        { label: isId ? 'Hapus' : 'Delete', variant: 'danger', onClick: () => setToDelete(c) },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={currentPage}
        totalItems={items.length}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel={isId ? 'konversi' : 'conversions'}
      />

      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <form
          onSubmit={handleSave}
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '460px',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
        >
          <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
              {editing ? (isId ? 'Ubah Faktor Konversi Standar' : 'Edit Standard Conversion Factor') : (isId ? 'Tambah Konversi Standar' : 'Add Standard Conversion')}
            </h3>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm" style={{ borderRadius: '50%', width: '30px', height: '30px', padding: 0 }}>
              ✕
            </button>
          </div>

          <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {formError && (
              <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-danger-bg)', border: '1px solid var(--color-danger)', color: 'var(--color-danger)', fontSize: '12px', fontWeight: 600 }}>
                {formError}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">{isId ? 'Dari Satuan' : 'From Unit'} *</label>
                <select className="form-select" value={form.fromUomId} disabled={Boolean(editing)} onChange={(e) => setForm((p) => ({ ...p, fromUomId: e.target.value }))}>
                  <option value="">{isId ? '-- Pilih --' : '-- Select --'}</option>
                  {uoms.map((u) => (
                    <option key={u.id} value={u.id}>{u.code} - {u.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">{isId ? 'Ke Satuan' : 'To Unit'} *</label>
                <select className="form-select" value={form.toUomId} disabled={Boolean(editing)} onChange={(e) => setForm((p) => ({ ...p, toUomId: e.target.value }))}>
                  <option value="">{isId ? '-- Pilih --' : '-- Select --'}</option>
                  {uoms.map((u) => (
                    <option key={u.id} value={u.id}>{u.code} - {u.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{isId ? 'Faktor' : 'Factor'} *</label>
              <input
                type="number"
                className="form-input"
                min="0"
                step="any"
                placeholder={isId ? 'Contoh: 1000' : 'Example: 1000'}
                value={form.factor}
                onChange={(e) => setForm((p) => ({ ...p, factor: e.target.value }))}
              />
              {form.fromUomId && form.toUomId && previewFactor > 0 && (
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px', display: 'block' }}>
                  1 {previewFrom} = {roundFactor(previewFactor)} {previewTo} · 1 {previewTo} = {roundFactor(1 / previewFactor)} {previewFrom}
                </span>
              )}
            </div>
          </div>

          <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              {isId ? 'Batal' : 'Cancel'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? (isId ? 'Menyimpan...' : 'Saving...') : (isId ? 'Simpan' : 'Save')}
            </button>
          </div>
        </form>
      </ModalPortal>

      <ConfirmationModal
        isOpen={!!toDelete}
        title={isId ? 'Hapus Konversi Standar' : 'Delete Standard Conversion'}
        message={
          toDelete
            ? (isId
                ? `Hapus konversi standar 1 ${code(toDelete.fromUomId, toDelete.fromUom)} = ${roundFactor(toDelete.factor)} ${code(toDelete.toUomId, toDelete.toUom)}? Konversi yang sudah tersimpan di produk tidak terpengaruh.`
                : `Delete standard conversion 1 ${code(toDelete.fromUomId, toDelete.fromUom)} = ${roundFactor(toDelete.factor)} ${code(toDelete.toUomId, toDelete.toUom)}? Conversions already saved on products are not affected.`)
            : ''
        }
        confirmLabel={isId ? 'Ya, Hapus' : 'Yes, Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
