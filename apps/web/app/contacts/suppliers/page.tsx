'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';

interface PaymentTerm {
  id: string;
  name: string;
  code: string;
  dueDays: number;
}

interface SupplierItem {
  id: string;
  code: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  isArchived: boolean;
  paymentTerm?: PaymentTerm | null;
}

export default function SuppliersPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [loading, setLoading] = useState(true);

  // Archive Modal State
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [supplierToArchive, setSupplierToArchive] = useState<SupplierItem | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  // Delete Modal State (Hard delete with validation check)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [supplierToDelete, setSupplierToDelete] = useState<SupplierItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Metadata
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerm[]>([]);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    paymentTermId: '',
    bankName: '',
    bankAccountNumber: '',
    bankAccountName: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Payment Terms
  useEffect(() => {
    async function loadTerms() {
      try {
        const res = await api.get<PaymentTerm[]>('/company/payment-terms');
        setPaymentTerms(res || []);
      } catch (err) {
        console.warn('Could not load payment terms:', err);
      }
    }
    loadTerms();
  }, []);

  // Load Suppliers
  const loadSuppliers = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (search) params.append('search', search);
      if (activeTab === 'ARCHIVED') {
        params.append('archivedOnly', 'true');
      }

      const res = await api.get<any>(`/contacts/suppliers?${params.toString()}`);
      const list = res?.items || res?.data || (Array.isArray(res) ? res : []);
      setSuppliers(list);
      setTotal(res?.total ?? list.length);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data supplier' : 'Failed to load suppliers'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, [page, limit, search, activeTab]);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      code: `SUPP-${Date.now().toString().slice(-5)}`,
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      paymentTermId: paymentTerms[0]?.id || '',
      bankName: '',
      bankAccountNumber: '',
      bankAccountName: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (s: SupplierItem) => {
    setEditingId(s.id);
    setFormData({
      code: s.code,
      name: s.name,
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || '',
      address: s.address || '',
      paymentTermId: s.paymentTerm?.id || '',
      bankName: s.bankName || '',
      bankAccountNumber: s.bankAccountNumber || '',
      bankAccountName: s.bankAccountName || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Archive / Unarchive Handlers
  const openArchiveModal = (s: SupplierItem) => {
    setSupplierToArchive(s);
    setArchiveModalOpen(true);
  };

  const handleConfirmArchive = async () => {
    if (!supplierToArchive) return;
    setIsArchiving(true);
    try {
      await api.post(`/contacts/suppliers/${supplierToArchive.id}/archive`, {});
      showNotification(
        'success',
        locale === 'id'
          ? `Pemasok "${supplierToArchive.name}" berhasil diarsipkan (soft delete).`
          : `Supplier "${supplierToArchive.name}" has been archived.`,
      );
      setArchiveModalOpen(false);
      setSupplierToArchive(null);
      loadSuppliers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengarsipkan supplier' : 'Failed to archive supplier'));
    } finally {
      setIsArchiving(false);
    }
  };

  const handleUnarchive = async (s: SupplierItem) => {
    try {
      await api.post(`/contacts/suppliers/${s.id}/unarchive`, {});
      showNotification(
        'success',
        locale === 'id'
          ? `Pemasok "${s.name}" berhasil dipulihkan dari arsip.`
          : `Supplier "${s.name}" has been restored from archive.`,
      );
      loadSuppliers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memulihkan supplier' : 'Failed to restore supplier'));
    }
  };

  // Hard Delete Supplier (with validation check)
  const openDeleteModal = (s: SupplierItem) => {
    setSupplierToDelete(s);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!supplierToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/contacts/suppliers/${supplierToDelete.id}`);
      showNotification(
        'success',
        locale === 'id'
          ? `Pemasok "${supplierToDelete.name}" berhasil dihapus permanen.`
          : `Supplier "${supplierToDelete.name}" has been permanently deleted.`,
      );
      setDeleteModalOpen(false);
      setSupplierToDelete(null);
      loadSuppliers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus supplier' : 'Failed to delete supplier'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Save Supplier
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) {
      setFormError(locale === 'id' ? 'Kode dan Nama Perusahaan Supplier wajib diisi' : 'Supplier Code and Company Name are required');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      // ANM-28: kode hanya ditentukan saat create (UpdateSupplierDto tidak menerima code)
      const payload = {
        ...(editingId ? {} : { code: formData.code }),
        name: formData.name,
        contactPerson: formData.contactPerson || undefined,
        phone: formData.phone || undefined,
        email: formData.email || undefined,
        address: formData.address || undefined,
        paymentTermId: formData.paymentTermId || undefined,
        bankName: formData.bankName || undefined,
        bankAccountNumber: formData.bankAccountNumber || undefined,
        bankAccountName: formData.bankAccountName || undefined,
      };

      if (editingId) {
        await api.put(`/contacts/suppliers/${editingId}`, payload);
        showNotification('success', locale === 'id' ? 'Data supplier berhasil diperbarui' : 'Supplier updated successfully');
      } else {
        await api.post('/contacts/suppliers', payload);
        showNotification('success', locale === 'id' ? 'Supplier baru berhasil ditambahkan' : 'Supplier created successfully');
      }

      setModalOpen(false);
      loadSuppliers();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan data supplier' : 'Failed to save supplier'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('supplier.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('supplier.subtitle')}</p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('supplier.create')}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs: Aktif vs Diarsipkan */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
        <button
          type="button"
          onClick={() => { setActiveTab('ACTIVE'); setPage(1); }}
          style={{
            padding: '8px 18px',
            borderRadius: '6px',
            border: activeTab === 'ACTIVE' ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
            background: activeTab === 'ACTIVE' ? 'var(--brand-ocean)' : 'var(--bg-canvas)',
            color: activeTab === 'ACTIVE' ? '#ffffff' : 'var(--text-main)',
            fontWeight: activeTab === 'ACTIVE' ? 700 : 500,
            cursor: 'pointer',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'all 0.15s ease',
          }}
        >
          <span>{locale === 'id' ? "Pemasok Aktif" : "Active Suppliers"}</span>
          {activeTab === 'ACTIVE' && total > 0 && (
            <span style={{ fontSize: '11px', background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '10px' }}>{total}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('ARCHIVED'); setPage(1); }}
          style={{
            padding: '8px 18px',
            borderRadius: '6px',
            border: activeTab === 'ARCHIVED' ? '1px solid var(--color-danger)' : '1px solid var(--border-subtle)',
            background: activeTab === 'ARCHIVED' ? 'var(--color-danger)' : 'var(--bg-canvas)',
            color: activeTab === 'ARCHIVED' ? '#ffffff' : 'var(--text-muted)',
            fontWeight: activeTab === 'ARCHIVED' ? 700 : 500,
            cursor: 'pointer',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'all 0.15s ease',
          }}
        >
          <span>Diarsipkan (Soft Delete)</span>
          {activeTab === 'ARCHIVED' && total > 0 && (
            <span style={{ fontSize: '11px', background: 'rgba(255,255,255,0.25)', padding: '1px 6px', borderRadius: '10px' }}>{total}</span>
          )}
        </button>
      </div>

      {/* Search Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <input
          type="text"
          className="form-input"
          placeholder={locale === 'id' ? 'Cari Supplier (Kode, Nama Perusahaan, Kontak)...' : 'Search Supplier (Code, Company Name, Contact)...'}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {/* Suppliers Data Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('supplier.code')}</th>
              <th>{t('supplier.name')}</th>
              <th>{t('supplier.contactPerson')}</th>
              <th>{locale === 'id' ? 'Kontak (Telepon & Email)' : 'Contact (Phone & Email)'}</th>
              <th>{t('supplier.paymentTerm')}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : suppliers.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Tidak ada data supplier ditemukan.' : 'No supplier records found.'}
                </td>
              </tr>
            ) : (
              suppliers.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong style={{ color: 'var(--brand-ocean)' }}>{s.code}</strong>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ color: 'var(--text-main)', display: 'block' }}>{s.name}</strong>
                      {s.isArchived && (
                        <span className="badge" style={{ background: 'var(--bg-card-subtle)', color: 'var(--text-muted)', border: '1px solid #CBD5E1', fontSize: '10px', fontWeight: 700 }}>
                          DIARSIPKAN
                        </span>
                      )}
                    </div>
                    {s.address && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.address.slice(0, 40)}</span>}
                  </td>
                  <td>
                    <span>{s.contactPerson || '-'}</span>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px' }}>{s.phone || '-'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.email || '-'}</div>
                  </td>
                  <td>
                    <span className="badge badge-neutral">
                      {s.paymentTerm?.name || 'Cash'} ({s.paymentTerm?.dueDays ?? 0} {locale === 'id' ? 'Hari' : 'Days'})
                    </span>
                    {s.bankAccountNumber && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {s.bankName || 'Bank'}: <strong>{s.bankAccountNumber}</strong>
                        {s.bankAccountName && <span style={{ display: 'block', color: 'var(--text-subtle)' }}>a.n {s.bankAccountName}</span>}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      size="sm"
                      align="right"
                      actions={[
                        ...(s.isArchived
                          ? [
                              {
                                label: locale === 'id' ? 'Pulihkan Supplier' : 'Restore Supplier',
                                onClick: () => handleUnarchive(s),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2">
                                    <polyline points="1 4 1 10 7 10" />
                                    <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                                  </svg>
                                ),
                              },
                            ]
                          : [
                              {
                                label: locale === 'id' ? 'Arsipkan (Soft Delete)' : 'Archive Supplier',
                                onClick: () => openArchiveModal(s),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2">
                                    <polyline points="21 8 21 21 3 21 3 8" />
                                    <rect x="1" y="3" width="22" height="5" />
                                    <line x1="10" y1="12" x2="14" y2="12" />
                                  </svg>
                                ),
                              },
                              {
                                label: t('common.edit'),
                                onClick: () => openEditModal(s),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                  </svg>
                                ),
                              },
                            ]),
                        {
                          label: locale === 'id' ? 'Hapus Permanen' : 'Delete Permanently',
                          onClick: () => openDeleteModal(s),
                          variant: 'danger',
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              <line x1="10" y1="11" x2="10" y2="17" />
                              <line x1="14" y1="11" x2="14" y2="17" />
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
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setLimit(sz);
            setPage(1);
          }}
          itemLabel={locale === 'id' ? 'supplier' : 'suppliers'}
        />
      </div>

      {/* Modal: Create / Edit Supplier */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '560px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>
              {editingId ? (locale === 'id' ? 'Ubah Data Supplier' : 'Edit Supplier') : t('supplier.create')}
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
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('supplier.code')} *</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.code}
                  onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
                  disabled={!!editingId}
                  required
                />
                {editingId && (
                  <small style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>
                    {locale === 'id' ? 'Kode tidak dapat diubah setelah dibuat.' : 'Code cannot be changed after creation.'}
                  </small>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">{t('supplier.name')} *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? 'PT Sumber Pangan Abadi' : 'Food Supplies Corp'}
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('supplier.contactPerson')}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Hendra Wijaya"
                  value={formData.contactPerson}
                  onChange={(e) => setFormData((prev) => ({ ...prev, contactPerson: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('supplier.phone')}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="081122334455"
                  value={formData.phone}
                  onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('supplier.email')}</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="sales@supplier.com"
                  value={formData.email}
                  onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('supplier.paymentTerm')}</label>
                <select
                  className="form-select"
                  value={formData.paymentTermId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, paymentTermId: e.target.value }))}
                >
                  <option value="">{locale === 'id' ? '-- Pilih Syarat Bayar --' : '-- Select Payment Term --'}</option>
                  {paymentTerms.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name} ({pt.dueDays ?? 0} {locale === 'id' ? 'Hari' : 'Days'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Alamat Kantor / Gudang Supplier' : 'Office / Warehouse Address'}</label>
              <textarea
                className="form-textarea"
                rows={2}
                placeholder={locale === 'id' ? 'Alamat lengkap supplier...' : 'Complete supplier address...'}
                value={formData.address}
                onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>

            {/* Rekening Bank Pemasok (Pelunasan Utang / AP) */}
            <div style={{ marginTop: '12px', padding: '14px', borderRadius: '8px', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px', color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>{locale === 'id' ? "Rekening Bank Pemasok (Pelunasan Utang / AP)" : "Supplier Bank Account (AP Settlement)"}</span>
              </div>
              <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>{locale === 'id' ? "Nama Bank" : "Bank Name"}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? "Contoh: BCA / Mandiri" : "Example: BCA / Mandiri"}
                    value={formData.bankName}
                    onChange={(e) => setFormData((prev) => ({ ...prev, bankName: e.target.value }))}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>No. Rekening</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? "Contoh: 882019281" : "Example: 882019281"}
                    value={formData.bankAccountNumber}
                    onChange={(e) => setFormData((prev) => ({ ...prev, bankAccountNumber: e.target.value }))}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>{locale === 'id' ? "Nama Pemilik (a.n)" : "Account Holder Name"}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? "Contoh: PT Sumber Pangan" : "Example: PT Sumber Pangan"}
                    value={formData.bankAccountName}
                    onChange={(e) => setFormData((prev) => ({ ...prev, bankAccountName: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px', flexWrap: 'wrap' }}>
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

      {/* Modal: Confirm Archive Supplier (Soft Delete) */}
      <ModalPortal isOpen={archiveModalOpen} onClose={() => setArchiveModalOpen(false)}>
        {supplierToArchive && (
          <div className="modal-card" style={{ maxWidth: '480px', margin: 'auto' }}>
            <div className="card-header" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? 'Arsipkan Supplier (Soft Delete)' : 'Archive Supplier'}
                </h2>
              </div>
              <button type="button" onClick={() => setArchiveModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ padding: '12px 14px', background: 'var(--color-warning-bg)', border: '1px solid #FCD34D', borderRadius: '8px', margin: '16px 0', fontSize: '12.5px', color: 'var(--color-warning-text)' }}>
              <strong>Soft Delete:</strong> {locale === 'id' ? "Pemasok ini" : "This supplier"} <strong>{locale === 'id' ? "tidak akan dihapus permanen" : "will not be permanently deleted"}</strong>. Pemasok akan dipindahkan ke tab arsip dan tidak dapat dipilih dalam pembuatan pesanan pengadaan (Purchase Order) baru. Seluruh data historis pembelian dan pelunasan utang tetap aman dan dapat dipulihkan sewaktu-waktu.
            </div>

            <div style={{ marginBottom: '20px', padding: '12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '13px' }}>
              <div><strong>{locale === 'id' ? "Nama Supplier:" : "Supplier Name:"}</strong> {supplierToArchive.name}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Kode:" : "Code:"}</strong> {supplierToArchive.code}</div>
              {supplierToArchive.contactPerson && (
                <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>PIC:</strong> {supplierToArchive.contactPerson}</div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setArchiveModalOpen(false)}
                className="btn btn-secondary"
                disabled={isArchiving}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmArchive}
                className="btn"
                style={{ backgroundColor: 'var(--color-warning-text)', color: '#ffffff', fontWeight: 700 }}
                disabled={isArchiving}
              >
                {isArchiving ? t('common.loading') : (locale === 'id' ? 'Ya, Arsipkan Supplier' : 'Confirm Archive')}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Confirm Hard Delete Supplier */}
      <ModalPortal isOpen={deleteModalOpen} onClose={() => setDeleteModalOpen(false)}>
        {supplierToDelete && (
          <div className="modal-card" style={{ maxWidth: '480px', margin: 'auto' }}>
            <div className="card-header" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--color-danger-text)' }}>
                  {locale === 'id' ? 'Hapus Pemasok Permanen' : 'Delete Supplier Permanently'}
                </h2>
              </div>
              <button type="button" onClick={() => setDeleteModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ padding: '12px 14px', background: 'var(--color-danger-bg)', border: '1px solid #FCA5A5', borderRadius: '8px', margin: '16px 0', fontSize: '12.5px', color: 'var(--color-danger-text)', lineHeight: '1.5' }}>
              <strong>Perhatian:</strong> {locale === 'id' ? "Data pemasok akan" : "Supplier data will be"} <strong>dihapus permanen</strong> dari sistem dan tidak dapat dipulihkan.
              <br />
              <span style={{ marginTop: '6px', display: 'block' }}>
                <strong>Syarat:</strong> {locale === 'id' ? "Pemasok hanya dapat dihapus jika" : "A supplier can only be deleted if it"} <strong>{locale === 'id' ? "belum pernah melakukan transaksi apapun" : "has never had any transaction"}</strong> {locale === 'id' ? "(belum ada Purchase Order, Penerimaan Barang / GRN, Faktur Tagihan, Hutang, atau Lot Produk). Jika sudah pernah bertransaksi, silakan gunakan opsi" : "(no Purchase Orders, Goods Receipts / GRN, Bills, Payables, or Product Lots). If it already has transactions, please use the option"} <strong>Arsipkan (Soft Delete)</strong>.
              </span>
            </div>

            <div style={{ marginBottom: '20px', padding: '12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '13px' }}>
              <div><strong>{locale === 'id' ? "Nama Pemasok:" : "Supplier Name:"}</strong> {supplierToDelete.name}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Kode:" : "Code:"}</strong> {supplierToDelete.code}</div>
              {supplierToDelete.contactPerson && (
                <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>PIC:</strong> {supplierToDelete.contactPerson}</div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="btn btn-secondary"
                disabled={isDeleting}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="btn"
                style={{ backgroundColor: 'var(--color-danger-text)', color: '#ffffff', fontWeight: 700 }}
                disabled={isDeleting}
              >
                {isDeleting ? t('common.loading') : (locale === 'id' ? 'Ya, Hapus Permanen' : 'Delete Permanently')}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
