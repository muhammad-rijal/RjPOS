'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { useI18n } from '@/lib/i18n';
import { UomStandardConversionsSection } from '@/components/catalog/UomStandardConversionsSection';

interface UomItem {
  id: string;
  code: string;
  name: string;
  symbol?: string;
  createdAt?: string;
  _count?: { baseProducts: number };
}

export default function UomsPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [uoms, setUoms] = useState<UomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    symbol: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load UOMs
  const loadUoms = async () => {
    setLoading(true);
    try {
      const res = await api.get<UomItem[]>('/catalog/uoms');
      setUoms(res || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data satuan UoM' : 'Failed to load UoMs'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUoms();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const filteredUoms = uoms.filter(
    (u) =>
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.code.toLowerCase().includes(search.toLowerCase()) ||
      (u.symbol && u.symbol.toLowerCase().includes(search.toLowerCase())),
  );

  const paginatedUoms = filteredUoms.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      code: '',
      name: '',
      symbol: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (uom: UomItem) => {
    setEditingId(uom.id);
    setFormData({
      code: uom.code,
      name: uom.name,
      symbol: uom.symbol || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Save UOM
  const handleSaveUom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError(locale === 'id' ? 'Nama Satuan wajib diisi' : 'UoM Name is required');
      return;
    }
    if (!formData.code.trim()) {
      setFormError(locale === 'id' ? 'Kode Satuan wajib diisi' : 'UoM Code is required');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      if (editingId) {
        await api.put(`/catalog/uoms/${editingId}`, {
          name: formData.name.trim(),
          symbol: formData.symbol.trim() || undefined,
        });
        showNotification('success', locale === 'id' ? 'Satuan berhasil diperbarui' : 'UoM updated successfully');
      } else {
        await api.post('/catalog/uoms', {
          code: formData.code.trim().toUpperCase(),
          name: formData.name.trim(),
          symbol: formData.symbol.trim() || formData.code.trim().toLowerCase(),
        });
        showNotification('success', locale === 'id' ? 'Satuan baru berhasil dibuat' : 'UoM created successfully');
      }
      setModalOpen(false);
      loadUoms();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan satuan UoM' : 'Failed to save UoM'));
    } finally {
      setIsSaving(false);
    }
  };

  // Delete UOM
  const [uomToDelete, setUomToDelete] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteUom = (id: string, name: string) => {
    setUomToDelete({ id, name });
  };

  const confirmDeleteUom = async () => {
    if (!uomToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/catalog/uoms/${uomToDelete.id}`);
      showNotification('success', locale === 'id' ? `Satuan "${uomToDelete.name}" berhasil dihapus` : `Unit "${uomToDelete.name}" deleted successfully`);
      setUomToDelete(null);
      loadUoms();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus satuan' : 'Failed to delete unit'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Link href="/catalog/products" style={{ color: 'var(--brand-ocean)', fontSize: '12px', textDecoration: 'none' }}>
              ← {t('product.title')}
            </Link>
            <span style={{ color: 'var(--text-subtle)', fontSize: '12px' }}>/</span>
            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{t('uom.title')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px', fontWeight: 700 }}>{t('uom.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {t('uom.subtitle')}
          </p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('uom.create')}</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ maxWidth: '400px' }}>
          <input
            type="text"
            className="form-input"
            placeholder={t('uom.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* UOM Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '150px' }}>{t('uom.code')}</th>
              <th>{t('uom.name')}</th>
              <th style={{ width: '150px' }}>{t('uom.precision')}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredUoms.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('uom.noUoms')}
                </td>
              </tr>
            ) : (
              paginatedUoms.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                      {u.code}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{u.name}</div>
                  </td>
                  <td>
                    <span className="badge badge-neutral">{u.symbol || u.code.toLowerCase()}</span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      actions={[
                        {
                          label: locale === 'id' ? 'Edit Satuan' : 'Edit UoM',
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          ),
                          onClick: () => openEditModal(u),
                        },
                        {
                          label: locale === 'id' ? 'Hapus Satuan' : 'Delete UoM',
                          variant: 'danger',
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                          ),
                          onClick: () => handleDeleteUom(u.id, u.name),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <Pagination
        currentPage={currentPage}
        totalItems={filteredUoms.length}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel={locale === 'id' ? 'satuan' : 'units of measure'}
      />

      {/* Faktor konversi standar (acuan isi otomatis & peringatan di form konversi produk) */}
      {!loading && <UomStandardConversionsSection uoms={uoms} />}

      {/* Modal: Create / Edit UOM */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <form
          onSubmit={handleSaveUom}
          style={{
            width: '100%',
            maxWidth: '480px',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              padding: '16px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
              {editingId ? (locale === 'id' ? 'Edit Satuan (UoM)' : 'Edit Unit of Measure (UoM)') : (locale === 'id' ? 'Tambah Satuan (UoM) Baru' : 'Add New Unit of Measure')}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: '50%', width: '30px', height: '30px', padding: 0 }}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Kode Satuan' : 'UoM Code'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: PCS, BOX, PACK, KG' : 'Example: PCS, BOX, PACK, KG'}
                value={formData.code}
                onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                disabled={Boolean(editingId)}
                required
                style={{ fontFamily: 'monospace', fontWeight: 700 }}
              />
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                {locale === 'id' ? 'Kode unik satuan huruf besar (tidak dapat diubah setelah dibuat).' : 'Uppercase unique code (cannot be changed once created).'}
              </span>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Nama Satuan' : 'UoM Name'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: Pieces, Kardus/Box, Kilogram' : 'Example: Pieces, Box, Kilogram'}
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                required
                style={{ fontWeight: 600 }}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Simbol / Singkatan Tampilan' : 'Display Symbol / Abbreviation'}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: pcs, box, kg' : 'Example: pcs, box, kg'}
                value={formData.symbol}
                onChange={(e) => setFormData((prev) => ({ ...prev, symbol: e.target.value }))}
              />
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                {locale === 'id' ? 'Simbol yang dicetak pada struk kasir atau label harga.' : 'Symbol printed on receipts and shelf labels.'}
              </span>
            </div>
          </div>

          <div
            style={{
              padding: '14px 24px',
              borderTop: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn btn-secondary"
              disabled={isSaving}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
            >
              {isSaving ? t('common.loading') : (locale === 'id' ? 'Simpan Satuan' : 'Save UoM')}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Standardized Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!uomToDelete}
        title={locale === 'id' ? 'Hapus Satuan UoM' : 'Delete Unit of Measure'}
        message={
          uomToDelete
            ? (locale === 'id'
                ? `Apakah Anda yakin ingin menghapus satuan "${uomToDelete.name}"? Tindakan ini tidak dapat dibatalkan jika satuan sudah dipakai oleh produk katalog.`
                : `Are you sure you want to delete unit "${uomToDelete.name}"? This action cannot be undone if used by existing catalog products.`)
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Hapus Satuan' : 'Yes, Delete Unit'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={isDeleting}
        onConfirm={confirmDeleteUom}
        onCancel={() => setUomToDelete(null)}
      />
    </div>
  );
}
