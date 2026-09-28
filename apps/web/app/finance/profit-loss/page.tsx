'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '../../../lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { getApiUrl, getAuthHeaders } from '@/lib/api';

interface PnlSummary {
  totalOrdersCount: number;
  totalRevenueGross: number;
  totalDiscounts: number;
  totalRevenueNet: number;
  totalCOGS: number;
  grossProfit: number;
  grossMarginPercent: number;
  currency: string;
}

export default function ProfitLossPage() {
  const { t } = useI18n();
  const { selectedOutletIds } = useAuth();
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [pnlData, setPnlData] = useState<PnlSummary | null>(null);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadReport();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [startDate, endDate]);

  const loadReport = async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const url = getApiUrl(`/finance/reports/profit-loss?startDate=${startDate}&endDate=${endDate}T23:59:59.999Z`);

      const res = await fetch(url, { headers });
      if (res.ok) {
        const data = await res.json();
        setPnlData(data.summary || null);
      }
    } catch (e) {
      console.error('Failed to load P&L report:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [startDate, endDate, selectedOutletIds]);

  const handleExportCsv = () => {
    if (!pnlData) return;
    const rows = [
      ['Komponen Laba Rugi', 'Nominal (IDR)'],
      ['Pendapatan Kotor Penjualan (Gross Revenue)', pnlData.totalRevenueGross],
      ['Total Diskon & Retur', pnlData.totalDiscounts],
      ['Pendapatan Bersih (Net Revenue)', pnlData.totalRevenueNet],
      ['Beban Pokok Penjualan / COGS Realized', pnlData.totalCOGS],
      ['Laba Kotor (Gross Profit)', pnlData.grossProfit],
      ['Margin Laba Kotor (%)', `${pnlData.grossMarginPercent.toFixed(2)}%`],
      ['Total Transaksi Pesanan', pnlData.totalOrdersCount],
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Laporan_Laba_Rugi_${startDate}_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const summary = pnlData || {
    totalOrdersCount: 0,
    totalRevenueGross: 0,
    totalDiscounts: 0,
    totalRevenueNet: 0,
    totalCOGS: 0,
    grossProfit: 0,
    grossMarginPercent: 0,
    currency: 'IDR',
  };

  const isProfitable = summary.grossProfit >= 0;

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>📈</span> {t('reports.pnlTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('reports.pnlSubtitle')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/reports" className="btn btn-secondary">
            📊 Pusat Laporan Lainnya →
          </Link>
          <button type="button" onClick={handleExportCsv} className="btn btn-primary" disabled={loading || !pnlData}>
            📥 {t('reports.exportCsv')}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>Dari:</span>
              <input
                type="date"
                className="form-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                style={{ height: '36px', width: '150px' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>Sampai:</span>
              <input
                type="date"
                className="form-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                style={{ height: '36px', width: '150px' }}
              />
            </div>
          </div>
          <button type="button" onClick={loadReport} className="btn btn-secondary btn-sm" style={{ height: '36px' }}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* KPI Highlight Cards */}
      <div className="grid-4" style={{ gap: '16px', marginBottom: '24px' }}>
        <div className="card" style={{ padding: '20px', borderLeft: '4px solid var(--brand-ocean)' }}>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('reports.grossRevenue')}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
            Rp {summary.totalRevenueGross.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {summary.totalOrdersCount} Total Transaksi Penjualan
          </div>
        </div>

        <div className="card" style={{ padding: '20px', borderLeft: '4px solid #f97316' }}>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('reports.cogs')} (HPP)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#ea580c', marginTop: '4px' }}>
            Rp {summary.totalCOGS.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Moving Average Valuation
          </div>
        </div>

        <div className="card" style={{ padding: '20px', borderLeft: `4px solid ${isProfitable ? 'var(--color-success)' : 'var(--color-danger)'}` }}>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('reports.grossProfit')} (Laba Kotor)
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: isProfitable ? 'var(--color-success)' : 'var(--color-danger)', marginTop: '4px' }}>
            Rp {summary.grossProfit.toLocaleString('id-ID')}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Pendapatan Bersih - COGS
          </div>
        </div>

        <div className="card" style={{ padding: '20px', borderLeft: '4px solid var(--brand-sky)' }}>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
            {t('reports.grossMargin')}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-sky)', marginTop: '4px' }}>
            {summary.grossMarginPercent.toFixed(2)}%
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Efisiensi Margin Penjualan
          </div>
        </div>
      </div>

      {/* Detailed Financial Breakdown Statement */}
      <div className="card" style={{ maxWidth: '850px', padding: '24px', margin: '0 auto' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
          Laporan Rincian Laba Rugi Operasional
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span><strong>1. Pendapatan Kotor Penjualan (Gross Revenue)</strong></span>
            <span style={{ fontWeight: 700 }}>Rp {summary.totalRevenueGross.toLocaleString('id-ID')}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingLeft: '16px', color: 'var(--color-danger)' }}>
            <span>(-) Total Diskon Promosi & Voucher</span>
            <span>- Rp {summary.totalDiscounts.toLocaleString('id-ID')}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-canvas)', padding: '10px 14px', borderRadius: 'var(--radius-sm)', fontWeight: 700 }}>
            <span>(=) Pendapatan Bersih (Net Realized Revenue)</span>
            <span style={{ color: 'var(--brand-ocean)' }}>Rp {summary.totalRevenueNet.toLocaleString('id-ID')}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingLeft: '16px', color: '#ea580c' }}>
            <span>(-) Beban Pokok Penjualan (COGS / HPP Moving Average)</span>
            <span>- Rp {summary.totalCOGS.toLocaleString('id-ID')}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: isProfitable ? 'var(--color-success-subtle)' : 'var(--color-danger-subtle)', padding: '12px 14px', borderRadius: 'var(--radius-sm)', fontWeight: 800, fontSize: '16px' }}>
            <span>(=) LABA KOTOR (GROSS PROFIT)</span>
            <span style={{ color: isProfitable ? 'var(--color-success)' : 'var(--color-danger)' }}>
              Rp {summary.grossProfit.toLocaleString('id-ID')} ({summary.grossMarginPercent.toFixed(2)}%)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
