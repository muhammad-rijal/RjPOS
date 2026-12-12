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

interface BrandItem {
  id: string;
  code: string;
  name: string;
  createdAt?: string;
  products?: any[];
  _count?: { products: number };
}

export default function BrandsPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [brands, setBrands] = useState<BrandItem[]>([]);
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
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Brands
  const loadBrands = async () => {
    setLoading(true);
    try {
      const res = await api.get<BrandItem[]>('/catalog/brands');
      setBrands(res || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data brand' : 'Failed to load brands'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBrands();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const filteredBrands = brands.filter(
    (b) =>
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      b.code.toLowerCase().includes(search.toLowerCase()),
  );

  const paginatedBrands = filteredBrands.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      code: `BRD_${Date.now().toString().slice(-5)}`,
      name: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (brand: BrandItem) => {
    setEditingId(brand.id);
    setFormData({
      code: brand.code,
      name: brand.name,
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Save Brand
  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError(locale === 'id' ? 'Nama Brand wajib diisi' : 'Brand Name is required');
      return;
    }
    if (!formData.code.trim()) {
      setFormError(locale === 'id' ? 'Kode Brand wajib diisi' : 'Brand Code is required');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      if (editingId) {
        await api.put(`/catalog/brands/${editingId}`, {
          name: formData.name.trim(),
        });
        showNotification('success', locale === 'id' ? 'Brand berhasil diperbarui' : 'Brand updated successfully');
      } else {
        await api.post('/catalog/brands', {
          code: formData.code.trim().toUpperCase(),
          name: formData.name.trim(),
        });
        showNotification('success', locale === 'id' ? 'Brand baru berhasil dibuat' : 'Brand created successfully');
      }
      setModalOpen(false);
      loadBrands();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan brand' : 'Failed to save brand'));
    } finally {
      setIsSaving(false);
    }
  };

  // Delete Brand
  const [brandToDelete, setBrandToDelete] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteBrand = (id: string, name: string) => {
    setBrandToDelete({ id, name });
  };

  const confirmDeleteBrand = async () => {
    if (!brandToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/catalog/brands/${brandToDelete.id}`);
      showNotification('success', locale === 'id' ? `Brand "${brandToDelete.name}" berhasil dihapus` : `Brand "${brandToDelete.name}" deleted successfully`);
      setBrandToDelete(null);
      loadBrands();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus brand' : 'Failed to delete brand'));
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
            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{t('brand.title')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px', fontWeight: 700 }}>{t('brand.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {t('brand.subtitle')}
          </p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('brand.create')}</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ maxWidth: '400px' }}>
          <input
            type="text"
            className="form-input"
            placeholder={t('brand.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Brands Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '180px' }}>{t('brand.code')}</th>
              <th>{t('brand.name')}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={3} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : filteredBrands.length === 0 ? (
              <tr>
                <td colSpan={3} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('brand.noBrands')}
                </td>
              </tr>
            ) : (
              paginatedBrands.map((b) => (
                <tr key={b.id}>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                      {b.code}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{b.name}</div>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      size="sm"
                      align="right"
                      actions={[
                        {
                          label: t('common.edit'),
                          onClick: () => openEditModal(b),
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          ),
                        },
                        {
                          label: t('common.delete'),
                          onClick: () => handleDeleteBrand(b.id, b.name),
                          danger: true,
                          confirmMessage: locale === 'id' ? `Apakah Anda yakin ingin menghapus brand "${b.name}"?` : `Are you sure you want to delete brand "${b.name}"?`,
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                          ),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredBrands.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(sz) => {
            setPageSize(sz);
            setCurrentPage(1);
          }}
          itemLabel={locale === 'id' ? 'brand' : 'brands'}
        />
      </div>

      {/* Modal: Create / Edit Brand */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <form
          onSubmit={handleSaveBrand}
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
              {editingId ? (locale === 'id' ? 'Edit Brand' : 'Edit Brand') : (locale === 'id' ? 'Tambah Brand Baru' : 'Add New Brand')}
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
              <label className="form-label">{locale === 'id' ? 'Kode Brand' : 'Brand Code'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: INDOFOOD' : 'Example: INDOFOOD'}
                value={formData.code}
                onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                disabled={Boolean(editingId)}
                required
                style={{ fontFamily: 'monospace', fontWeight: 700 }}
              />
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                {locale === 'id' ? 'Kode unik pengenal merek (tidak dapat diubah setelah dibuat).' : 'Unique brand identifier (cannot be changed once created).'}
              </span>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Nama Brand / Merek' : 'Brand Name'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: Indofood Sukses Makmur' : 'Example: Food Corp'}
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                required
                style={{ fontWeight: 600 }}
              />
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
              {isSaving ? t('common.loading') : (locale === 'id' ? 'Simpan Brand' : 'Save Brand')}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Standardized Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!brandToDelete}
        title={locale === 'id' ? 'Hapus Brand / Merk' : 'Delete Brand'}
        message={
          brandToDelete
            ? (locale === 'id'
                ? `Apakah Anda yakin ingin menghapus brand "${brandToDelete.name}"? Tindakan ini tidak dapat dibatalkan.`
                : `Are you sure you want to delete brand "${brandToDelete.name}"? This action cannot be undone.`)
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Hapus Brand' : 'Yes, Delete Brand'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={isDeleting}
        onConfirm={confirmDeleteBrand}
        onCancel={() => setBrandToDelete(null)}
      />
    </div>
  );
}
