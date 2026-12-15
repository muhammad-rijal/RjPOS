'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';

interface MemberLevel {
  id: string;
  name: string;
  code: string;
  discountPercentage: number;
}

interface PaymentTerm {
  id: string;
  name: string;
  code: string;
  days: number;
}

interface CustomerItem {
  id: string;
  code: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  creditLimit: number;
  allowTop: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  isArchived: boolean;
  redeemablePoints: number;
  tierPeriodPoints: number;
  memberLevel?: MemberLevel | null;
  paymentTerm?: PaymentTerm | null;
}

export default function CustomersPage() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [selectedTier, setSelectedTier] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [loading, setLoading] = useState(true);

  // Archive Modal State
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [customerToArchive, setCustomerToArchive] = useState<CustomerItem | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  // Delete Modal State (Hard delete with validation check)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<CustomerItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Metadata
  const [memberLevels, setMemberLevels] = useState<MemberLevel[]>([]);
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerm[]>([]);

  // Modal State: Create / Edit Customer
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    phone: '',
    email: '',
    address: '',
    memberLevelId: '',
    paymentTermId: '',
    creditLimit: 0,
    allowTop: false,
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE' | 'BLOCKED',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Modal State: Block Customer (UAT-MD-009)
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockingCustomer, setBlockingCustomer] = useState<CustomerItem | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [isSubmittingBlock, setIsSubmittingBlock] = useState(false);

  // Modal State: Adjust Loyalty Points
  const [pointsModalOpen, setPointsModalOpen] = useState(false);
  const [targetCustomer, setTargetCustomer] = useState<CustomerItem | null>(null);
  const [pointsDelta, setPointsDelta] = useState(0);
  const [pointsReason, setPointsReason] = useState('');

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Metadata
  useEffect(() => {
    async function loadMeta() {
      try {
        const [tiersRes, termsRes] = await Promise.all([
          api.get<MemberLevel[]>('/contacts/member-levels'),
          api.get<PaymentTerm[]>('/company/payment-terms'),
        ]);
        setMemberLevels(tiersRes || []);
        setPaymentTerms(termsRes || []);
      } catch (err) {
        console.warn('Could not load metadata:', err);
      }
    }
    loadMeta();
  }, []);

  // Load Customers
  const loadCustomers = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (search) params.append('search', search);
      if (selectedTier) params.append('memberLevelId', selectedTier);
      if (selectedStatus) params.append('status', selectedStatus);
      if (activeTab === 'ARCHIVED') {
        params.append('archivedOnly', 'true');
      }

      const res = await api.get<any>(`/contacts/customers?${params.toString()}`);
      const list = res?.items || res?.data || (Array.isArray(res) ? res : []);
      setCustomers(list);
      setTotal(res?.total ?? list.length);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data pelanggan' : 'Failed to load customers'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [page, limit, search, selectedTier, selectedStatus, activeTab]);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      code: `CUST-${Date.now().toString().slice(-5)}`,
      name: '',
      phone: '',
      email: '',
      address: '',
      memberLevelId: memberLevels[0]?.id || '',
      paymentTermId: paymentTerms[0]?.id || '',
      creditLimit: 0,
      allowTop: false,
      status: 'ACTIVE',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (c: CustomerItem) => {
    setEditingId(c.id);
    setFormData({
      code: c.code,
      name: c.name,
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      memberLevelId: c.memberLevel?.id || '',
      paymentTermId: c.paymentTerm?.id || '',
      creditLimit: c.creditLimit || 0,
      allowTop: c.allowTop || false,
      status: c.status || 'ACTIVE',
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Save Customer
  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) {
      setFormError((locale === 'id' ? 'Kode dan Nama Pelanggan wajib diisi' : 'Customer Code and Name are required'));
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      // ANM-28: kode hanya ditentukan saat create (UpdateCustomerDto tidak menerima code)
      const payload = {
        ...(editingId ? {} : { code: formData.code }),
        name: formData.name,
        phone: formData.phone || undefined,
        email: formData.email || undefined,
        address: formData.address || undefined,
        memberLevelId: formData.memberLevelId || undefined,
        paymentTermId: formData.paymentTermId || undefined,
        creditLimit: Number(formData.creditLimit) || 0,
        allowTop: Boolean(formData.allowTop),
        status: formData.status,
      };

      if (editingId) {
        await api.put(`/contacts/customers/${editingId}`, payload);
        showNotification('success', 'Data pelanggan berhasil diperbarui');
      } else {
        await api.post('/contacts/customers', payload);
        showNotification('success', (locale === 'id' ? 'Pelanggan baru berhasil ditambahkan' : 'New customer added successfully'));
      }

      setModalOpen(false);
      loadCustomers();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan data pelanggan' : 'Failed to save customer'));
    } finally {
      setIsSaving(false);
    }
  };

  // Block Customer (UAT-MD-009)
  const openBlockModal = (c: CustomerItem) => {
    setBlockingCustomer(c);
    setBlockReason('');
    setBlockModalOpen(true);
  };

  const handleConfirmBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingCustomer) return;
    if (!blockReason.trim()) {
      showNotification('error', locale === 'id' ? 'Catatan / Alasan pemblokiran wajib diisi.' : 'Block reason is required.');
      return;
    }

    setIsSubmittingBlock(true);
    try {
      await api.put(`/contacts/customers/${blockingCustomer.id}`, {
        status: 'BLOCKED',
        reason: blockReason.trim(),
      });
      showNotification('success', locale === 'id'
        ? `Pelanggan "${blockingCustomer.name}" berhasil diblokir (Status: BLOCKED). Pembuatan transaksi baru akan dicegah sistem.`
        : `Customer "${blockingCustomer.name}" has been BLOCKED successfully.`);
      setBlockModalOpen(false);
      setBlockingCustomer(null);
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memblokir pelanggan' : 'Failed to block customer'));
    } finally {
      setIsSubmittingBlock(false);
    }
  };

  const handleUnblock = async (c: CustomerItem) => {
    try {
      await api.put(`/contacts/customers/${c.id}`, {
        status: 'ACTIVE',
        reason: 'Pemulihan status aktif oleh pengguna',
      });
      showNotification('success', locale === 'id'
        ? `Status pelanggan "${c.name}" berhasil diaktifkan kembali (ACTIVE).`
        : `Customer "${c.name}" has been reactivated.`);
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengaktifkan pelanggan' : 'Failed to activate customer'));
    }
  };

  // Archive / Unarchive (Soft Delete)
  const openArchiveModal = (c: CustomerItem) => {
    setCustomerToArchive(c);
    setArchiveModalOpen(true);
  };

  const handleConfirmArchive = async () => {
    if (!customerToArchive) return;
    setIsArchiving(true);
    try {
      await api.post(`/contacts/customers/${customerToArchive.id}/archive`, {});
      showNotification(
        'success',
        locale === 'id'
          ? `Pelanggan "${customerToArchive.name}" berhasil diarsipkan (soft delete).`
          : `Customer "${customerToArchive.name}" has been archived.`,
      );
      setArchiveModalOpen(false);
      setCustomerToArchive(null);
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengarsipkan pelanggan' : 'Failed to archive customer'));
    } finally {
      setIsArchiving(false);
    }
  };

  const handleUnarchive = async (c: CustomerItem) => {
    try {
      await api.post(`/contacts/customers/${c.id}/unarchive`, {});
      showNotification(
        'success',
        locale === 'id'
          ? `Pelanggan "${c.name}" berhasil dipulihkan dari arsip.`
          : `Customer "${c.name}" has been restored from archive.`,
      );
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memulihkan pelanggan' : 'Failed to restore customer'));
    }
  };

  // Hard Delete Customer (with validation check)
  const openDeleteModal = (c: CustomerItem) => {
    setCustomerToDelete(c);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!customerToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/contacts/customers/${customerToDelete.id}`);
      showNotification(
        'success',
        locale === 'id'
          ? `Pelanggan "${customerToDelete.name}" berhasil dihapus permanen.`
          : `Customer "${customerToDelete.name}" has been permanently deleted.`,
      );
      setDeleteModalOpen(false);
      setCustomerToDelete(null);
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus pelanggan' : 'Failed to delete customer'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Adjust Points
  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCustomer) return;

    try {
      await api.post(`/loyalty/points/adjust`, {
        customerId: targetCustomer.id,
        pointsDelta: Number(pointsDelta),
        reason: pointsReason || 'Manual Adjustment',
      });
      showNotification('success', (locale === 'id' ? `Poin loyalty '${targetCustomer.name}' berhasil disesuaikan.` : `Loyalty points for '${targetCustomer.name}' adjusted successfully.`));
      setPointsModalOpen(false);
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyesuaikan poin loyalty' : 'Failed to adjust loyalty points'));
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('customer.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('customer.subtitle')}</p>
        </div>

        <div className="page-header-actions">
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('customer.create')}</span>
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
          <span>{locale === 'id' ? "Pelanggan Aktif" : "Active Customers"}</span>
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

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'center' }}>
          <input
            type="text"
            className="form-input"
            placeholder={`${t('common.search')} ${locale === 'id' ? 'Pelanggan (Kode, Nama, Telepon)' : 'Customers (Code, Name, Phone)'}...`}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />

          <select
            className="form-select"
            value={selectedTier}
            onChange={(e) => {
              setSelectedTier(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{locale === 'id' ? "Semua Level Member" : "All Member Levels"}</option>
            {memberLevels.map((lvl) => (
              <option key={lvl.id} value={lvl.id}>
                {lvl.name} ({lvl.discountPercentage}% {locale === 'id' ? 'Diskon' : 'Discount'})
              </option>
            ))}
          </select>

          <select
            className="form-select"
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{locale === 'id' ? 'Semua Status' : 'All Statuses'}</option>
            <option value="ACTIVE">{locale === 'id' ? 'Aktif (ACTIVE)' : 'ACTIVE'}</option>
            <option value="BLOCKED">{locale === 'id' ? 'Diblokir (BLOCKED)' : 'BLOCKED'}</option>
            <option value="INACTIVE">{locale === 'id' ? 'Nonaktif (INACTIVE)' : 'INACTIVE'}</option>
          </select>
        </div>
      </div>

      {/* Customers Data Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('customer.code')}</th>
              <th>{t('customer.name')}</th>
              <th style={{ width: '130px' }}>Status</th>
              <th>{locale === 'id' ? 'Kontak (Telepon & Email)' : 'Contact (Phone & Email)'}</th>
              <th>{locale === 'id' ? 'Level Member' : 'Member Tier'}</th>
              <th>{locale === 'id' ? 'Saldo Poin (Redeem / Periode)' : 'Point Balance (Redeem / Period)'}</th>
              <th>{locale === 'id' ? 'TOP & Limit Kredit' : 'Credit Terms & Limit'}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Tidak ada data pelanggan ditemukan." : "No customer data found."}
                </td>
              </tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong style={{ color: 'var(--brand-ocean)' }}>{c.code}</strong>
                  </td>
                  <td>
                    <strong style={{ color: 'var(--text-main)', display: 'block' }}>{c.name}</strong>
                    {c.address && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{c.address.slice(0, 35)}</span>}
                  </td>
                  <td>
                    {c.isArchived ? (
                      <span className="badge" style={{ background: 'var(--bg-card-subtle)', color: 'var(--text-muted)', border: '1px solid #CBD5E1', fontWeight: 700 }}>
                        DIARSIPKAN
                      </span>
                    ) : c.status === 'BLOCKED' ? (
                      <span className="badge badge-danger" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger-text)', border: '1px solid #FCA5A5', fontWeight: 700 }}>
                        BLOCKED
                      </span>
                    ) : c.status === 'INACTIVE' ? (
                      <span className="badge badge-neutral" style={{ color: '#6B7280' }}>
                        INACTIVE
                      </span>
                    ) : (
                      <span className="badge badge-success">
                        ACTIVE
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: '13px' }}>{c.phone || '-'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{c.email || '-'}</div>
                  </td>
                  <td>
                    <span className="badge badge-primary">
                      {c.memberLevel?.name || 'Reguler'}
                    </span>
                  </td>
                  <td>
                    <div>
                      <strong style={{ color: 'var(--brand-ocean)' }}>{c.redeemablePoints.toLocaleString()}</strong>{' '}
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Poin Redeem" : "Redeemed Points"}</span>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Akumulasi: {c.tierPeriodPoints.toLocaleString()} Poin
                    </div>
                  </td>
                  <td>
                    {c.allowTop ? (
                      <div>
                        <span className="badge badge-success">TOP: {c.paymentTerm?.name || 'Kredit'}</span>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Limit: Rp {c.creditLimit.toLocaleString(currencyLocale)}
                        </div>
                      </div>
                    ) : (
                      <span className="badge badge-neutral">Cash Only</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      size="sm"
                      align="right"
                      actions={[
                        ...(c.isArchived
                          ? [
                              {
                                label: locale === 'id' ? 'Pulihkan (Unarchive)' : 'Restore Customer',
                                onClick: () => handleUnarchive(c),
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
                                label: locale === 'id' ? 'Arsipkan (Soft Delete)' : 'Archive Customer',
                                onClick: () => openArchiveModal(c),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2">
                                    <polyline points="21 8 21 21 3 21 3 8" />
                                    <rect x="1" y="3" width="22" height="5" />
                                    <line x1="10" y1="12" x2="14" y2="12" />
                                  </svg>
                                ),
                              },
                            ]),
                        ...(!c.isArchived
                          ? [
                              ...(c.status === 'BLOCKED'
                                ? [
                                    {
                                      label: locale === 'id' ? 'Buka Blokir (Aktifkan)' : 'Unblock Customer',
                                      onClick: () => handleUnblock(c),
                                      icon: (
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="2">
                                          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                          <polyline points="22 4 12 14.01 9 11.01" />
                                        </svg>
                                      ),
                                    },
                                  ]
                                : [
                                    {
                                      label: locale === 'id' ? 'Blokir Pelanggan' : 'Block Customer',
                                      onClick: () => openBlockModal(c),
                                      icon: (
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2">
                                          <circle cx="12" cy="12" r="10" />
                                          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                                        </svg>
                                      ),
                                    },
                                  ]),
                              {
                                label: (locale === 'id' ? 'Atur Poin Loyalty' : 'Adjust Loyalty Points'),
                                onClick: () => {
                                  setTargetCustomer(c);
                                  setPointsDelta(0);
                                  setPointsReason('');
                                  setPointsModalOpen(true);
                                },
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <polyline points="20 12 20 22 4 22 4 12" />
                                    <rect x="2" y="7" width="20" height="5" />
                                    <line x1="12" y1="22" x2="12" y2="7" />
                                  </svg>
                                ),
                              },
                              {
                                label: t('common.edit'),
                                onClick: () => openEditModal(c),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                  </svg>
                                ),
                              },
                            ]
                          : []),
                        {
                          label: locale === 'id' ? 'Hapus Permanen' : 'Delete Permanently',
                          onClick: () => openDeleteModal(c),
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
          itemLabel={locale === 'id' ? 'pelanggan' : 'customers'}
        />
      </div>

      {/* Modal: Create / Edit Customer */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '600px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>
              {editingId ? (locale === 'id' ? 'Ubah Data Pelanggan' : 'Edit Customer') : t('customer.create')}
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

          <form onSubmit={handleSaveCustomer}>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('customer.code')} *</label>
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
                <label className="form-label">{t('customer.name')} *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Budi Santoso"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{t('customer.phone')}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="081298765432"
                  value={formData.phone}
                  onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t('customer.email')}</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="budi@example.com"
                  value={formData.email}
                  onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Level Member Loyalty' : 'Loyalty Member Tier'}</label>
                <select
                  className="form-select"
                  value={formData.memberLevelId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, memberLevelId: e.target.value }))}
                >
                  <option value="">{locale === 'id' ? '-- Tanpa Member Tier --' : '-- No Member Tier --'}</option>
                  {memberLevels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.discountPercentage}% {locale === 'id' ? 'Diskon' : 'Discount'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Status Pelanggan' : 'Customer Status'}</label>
                <select
                  className="form-select"
                  value={formData.status}
                  onChange={(e) => setFormData((prev) => ({ ...prev, status: e.target.value as any }))}
                >
                  <option value="ACTIVE">{locale === 'id' ? 'Aktif (Normal)' : 'Active'}</option>
                  <option value="BLOCKED">{locale === 'id' ? 'Diblokir (BLOCKED - Cegah Transaksi)' : 'Blocked'}</option>
                  <option value="INACTIVE">{locale === 'id' ? 'Nonaktif' : 'Inactive'}</option>
                </select>
              </div>
            </div>

            {/* Credit Limit & TOP */}
            <div style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', marginBottom: '16px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '12px' }}>
                <input
                  type="checkbox"
                  checked={formData.allowTop}
                  onChange={(e) => setFormData((prev) => ({ ...prev, allowTop: e.target.checked }))}
                />
                <strong style={{ fontSize: '13px' }}>{t('customer.allowTop')} ({locale === 'id' ? 'Hutang / TOP' : 'Credit / TOP'})</strong>
              </label>

              {formData.allowTop && (
                <div className="grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{t('customer.creditLimit')} (Rp)</label>
                    <input
                      type="number"
                      min="0"
                      className="form-input"
                      value={formData.creditLimit}
                      onChange={(e) => setFormData((prev) => ({ ...prev, creditLimit: parseFloat(e.target.value) || 0 }))}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{t('customer.paymentTerm')}</label>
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
              )}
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

      {/* Modal: Adjust Loyalty Points */}
      <ModalPortal isOpen={Boolean(pointsModalOpen && targetCustomer)} onClose={() => setPointsModalOpen(false)}>
        {targetCustomer && (
          <div className="modal-card" style={{ maxWidth: '460px', margin: 'auto' }}>
            <div className="card-header">
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Penyesuaian Poin Loyalty' : 'Loyalty Points Adjustment'}</h2>
              <button type="button" onClick={() => setPointsModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ marginBottom: '16px', fontSize: '13px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? 'Pelanggan:' : 'Customer:'} <strong style={{ color: 'var(--text-main)' }}>{targetCustomer.name}</strong> ({targetCustomer.code})<br />
              {locale === 'id' ? 'Saldo Poin Saat Ini:' : 'Current Points Balance:'} <strong style={{ color: 'var(--brand-ocean)' }}>{targetCustomer.redeemablePoints.toLocaleString()}</strong>
            </div>

            <form onSubmit={handleAdjustPoints}>
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Jumlah Poin (+ untuk Tambah / - untuk Kurangi) *' : 'Points Amount (+ to Add / - to Deduct) *'}</label>
                <input
                  type="number"
                  className="form-input"
                  placeholder={locale === 'id' ? 'Contoh: 50 atau -20' : 'Example: 50 or -20'}
                  value={pointsDelta}
                  onChange={(e) => setPointsDelta(parseInt(e.target.value) || 0)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Alasan Penyesuaian *' : 'Adjustment Reason *'}</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder={locale === 'id' ? 'Contoh: Bonus Ulang Tahun / Koreksi Sistem' : 'Example: Birthday Bonus / System Correction'}
                  value={pointsReason}
                  onChange={(e) => setPointsReason(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setPointsModalOpen(false)} className="btn btn-secondary">
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {locale === 'id' ? 'Simpan Penyesuaian Poin' : 'Save Points Adjustment'}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Block Problem Customer (UAT-MD-009) */}
      <ModalPortal isOpen={Boolean(blockModalOpen && blockingCustomer)} onClose={() => setBlockModalOpen(false)}>
        {blockingCustomer && (
          <div className="modal-card" style={{ maxWidth: '520px', margin: 'auto' }}>
            <div className="card-header" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--color-danger-text)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {locale === 'id' ? 'Pemblokiran Pelanggan (BLOCKED)' : 'Block Customer'}
              </h2>
              <button type="button" onClick={() => setBlockModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ padding: '12px 14px', background: 'var(--color-danger-bg)', border: '1px solid #FCA5A5', borderRadius: '8px', margin: '16px 0', fontSize: '12.5px', color: 'var(--color-danger-text)' }}>
              <strong>Perhatian Guard Kredit:</strong> {locale === 'id' ? "Mengubah status pelanggan menjadi" : "Changing customer status to"} <strong>BLOCKED</strong> akan mencegah penerbitan pesanan penjualan baru atau penggunaan kredit/TOP atas nama pelanggan ini.
            </div>

            <div style={{ marginBottom: '16px', padding: '12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '13px' }}>
              <div><strong>{locale === 'id' ? "Nama Pelanggan:" : "Customer Name:"}</strong> {blockingCustomer.name}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Kode Pelanggan:" : "Customer Code:"}</strong> {blockingCustomer.code}</div>
              {blockingCustomer.allowTop && (
                <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '4px' }}>
                  <strong>Fasilitas Kredit:</strong> {blockingCustomer.paymentTerm?.name || 'TOP'} (Limit: Rp {blockingCustomer.creditLimit.toLocaleString(currencyLocale)})
                </div>
              )}
            </div>

            <form onSubmit={handleConfirmBlock}>
              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Catatan / Alasan Pemblokiran *' : 'Block Reason / Notes *'}
                </label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  placeholder={locale === 'id' ? 'Contoh: Penangguhan fasilitas kredit karena keterlambatan pelunasan faktur INV-089' : 'Reason for blocking customer...'}
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  required
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                  {locale === 'id' ? "Catatan ini akan dicatat dalam audit log sistem." : "This will be recorded in the system audit log."}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setBlockModalOpen(false)}
                  className="btn btn-secondary"
                  disabled={isSubmittingBlock}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn"
                  style={{ backgroundColor: 'var(--color-danger-text)', color: '#ffffff', fontWeight: 700 }}
                  disabled={isSubmittingBlock}
                >
                  {isSubmittingBlock ? t('common.loading') : (locale === 'id' ? 'Konfirmasi Blokir Pelanggan' : 'Confirm Block')}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Confirm Archive Customer (Soft Delete) */}
      <ModalPortal isOpen={archiveModalOpen} onClose={() => setArchiveModalOpen(false)}>
        {customerToArchive && (
          <div className="modal-card" style={{ maxWidth: '480px', margin: 'auto' }}>
            <div className="card-header" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? 'Arsipkan Pelanggan (Soft Delete)' : 'Archive Customer'}
                </h2>
              </div>
              <button type="button" onClick={() => setArchiveModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ padding: '12px 14px', background: 'var(--color-warning-bg)', border: '1px solid #FCD34D', borderRadius: '8px', margin: '16px 0', fontSize: '12.5px', color: 'var(--color-warning-text)' }}>
              <strong>Soft Delete:</strong> {locale === 'id' ? "Data pelanggan" : "Customer data"} <strong>{locale === 'id' ? "tidak akan dihapus permanen" : "will not be permanently deleted"}</strong>. Pelanggan akan dipindahkan ke tab arsip dan tidak dapat digunakan dalam transaksi baru, namun seluruh riwayat transaksi masa lalu tetap tersimpan utuh dan dapat dipulihkan sewaktu-waktu.
            </div>

            <div style={{ marginBottom: '20px', padding: '12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '13px' }}>
              <div><strong>{locale === 'id' ? "Nama Pelanggan:" : "Customer Name:"}</strong> {customerToArchive.name}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Kode:" : "Code:"}</strong> {customerToArchive.code}</div>
              {customerToArchive.phone && (
                <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Telepon:" : "Phone:"}</strong> {customerToArchive.phone}</div>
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
                {isArchiving ? t('common.loading') : (locale === 'id' ? 'Ya, Arsipkan Pelanggan' : 'Confirm Archive')}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Modal: Confirm Hard Delete Customer */}
      <ModalPortal isOpen={deleteModalOpen} onClose={() => setDeleteModalOpen(false)}>
        {customerToDelete && (
          <div className="modal-card" style={{ maxWidth: '480px', margin: 'auto' }}>
            <div className="card-header" style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--color-danger-text)' }}>
                  {locale === 'id' ? 'Hapus Pelanggan Permanen' : 'Delete Customer Permanently'}
                </h2>
              </div>
              <button type="button" onClick={() => setDeleteModalOpen(false)} className="btn btn-ghost btn-sm">
                ✕
              </button>
            </div>

            <div style={{ padding: '12px 14px', background: 'var(--color-danger-bg)', border: '1px solid #FCA5A5', borderRadius: '8px', margin: '16px 0', fontSize: '12.5px', color: 'var(--color-danger-text)', lineHeight: '1.5' }}>
              <strong>Perhatian:</strong> {locale === 'id' ? "Data pelanggan akan" : "Customer data will be"} <strong>dihapus permanen</strong> dari sistem dan tidak dapat dipulihkan.
              <br />
              <span style={{ marginTop: '6px', display: 'block' }}>
                <strong>Syarat:</strong> {locale === 'id' ? "Pelanggan hanya dapat dihapus jika" : "A customer can only be deleted if they"} <strong>{locale === 'id' ? "belum pernah melakukan transaksi apapun" : "have never made any transaction"}</strong> {locale === 'id' ? "(belum ada faktur, pesanan, piutang, poin loyalty, dll). Jika sudah pernah bertransaksi, silakan gunakan opsi" : "(no invoices, orders, receivables, loyalty points, etc.). If they already have transactions, please use the option"} <strong>Arsipkan (Soft Delete)</strong>.
              </span>
            </div>

            <div style={{ marginBottom: '20px', padding: '12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '13px' }}>
              <div><strong>{locale === 'id' ? "Nama Pelanggan:" : "Customer Name:"}</strong> {customerToDelete.name}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Kode:" : "Code:"}</strong> {customerToDelete.code}</div>
              {customerToDelete.phone && (
                <div style={{ color: 'var(--text-muted)', fontSize: '12px', marginTop: '2px' }}><strong>{locale === 'id' ? "Telepon:" : "Phone:"}</strong> {customerToDelete.phone}</div>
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
