'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { getApiUrl, getAuthHeaders } from '@/lib/api';
import { useToast } from '@/lib/toast-context';

interface SupplierAging {
  supplier: {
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

interface ApAgingResponse {
  asOfDate: string;
  grandTotalPayable: number;
  suppliers: SupplierAging[];
}

export default function ApAgingPage() {
  const { locale } = useI18n();
  const { selectedOutletIds } = useAuth();
  const { showToast } = useToast();

  const [agingData, setAgingData] = useState<ApAgingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().slice(0, 10));
  const [tableSearch, setTableSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'CURRENT'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Statement Modal State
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
      const res = await fetch(getApiUrl(`/finance/aging/ap?asOfDate=${asOfDate}`), { headers });
      if (res.ok) {
        const data = await res.json();
        setAgingData(data);
      }
    } catch (e) {
      console.error('Failed to load AP aging:', e);
      showToast('error', locale === 'id' ? 'Gagal memuat data matriks umur hutang (AP)' : 'Failed to load AP aging matrix');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAging();
  }, [asOfDate, selectedOutletIds]);

  const openStatement = async (supplierId: string) => {
    setStatementModalOpen(true);
    setLoadingStatement(true);
    try {
      const res = await fetch(getApiUrl(`/finance/statements/supplier/${supplierId}`), {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setStatementData(data);
      }
    } catch (e) {
      console.error('Failed to load supplier statement:', e);
      showToast('error', locale === 'id' ? 'Gagal memuat data rekening koran supplier' : 'Failed to load supplier statement');
    } finally {
      setLoadingStatement(false);
    }
  };

  const handlePrintStatement = () => {
    window.print();
  };

  const summary = useMemo(() => {
    const suppliers = agingData?.suppliers || [];
    let current = 0;
    let bucket31to60 = 0;
    let bucket61to90 = 0;
    let bucketOver90 = 0;
    let totalOutstanding = 0;

    for (const s of suppliers) {
      current += s.current || 0;
      bucket31to60 += s.bucket31to60 || 0;
      bucket61to90 += s.bucket61to90 || 0;
      bucketOver90 += s.bucketOver90 || 0;
      totalOutstanding += s.totalOutstanding || 0;
    }

    return {
      totalOutstanding: agingData?.grandTotalPayable || totalOutstanding,
      current,
      bucket31to60,
      bucket61to90,
      bucketOver90,
    };
  }, [agingData]);

  const totalAp = summary.totalOutstanding || 1;
  const currentPct = Math.round((summary.current / totalAp) * 100) || 0;
  const bucket30Pct = Math.round((summary.bucket31to60 / totalAp) * 100) || 0;
  const bucket60Pct = Math.round((summary.bucket61to90 / totalAp) * 100) || 0;
  const bucket90Pct = Math.round((summary.bucketOver90 / totalAp) * 100) || 0;

  const suppliersList = useMemo(() => {
    return (agingData?.suppliers || []).filter((s) => {
      // Risk Filter
      if (riskFilter === 'CRITICAL' && s.bucketOver90 <= 0) return false;
      if (riskFilter === 'WARNING' && s.bucket31to60 <= 0 && s.bucket61to90 <= 0) return false;
      if (riskFilter === 'CURRENT' && (s.current <= 0 || s.bucket31to60 > 0 || s.bucket61to90 > 0 || s.bucketOver90 > 0)) return false;

      // Search Query
      if (!tableSearch.trim()) return true;
      const q = tableSearch.toLowerCase();
      return (
        s.supplier.name.toLowerCase().includes(q) ||
        s.supplier.code.toLowerCase().includes(q) ||
        (s.supplier.phone && s.supplier.phone.toLowerCase().includes(q))
      );
    });
  }, [agingData, riskFilter, tableSearch]);

  const paginatedSuppliers = useMemo(() => {
    return suppliersList.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [suppliersList, currentPage, pageSize]);

  const handleExportCsv = () => {
    if (!agingData || agingData.suppliers.length === 0) return;
    const headers = [
      locale === 'id' ? 'Kode Supplier' : 'Supplier Code',
      locale === 'id' ? 'Nama Supplier' : 'Supplier Name',
      locale === 'id' ? 'Lancar (0-30 Hari)' : 'Current (0-30 Days)',
      locale === 'id' ? '31-60 Hari' : '31-60 Days',
      locale === 'id' ? '61-90 Hari' : '61-90 Days',
      locale === 'id' ? '>90 Hari (Kritis)' : '>90 Days (Critical)',
      locale === 'id' ? 'Total Hutang' : 'Total Payables',
    ];
    const rows = agingData.suppliers.map((s) => [
      s.supplier.code,
      s.supplier.name,
      s.current,
      s.bucket31to60,
      s.bucket61to90,
      s.bucketOver90,
      s.totalOutstanding,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.map((f) => `"${f}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Matriks_AP_Aging_${asOfDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            <span>📑</span> {locale === 'id' ? 'Matriks Umur Hutang Dagang (AP Aging)' : 'Accounts Payable (AP) Aging Matrix'}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: '2px 0 0' }}>
            {locale === 'id'
              ? 'Analisis jatuh tempo kewajiban hutang kepada vendor/supplier berdasarkan kelompok hari (0-30, 31-60, 61-90, >90 hari).'
              : 'Monitor vendor payment obligations and accounts payable schedules categorized by aging bracket.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link href="/procurement/bills" className="btn btn-secondary btn-sm">
            🧾 {locale === 'id' ? 'Tagihan Supplier (Bills)' : 'Vendor Bills'} →
          </Link>
          <Link href="/procurement/payments" className="btn btn-secondary btn-sm">
            💳 {locale === 'id' ? 'Pembayaran Hutang (AP)' : 'AP Payments'} →
          </Link>
        </div>
      </div>

      {/* Unified Executive AP Aging Summary Card */}
      <div className="card" style={{ padding: '16px 20px', marginBottom: '16px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
        {/* Top Metric Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr 1fr', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Main Pillar: Total Outstanding */}
          <div style={{ paddingRight: '14px', borderRight: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
              {locale === 'id' ? 'Total Hutang Terbuka (AP)' : 'Total Outstanding Payables'}
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.totalOutstanding)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              🏢 {agingData?.suppliers?.length || 0} {locale === 'id' ? 'Supplier Berhutang' : 'Suppliers with Open Payables'}
            </div>
          </div>

          {/* Bracket 1: Current (0-30d) */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: 'var(--color-success)' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--color-success)' }} />
              {locale === 'id' ? 'Lancar (0-30 Hari)' : 'Current (0-30 Days)'}
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.current)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? `${currentPct}% dari total` : `${currentPct}% of total`}
            </div>
          </div>

          {/* Bracket 2: 31-60d */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: '#ca8a04' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#eab308' }} />
              {locale === 'id' ? '31 - 60 Hari' : '31 - 60 Days'}
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.bucket31to60)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? `${bucket30Pct}% dari total` : `${bucket30Pct}% of total`}
            </div>
          </div>

          {/* Bracket 3: 61-90d */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 600, color: '#ea580c' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f97316' }} />
              {locale === 'id' ? '61 - 90 Hari' : '61 - 90 Days'}
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.bucket61to90)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? `${bucket60Pct}% dari total` : `${bucket60Pct}% of total`}
            </div>
          </div>

          {/* Bracket 4: >90d (Critical) */}
          <div style={{ paddingLeft: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, color: 'var(--color-danger)' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--color-danger)' }} />
              {locale === 'id' ? '>90 Hari (Kritis)' : '>90 Days (Critical)'}
            </div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
              {formatCurrency(summary.bucketOver90)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600 }}>
              {locale === 'id' ? `${bucket90Pct}% jatuh tempo berat` : `${bucket90Pct}% heavily overdue`}
            </div>
          </div>
        </div>

        {/* Slim Risk Spectrum Progress Bar */}
        {summary.totalOutstanding > 0 && (
          <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', fontSize: '11px' }}>
              <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                {locale === 'id' ? 'Distribusi Umur Hutang Dagang (AP Aging Spectrum)' : 'AP Aging Risk Distribution'}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                {locale === 'id' ? 'Posisi per' : 'As of'} <strong>{asOfDate}</strong>
              </span>
            </div>
            <div style={{ height: '8px', borderRadius: '4px', overflow: 'hidden', display: 'flex', background: 'var(--bg-canvas)' }}>
              {currentPct > 0 && <div style={{ width: `${currentPct}%`, background: 'var(--color-success)' }} title={`${locale === 'id' ? 'Lancar' : 'Current'}: ${currentPct}% (${formatCurrency(summary.current)})`} />}
              {bucket30Pct > 0 && <div style={{ width: `${bucket30Pct}%`, background: '#eab308' }} title={`31-60 ${locale === 'id' ? 'Hari' : 'Days'}: ${bucket30Pct}% (${formatCurrency(summary.bucket31to60)})`} />}
              {bucket60Pct > 0 && <div style={{ width: `${bucket60Pct}%`, background: '#f97316' }} title={`61-90 ${locale === 'id' ? 'Hari' : 'Days'}: ${bucket60Pct}% (${formatCurrency(summary.bucket61to90)})`} />}
              {bucket90Pct > 0 && <div style={{ width: `${bucket90Pct}%`, background: 'var(--color-danger)' }} title={`>90 ${locale === 'id' ? 'Hari' : 'Days'}: ${bucket90Pct}% (${formatCurrency(summary.bucketOver90)})`} />}
            </div>
          </div>
        )}
      </div>

      {/* Control Bar (Search, Date, Risk Filter, Export) */}
      <div className="card" style={{ padding: '12px 16px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: 1 }}>
            {/* As Of Date Picker */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {locale === 'id' ? 'Posisi Tanggal:' : 'As of Date:'}
              </label>
              <input
                type="date"
                className="form-input"
                style={{ padding: '4px 8px', fontSize: '12px', width: '140px' }}
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
              />
            </div>

            {/* Search Box */}
            <div style={{ position: 'relative', width: '220px' }}>
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '28px', fontSize: '12px', height: '32px' }}
                placeholder={locale === 'id' ? 'Cari nama/kode supplier...' : 'Search supplier code/name...'}
                value={tableSearch}
                onChange={(e) => {
                  setTableSearch(e.target.value);
                  setCurrentPage(1);
                }}
              />
              <span style={{ position: 'absolute', left: '8px', top: '7px', fontSize: '12px', color: 'var(--text-muted)' }}>
                🔍
              </span>
            </div>

            {/* Risk Category Filter Pills */}
            <div style={{ display: 'flex', gap: '4px', background: 'var(--bg-canvas)', padding: '3px', borderRadius: '6px' }}>
              <button
                type="button"
                className={`btn btn-xs ${riskFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => {
                  setRiskFilter('ALL');
                  setCurrentPage(1);
                }}
              >
                {locale === 'id' ? 'Semua' : 'All'} ({agingData?.suppliers?.length || 0})
              </button>
              <button
                type="button"
                className={`btn btn-xs ${riskFilter === 'CRITICAL' ? 'btn-danger' : 'btn-ghost'}`}
                onClick={() => {
                  setRiskFilter('CRITICAL');
                  setCurrentPage(1);
                }}
              >
                🚨 &gt;90 {locale === 'id' ? 'Hari' : 'Days'}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${riskFilter === 'WARNING' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => {
                  setRiskFilter('WARNING');
                  setCurrentPage(1);
                }}
              >
                ⚠️ 31-90 {locale === 'id' ? 'Hari' : 'Days'}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${riskFilter === 'CURRENT' ? 'btn-success' : 'btn-ghost'}`}
                onClick={() => {
                  setRiskFilter('CURRENT');
                  setCurrentPage(1);
                }}
              >
                ✅ {locale === 'id' ? 'Lancar' : 'Current'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCsv}>
              📥 {locale === 'id' ? 'Ekspor CSV' : 'Export CSV'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={loadAging}>
              🔄 {locale === 'id' ? 'Segarkan' : 'Refresh'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Data Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                <th style={{ padding: '10px 14px', fontWeight: 700 }}>{locale === 'id' ? 'Supplier' : 'Supplier'}</th>
                <th style={{ padding: '10px 14px', fontWeight: 700, textAlign: 'right', color: 'var(--color-success)' }}>
                  {locale === 'id' ? 'Lancar (0-30 Hari)' : 'Current (0-30d)'}
                </th>
                <th style={{ padding: '10px 14px', fontWeight: 700, textAlign: 'right', color: '#ca8a04' }}>
                  {locale === 'id' ? '31 - 60 Hari' : '31 - 60d'}
                </th>
                <th style={{ padding: '10px 14px', fontWeight: 700, textAlign: 'right', color: '#ea580c' }}>
                  {locale === 'id' ? '61 - 90 Hari' : '61 - 90d'}
                </th>
                <th style={{ padding: '10px 14px', fontWeight: 700, textAlign: 'right', color: 'var(--color-danger)' }}>
                  {locale === 'id' ? '>90 Hari (Kritis)' : '>90d (Critical)'}
                </th>
                <th style={{ padding: '10px 14px', fontWeight: 800, textAlign: 'right', color: 'var(--brand-ocean)' }}>
                  {locale === 'id' ? 'Total Hutang' : 'Total Outstanding'}
                </th>
                <th style={{ padding: '10px 14px', fontWeight: 700, textAlign: 'center' }}>
                  {locale === 'id' ? 'Aksi' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    ⏳ {locale === 'id' ? 'Memuat matriks umur hutang supplier...' : 'Loading AP aging matrix...'}
                  </td>
                </tr>
              ) : paginatedSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tidak ada catatan hutang supplier yang cocok dengan filter.' : 'No supplier payables matching criteria.'}
                  </td>
                </tr>
              ) : (
                paginatedSuppliers.map((row) => {
                  const isCritical = row.bucketOver90 > 0;
                  return (
                    <tr
                      key={row.supplier.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        background: isCritical ? 'rgba(239, 68, 68, 0.03)' : 'inherit',
                      }}
                    >
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{row.supplier.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', gap: '8px', marginTop: '2px' }}>
                          <span style={{ fontFamily: 'var(--font-mono)' }}>{row.supplier.code}</span>
                          {row.supplier.phone && <span>📞 {row.supplier.phone}</span>}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: row.current > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                        {row.current > 0 ? formatCurrency(row.current) : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: row.bucket31to60 > 0 ? '#ca8a04' : 'var(--text-muted)', fontWeight: row.bucket31to60 > 0 ? 600 : 400 }}>
                        {row.bucket31to60 > 0 ? formatCurrency(row.bucket31to60) : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: row.bucket61to90 > 0 ? '#ea580c' : 'var(--text-muted)', fontWeight: row.bucket61to90 > 0 ? 600 : 400 }}>
                        {row.bucket61to90 > 0 ? formatCurrency(row.bucket61to90) : '-'}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: row.bucketOver90 > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontWeight: row.bucketOver90 > 0 ? 800 : 400 }}>
                        {row.bucketOver90 > 0 ? (
                          <span className="badge badge-danger" style={{ fontSize: '11.5px', padding: '2px 6px' }}>
                            {formatCurrency(row.bucketOver90)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                        {formatCurrency(row.totalOutstanding)}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => openStatement(row.supplier.id)}
                            title={locale === 'id' ? 'Buka Rekening Koran Supplier' : 'Open Supplier Statement of Account'}
                          >
                            📄 {locale === 'id' ? 'Rekening Koran' : 'Statement'}
                          </button>
                          <Link
                            href={`/procurement/payments?supplierId=${row.supplier.id}`}
                            className="btn btn-primary btn-xs"
                            title={locale === 'id' ? 'Bayar Hutang Supplier' : 'Pay Supplier Debt'}
                          >
                            💳 {locale === 'id' ? 'Bayar' : 'Pay'}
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

        {/* Pagination Footer */}
        {suppliersList.length > pageSize && (
          <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
            <Pagination
              currentPage={currentPage}
              totalItems={suppliersList.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        )}
      </div>

      {/* Supplier Statement Modal */}
      <ModalPortal isOpen={statementModalOpen} onClose={() => setStatementModalOpen(false)}>
        <div className="modal-backdrop" onClick={() => setStatementModalOpen(false)}>
            <div
              className="modal-content"
              style={{ maxWidth: '850px', width: '95%', maxHeight: '90vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📑</span> {locale === 'id' ? 'Rekening Koran Hutang Supplier (Statement of Account)' : 'Supplier Statement of Account'}
                </h3>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStatementModalOpen(false)}>
                  ✕
                </button>
              </div>

              <div className="modal-body" style={{ padding: '20px' }}>
                {loadingStatement ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                    ⏳ {locale === 'id' ? 'Menyiapkan rekening koran...' : 'Preparing statement...'}
                  </div>
                ) : !statementData ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: 'var(--color-danger)' }}>
                    {locale === 'id' ? 'Gagal memuat data rekening koran supplier.' : 'Failed to load supplier statement.'}
                  </div>
                ) : (
                  <div>
                    {/* Supplier Header Box */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', padding: '14px', background: 'var(--bg-canvas)', borderRadius: '8px', marginBottom: '16px' }}>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          {locale === 'id' ? 'Informasi Supplier' : 'Supplier Details'}
                        </div>
                        <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px' }}>
                          {statementData.supplier?.name}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Kode: <strong>{statementData.supplier?.code}</strong> | Syarat Pembayaran:{' '}
                          <strong>{statementData.supplier?.paymentTerm}</strong>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          {locale === 'id' ? 'Total Sisa Hutang' : 'Ending Payable Balance'}
                        </div>
                        <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                          {formatCurrency(statementData.summary?.endingPayableBalance)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Total Tagihan: {formatCurrency(statementData.summary?.totalInvoiced)} | Terbayar:{' '}
                          {formatCurrency(statementData.summary?.totalPaid)}
                        </div>
                      </div>
                    </div>

                    {/* Statement Ledger Table */}
                    <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px' }}>{locale === 'id' ? 'No. Faktur / Tagihan' : 'Bill / Invoice No'}</th>
                          <th style={{ padding: '8px 10px' }}>{locale === 'id' ? 'Tanggal' : 'Date'}</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>{locale === 'id' ? 'Nilai Tagihan' : 'Bill Amount'}</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>{locale === 'id' ? 'Sudah Dibayar' : 'Paid Amount'}</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>{locale === 'id' ? 'Sisa Hutang' : 'Outstanding'}</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>{locale === 'id' ? 'Status' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {statementData.entries?.length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Tidak ada riwayat tagihan faktur untuk supplier ini.' : 'No bill history for this supplier.'}
                            </td>
                          </tr>
                        ) : (
                          statementData.entries.map((entry: any, idx: number) => (
                            <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                              <td style={{ padding: '8px 10px', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                                {entry.invoiceNumber}
                              </td>
                              <td style={{ padding: '8px 10px', color: 'var(--text-muted)' }}>
                                {new Date(entry.invoiceDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                                {formatCurrency(entry.totalAmount)}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--color-success)' }}>
                                {formatCurrency(entry.paidAmount)}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: entry.outstandingAmount > 0 ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                                {formatCurrency(entry.outstandingAmount)}
                              </td>
                              <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                                <span
                                  className={`badge ${
                                    entry.status === 'PAID'
                                      ? 'badge-success'
                                      : entry.status === 'PARTIALLY_PAID'
                                      ? 'badge-warning'
                                      : 'badge-danger'
                                  }`}
                                  style={{ fontSize: '10px' }}
                                >
                                  {entry.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '12px 20px', borderTop: '1px solid var(--border-subtle)' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handlePrintStatement}>
                  🖨️ {locale === 'id' ? 'Cetak Rekening Koran' : 'Print Statement'}
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setStatementModalOpen(false)}>
                  {locale === 'id' ? 'Tutup' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
    </div>
  );
}
