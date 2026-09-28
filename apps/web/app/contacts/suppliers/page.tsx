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
  days: number;
}

interface SupplierItem {
  id: string;
  code: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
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
  const [loading, setLoading] = useState(true);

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
  }, [page, limit, search]);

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
    });
    setFormError(null);
    setModalOpen(true);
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
      const payload = {
        code: formData.code,
        name: formData.name,
        contactPerson: formData.contactPerson || undefined,
        phone: formData.phone || undefined,
        email: formData.email || undefined,
        address: formData.address || undefined,
        paymentTermId: formData.paymentTermId || undefined,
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
                    <strong style={{ color: 'var(--text-main)', display: 'block' }}>{s.name}</strong>
                    {s.address && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.address.slice(0, 40)}</span>}
                  </td>
                  <td>
                    <span>{s.contactPerson || '-'}</span>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px' }}>📞 {s.phone || '-'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>✉️ {s.email || '-'}</div>
                  </td>
                  <td>
                    <span className="badge badge-neutral">
                      💳 {s.paymentTerm?.name || 'Cash'} ({s.paymentTerm?.days || 0} {locale === 'id' ? 'Hari' : 'Days'})
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      size="sm"
                      align="right"
                      actions={[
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
                  required
                />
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
                      {pt.name} ({pt.days} {locale === 'id' ? 'Hari' : 'Days'})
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
    </div>
  );
}
