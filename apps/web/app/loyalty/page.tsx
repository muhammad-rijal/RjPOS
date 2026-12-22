'use client';

import React, { useState, useEffect } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { ActionMenu } from '@/components/common/ActionMenu';
import { Pagination } from '@/components/common/Pagination';

interface LoyaltyConfig {
  id?: string;
  isActive: boolean;
  earnRateAmount: number;
  earnPoints: number;
  redeemRateValue: number;
  minRedeemPoints: number;
  maxRedeemPercent: number;
  evaluationPeriodType: 'YEARLY_CALENDAR' | 'ROLLING_MONTHS' | 'MONTHLY' | 'CUSTOM';
  periodEndMonth?: number;
  periodEndDay?: number;
}

interface MemberLevel {
  id: string;
  code: string;
  name: string;
  minPoint: number;
  discountPercent: number;
  isDefault: boolean;
  tierOrder: number;
  upgradeMinPoints: number;
  maintainMinPoints: number;
  pointMultiplier: number;
  rewardDescription?: string;
  _count?: { customers: number };
}

interface PointLedger {
  id: string;
  createdAt: string;
  type: 'EARN' | 'REDEEM' | 'EXPIRE' | 'TIER_UPGRADE' | 'TIER_DOWNGRADE' | 'TIER_MAINTAIN' | 'MANUAL_ADJUSTMENT';
  points: number;
  pointBalanceAfter: number;
  tierPeriodBalanceAfter: number;
  referenceDocNumber?: string;
  notes?: string;
  customer?: {
    id: string;
    name: string;
    phone?: string;
    code?: string;
  };
}

