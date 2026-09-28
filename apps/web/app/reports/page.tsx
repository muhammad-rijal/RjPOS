'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { getApiUrl, getAuthHeaders } from '@/lib/api';

export default function ReportsCenterPage() {
  const { t, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<'SALES' | 'MARGIN' | 'SESSIONS' | 'INVENTORY'>('SALES');
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  // Report Data States
  const [salesData, setSalesData] = useState<any | null>(null);
  const [marginData, setMarginData] = useState<any | null>(null);
  const [sessionData, setSessionData] = useState<any | null>(null);
  const [inventoryData, setInventoryData] = useState<any | null>(null);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadActiveReport();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [activeTab, startDate, endDate]);

  const loadActiveReport = async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const baseQuery = `startDate=${startDate}&endDate=${endDate}T23:59:59.999Z`;

      if (activeTab === 'SALES') {
        const res = await fetch(getApiUrl(`/finance/reports/sales?${baseQuery}`), { headers });
        if (res.ok) setSalesData(await res.json());
      } else if (activeTab === 'MARGIN') {
        const res = await fetch(getApiUrl(`/finance/reports/margin-analysis?${baseQuery}`), { headers });
        if (res.ok) setMarginData(await res.json());
      } else if (activeTab === 'SESSIONS') {
        const res = await fetch(getApiUrl(`/finance/reports/sessions?${baseQuery}`), { headers });
        if (res.ok) setSessionData(await res.json());
      } else if (activeTab === 'INVENTORY') {
        const res = await fetch(getApiUrl(`/finance/reports/inventory-valuation?${baseQuery}`), { headers });
        if (res.ok) setInventoryData(await res.json());
      }
    } catch (e) {
      console.error('Failed to load report data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActiveReport();
  }, [activeTab, startDate, endDate]);

  const handleExportCsv = () => {
    let rows: (string | number)[][] = [];
    let filename = `Laporan_${activeTab}_${startDate}_${endDate}.csv`;

    if (activeTab === 'SALES' && salesData) {
      rows.push(['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Subtotal (Rp)', 'Diskon (Rp)', 'Pajak (Rp)', 'Total Bersih (Rp)']);
      (salesData.orders || []).forEach((o: any) => {
        rows.push([
          o.orderNumber,
          o.outlet?.name || '-',
          o.cashier?.displayName || '-',
          o.customer?.name || 'Umum',
          new Date(o.createdAt).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US'),
          o.subtotal,
          o.discountAmount,
          o.taxAmount,
          o.totalAmount,
        ]);
      });
    } else if (activeTab === 'MARGIN' && marginData) {
      rows.push(['SKU', 'Nama Produk', 'Kategori', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP / COGS (Rp)', 'Laba Kotor (Rp)', 'Margin (%)']);
      (marginData.products || []).forEach((p: any) => {
        rows.push([p.sku, p.name, p.categoryName || '-', p.quantitySold, p.totalRevenue, p.totalCOGS, p.grossProfit, `${p.marginPercent.toFixed(2)}%`]);
      });
    } else if (activeTab === 'SESSIONS' && sessionData) {
      rows.push(['ID Sesi', 'Kasir', 'Register', 'Buka Sesi', 'Tutup Sesi', 'Modal Awal', 'Kas Diharapkan', 'Kas Fisik Dihitung', 'Selisih Kas']);
      (sessionData.sessions || []).forEach((s: any) => {
        rows.push([
          s.id,
          s.cashier?.displayName || '-',
          s.register?.name || '-',
          new Date(s.openedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US'),
          s.closedAt ? new Date(s.closedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US') : 'Masih Terbuka',
          s.openingCash,
          s.expectedCash || 0,
          s.actualCash || 0,
          s.cashDiscrepancy || 0,
        ]);
      });
    } else if (activeTab === 'INVENTORY' && inventoryData) {
      rows.push(['SKU', 'Nama Produk', 'Gudang', 'Stok Fisik', 'Stok Reserved', 'Stok Tersedia', 'Moving Avg Cost (Rp)', 'Total Nilai Aset (Rp)']);
      (inventoryData.products || []).forEach((p: any) => {
        rows.push([p.sku, p.name, p.warehouseName || '-', p.onHand, p.reserved, p.available, p.avgCost, p.totalValuation]);
      });
    }

    if (rows.length === 0) return;
    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>📊</span> {t('reports.overviewTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('reports.overviewSubtitle')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/finance/profit-loss" className="btn btn-secondary">
            📈 Laporan Laba Rugi (P&L) →
          </Link>
          <button type="button" onClick={handleExportCsv} className="btn btn-primary">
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
          <button type="button" onClick={loadActiveReport} className="btn btn-secondary btn-sm" style={{ height: '36px' }}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* Tab Selector */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border-subtle)', marginBottom: '20px', gap: '8px' }}>
        <button
          type="button"
          className={`btn ${activeTab === 'SALES' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('SALES')}
        >
          🛒 {t('reports.salesReport')}
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'MARGIN' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('MARGIN')}
        >
          📈 {t('reports.marginReport')}
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'SESSIONS' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('SESSIONS')}
        >
          🧾 {t('reports.sessionReport')}
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'INVENTORY' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('INVENTORY')}
        >
          📦 {t('reports.inventoryReport')}
        </button>
      </div>

      {/* Tab 1: Sales & Revenue Report */}
      {activeTab === 'SALES' && (
        <div>
          {salesData?.summary && (
            <div className="grid-4" style={{ gap: '14px', marginBottom: '20px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Pendapatan Bersih
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalSalesNet || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Diskon Promosi
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalDiscount || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Pajak (PPN)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#ca8a04', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalTax || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Item Terjual
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  {salesData.summary.totalItemsSold || 0} Unit ({salesData.summary.orderCount || 0} Order)
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'No. Order' : 'Order No.'}</th>
                    <th>{locale === 'id' ? 'Outlet' : 'Outlet'}</th>
                    <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                    <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th>{locale === 'id' ? 'Tanggal Transaksi' : 'Transaction Date'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon' : 'Discount'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Bayar' : 'Total Paid'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Memuat data laporan penjualan...
                      </td>
                    </tr>
                  ) : !salesData?.orders || salesData.orders.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Tidak ada transaksi penjualan pada rentang tanggal ini.
                      </td>
                    </tr>
                  ) : (
                    salesData.orders.map((o: any) => (
                      <tr key={o.id}>
                        <td>
                          <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                            {o.orderNumber}
                          </strong>
                        </td>
                        <td>{o.outlet?.name || '-'}</td>
                        <td>{o.cashier?.displayName || '-'}</td>
                        <td>{o.customer?.name || 'Umum'}</td>
                        <td>{o.createdAt ? new Date(o.createdAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US') : '-'}</td>
                        <td style={{ textAlign: 'right' }}>Rp {(o.subtotal || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', color: 'var(--color-danger)' }}>
                          {(o.discountAmount || 0) > 0 ? `-Rp ${(o.discountAmount || 0).toLocaleString('id-ID')}` : '-'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                          Rp {(o.totalAmount || 0).toLocaleString('id-ID')}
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

      {/* Tab 2: Margin Analysis Report */}
      {activeTab === 'MARGIN' && (
        <div className="card">
          <div className="table-responsive" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'SKU & Nama Produk' : 'SKU & Product Name'}</th>
                  <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Terjual' : 'Qty Sold'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omzet (Rp)' : 'Total Revenue (Rp)'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total HPP / COGS (Rp)' : 'Total COGS (Rp)'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Laba Kotor (Rp)' : 'Gross Profit (Rp)'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Margin Laba (%)' : 'Profit Margin (%)'}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Memuat analisis margin produk...
                    </td>
                  </tr>
                ) : !marginData?.products || marginData.products.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Belum ada data penjualan produk untuk dianalisis marginnya.
                    </td>
                  </tr>
                ) : (
                  marginData.products.map((p: any, idx: number) => {
                    const isGood = p.marginPercent >= 25;
                    const isLow = p.marginPercent < 10;

                    return (
                      <tr key={p.id || idx}>
                        <td>
                          <strong>{p.name}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            {p.sku || p.code}
                          </div>
                        </td>
                        <td>{p.categoryName || '-'}</td>
                        <td style={{ textAlign: 'right' }}>{p.quantitySold || 0}</td>
                        <td style={{ textAlign: 'right' }}>Rp {(p.totalRevenue || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', color: '#ea580c' }}>Rp {(p.totalCOGS || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-success)' }}>
                          Rp {(p.grossProfit || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <span className={`badge ${isGood ? 'badge-success' : isLow ? 'badge-danger' : 'badge-warning'}`}>
                            {(p.marginPercent || 0).toFixed(2)}%
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Cashier Sessions Reconciliation */}
      {activeTab === 'SESSIONS' && (
        <div className="card">
          <div className="table-responsive" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'Kasir & Register' : 'Cashier & Register'}</th>
                  <th>{locale === 'id' ? 'Waktu Buka Shift' : 'Shift Open Time'}</th>
                  <th>{locale === 'id' ? 'Waktu Tutup Shift' : 'Shift Close Time'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Modal Awal' : 'Opening Float'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Kas Diharapkan' : 'Expected Cash'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Kas Dihitung Fisik' : 'Physical Cash Count'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih Kas (Discrepancy)' : 'Cash Discrepancy'}</th>
                  <th>{locale === 'id' ? 'Status Shift' : 'Shift Status'}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Memuat laporan sesi shift kasir...
                    </td>
                  </tr>
                ) : !sessionData?.sessions || sessionData.sessions.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Tidak ada rekonsiliasi sesi kasir pada rentang waktu ini.
                    </td>
                  </tr>
                ) : (
                  sessionData.sessions.map((s: any) => {
                    const isDiscrepancy = s.cashDiscrepancy !== 0 && s.closedAt;

                    return (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.cashier?.displayName || s.cashier?.email || 'Kasir'}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.register?.name || 'Register'}</div>
                        </td>
                        <td>{new Date(s.openedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}</td>
                        <td>
                          {s.closedAt ? (
                            new Date(s.closedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')
                          ) : (
                            <span className="badge badge-warning">Sedang Berjalan</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>Rp {(s.openingCash || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right' }}>Rp {(s.expectedCash || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>
                          {s.actualCash != null ? `Rp ${s.actualCash.toLocaleString('id-ID')}` : '-'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: s.cashDiscrepancy < 0 ? 'var(--color-danger)' : s.cashDiscrepancy > 0 ? 'var(--color-success)' : undefined }}>
                          {s.cashDiscrepancy != null ? (s.cashDiscrepancy === 0 ? 'Rp 0 (Sesuai)' : `Rp ${s.cashDiscrepancy.toLocaleString('id-ID')}`) : '-'}
                        </td>
                        <td>
                          {s.status === 'CLOSED' ? (
                            isDiscrepancy ? (
                              <span className="badge badge-warning">Tutup (Ada Selisih)</span>
                            ) : (
                              <span className="badge badge-success">âœ“ Selesai Imbang</span>
                            )
                          ) : (
                            <span className="badge badge-primary">Aktif</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Inventory Asset Valuation */}
      {activeTab === 'INVENTORY' && (
        <div className="card">
          <div className="table-responsive" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'SKU & Nama Produk' : 'SKU & Product Name'}</th>
                  <th>{locale === 'id' ? 'Lokasi Gudang' : 'Warehouse Location'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik (On-Hand)' : 'On-Hand Stock'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Reserved' : 'Reserved'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Tersedia (Available)' : 'Available'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Moving Avg Cost (HPP)' : 'Moving Avg Cost'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai Aset' : 'Total Asset Value'}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Memuat valuasi aset inventaris...
                    </td>
                  </tr>
                ) : !inventoryData?.products || inventoryData.products.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Tidak ada data inventaris untuk gudang terpilih.
                    </td>
                  </tr>
                ) : (
                  inventoryData.products.map((p: any, idx: number) => (
                    <tr key={p.id || idx}>
                      <td>
                        <strong>{p.name}</strong>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {p.sku || p.code}
                        </div>
                      </td>
                      <td>{p.warehouseName || 'Gudang Utama'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{p.onHand || 0}</td>
                      <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{p.reserved || 0}</td>
                      <td style={{ textAlign: 'right', color: 'var(--color-success)', fontWeight: 700 }}>{p.available || 0}</td>
                      <td style={{ textAlign: 'right' }}>Rp {(p.avgCost || 0).toLocaleString('id-ID')}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                        Rp {(p.totalValuation || ((p.onHand || 0) * (p.avgCost || 0))).toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}
