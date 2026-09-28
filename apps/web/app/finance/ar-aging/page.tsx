'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '../../../lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { getApiUrl, getAuthHeaders } from '@/lib/api';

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
  const [agingData, setAgingData] = useState<ArAgingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().slice(0, 10));
  const [tableSearch, setTableSearch] = useState('');

  // Statement Modal
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementData, setStatementData] = useState<any | null>(null);
  const [loadingStatement, setLoadingStatement] = useState(false);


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
    } finally {
      setLoadingStatement(false);
    }
  };

  const customersList = (agingData?.customers || []).filter((c) => {
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    return (
      c.customer.name.toLowerCase().includes(q) ||
      c.customer.code.toLowerCase().includes(q) ||
      (c.customer.phone && c.customer.phone.toLowerCase().includes(q))
    );
  });

  const summary = agingData?.summary || {
    totalOutstanding: 0,
    current: 0,
    bucket31to60: 0,
    bucket61to90: 0,
    bucketOver90: 0,
  };

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💳</span> {t('finance.arTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('finance.arSubtitle')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/finance/debts" className="btn btn-secondary">
            🧾 Daftar Piutang & Alokasi →
          </Link>
          <Link href="/finance/credit-notes" className="btn btn-secondary">
            📝 Nota Kredit (Credit Notes) →
          </Link>
        </div>
      </div>

      {/* KPI Cards: Aging Brackets */}
      <div className="grid-5" style={{ gap: '14px', marginBottom: '20px' }}>
        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--brand-ocean)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            Total Piutang Terbuka
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
            Rp {summary.totalOutstanding.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--color-success)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('finance.agingCurrent')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
            Rp {summary.current.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid #eab308' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('finance.aging30')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: '#ca8a04', marginTop: '4px' }}>
            Rp {summary.bucket31to60.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f97316' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('finance.aging60')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: '#ea580c', marginTop: '4px' }}>
            Rp {summary.bucket61to90.toLocaleString('id-ID')}
          </div>
        </div>

        <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--color-danger)' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('finance.aging90Plus')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
            Rp {summary.bucketOver90.toLocaleString('id-ID')}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flex: '1 1 500px' }}>
            <div style={{ flex: '1 1 240px' }}>
              <input
                type="text"
                className="form-input"
                placeholder="🔍 Cari nama pelanggan atau kode..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                style={{ height: '36px' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>{locale === 'id' ? 'Posisi Per Tanggal:' : 'As of Date:'}</span>
              <input
                type="date"
                className="form-input"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                style={{ height: '36px', width: '160px' }}
              />
            </div>
          </div>
          <button type="button" onClick={loadAging} className="btn btn-secondary btn-sm" style={{ height: '36px' }}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* Aging Table per Customer */}
      <div className="card">
        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: '980px', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Piutang' : 'Total Receivables'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Lancar (0-30 Hari)' : 'Current (0-30 Days)'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? '31 - 60 Hari' : '31 - 60 Days'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? '61 - 90 Hari' : '61 - 90 Days'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? '> 90 Hari (Kritis)' : '> 90 Days (Critical)'}</th>
                <th>{locale === 'id' ? 'Status Risiko' : 'Risk Status'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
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
                    Tidak ada piutang terbuka tercatat per tanggal {asOfDate}.
                  </td>
                </tr>
              ) : (
                customersList.map((row) => {
                  const isCritical = row.bucketOver90 > 0;
                  const isWarning = row.bucket61to90 > 0 || row.bucket31to60 > 0;

                  return (
                    <tr key={row.customer.id}>
                      <td>
                        <strong>{row.customer.name}</strong>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {row.customer.code} {row.customer.phone ? `• ${row.customer.phone}` : ''}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                        Rp {row.totalOutstanding.toLocaleString('id-ID')}
                      </td>
                      <td style={{ textAlign: 'right', color: row.current > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                        Rp {row.current.toLocaleString('id-ID')}
                      </td>
                      <td style={{ textAlign: 'right', color: row.bucket31to60 > 0 ? '#ca8a04' : 'var(--text-muted)' }}>
                        Rp {row.bucket31to60.toLocaleString('id-ID')}
                      </td>
                      <td style={{ textAlign: 'right', color: row.bucket61to90 > 0 ? '#ea580c' : 'var(--text-muted)' }}>
                        Rp {row.bucket61to90.toLocaleString('id-ID')}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: isCritical ? 800 : 400, color: isCritical ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                        Rp {row.bucketOver90.toLocaleString('id-ID')}
                      </td>
                      <td>
                        {isCritical ? (
                          <span className="badge badge-danger">⚠️ Tertunggak Kritis</span>
                        ) : isWarning ? (
                          <span className="badge badge-warning">Perlu Ditagih</span>
                        ) : (
                          <span className="badge badge-success">✓ Lancar</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => openStatement(row.customer.id)}
                          >
                            Rekening Koran 📄
                          </button>
                          <Link
                            href={`/finance/debts?customerId=${row.customer.id}`}
                            className="btn btn-primary btn-xs"
                          >
                            Bayar →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Statement of Account Modal */}
      <ModalPortal isOpen={statementModalOpen} onClose={() => setStatementModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '850px', width: '96vw' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 800 }}>
                📄 Rekening Koran Pelanggan (Statement of Account)
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Buku besar kronologis tagihan faktur, alokasi pembayaran, dan saldo berjalan piutang.
              </p>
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
              {/* Customer Profile Header */}
              <div className="grid-2" style={{ gap: '12px', background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', marginBottom: '16px', fontSize: '13px' }}>
                <div>
                  <div>{locale === 'id' ? 'Pelanggan:' : 'Customer:'} <strong>{statementData.customer?.name}</strong> ({statementData.customer?.code})</div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>Telp: {statementData.customer?.phone || '-'} • Syarat: {statementData.customer?.paymentTerm || 'NET 30'}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div>{locale === 'id' ? 'Saldo Piutang Akhir:' : 'Ending Balance:'}</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                    Rp {(statementData.summary?.endingOutstandingBalance || 0).toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              {/* Ledger Entries Table */}
              <div className="table-responsive" style={{ maxHeight: '350px', overflowY: 'auto' }}>
                <table className="data-table" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Tanggal' : 'Date'}</th>
                      <th>{locale === 'id' ? 'Tipe' : 'Type'}</th>
                      <th>{locale === 'id' ? 'No. Dokumen / Referensi' : 'Document No. / Reference'}</th>
                      <th>{locale === 'id' ? 'Keterangan' : 'Description'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Debit (Tagihan)' : 'Debit (Invoiced)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Kredit (Bayar)' : 'Credit (Paid)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Saldo Berjalan' : 'Running Balance'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(statementData.entries || []).map((entry: any, idx: number) => {
                      const entryDate = new Date(entry.date).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US');
                      return (
                        <tr key={idx}>
                          <td>{entryDate}</td>
                          <td>
                            <span className={`badge ${entry.type === 'INVOICE' ? 'badge-primary' : 'badge-success'}`}>
                              {entry.type}
                            </span>
                          </td>
                          <td>
                            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{entry.reference}</span>
                          </td>
                          <td>{entry.description || '-'}</td>
                          <td style={{ textAlign: 'right', fontWeight: entry.debit > 0 ? 700 : 400 }}>
                            {entry.debit > 0 ? `Rp ${entry.debit.toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: entry.credit > 0 ? 700 : 400, color: entry.credit > 0 ? 'var(--color-success)' : undefined }}>
                            {entry.credit > 0 ? `Rp ${entry.credit.toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800 }}>
                            Rp {entry.runningBalance.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => window.print()}
                >
                  🖨️ Cetak Statement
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
