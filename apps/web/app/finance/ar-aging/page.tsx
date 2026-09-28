'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useI18n } from '../../../lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { getApiUrl, getAuthHeaders } from '@/lib/api';
import { useToast } from '@/lib/toast-context';

interface CustomerAging {
  customer: {
    id: string;
    code: string;
    name: string;
    phone?: string;
  };
  current: number;
  bucket31to60: number;
  bucket61to90: number;
  bucketOver90: number;
  totalOutstanding: number;
}

interface ArAgingResponse {
  asOfDate: string;
  summary: {
    totalOutstanding: number;
    current: number;
    bucket31to60: number;
    bucket61to90: number;
    bucketOver90: number;
  };
  customers: CustomerAging[];
}

export default function ArAgingPage() {
  const { t, locale } = useI18n();
  const { selectedOutletIds } = useAuth();
  const { showToast } = useToast();

  const [agingData, setAgingData] = useState<ArAgingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().slice(0, 10));
  const [tableSearch, setTableSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'CURRENT'>('ALL');

  // Statement Modal
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementData, setStatementData] = useState<any | null>(null);
  const [loadingStatement, setLoadingStatement] = useState(false);

  const formatCurrency = (val: number | undefined | null) =>
    new Intl.NumberFormat(locale === 'id' ? 'id-ID' : 'en-US', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val || 0);

  const loadAging = async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const res = await fetch(getApiUrl(`/finance/aging/ar?asOfDate=${asOfDate}`), { headers });
      if (res.ok) {
        const data = await res.json();
        setAgingData(data);
      }
    } catch (e) {
      console.error('Failed to load AR aging:', e);
      showToast('error', 'Gagal memuat data matriks umur piutang');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAging();
  }, [asOfDate, selectedOutletIds]);

  const openStatement = async (custId: string) => {
    setStatementModalOpen(true);
    setLoadingStatement(true);
    try {
      const res = await fetch(getApiUrl(`/finance/statements/customer/${custId}`), {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setStatementData(data);
      }
    } catch (e) {
      console.error('Failed to load statement:', e);
      showToast('error', 'Gagal memuat data rekening koran');
    } finally {
      setLoadingStatement(false);
    }
  };

  const handlePrintStatement = () => {
    window.print();
  };

  const summary = agingData?.summary || {
    totalOutstanding: 0,
    current: 0,
    bucket31to60: 0,
    bucket61to90: 0,
    bucketOver90: 0,
  };

  const totalAr = summary.totalOutstanding || 1;
  const currentPct = Math.round((summary.current / totalAr) * 100) || 0;
  const bucket30Pct = Math.round((summary.bucket31to60 / totalAr) * 100) || 0;
  const bucket60Pct = Math.round((summary.bucket61to90 / totalAr) * 100) || 0;
  const bucket90Pct = Math.round((summary.bucketOver90 / totalAr) * 100) || 0;

  const customersList = useMemo(() => {
    return (agingData?.customers || []).filter((c) => {
      // Risk Filter
      if (riskFilter === 'CRITICAL' && c.bucketOver90 <= 0) return false;
      if (riskFilter === 'WARNING' && c.bucket31to60 <= 0 && c.bucket61to90 <= 0) return false;
      if (riskFilter === 'CURRENT' && (c.current <= 0 || c.bucket31to60 > 0 || c.bucket61to90 > 0 || c.bucketOver90 > 0)) return false;

      // Search Query
      if (!tableSearch.trim()) return true;
      const q = tableSearch.toLowerCase();
      return (
        c.customer.name.toLowerCase().includes(q) ||
        c.customer.code.toLowerCase().includes(q) ||
        (c.customer.phone && c.customer.phone.toLowerCase().includes(q))
      );
    });
  }, [agingData, riskFilter, tableSearch]);

  const handleExportCsv = () => {
    if (!agingData || agingData.customers.length === 0) return;
    const headers = ['Kode Pelanggan', 'Nama Pelanggan', 'Telepon', 'Lancar (0-30 Hari)', '31-60 Hari', '61-90 Hari', '>90 Hari (Kritis)', 'Total Piutang'];
    const rows = agingData.customers.map((c) => [
      c.customer.code,
      c.customer.name,
      c.customer.phone || '-',
      c.current,
      c.bucket31to60,
      c.bucket61to90,
      c.bucketOver90,
      c.totalOutstanding,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.map((f) => `"${f}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Matriks_AR_Aging_${asOfDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const getWaReminderUrl = (customer: CustomerAging) => {
    const phone = (customer.customer.phone || '').replace(/\D/g, '');
    const cleanPhone = phone.startsWith('0') ? `62${phone.slice(1)}` : phone;
    const msg = encodeURIComponent(
      `Halo ${customer.customer.name},\n\nKami menginformasikan rincian saldo piutang Anda per tanggal ${asOfDate} sebesar ${formatCurrency(customer.totalOutstanding)}.\n\n` +
      (customer.bucketOver90 > 0 ? `🚨 Tagihan jatuh tempo (>90 hari): ${formatCurrency(customer.bucketOver90)}\n` : '') +
      `Mohon kesediaannya untuk melakukan pembayaran. Terima kasih!`
    );
    return `https://wa.me/${cleanPhone}?text=${msg}`;
  };

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            <span>💳</span> {t('finance.arTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: '2px 0 0' }}>
            {t('finance.arSubtitle')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/finance/debts" className="btn btn-secondary btn-sm">
            🧾 Daftar Piutang &amp; Alokasi →
          </Link>
          <Link href="/finance/credit-notes" className="btn btn-secondary btn-sm">
            📝 Nota Kredit →
          </Link>
        </div>
      </div>

      {/* Unified Executive AR Aging Summary Card (Compact & Comprehensive) */}
      <div className="card" style={{ padding: '16px 20px', marginBottom: '16px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
        {/* Top Metric Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr 1fr', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Main Pillar: Total Outstanding */}
          <div style={{ paddingRight: '14px', borderRight: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
              Total Piutang Terbuka
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.totalOutstanding)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              👥 {agingData?.customers?.length || 0} Pelanggan Berpiutang
            </div>
          </div>

          {/* Bracket 1: Current (0-30d) */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: 'var(--color-success)' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--color-success)' }} />
              Lancar (0-30 Hari)
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.current)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {currentPct}% dari total
            </div>
          </div>

          {/* Bracket 2: 31-60d */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: '#ca8a04' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#eab308' }} />
              31 - 60 Hari
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.bucket31to60)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {bucket30Pct}% dari total
            </div>
          </div>

          {/* Bracket 3: 61-90d */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: '#ea580c' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f97316' }} />
              61 - 90 Hari
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.bucket61to90)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {bucket60Pct}% dari total
            </div>
          </div>

          {/* Bracket 4: >90d (Critical) */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, color: 'var(--color-danger)' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--color-danger)' }} />
              &gt;90 Hari (Kritis)
            </div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.bucketOver90)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600 }}>
              {bucket90Pct}% risiko macet
            </div>
          </div>
        </div>

        {/* Slim Risk Spectrum Progress Bar */}
        {summary.totalOutstanding > 0 && (
          <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', fontSize: '11px' }}>
              <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                Distribusi Risiko Umur Piutang (AR Aging Spectrum)
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                Posisi per <strong>{asOfDate}</strong>
              </span>
            </div>
            <div style={{ height: '8px', borderRadius: '4px', overflow: 'hidden', display: 'flex', background: 'var(--bg-canvas)' }}>
              {currentPct > 0 && <div style={{ width: `${currentPct}%`, background: 'var(--color-success)' }} title={`Lancar: ${currentPct}% (${formatCurrency(summary.current)})`} />}
              {bucket30Pct > 0 && <div style={{ width: `${bucket30Pct}%`, background: '#eab308' }} title={`31-60 Hari: ${bucket30Pct}% (${formatCurrency(summary.bucket31to60)})`} />}
              {bucket60Pct > 0 && <div style={{ width: `${bucket60Pct}%`, background: '#f97316' }} title={`61-90 Hari: ${bucket60Pct}% (${formatCurrency(summary.bucket61to90)})`} />}
              {bucket90Pct > 0 && <div style={{ width: `${bucket90Pct}%`, background: 'var(--color-danger)' }} title={`>90 Hari (Kritis): ${bucket90Pct}% (${formatCurrency(summary.bucketOver90)})`} />}
            </div>
          </div>
        )}
      </div>

      {/* Unified Table Controls & Filter Toolbar */}
      <div className="card" style={{ padding: '12px 16px', marginBottom: '14px', background: 'var(--bg-surface)' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Risk Filter Segmented Tabs */}
          <div style={{ display: 'flex', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '2px' }}>
            {[
              { key: 'ALL', label: 'Semua Piutang' },
              { key: 'CRITICAL', label: '🚨 Kritis (>90h)' },
              { key: 'WARNING', label: '⚠️ Warning (31-90h)' },
              { key: 'CURRENT', label: '✓ Lancar' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`btn btn-xs ${riskFilter === tab.key ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontWeight: riskFilter === tab.key ? 700 : 500, borderRadius: '6px', fontSize: '11px', padding: '4px 10px' }}
                onClick={() => setRiskFilter(tab.key as any)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Field */}
          <div style={{ flex: '1 1 220px', maxWidth: '360px' }}>
            <input
              type="text"
              className="form-input"
              placeholder="🔍 Cari nama, kode, atau telp..."
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              style={{ height: '32px', fontSize: '12px', padding: '4px 10px' }}
            />
          </div>

          {/* Right Controls: Date Picker & Export */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>Posisi Per:</span>
            <input
              type="date"
              className="form-input"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              style={{ height: '32px', width: '135px', fontSize: '11px', padding: '2px 6px' }}
            />
            <button type="button" onClick={loadAging} className="btn btn-secondary btn-xs" style={{ height: '32px', padding: '0 8px' }} title="Muat Ulang">
              🔄
            </button>
            <button type="button" onClick={handleExportCsv} className="btn btn-secondary btn-xs" style={{ height: '32px', padding: '0 10px', fontSize: '11px' }} disabled={loading || !agingData?.customers?.length}>
              📥 Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* Aging Table per Customer */}
      <div className="card" style={{ background: 'var(--bg-surface)' }}>
        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: '980px', fontSize: '12px' }}>
            <thead>
              <tr>
                <th style={{ width: '260px' }}>{locale === 'id' ? 'Pelanggan & Kontak' : 'Customer & Contact'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Piutang' : 'Total Receivables'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Lancar (0-30 Hari)' : 'Current (0-30 Days)'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? '31 - 60 Hari' : '31 - 60 Days'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? '61 - 90 Hari' : '61 - 90 Days'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? '> 90 Hari (Kritis)' : '> 90 Days (Critical)'}</th>
                <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Status Risiko' : 'Risk Status'}</th>
                <th style={{ textAlign: 'right', width: '220px' }}>{locale === 'id' ? 'Aksi & Penagihan' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Memuat matriks umur piutang (AR Aging)...
                  </td>
                </tr>
              ) : customersList.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Tidak ada piutang terbuka sesuai filter per tanggal {asOfDate}.
                  </td>
                </tr>
              ) : (
                customersList.map((row) => {
                  const isCritical = row.bucketOver90 > 0;
                  const isWarning = row.bucket61to90 > 0 || row.bucket31to60 > 0;
                  const initials = row.customer.name.slice(0, 2).toUpperCase();

                  return (
                    <tr key={row.customer.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: isCritical ? 'rgba(239,68,68,0.12)' : 'var(--bg-canvas)', border: `1px solid ${isCritical ? 'var(--color-danger)' : 'var(--border-subtle)'}`, color: isCritical ? 'var(--color-danger)' : 'var(--brand-ocean)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '11px' }}>
                            {initials}
                          </div>
                          <div>
                            <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>{row.customer.name}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>{row.customer.code}</span>
                              {row.customer.phone && (
                                <>
                                  <span>•</span>
                                  <span>{row.customer.phone}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                        {formatCurrency(row.totalOutstanding)}
                      </td>
                      <td style={{ textAlign: 'right', color: row.current > 0 ? 'var(--color-success)' : 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {row.current > 0 ? formatCurrency(row.current) : '-'}
                      </td>
                      <td style={{ textAlign: 'right', color: row.bucket31to60 > 0 ? '#ca8a04' : 'var(--text-muted)', fontWeight: row.bucket31to60 > 0 ? 700 : 400, fontFamily: 'var(--font-mono)' }}>
                        {row.bucket31to60 > 0 ? formatCurrency(row.bucket31to60) : '-'}
                      </td>
                      <td style={{ textAlign: 'right', color: row.bucket61to90 > 0 ? '#ea580c' : 'var(--text-muted)', fontWeight: row.bucket61to90 > 0 ? 700 : 400, fontFamily: 'var(--font-mono)' }}>
                        {row.bucket61to90 > 0 ? formatCurrency(row.bucket61to90) : '-'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: isCritical ? 800 : 400, color: isCritical ? 'var(--color-danger)' : 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {row.bucketOver90 > 0 ? formatCurrency(row.bucketOver90) : '-'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {isCritical ? (
                          <span className="badge badge-danger" style={{ fontWeight: 700, fontSize: '10px' }}>
                            🚨 Macet &gt;90 Hari
                          </span>
                        ) : isWarning ? (
                          <span className="badge badge-warning" style={{ fontWeight: 700, fontSize: '10px' }}>
                            ⚠️ Perlu Ditagih
                          </span>
                        ) : (
                          <span className="badge badge-success" style={{ fontWeight: 700, fontSize: '10px' }}>
                            ✓ Lancar
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => openStatement(row.customer.id)}
                            title="Buka Rekening Koran Lengkap"
                          >
                            📄 Statement
                          </button>
                          {row.customer.phone && (
                            <a
                              href={getWaReminderUrl(row)}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-secondary btn-xs"
                              style={{ color: '#16a34a', borderColor: 'rgba(22, 163, 74, 0.3)' }}
                              title="Kirim Pesan Pengingat Tagihan via WhatsApp"
                            >
                              💬 WA
                            </a>
                          )}
                          <Link
                            href={`/finance/debts?customerId=${row.customer.id}`}
                            className="btn btn-primary btn-xs"
                            title="Alokasi Pembayaran Faktur"
                          >
                            💳 Bayar →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {customersList.length > 0 && (
              <tfoot>
                <tr style={{ background: 'var(--bg-canvas)', fontWeight: 800 }}>
                  <td>TOTAL SELURUH PELANGGAN:</td>
                  <td style={{ textAlign: 'right', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                    {formatCurrency(summary.totalOutstanding)}
                  </td>
                  <td style={{ textAlign: 'right', color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                    {formatCurrency(summary.current)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#ca8a04', fontFamily: 'var(--font-mono)' }}>
                    {formatCurrency(summary.bucket31to60)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#ea580c', fontFamily: 'var(--font-mono)' }}>
                    {formatCurrency(summary.bucket61to90)}
                  </td>
                  <td style={{ textAlign: 'right', color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                    {formatCurrency(summary.bucketOver90)}
                  </td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Customer Statement of Account Modal */}
      <ModalPortal isOpen={statementModalOpen} onClose={() => setStatementModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '880px', width: '96vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)', maxHeight: '92vh', overflowY: 'auto' }}>
          <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ fontSize: '24px', background: 'rgba(37,141,203,0.12)', padding: '6px 10px', borderRadius: '8px' }}>📄</div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>
                  Rekening Koran Pelanggan (Statement of Account)
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  Buku besar kronologis tagihan faktur, alokasi pembayaran, dan saldo berjalan piutang.
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setStatementModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {loadingStatement || !statementData ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
              Memuat data rekening koran...
            </div>
          ) : (
            <div>
              {/* A4 Printable Container */}
              <div className="printable-a4" style={{ background: '#ffffff', color: '#000000', padding: '12px', borderRadius: '6px' }}>
                {/* Statement Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: '10px', marginBottom: '12px' }}>
                  <div>
                    <h3 style={{ margin: '0 0 2px', fontSize: '16px', fontWeight: 800, textTransform: 'uppercase' }}>
                      STATEMENT OF ACCOUNT (REKENING KORAN)
                    </h3>
                    <div style={{ fontSize: '11px', color: '#475569' }}>
                      RjPOS Enterprise Finance &amp; Receivables
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '11px' }}>
                    <div>Tanggal Cetak: <strong>{new Date().toLocaleDateString('id-ID')}</strong></div>
                    <div>Mata Uang: <strong>IDR (Rupiah)</strong></div>
                  </div>
                </div>

                {/* Customer Profile Header */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', background: '#f8fafc', padding: '12px 14px', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '14px', fontSize: '11px' }}>
                  <div>
                    <div style={{ color: '#64748b' }}>Pelanggan:</div>
                    <div style={{ fontSize: '13px', fontWeight: 800 }}>{statementData.customer?.name} ({statementData.customer?.code})</div>
                    <div style={{ color: '#475569', marginTop: '2px' }}>Telp: {statementData.customer?.phone || '-'} • TOP: {statementData.customer?.paymentTerm || 'NET 30'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ color: '#64748b' }}>Saldo Piutang Berjalan (Outstanding):</div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#0284c7', fontFamily: 'var(--font-mono)' }}>
                      {formatCurrency(statementData.summary?.endingOutstandingBalance || 0)}
                    </div>
                  </div>
                </div>

                {/* Ledger Entries Table */}
                <div style={{ maxHeight: '320px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px', marginBottom: '14px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1', position: 'sticky', top: 0 }}>
                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Tanggal</th>
                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Tipe</th>
                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>No. Dokumen / Referensi</th>
                        <th style={{ padding: '6px 8px', textAlign: 'left' }}>Keterangan</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Debit (Tagihan)</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Kredit (Bayar)</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Saldo Berjalan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(statementData.entries || []).map((entry: any, idx: number) => {
                        const entryDate = new Date(entry.date).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US');
                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '6px 8px' }}>{entryDate}</td>
                            <td style={{ padding: '6px 8px' }}>
                              <span className={`badge ${entry.type === 'INVOICE' ? 'badge-primary' : 'badge-success'}`} style={{ fontSize: '10px' }}>
                                {entry.type}
                              </span>
                            </td>
                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{entry.reference}</td>
                            <td style={{ padding: '6px 8px' }}>{entry.description || '-'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: entry.debit > 0 ? 700 : 400, fontFamily: 'var(--font-mono)' }}>
                              {entry.debit > 0 ? formatCurrency(entry.debit) : '-'}
                            </td>
                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: entry.credit > 0 ? 700 : 400, color: entry.credit > 0 ? '#16a34a' : undefined, fontFamily: 'var(--font-mono)' }}>
                              {entry.credit > 0 ? formatCurrency(entry.credit) : '-'}
                            </td>
                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                              {formatCurrency(entry.runningBalance)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Signatures Footer */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', textAlign: 'center', marginTop: '16px', paddingTop: '10px', borderTop: '1px solid #e2e8f0', fontSize: '11px' }}>
                  <div>
                    <div style={{ color: '#64748b' }}>Bagian Finance / AR</div>
                    <div style={{ height: '36px' }} />
                    <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '2px', fontWeight: 700 }}>( ................................ )</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b' }}>Konfirmasi Pelanggan</div>
                    <div style={{ height: '36px' }} />
                    <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '2px', fontWeight: 700 }}>
                      ( {statementData.customer?.name || 'Pelanggan'} )
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handlePrintStatement}
                >
                  🖨️ Cetak Statement (A4)
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setStatementModalOpen(false)}
                >
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalPortal>
    </div>
  );
}
