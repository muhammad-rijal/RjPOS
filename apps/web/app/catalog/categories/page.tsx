'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/lib/toast-context';

interface CategoryNode {
  id: string;
  code: string;
  name: string;
  parentId?: string | null;
  allocationPolicy?: 'FIFO' | 'FEFO' | 'LIFO' | null;
  parent?: { id: string; name: string; code: string } | null;
  children?: CategoryNode[];
}

export default function CategoriesPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Delete Confirmation Modal State
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    node: CategoryNode | null;
  }>({
    isOpen: false,
    node: null,
  });

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    parentId: '',
    allocationPolicy: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Categories
  const loadCategories = async () => {
    setLoading(true);
    try {
      const res = await api.get<CategoryNode[]>('/catalog/categories');
      setCategories(res || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat kategori' : 'Failed to load categories'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  // Build Hierarchy Tree
  const buildTree = (items: CategoryNode[]): CategoryNode[] => {
    const itemMap = new Map<string, CategoryNode>();
    const roots: CategoryNode[] = [];

    items.forEach((item) => {
      itemMap.set(item.id, { ...item, children: [] });
    });

    items.forEach((item) => {
      const node = itemMap.get(item.id)!;
      if (item.parentId && itemMap.has(item.parentId)) {
        itemMap.get(item.parentId)!.children!.push(node);
      } else {
        roots.push(node);
      }
    });

    return roots;
  };

  // Filtered categories
  const filteredCategories = categories.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.code.toLowerCase().includes(search.toLowerCase()),
  );

  const treeRoots = buildTree(categories);

  // Open Create Modal
  const openCreateModal = (parentId?: string) => {
    setEditingId(null);
    setFormData({
      code: `CAT_${Date.now().toString().slice(-5)}`,
      name: '',
      parentId: parentId || '',
      allocationPolicy: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (node: CategoryNode) => {
    setEditingId(node.id);
    setFormData({
      code: node.code,
      name: node.name,
      parentId: node.parentId || '',
      allocationPolicy: node.allocationPolicy || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Save Category
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) {
      setFormError(locale === 'id' ? 'Kode dan Nama Kategori wajib diisi' : 'Category Code and Name are required');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const payload = {
        code: formData.code,
        name: formData.name,
        parentId: formData.parentId ? formData.parentId : undefined,
        allocationPolicy: formData.allocationPolicy ? formData.allocationPolicy : null,
      };

      if (editingId) {
        await api.put(`/catalog/categories/${editingId}`, payload);
        showNotification('success', locale === 'id' ? 'Kategori berhasil diperbarui' : 'Category updated successfully');
      } else {
        await api.post('/catalog/categories', payload);
        showNotification('success', locale === 'id' ? 'Kategori baru berhasil dibuat' : 'Category created successfully');
      }

      setModalOpen(false);
      loadCategories();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan kategori' : 'Failed to save category'));
    } finally {
      setIsSaving(false);
    }
  };

  // Delete Category Trigger
  const handleDelete = (node: CategoryNode) => {
    setDeleteModalState({
      isOpen: true,
      node,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteModalState.node) return;
    try {
      setIsDeleting(true);
      await api.delete(`/catalog/categories/${deleteModalState.node.id}`);
      showNotification('success', locale === 'id' ? `Kategori '${deleteModalState.node.name}' berhasil dihapus` : `Category '${deleteModalState.node.name}' deleted successfully`);
      setDeleteModalState({ isOpen: false, node: null });
      loadCategories();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus kategori' : 'Failed to delete category'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Recursive Tree Node Renderer
  const renderTreeNode = (node: CategoryNode, depth = 0) => {
    const hasChildren = node.children && node.children.length > 0;

    return (
      <div key={node.id} style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            paddingLeft: `${16 + depth * 32}px`,
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: depth % 2 === 1 ? 'var(--color-info-bg)' : 'transparent',
            transition: 'background-color 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Tree Branch Icon */}
            <span style={{ color: 'var(--brand-ocean)', fontSize: '14px', fontWeight: 700 }}>
              {depth === 0 ? '📁' : '↳'}
            </span>

            <div>
              <strong style={{ fontSize: '14px', color: 'var(--text-main)' }}>{node.name}</strong>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '2px', flexWrap: 'wrap' }}>
                <span className="badge badge-neutral" style={{ fontSize: '10px' }}>
                  {node.code}
                </span>
                <span
                  className="badge"
                  style={{
                    backgroundColor: node.allocationPolicy ? 'var(--color-info-bg)' : 'var(--bg-subtle)',
                    color: node.allocationPolicy ? 'var(--brand-ocean)' : 'var(--text-muted)',
                    fontSize: '10px',
                    fontWeight: 700,
                  }}
                >
                  {node.allocationPolicy ? `${node.allocationPolicy}` : `${locale === 'id' ? 'Outlet' : 'Outlet Policy'}`}
                </span>
                {hasChildren && (
                  <span className="badge badge-primary" style={{ fontSize: '10px' }}>
                    {node.children!.length} {locale === 'id' ? 'Sub-kategori' : 'Subcategories'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => openCreateModal(node.id)}
              className="btn btn-ghost btn-sm"
              title={locale === 'id' ? 'Tambah Sub-Kategori' : 'Add Subcategory'}
            >
              + Sub
            </button>
            <button
              type="button"
              onClick={() => openEditModal(node)}
              className="btn btn-ghost btn-sm"
              title={t('common.edit')}
            >
              {t('common.edit')}
            </button>
            <button
              type="button"
              onClick={() => handleDelete(node)}
              className="btn btn-ghost btn-sm"
              style={{ color: 'var(--color-danger)' }}
              title={t('common.delete')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
            </button>
          </div>
        </div>

        {/* Render Children */}
        {hasChildren && node.children!.map((child) => renderTreeNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('category.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('category.subtitle')}</p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={() => openCreateModal()} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('category.create')}</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <input
          type="text"
          className="form-input"
          placeholder={locale === 'id' ? 'Cari Kategori (Nama, Kode)...' : 'Search Categories (Name, Code)...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Hierarchical Tree Container */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '14px 20px',
            background: 'var(--bg-subtle)',
            borderBottom: '1px solid var(--border-subtle)',
            fontSize: '12px',
            fontWeight: 700,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          {locale === 'id' ? 'Visualisasi Struktur Kategori Berjenjang (Parent / Child Hierarchy)' : 'Hierarchical Category Structure (Parent / Child Hierarchy)'}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
            {t('common.loading')}
          </div>
        ) : categories.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
            {locale === 'id' ? "Belum ada kategori terdaftar. Klik 'Tambah Kategori' untuk memulai." : "No categories registered yet. Click 'Add Category' to get started."}
          </div>
        ) : search ? (
          /* Flat list if searching */
          <div>
            {filteredCategories.map((c) => (
              <div
                key={c.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 20px',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <strong style={{ fontSize: '14px' }}>{c.name}</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {locale === 'id'
                      ? `Kode: ${c.code} ${c.parent ? `| Induk: ${c.parent.name}` : '| Kategori Utama'}`
                      : `Code: ${c.code} ${c.parent ? `| Parent: ${c.parent.name}` : '| Primary Category'}`}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => openEditModal(c)} className="btn btn-ghost btn-sm">
                    {t('common.edit')}
                  </button>
                  <button type="button" onClick={() => handleDelete(c)} className="btn btn-ghost btn-sm" style={{ color: 'var(--color-danger)' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Hierarchical Tree */
          <div>{treeRoots.map((root) => renderTreeNode(root, 0))}</div>
        )}
      </div>

      {/* Modal: Create / Edit Category */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '520px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>
              {editingId ? t('category.edit') : t('category.create')}
            </h2>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger)',
                color: 'var(--color-danger)',
                fontSize: '13px',
                marginBottom: '16px',
              }}
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSave}>
            <div className="form-group">
              <label className="form-label">{t('category.code')} *</label>
              <input
                type="text"
                className="form-input"
                placeholder="CAT_BEV_01"
                value={formData.code}
                onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t('category.name')} *</label>
              <input
                type="text"
                className="form-input"
                placeholder="Minuman / Makanan Ringan"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t('category.parent')}</label>
              <select
                className="form-select"
                value={formData.parentId}
                onChange={(e) => setFormData((prev) => ({ ...prev, parentId: e.target.value }))}
              >
                <option value="">{t('category.noParent')}</option>
                {categories
                  .filter((c) => !editingId || c.id !== editingId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parent ? `↳ ${c.name} (${c.code})` : `${c.name} (${c.code})`}
                    </option>
                  ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">{t('category.allocationPolicy')}</label>
              <select
                className="form-select"
                value={formData.allocationPolicy}
                onChange={(e) => setFormData((prev) => ({ ...prev, allocationPolicy: e.target.value }))}
              >
                <option value="">{t('allocation.inheritOutlet')}</option>
                <option value="FIFO">{t('allocation.fifo')}</option>
                <option value="FEFO">{t('allocation.fefo')}</option>
                <option value="LIFO">{t('allocation.lifo')}</option>
              </select>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                {t('allocation.policyDesc')}
              </p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn btn-secondary"
                disabled={isSaving}
              >
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSaving}>
                {isSaving ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteModalState.isOpen}
        onClose={() => setDeleteModalState({ isOpen: false, node: null })}
        onConfirm={handleConfirmDelete}
        title={locale === 'id' ? 'Hapus Kategori' : 'Delete Category'}
        message={
          locale === 'id'
            ? `Apakah Anda yakin ingin menghapus kategori '${deleteModalState.node?.name}'?`
            : `Are you sure you want to delete category '${deleteModalState.node?.name}'?`
        }
        variant="danger"
        isLoading={isDeleting}
        confirmLabel={t('common.delete')}
      />
    </div>
  );
}