export default function LoyaltyPage() {
  const { locale, t } = useI18n();
  const [activeTab, setActiveTab] = useState<'CONFIG' | 'TIERS' | 'EVALUATION' | 'LEDGER'>('CONFIG');
  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Config State
  const [config, setConfig] = useState<LoyaltyConfig>({
    isActive: true,
    earnRateAmount: 10000,
    earnPoints: 1,
    redeemRateValue: 100,
    minRedeemPoints: 10,
    maxRedeemPercent: 100,
    evaluationPeriodType: 'YEARLY_CALENDAR',
    periodEndMonth: 12,
    periodEndDay: 31,
  });
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Tiers & Customers State
  const [tiers, setTiers] = useState<MemberLevel[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);

  // Tier Modal State
  const [tierModalOpen, setTierModalOpen] = useState(false);
  const [editingTier, setEditingTier] = useState<MemberLevel | null>(null);
  const [tierForm, setTierForm] = useState<{
    code: string;
    name: string;
    tierOrder: number;
    minPoint: number;
    upgradeMinPoints: number;
    maintainMinPoints: number;
    pointMultiplier: number;
    discountPercent: number;
    isDefault: boolean;
    rewardDescription: string;
  }>({
    code: '',
    name: '',
    tierOrder: 1,
    minPoint: 0,
    upgradeMinPoints: 0,
    maintainMinPoints: 0,
    pointMultiplier: 1.0,
    discountPercent: 0,
    isDefault: false,
    rewardDescription: '',
  });
  const [isSavingTier, setIsSavingTier] = useState(false);

  // Evaluation Cycle State
  const [evalDryRun, setEvalDryRun] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [evalResult, setEvalResult] = useState<any | null>(null);

  // Ledger State
  const [ledgers, setLedgers] = useState<PointLedger[]>([]);
  const [filterCustomerId, setFilterCustomerId] = useState('');
  const [filterLedgerType, setFilterLedgerType] = useState('ALL');

  // Manual Adjust Modal
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustCustomerId, setAdjustCustomerId] = useState('');
  const [adjustPoints, setAdjustPoints] = useState(10);
  const [adjustType, setAdjustType] = useState<'MANUAL_ADJUSTMENT' | 'EARN' | 'REDEEM' | 'EXPIRE'>('MANUAL_ADJUSTMENT');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);

  const showToast = (text: string, type: 'success' | 'error') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [cfgRes, tierRes, custRes, ledgersRes] = await Promise.all([
        api.get<LoyaltyConfig>('/loyalty/config').catch(() => null),
        api.get<MemberLevel[]>('/contacts/member-levels').catch(() => []),
        api.get<any>('/contacts/customers?limit=200').catch(() => []),
        api.get<PointLedger[]>('/loyalty/ledgers?limit=100').catch(() => []),
      ]);

      if (cfgRes) {
        setConfig({
          isActive: cfgRes.isActive ?? true,
          earnRateAmount: cfgRes.earnRateAmount ?? 10000,
          earnPoints: cfgRes.earnPoints ?? 1,
          redeemRateValue: cfgRes.redeemRateValue ?? 100,
          minRedeemPoints: cfgRes.minRedeemPoints ?? 10,
          maxRedeemPercent: cfgRes.maxRedeemPercent ?? 100,
          evaluationPeriodType: cfgRes.evaluationPeriodType ?? 'YEARLY_CALENDAR',
          periodEndMonth: cfgRes.periodEndMonth ?? 12,
          periodEndDay: cfgRes.periodEndDay ?? 31,
        });
      }

      setTiers(Array.isArray(tierRes) ? tierRes : []);
      const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || (custRes as any)?.items || [];
      setCustomers(custList);
      setLedgers(Array.isArray(ledgersRes) ? ledgersRes : []);
    } catch (e: any) {
      console.error('Failed to load loyalty data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    try {
      await api.put('/loyalty/config', config);
      showToast('Konfigurasi program loyalty berhasil diperbarui.', 'success');
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menyimpan konfigurasi loyalty' : 'Failed to save loyalty configuration'), 'error');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const openCreateTierModal = () => {
    setEditingTier(null);
    setTierForm({
      code: '',
      name: '',
      tierOrder: tiers.length + 1,
      minPoint: 0,
      upgradeMinPoints: 0,
      maintainMinPoints: 0,
      pointMultiplier: 1.0,
      discountPercent: 0,
      isDefault: tiers.length === 0,
      rewardDescription: '',
    });
    setTierModalOpen(true);
  };

  const openEditTierModal = (t: MemberLevel) => {
    setEditingTier(t);
    setTierForm({
      code: t.code,
      name: t.name,
      tierOrder: t.tierOrder ?? 1,
      minPoint: t.minPoint ?? 0,
      upgradeMinPoints: t.upgradeMinPoints ?? 0,
      maintainMinPoints: t.maintainMinPoints ?? 0,
      pointMultiplier: t.pointMultiplier ?? 1.0,
      discountPercent: t.discountPercent ?? 0,
      isDefault: t.isDefault ?? false,
      rewardDescription: t.rewardDescription ?? '',
    });
    setTierModalOpen(true);
  };

  const handleSaveTier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tierForm.code || !tierForm.name) {
      showToast((locale === 'id' ? 'Kode dan Nama tier wajib diisi' : 'Tier code and name are required'), 'error');
      return;
    }
    setIsSavingTier(true);
    try {
      if (editingTier) {
        await api.put(`/contacts/member-levels/${editingTier.id}`, {
          name: tierForm.name,
          tierOrder: Number(tierForm.tierOrder),
          minPoint: Number(tierForm.minPoint),
          upgradeMinPoints: Number(tierForm.upgradeMinPoints),
          maintainMinPoints: Number(tierForm.maintainMinPoints),
          pointMultiplier: Number(tierForm.pointMultiplier),
          discountPercent: Number(tierForm.discountPercent),
          isDefault: Boolean(tierForm.isDefault),
          rewardDescription: tierForm.rewardDescription,
        });
        showToast('Member tier berhasil diperbarui.', 'success');
      } else {
        await api.post('/contacts/member-levels', {
          code: tierForm.code.toUpperCase().trim(),
          name: tierForm.name,
          tierOrder: Number(tierForm.tierOrder),
          minPoint: Number(tierForm.minPoint),
          upgradeMinPoints: Number(tierForm.upgradeMinPoints),
          maintainMinPoints: Number(tierForm.maintainMinPoints),
          pointMultiplier: Number(tierForm.pointMultiplier),
          discountPercent: Number(tierForm.discountPercent),
          isDefault: Boolean(tierForm.isDefault),
          rewardDescription: tierForm.rewardDescription,
        });
        showToast('Member tier baru berhasil ditambahkan.', 'success');
      }
      setTierModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menyimpan member tier' : 'Failed to save member tier'), 'error');
    } finally {
      setIsSavingTier(false);
    }
  };

  const [tierToDelete, setTierToDelete] = useState<MemberLevel | null>(null);
  const [isDeletingTier, setIsDeletingTier] = useState(false);

  const handleDeleteTier = (t: MemberLevel) => {
    setTierToDelete(t);
  };

  const confirmDeleteTier = async () => {
    if (!tierToDelete) return;
    setIsDeletingTier(true);
    try {
      await api.delete(`/contacts/member-levels/${tierToDelete.id}`);
      showToast(locale === 'id' ? `Tier "${tierToDelete.name}" berhasil dihapus.` : `Tier "${tierToDelete.name}" deleted successfully.`, 'success');
      setTierToDelete(null);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menghapus tier' : 'Failed to delete tier'), 'error');
    } finally {
      setIsDeletingTier(false);
    }
  };

  const handleRunEvaluation = async () => {
    setEvaluating(true);
    setEvalResult(null);
    try {
      const res = await api.post<any>('/loyalty/evaluate-cycle', { dryRun: evalDryRun });
      setEvalResult(res);
      showToast(
        evalDryRun ? 'Simulasi evaluasi tier selesai.' : 'Evaluasi berkala tier member berhasil dieksekusi!',
        'success',
      );
      if (!evalDryRun) {
        await loadAllData();
      }
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menjalankan evaluasi tier' : 'Failed to run tier evaluation'), 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustCustomerId || !adjustPoints) {
      showToast((locale === 'id' ? 'Pilih pelanggan dan masukkan nominal poin' : 'Select a customer and enter the points amount'), 'error');
      return;
    }
    setIsAdjusting(true);
    try {
      await api.post(`/loyalty/customers/${adjustCustomerId}/adjust-points`, {
        points: Number(adjustPoints),
        type: adjustType,
        notes: adjustNotes,
      });
      showToast((locale === 'id' ? 'Penyesuaian poin berhasil dicatat.' : 'Points adjustment recorded.'), 'success');
      setAdjustModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menyesuaikan poin' : 'Failed to adjust points'), 'error');
    } finally {
      setIsAdjusting(false);
    }
  };

  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);

  useEffect(() => {
    setLedgerPage(1);
  }, [filterCustomerId, filterLedgerType]);

  const filteredLedgers = ledgers.filter((l) => {
    if (filterCustomerId && l.customer?.id !== filterCustomerId) return false;
    if (filterLedgerType !== 'ALL' && l.type !== filterLedgerType) return false;
    return true;
  });

  const paginatedLedgers = filteredLedgers.slice((ledgerPage - 1) * ledgerPageSize, ledgerPage * ledgerPageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {toastMsg && (
        <div
          className={`alert ${toastMsg.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ position: 'fixed', top: '16px', right: '16px', zIndex: 1000001, minWidth: '280px', boxShadow: 'var(--shadow-lg)' }}
        >
          {toastMsg.text}
        </div>
      )}

      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{locale === 'id' ? "Promosi & Pelanggan" : "Promotions & Customers"}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>Loyalty & Member Tier</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>Program Loyalty & Tingkatan Member</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id' ? "Atur aturan konversi poin belanja, tingkatan member kustom (Bronze, Silver, Gold, Platinum), kebijakan evaluasi otomatis, dan audit mutasi poin." : "Configure purchase point conversion rules, custom member tiers (Bronze, Silver, Gold, Platinum), automatic evaluation policy, and point movement audit."}
          </p>
        </div>

        <div className="page-header-actions">
          <button className="btn btn-secondary" onClick={() => setAdjustModalOpen(true)}>
            {locale === 'id' ? "± Sesuaikan Poin Manual" : "± Adjust Points Manually"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
        {[
          { key: 'CONFIG', label: 'Konfigurasi Dasar Program' },
          { key: 'TIERS', label: `Tingkatan Member Tier (${tiers.length})` },
          { key: 'EVALUATION', label: 'Evaluasi & Siklus Tier' },
          { key: 'LEDGER', label: (locale === 'id' ? "Riwayat Mutasi Ledger Poin" : "Point Ledger History") },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`btn btn-sm ${activeTab === tab.key ? 'btn-primary' : 'btn-ghost'}`}
            style={{ border: activeTab === tab.key ? 'none' : '1px solid var(--border-color)' }}
            onClick={() => setActiveTab(tab.key as any)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '8px' }}>
          Memuat data loyalty & member tier...
        </div>
      )}

      {/* TAB 1: CONFIG */}
      {activeTab === 'CONFIG' && (
        <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card" style={{ padding: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '16px' }}>{locale === 'id' ? "Pengaturan Konversi Poin Belanja" : "Purchase Point Conversion Settings"}</h3>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
              <input
                type="checkbox"
                id="loyaltyActive"
                checked={config.isActive}
                onChange={(e) => setConfig((prev) => ({ ...prev, isActive: e.target.checked }))}
                style={{ width: '18px', height: '18px' }}
              />
              <label htmlFor="loyaltyActive" style={{ fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>
                {locale === 'id' ? "Aktifkan Program Loyalty Member pada POS & Transaksi" : "Enable Member Loyalty Program in POS & Transactions"}
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '20px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  {locale === 'id' ? "Nilai Belanja untuk 1 Poin (Earn Rate Rp)" : "Spend per 1 Point (Earn Rate Rp)"}
                </label>
                <input
                  type="number"
                  className="form-control"
                  min="100"
                  value={config.earnRateAmount}
                  onChange={(e) => setConfig((prev) => ({ ...prev, earnRateAmount: Number(e.target.value) }))}
                  required
                />
                <span className="form-hint">{locale === 'id' ? "Contoh: Rp 10.000 belanja = 1 Poin didapat" : "Example: Rp 10,000 spent = 1 Point earned"}</span>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  {locale === 'id' ? "Nilai Tukar 1 Poin ke Rupiah (Redeem Rate Rp)" : "1 Point Value in Rupiah (Redeem Rate Rp)"}
                </label>
                <input
                  type="number"
                  className="form-control"
                  min="1"
                  value={config.redeemRateValue}
                  onChange={(e) => setConfig((prev) => ({ ...prev, redeemRateValue: Number(e.target.value) }))}
                  required
                />
                <span className="form-hint">{locale === 'id' ? "Contoh: 1 Poin dapat memotong tagihan Rp 100" : "Example: 1 Point deducts Rp 100 from the bill"}</span>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  {locale === 'id' ? "Minimum Poin untuk Dapat Ditukar" : "Minimum Points to Redeem"}
                </label>
                <input
                  type="number"
                  className="form-control"
                  min="1"
                  value={config.minRedeemPoints}
                  onChange={(e) => setConfig((prev) => ({ ...prev, minRedeemPoints: Number(e.target.value) }))}
                  required
                />
                <span className="form-hint">{locale === 'id' ? "Minimal saldo poin agar dapat digunakan saat kasir" : "Minimum point balance before it can be used at checkout"}</span>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">
                  {locale === 'id' ? "Maksimum Persentase Pemotongan Tagihan (%)" : "Maximum Bill Deduction (%)"}
                </label>
                <input
                  type="number"
                  className="form-control"
                  min="1"
                  max="100"
                  value={config.maxRedeemPercent}
                  onChange={(e) => setConfig((prev) => ({ ...prev, maxRedeemPercent: Number(e.target.value) }))}
                  required
                />
                <span className="form-hint">{locale === 'id' ? "Maksimum diskon dari poin terhadap total tagihan" : "Maximum point discount relative to the bill total"}</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={isSavingConfig}>
              {isSavingConfig ? (locale === 'id' ? "Menyimpan..." : "Saving...") : (locale === 'id' ? "Simpan Pengaturan Loyalty" : "Save Loyalty Settings")}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: TIERS */}
      {activeTab === 'TIERS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Daftar Tingkatan Member Tier</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Urutan tier menentukan prioritas kenaikan tingkat, multiplier perolehan poin belanja, dan diskon otomatis." : "Tier order determines upgrade priority, purchase point multiplier, and automatic discount."}
              </p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={openCreateTierModal}>
              {locale === 'id' ? "+ Tambah Tier Baru" : "+ Add New Tier"}
            </button>
          </div>

          <div className="card">
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Urutan' : 'Order'}</th>
                    <th>{locale === 'id' ? 'Kode / Nama Tier' : 'Code / Tier Name'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Min Poin Awal' : 'Min Start Points'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Syarat Naik Tier' : 'Upgrade Requirement'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Syarat Bertahan' : 'Retention Requirement'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Multiplier Poin' : 'Point Multiplier'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Member' : 'Member Discount'}</th>
                    <th>{locale === 'id' ? 'Default' : 'Default'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {tiers.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Belum ada tingkatan member. Klik tombol Tambah Tier Baru." : "No member tiers yet. Click Add New Tier."}
                      </td>
                    </tr>
                  ) : (
                    tiers.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <span className="badge badge-neutral" style={{ fontWeight: 700 }}>
                            #{t.tierOrder}
                          </span>
                        </td>
                        <td>
                          <strong>{t.name}</strong>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{t.code}</div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{t.minPoint.toLocaleString()} pts</td>
                        <td style={{ textAlign: 'right', color: 'var(--brand-ocean)', fontWeight: 600 }}>
                          {t.upgradeMinPoints ? `${t.upgradeMinPoints.toLocaleString()} pts` : '-'}
                        </td>
                        <td style={{ textAlign: 'right', color: 'var(--color-warning)', fontWeight: 600 }}>
                          {t.maintainMinPoints ? `${t.maintainMinPoints.toLocaleString()} pts` : '-'}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--color-success)' }}>
                          {t.pointMultiplier || 1.0}x
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{t.discountPercent}%</td>
                        <td>
                          {t.isDefault ? <span className="badge badge-success">Default Tier</span> : '-'}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <ActionMenu
                            items={[
                              {
                                label: locale === 'id' ? 'Edit Tier' : 'Edit Tier',
                                icon: '✏️',
                                onClick: () => openEditTierModal(t),
                              },
                              {
                                label: locale === 'id' ? 'Hapus Tier' : 'Delete Tier',
                                icon: '🗑️',
                                variant: 'danger',
                                onClick: () => handleDeleteTier(t),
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
          </div>
        </div>
      )}

      {/* TAB 3: EVALUATION */}
      {activeTab === 'EVALUATION' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card" style={{ padding: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>Kebijakan Siklus Evaluasi Tier Member</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px' }}>
              {locale === 'id' ? "Pilih mode periode evaluasi untuk menghitung akumulasi poin tier pelanggan dan menentukan apakah member berhak naik tier (*Upgrade*), tetap bertahan (*Maintain*), atau diturunkan (*Downgrade*)." : "Choose the evaluation period mode used to accumulate customer tier points and decide whether a member is upgraded (*Upgrade*), maintained (*Maintain*), or downgraded (*Downgrade*)."}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  Tipe Periode Evaluasi
                </label>
                <select
                  className="form-control"
                  value={config.evaluationPeriodType}
                  onChange={(e) => setConfig((prev) => ({ ...prev, evaluationPeriodType: e.target.value as any }))}
                >
                  <option value="YEARLY_CALENDAR">Kalender Tahunan (1 Jan - 31 Des)</option>
                  <option value="ROLLING_MONTHS">{locale === 'id' ? "Rolling 12 Bulan (12 bulan terakhir sejak transaksi)" : "Rolling 12 Months (last 12 months since transaction)"}</option>
                  <option value="MONTHLY">{locale === 'id' ? "Bulanan (Reset setiap akhir bulan)" : "Monthly (Resets every month end)"}</option>
                  <option value="CUSTOM">{locale === 'id' ? "Kustom Tanggal Tetap" : "Custom Fixed Date"}</option>
                </select>
              </div>

              {config.evaluationPeriodType === 'CUSTOM' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>{locale === 'id' ? "Bulan Berakhir" : "End Month"}</label>
                    <input
                      type="number"
                      className="form-control"
                      min="1"
                      max="12"
                      value={config.periodEndMonth || 12}
                      onChange={(e) => setConfig((prev) => ({ ...prev, periodEndMonth: Number(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>{locale === 'id' ? "Hari Berakhir" : "End Day"}</label>
                    <input
                      type="number"
                      className="form-control"
                      min="1"
                      max="31"
                      value={config.periodEndDay || 31}
                      onChange={(e) => setConfig((prev) => ({ ...prev, periodEndDay: Number(e.target.value) }))}
                    />
                  </div>
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '20px' }}>
              <h4 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '8px' }}>{locale === 'id' ? "Eksekusi Evaluasi Siklus Tier" : "Run Tier Cycle Evaluation"}</h4>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Jalankan evaluasi untuk seluruh member terdaftar. Anda dapat menjalankan <strong>Simulasi (Dry Run)</strong> terlebih dahulu untuk meninjau proyeksi tanpa mengubah data aktual.
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={evalDryRun}
                    onChange={(e) => setEvalDryRun(e.target.checked)}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>{locale === 'id' ? "Mode Simulasi / Dry Run (Tidak mengubah data pelanggan)" : "Simulation Mode / Dry Run (Does not change customer data)"}</span>
                </label>

                <button
                  type="button"
                  className={`btn ${evalDryRun ? 'btn-secondary' : 'btn-warning'}`}
                  disabled={evaluating}
                  onClick={handleRunEvaluation}
                >
                  {evaluating ? (locale === 'id' ? 'Memproses Evaluasi...' : 'Running Evaluation...') : evalDryRun ? (locale === 'id' ? '▶ Jalankan Simulasi Evaluasi' : '▶ Run Evaluation Simulation') : (locale === 'id' ? 'Eksekusi Evaluasi Tier & Terapkan' : 'Execute Tier Evaluation & Apply')}
                </button>
              </div>

              {/* Eval Result View */}
              {evalResult && (
                <div style={{ marginTop: '20px', padding: '16px', backgroundColor: 'var(--bg-secondary)', borderRadius: '8px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '12px' }}>
                    Hasil Evaluasi ({evalResult.isDryRun ? 'SIMULASI' : 'TEREKSEKUSI'})
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                    <div className="card" style={{ padding: '12px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Member Dievaluasi</div>
                      <div style={{ fontWeight: 700, fontSize: '16px' }}>{evalResult.totalEvaluated || 0}</div>
                    </div>
                    <div className="card" style={{ padding: '12px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--color-success)' }}>Naik Tier (Upgrade)</div>
                      <div style={{ fontWeight: 700, fontSize: '16px', color: 'var(--color-success)' }}>{evalResult.upgradedCount || 0}</div>
                    </div>
                    <div className="card" style={{ padding: '12px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--brand-ocean)' }}>Tetap Bertahan (Maintain)</div>
                      <div style={{ fontWeight: 700, fontSize: '16px' }}>{evalResult.maintainedCount || 0}</div>
                    </div>
                    <div className="card" style={{ padding: '12px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--color-danger)' }}>Turun Tier (Downgrade)</div>
                      <div style={{ fontWeight: 700, fontSize: '16px', color: 'var(--color-danger)' }}>{evalResult.downgradedCount || 0}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: LEDGER */}
      {activeTab === 'LEDGER' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ minWidth: '240px' }}>
                <SearchableSelect
                  options={[
                    { value: '', label: (locale === 'id' ? 'Semua Pelanggan' : 'All Customers') },
                    ...customers.map((c) => ({ value: c.id, label: `${c.name} (${c.phone || c.code})` })),
                  ]}
                  value={filterCustomerId}
                  onChange={(val) => setFilterCustomerId(val)}
                  placeholder={locale === 'id' ? "Filter Pelanggan..." : "Filter Customers..."}
                />
              </div>

              <select
                className="form-control"
                value={filterLedgerType}
                onChange={(e) => setFilterLedgerType(e.target.value)}
                style={{ maxWidth: '200px' }}
              >
                <option value="ALL">{locale === 'id' ? "Semua Tipe Transaksi" : "All Transaction Types"}</option>
                <option value="EARN">Perolehan (EARN)</option>
                <option value="REDEEM">Penukaran (REDEEM)</option>
                <option value="TIER_UPGRADE">Kenaikan Tier</option>
                <option value="TIER_DOWNGRADE">Penurunan Tier</option>
                <option value="MANUAL_ADJUSTMENT">Penyesuaian Manual</option>
              </select>
            </div>
          </div>

          <div className="card">
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Waktu' : 'Time'}</th>
                    <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th>{locale === 'id' ? 'Tipe Aksi' : 'Action Type'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Perubahan Poin' : 'Points Change'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Saldo Poin Akhir' : 'Ending Balance'}</th>
                    <th>{locale === 'id' ? 'Ref Dokumen' : 'Doc Reference'}</th>
                    <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedgers.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Belum ada riwayat mutasi ledger poin." : "No point ledger movement history yet."}
                      </td>
                    </tr>
                  ) : (
                    paginatedLedgers.map((l) => (
                      <tr key={l.id}>
                        <td>{fmtDate(l.createdAt)}</td>
                        <td>
                          <strong>{l.customer?.name || 'Pelanggan'}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{l.customer?.phone}</div>
                        </td>
                        <td>
                          <span className={`badge ${l.points >= 0 ? 'badge-success' : 'badge-danger'}`}>
                            {l.type}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: l.points >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                          {l.points >= 0 ? `+${l.points}` : l.points}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{l.pointBalanceAfter} pts</td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{l.referenceDocNumber || '-'}</td>
                        <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{l.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={ledgerPage}
              totalItems={filteredLedgers.length}
              pageSize={ledgerPageSize}
              onPageChange={setLedgerPage}
              onPageSizeChange={setLedgerPageSize}
              itemLabel={locale === 'id' ? 'mutasi poin' : 'point ledgers'}
            />
          </div>
        </div>
      )}

      {/* Tier Create/Edit Modal */}
      {tierModalOpen && (
        <ModalPortal isOpen={tierModalOpen} onClose={() => setTierModalOpen(false)}>
          <div className="modal-card modal-card-lg" style={{ maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                {editingTier ? `Edit Member Tier: ${editingTier.name}` : (locale === 'id' ? 'Tambah Member Tier Baru' : 'Add New Member Tier')}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTierModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleSaveTier} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Kode Tier <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={tierForm.code}
                    disabled={!!editingTier}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    placeholder={locale === 'id' ? "Contoh: GOLD" : "Example: GOLD"}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Nama Tingkatan <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={tierForm.name}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder={locale === 'id' ? "Contoh: Gold Member" : "Example: Gold Member"}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Urutan Tier
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min="1"
                    value={tierForm.tierOrder}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, tierOrder: Number(e.target.value) }))}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    {locale === 'id' ? "Poin Multiplier" : "Point Multiplier"}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min="0.1"
                    step="0.05"
                    value={tierForm.pointMultiplier}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, pointMultiplier: Number(e.target.value) }))}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    {locale === 'id' ? "Diskon Otomatis (%)" : "Automatic Discount (%)"}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min="0"
                    max="100"
                    step="0.1"
                    value={tierForm.discountPercent}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, discountPercent: Number(e.target.value) }))}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    {locale === 'id' ? "Min Poin Registrasi" : "Min Registration Points"}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min="0"
                    value={tierForm.minPoint}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, minPoint: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Syarat Naik (Upgrade)
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min="0"
                    value={tierForm.upgradeMinPoints}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, upgradeMinPoints: Number(e.target.value) }))}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Syarat Bertahan (Maintain)
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min="0"
                    value={tierForm.maintainMinPoints}
                    onChange={(e) => setTierForm((prev) => ({ ...prev, maintainMinPoints: Number(e.target.value) }))}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  Deskripsi Keuntungan & Reward Tier
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  value={tierForm.rewardDescription}
                  onChange={(e) => setTierForm((prev) => ({ ...prev, rewardDescription: e.target.value }))}
                  placeholder={locale === 'id' ? "Contoh: Dapatkan diskon 5% seluruh produk dan bonus 1.5x perolehan poin belanja." : "Example: Get 5% off all products and a 1.5x purchase point bonus."}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="checkbox"
                  id="tierIsDefault"
                  checked={tierForm.isDefault}
                  onChange={(e) => setTierForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
                />
                <label htmlFor="tierIsDefault" style={{ fontSize: '13px', cursor: 'pointer' }}>
                  {locale === 'id' ? "Jadikan tingkat standar (*Default Tier*) untuk member baru" : "Make this the standard tier (*Default Tier*) for new members"}
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setTierModalOpen(false)}>
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingTier}>
                  {isSavingTier ? 'Menyimpan...' : (locale === 'id' ? 'Simpan Tier' : 'Save Tier')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Manual Point Adjust Modal */}
      {adjustModalOpen && (
        <ModalPortal isOpen={adjustModalOpen} onClose={() => setAdjustModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '520px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>{locale === 'id' ? 'Penyesuaian Poin Manual' : 'Manual Point Adjustment'}</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdjustModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleAdjustPoints} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {locale === 'id' ? 'Pilih Pelanggan' : 'Select Customer'} <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <SearchableSelect
                  options={customers.map((c) => ({ value: c.id, label: `${c.name} (${c.phone || c.code})` }))}
                  value={adjustCustomerId}
                  onChange={(val) => setAdjustCustomerId(val)}
                  placeholder={locale === 'id' ? 'Cari pelanggan...' : 'Search customer...'}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    {locale === 'id' ? 'Tipe Mutasi' : 'Mutation Type'}
                  </label>
                  <select
                    className="form-control"
                    value={adjustType}
                    onChange={(e) => setAdjustType(e.target.value as any)}
                  >
                    <option value="MANUAL_ADJUSTMENT">{locale === 'id' ? 'Koreksi Manual (+/-)' : 'Manual Correction (+/-)'}</option>
                    <option value="EARN">{locale === 'id' ? 'Hadiah / Bonus (EARN)' : 'Reward / Bonus (EARN)'}</option>
                    <option value="REDEEM">{locale === 'id' ? 'Pengurangan (REDEEM)' : 'Deduction (REDEEM)'}</option>
                    <option value="EXPIRE">{locale === 'id' ? 'Kadaluarsa (EXPIRE)' : 'Expired (EXPIRE)'}</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    {locale === 'id' ? 'Jumlah Poin (Dapat Negatif)' : 'Points Amount (Can be negative)'}
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    value={adjustPoints}
                    onChange={(e) => setAdjustPoints(Number(e.target.value))}
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {locale === 'id' ? 'Alasan Penyesuaian' : 'Adjustment Reason'}
                </label>
                <input
                  type="text"
                  className="form-control"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder={locale === 'id' ? 'Contoh: Kompensasi kendala layanan...' : 'e.g. Service disruption compensation...'}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAdjustModalOpen(false)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={isAdjusting}>
                  {isAdjusting ? (locale === 'id' ? 'Menyimpan...' : 'Saving...') : (locale === 'id' ? 'Simpan Mutasi Poin' : 'Save Point Mutation')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Standardized Confirmation Modal for Tier Deletion */}
      <ConfirmationModal
        isOpen={!!tierToDelete}
        title={locale === 'id' ? 'Hapus Member Tier' : 'Delete Member Tier'}
        message={
          tierToDelete
            ? (locale === 'id'
                ? `Apakah Anda yakin ingin menghapus tier "${tierToDelete.name}" (${tierToDelete.code})? Pastikan tidak ada data member aktif pada tier ini.`
                : `Are you sure you want to delete tier "${tierToDelete.name}" (${tierToDelete.code})? Ensure no active members are assigned to this tier.`)
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Hapus Tier' : 'Yes, Delete Tier'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={isDeletingTier}
        onConfirm={confirmDeleteTier}
        onCancel={() => setTierToDelete(null)}
      />
    </div>
  );
}
