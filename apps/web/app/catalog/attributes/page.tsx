'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';

export type AttributeDisplayType = 'SELECT' | 'RADIO' | 'COLOR' | 'BUTTON';

export interface AttributeValueItem {
  id?: string;
  name: string;
  code: string;
  colorHex?: string | null;
  sortOrder: number;
}

export interface ProductAttributeItem {
  id: string;
  code: string;
  name: string;
  displayType: AttributeDisplayType;
  values: AttributeValueItem[];
  _count?: {
    attributeLines: number;
  };
  createdAt?: string;
}

export default function AttributesPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { hasPermission } = useAuth();

  const [attributes, setAttributes] = useState<ProductAttributeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form Fields
  const [formData, setFormData] = useState<{
    code: string;
    name: string;
    displayType: AttributeDisplayType;
    values: AttributeValueItem[];
  }>({
    code: '',
    name: '',
    displayType: 'BUTTON',
    values: [],
  });

  // Delete Confirmation Modal
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<ProductAttributeItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const canManage = hasPermission('attribute.manage');

  const loadAttributes = async () => {
    setLoading(true);
    try {
      const res = await api.get<ProductAttributeItem[]>('/catalog/attributes');
      setAttributes(res || []);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat daftar atribut produk' : 'Failed to load product attributes'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttributes();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const filteredAttributes = attributes.filter(
    (a) =>
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.code.toLowerCase().includes(search.toLowerCase()) ||
      a.values?.some((v) => v.name.toLowerCase().includes(search.toLowerCase()) || v.code.toLowerCase().includes(search.toLowerCase()))
  );

  const paginatedAttributes = filteredAttributes.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      code: `ATTR_${Date.now().toString().slice(-5)}`,
      name: '',
      displayType: 'BUTTON',
      values: [
        { name: '', code: '', colorHex: '', sortOrder: 0 },
      ],
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (attr: ProductAttributeItem) => {
    setEditingId(attr.id);
    setFormData({
      code: attr.code,
      name: attr.name,
      displayType: attr.displayType || 'BUTTON',
      values: attr.values && attr.values.length > 0
        ? attr.values.map((v, i) => ({
            id: v.id,
            name: v.name,
            code: v.code,
            colorHex: v.colorHex || '',
            sortOrder: v.sortOrder ?? i,
          }))
        : [{ name: '', code: '', colorHex: '', sortOrder: 0 }],
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddValueRow = () => {
    setFormData((prev) => ({
      ...prev,
      values: [
        ...prev.values,
        {
          name: '',
          code: '',
          colorHex: prev.displayType === 'COLOR' ? 'var(--brand-ocean)' : '',
          sortOrder: prev.values.length,
        },
      ],
    }));
  };

  const handleRemoveValueRow = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      values: prev.values.filter((_, i) => i !== index),
    }));
  };

  const handleValueChange = (index: number, field: keyof AttributeValueItem, val: any) => {
    setFormData((prev) => {
      const updated = [...prev.values];
      const current = updated[index];
      if (!current) return prev;
      const item: AttributeValueItem = {
        ...current,
        [field]: val,
      };
      // Auto-generate code/suffix if empty and name is typed
      if (field === 'name' && (!item.code || item.code.trim() === '')) {
        item.code = String(val).trim().toUpperCase().replace(/\s+/g, '_');
      }
      updated[index] = item;
      return { ...prev, values: updated };
    });
  };

  const handleSaveAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError('Nama atribut wajib diisi.');
      return;
    }
    if (!formData.code.trim()) {
      setFormError('Kode atribut wajib diisi.');
      return;
    }

    // Filter valid values
    const cleanValues = formData.values
      .filter((v) => v.name.trim().length > 0)
      .map((v, i) => ({
        id: v.id,
        name: v.name.trim(),
        code: v.code.trim() || v.name.trim().toUpperCase().replace(/\s+/g, '_'),
        colorHex: formData.displayType === 'COLOR' ? (v.colorHex || 'var(--brand-ocean)') : undefined,
        sortOrder: i,
      }));

    if (cleanValues.length === 0) {
      setFormError((locale === 'id' ? 'Minimal harus ada 1 nilai atribut yang valid (contoh: S, M, L).' : 'At least 1 valid attribute value is required (e.g. S, M, L).'));
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      if (editingId) {
        await api.put(`/catalog/attributes/${editingId}`, {
          name: formData.name.trim(),
          code: formData.code.trim().toUpperCase(),
          displayType: formData.displayType,
          values: cleanValues,
        });
        showToast('success', (locale === 'id' ? `Atribut '${formData.name}' berhasil diperbarui` : `Attribute '${formData.name}' updated successfully`));
      } else {
        await api.post('/catalog/attributes', {
          name: formData.name.trim(),
          code: formData.code.trim().toUpperCase(),
          displayType: formData.displayType,
          values: cleanValues,
        });
        showToast('success', (locale === 'id' ? `Atribut baru '${formData.name}' berhasil ditambahkan` : `New attribute '${formData.name}' added successfully`));
      }
      setModalOpen(false);
      loadAttributes();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan atribut' : 'Failed to save attribute'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAttribute = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/catalog/attributes/${itemToDelete.id}`);
      showToast('success', (locale === 'id' ? `Atribut '${itemToDelete.name}' berhasil dihapus` : `Attribute '${itemToDelete.name}' deleted successfully`));
      setDeleteConfirmOpen(false);
      setItemToDelete(null);
      loadAttributes();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal menghapus atribut produk' : 'Failed to delete product attribute'));
    } finally {
      setIsDeleting(false);
    }
  };

  const getDisplayTypeBadge = (type: AttributeDisplayType) => {
    switch (type) {
      case 'COLOR':
        return { label: 'Warna Visual', color: '#EC4899', bg: 'rgba(236, 72, 153, 0.12)' };
      case 'RADIO':
        return { label: 'Tombol Radio', color: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.12)' };
      case 'SELECT':
        return { label: 'Pilihan Dropdown', color: 'var(--color-warning)', bg: 'var(--color-warning-bg)' };
      case 'BUTTON':
      default:
        return { label: 'Tombol Chip', color: 'var(--brand-ocean)', bg: 'var(--color-info-bg)' };
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header & Breadcrumb */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '8px' }}>
          <Link href="/catalog/products" style={{ color: 'inherit', textDecoration: 'none' }}>{locale === 'id' ? "Katalog Produk" : "Product Catalog"}</Link>
          <span>/</span>
          <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{locale === 'id' ? "Master Atribut Produk" : "Product Attribute Master"}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              {locale === 'id' ? "Master Atribut Produk" : "Product Attribute Master"}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '14px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? "Kelola dimensi variasi produk (Ukuran, Warna, Material, Kapasitas) beserta nilai opsinya." : "Manage product variation dimensions (Size, Color, Material, Capacity) and their option values."}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <Link href="/catalog/variants" className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{locale === 'id' ? "Lihat Daftar Varian Produk" : "View Product Variants"}</span>
            </Link>
            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}
              >
                <span>{locale === 'id' ? 'Tambah Atribut Baru' : 'Add New Attribute'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          marginBottom: '20px',
          backgroundColor: 'var(--bg-surface)',
          padding: '16px 20px',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ position: 'relative', width: '100%', maxWidth: '360px' }}>
          <input
            type="text"
            placeholder={locale === 'id' ? 'Cari atribut atau nilai (contoh: Ukuran, Warna, S, M, XL)...' : 'Search attribute or value (e.g.: Size, Color, S, M, XL)...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-main)',
              fontSize: '13px',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          Total: <strong style={{ color: 'var(--text-main)' }}>{filteredAttributes.length}</strong> atribut
        </div>
      </div>

      {/* Main Table */}
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          overflow: 'hidden',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Kode' : 'Code'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Nama Atribut' : 'Attribute Name'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Tipe Tampilan' : 'Display Type'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Nilai Opsi Terdaftar' : 'Registered Options'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center' }}>{locale === 'id' ? 'Digunakan' : 'In Use'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div className="spinner" style={{ margin: '0 auto 12px' }} />
                    <div>{locale === 'id' ? "Memuat master atribut produk..." : "Loading product attributes..."}</div>
                  </td>
                </tr>
              ) : paginatedAttributes.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: '32px', marginBottom: '8px' }}>🏷️</div>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{locale === 'id' ? "Belum Ada Atribut Produk" : "No Product Attributes Yet"}</div>
                    <div style={{ fontSize: '13px', marginTop: '4px' }}>
                      {search ? (locale === 'id' ? 'Tidak ada atribut yang cocok dengan pencarian.' : 'No attributes match your search.') : (locale === 'id' ? 'Mulai dengan menambahkan dimensi atribut varian seperti Ukuran, Warna, atau Rasa.' : 'Start by adding variant attribute dimensions such as Size, Color, or Flavor.')}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedAttributes.map((attr) => {
                  const badge = getDisplayTypeBadge(attr.displayType);
                  return (
                    <tr
                      key={attr.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <td style={{ padding: '14px 18px', fontWeight: 700, color: 'var(--brand-ocean)', fontSize: '13px' }}>
                        {attr.code}
                      </td>
                      <td style={{ padding: '14px 18px', fontWeight: 600, color: 'var(--text-main)', fontSize: '14px' }}>
                        {attr.name}
                      </td>
                      <td style={{ padding: '14px 18px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 10px',
                            borderRadius: '20px',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: badge.color,
                            backgroundColor: badge.bg,
                          }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {attr.values && attr.values.length > 0 ? (
                            attr.values.map((val, idx) => (
                              <span
                                key={val.id || idx}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '4px 9px',
                                  borderRadius: '6px',
                                  fontSize: '12px',
                                  backgroundColor: 'var(--bg-card)',
                                  border: '1px solid var(--border-subtle)',
                                  color: 'var(--text-main)',
                                }}
                              >
                                {val.colorHex && (
                                  <span
                                    style={{
                                      width: '12px',
                                      height: '12px',
                                      borderRadius: '50%',
                                      backgroundColor: val.colorHex,
                                      border: '1px solid rgba(0,0,0,0.2)',
                                      display: 'inline-block',
                                    }}
                                  />
                                )}
                                <span>{val.name}</span>
                                {val.code && val.code !== val.name && (
                                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>({val.code})</span>
                                )}
                              </span>
                            ))
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Tidak ada nilai" : "No values"}</span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '14px 18px', textAlign: 'center', fontSize: '13px' }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>
                          {attr._count?.attributeLines || 0} produk
                        </span>
                      </td>
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        <ActionMenu
                          actions={[
                            {
                              label: (locale === 'id' ? 'Edit Atribut' : 'Edit Attribute'),
                              onClick: () => openEditModal(attr),
                              icon: (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                              ),
                            },
                            {
                              label: (locale === 'id' ? 'Hapus Atribut' : 'Delete Attribute'),
                              onClick: () => {
                                setItemToDelete(attr);
                                setDeleteConfirmOpen(true);
                              },
                              variant: 'danger',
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredAttributes.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(sz) => {
            setPageSize(sz);
            setCurrentPage(1);
          }}
          itemLabel={locale === 'id' ? 'atribut' : 'attributes'}
        />
      </div>

      {/* Modal: Create / Edit Attribute */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)} zIndex={100000}>
        <form
          onSubmit={handleSaveAttribute}
          style={{
            maxWidth: '680px',
            width: '94vw',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            style={{
              padding: '18px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                {editingId ? (locale === 'id' ? `Edit Atribut: ${formData.name}` : `Edit Attribute: ${formData.name}`) : (locale === 'id' ? "Tambah Atribut Produk Baru" : "Add New Product Attribute")}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Definisikan dimensi karakteristik produk dan daftar opsi nilainya." : "Define product characteristic dimensions and their option values."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
            >
              ✕
            </button>
          </div>

          {/* Form Content */}
          <div style={{ padding: '24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {formError && (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid #EF4444',
                  color: 'var(--color-danger)',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                  {(locale === 'id' ? "Nama Atribut" : "Attribute Name")} <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder={locale === 'id' ? "Contoh: Ukuran, Warna, Material" : "Example: Size, Color, Material"}
                  value={formData.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      name,
                      code: !editingId && (!prev.code || prev.code.startsWith('ATTR_'))
                        ? name.trim().toUpperCase().replace(/\s+/g, '_')
                        : prev.code,
                    }));
                  }}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '13px',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                  {(locale === 'id' ? "Kode Atribut (Unik)" : "Attribute Code (Unique)")} <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder={locale === 'id' ? "Contoh: SIZE, COLOR, MATERIAL" : "Example: SIZE, COLOR, MATERIAL"}
                  value={formData.code}
                  onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '13px',
                    fontFamily: 'monospace',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                Tipe Tampilan di POS & Form
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                {[
                  { type: 'BUTTON' as const, label: (locale === 'id' ? "Tombol Chip" : "Chip Buttons"), icon: '🔲', desc: (locale === 'id' ? "Cocok untuk Ukuran / Size" : "Suitable for Size") },
                  { type: 'COLOR' as const, label: 'Warna Visual', icon: '🎨', desc: 'Palet lingkaran warna' },
                  { type: 'RADIO' as const, label: 'Tombol Radio', icon: '🔘', desc: 'Pilihan radio button' },
                  { type: 'SELECT' as const, label: 'Pilihan Dropdown', icon: '🔽', desc: 'Menu tarik-turun panjang' },
                ].map((opt) => {
                  const isSelected = formData.displayType === opt.type;
                  return (
                    <div
                      key={opt.type}
                      onClick={() => setFormData((prev) => ({ ...prev, displayType: opt.type }))}
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                        backgroundColor: isSelected ? 'var(--color-info-bg)' : 'var(--bg-card)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 700, color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)' }}>
                        {opt.label}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {opt.desc}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Values Section */}
            <div style={{ marginTop: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                    Nilai Opsi Atribut <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Daftar pilihan nilai yang dapat dipilih produk (contoh: S, M, L, XL)." : "List of values a product can select (e.g. S, M, L, XL)."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddValueRow}
                  className="btn btn-secondary btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <span>{locale === 'id' ? "Tambah Baris Nilai" : "Add Value Row"}</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {formData.values.map((v, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)', width: '20px' }}>
                      #{idx + 1}
                    </span>

                    {/* Color Picker if displayType === COLOR */}
                    {formData.displayType === 'COLOR' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input
                          type="color"
                          value={v.colorHex || 'var(--brand-ocean)'}
                          onChange={(e) => handleValueChange(idx, 'colorHex', e.target.value)}
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '6px',
                            border: '1px solid var(--border-strong)',
                            padding: '1px',
                            cursor: 'pointer',
                          }}
                          title={locale === 'id' ? "Pilih Warna" : "Pick Color"}
                        />
                      </div>
                    )}

                    <div style={{ flex: 2 }}>
                      <input
                        type="text"
                        placeholder={locale === 'id' ? "Nama Opsi (contoh: S, Merah, 128GB)" : "Option Name (e.g. S, Red, 128GB)"}
                        value={v.name}
                        onChange={(e) => handleValueChange(idx, 'name', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '7px 10px',
                          borderRadius: '6px',
                          border: '1px solid var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-main)',
                          fontSize: '13px',
                        }}
                      />
                    </div>

                    <div style={{ flex: 1 }}>
                      <input
                        type="text"
                        placeholder={locale === 'id' ? "Kode / Suffix SKU" : "SKU Code / Suffix"}
                        value={v.code}
                        onChange={(e) => handleValueChange(idx, 'code', e.target.value.toUpperCase())}
                        style={{
                          width: '100%',
                          padding: '7px 10px',
                          borderRadius: '6px',
                          border: '1px solid var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-main)',
                          fontSize: '13px',
                          fontFamily: 'monospace',
                        }}
                      />
                    </div>

                    {formData.values.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveValueRow(idx)}
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--color-danger)', padding: '4px 8px' }}
                        title={locale === 'id' ? "Hapus Nilai" : "Remove Value"}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
              style={{ fontWeight: 700, minWidth: '130px' }}
            >
              {isSaving ? 'Menyimpan...' : editingId ? (locale === 'id' ? 'Simpan Perubahan' : 'Save Changes') : (locale === 'id' ? 'Buat Atribut' : 'Create Attribute')}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Confirmation Modal for Attribute Deletion */}
      <ConfirmationModal
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteAttribute}
        title={locale === 'id' ? "Hapus Master Atribut Produk?" : "Delete Product Attribute?"}
        message={
          <div>
            Apakah Anda yakin ingin menghapus atribut <strong>{itemToDelete?.name}</strong> ({itemToDelete?.code})?
            <br />
            <br />
            <span style={{ color: 'var(--color-danger)', fontSize: '12px' }}>
              Perhatian: Jika atribut ini sudah ditautkan ke produk atau varian tertentu, penghapusan akan dicegah oleh sistem demi menjaga integritas data.
            </span>
          </div>
        }
        confirmLabel={locale === 'id' ? "Ya, Hapus Atribut" : 'Yes, Delete Attribute'}
        cancelLabel={locale === 'id' ? "Batal" : 'Cancel'}
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
