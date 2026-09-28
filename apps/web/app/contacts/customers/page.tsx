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
  const [loading, setLoading] = useState(true);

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
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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

      const res = await api.get<any>(`/contacts/customers?${params.toString()}`);
      const list = res?.items || res?.data || (Array.isArray(res) ? res : []);
      setCustomers(list);
      setTotal(res?.total ?? list.length);
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memuat data pelanggan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [page, limit, search, selectedTier]);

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
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Save Customer
  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) {
      setFormError('Kode dan Nama Pelanggan wajib diisi');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const payload = {
        code: formData.code,
        name: formData.name,
        phone: formData.phone || undefined,
        email: formData.email || undefined,
        address: formData.address || undefined,
        memberLevelId: formData.memberLevelId || undefined,
        paymentTermId: formData.paymentTermId || undefined,
        creditLimit: Number(formData.creditLimit) || 0,
        allowTop: Boolean(formData.allowTop),
      };

      if (editingId) {
        await api.put(`/contacts/customers/${editingId}`, payload);
        showNotification('success', 'Data pelanggan berhasil diperbarui');
      } else {
        await api.post('/contacts/customers', payload);
        showNotification('success', 'Pelanggan baru berhasil ditambahkan');
      }

      setModalOpen(false);
      loadCustomers();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan data pelanggan');
    } finally {
      setIsSaving(false);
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
      showNotification('success', `Poin loyalty '${targetCustomer.name}' berhasil disesuaikan.`);
      setPointsModalOpen(false);
      loadCustomers();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal menyesuaikan poin loyalty');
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

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'center' }}>
          <input
            type="text"
            className="form-input"
            placeholder={`${t('common.search')} Pelanggan (Kode, Nama, Telepon)...`}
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
            <option value="">Semua Level Member</option>
            {memberLevels.map((lvl) => (
              <option key={lvl.id} value={lvl.id}>
                {lvl.name} ({lvl.discountPercentage}% Diskon)
              </option>
            ))}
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
                <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  Tidak ada data pelanggan ditemukan.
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
                    <div style={{ fontSize: '13px' }}>📞 {c.phone || '-'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>✉️ {c.email || '-'}</div>
                  </td>
                  <td>
                    <span className="badge badge-primary">
                      ⭐ {c.memberLevel?.name || 'Reguler'}
                    </span>
                  </td>
                  <td>
                    <div>
                      <strong style={{ color: 'var(--brand-ocean)' }}>{c.redeemablePoints.toLocaleString()}</strong>{' '}
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Poin Redeem</span>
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
                        {
                          label: 'Atur Poin Loyalty',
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
          itemLabel="pelanggan"
        />
      </div>

      {/* Modal: Create / Edit Customer */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '600px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>
              {editingId ? 'Ubah Data Pelanggan' : t('customer.create')}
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
                  required
                />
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
    </div>
  );
}
