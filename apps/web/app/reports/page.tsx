'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';

export default function ReportsCenterPage() {
  const { locale } = useI18n();
  const { selectedOutletIds } = useAuth();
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

  const latestReqIdRef = useRef(0);

  const loadActiveReport = async () => {
    const reqId = ++latestReqIdRef.current;
    setLoading(true);
    try {
      const baseQuery = `startDate=${startDate}&endDate=${endDate}T23:59:59.999Z`;

      if (activeTab === 'SALES') {
        const res = await api.get<any>(`/finance/reports/sales?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setSalesData(res);
      } else if (activeTab === 'MARGIN') {
        const res = await api.get<any>(`/finance/reports/margin-analysis?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setMarginData(res);
      } else if (activeTab === 'SESSIONS') {
        const res = await api.get<any>(`/finance/reports/sessions?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setSessionData(res);
      } else if (activeTab === 'INVENTORY') {
        const res = await api.get<any>(`/finance/reports/inventory-valuation?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setInventoryData(res);
      }
    } catch (e) {
      if (reqId === latestReqIdRef.current) {
        console.error('Failed to load report data:', e);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadActiveReport();
  }, [activeTab, startDate, endDate, selectedOutletIds]);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadActiveReport();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [activeTab, startDate, endDate, selectedOutletIds]);

  const handleExportCsv = () => {
    let rows: (string | number)[][] = [];
    let filename = `Laporan_${activeTab}_${startDate}_${endDate}.csv`;

    if (activeTab === 'SALES' && salesData) {
      rows.push(['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Subtotal (Rp)', 'Diskon (Rp)', 'Pajak (Rp)', 'Total Bersih (Rp)']);
      (salesData.orders || []).forEach((o: any) => {
        rows.push([
          o.orderNumber,
          o.outlet || o.outlet?.name || '-',
          o.cashier || o.cashier?.displayName || '-',
          o.customer || o.customer?.name || 'Umum',
          new Date(o.date || o.createdAt).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US'),
          o.subtotal || 0,
          o.discount || o.discountAmount || 0,
          o.tax || o.taxAmount || 0,
          o.total || o.totalAmount || 0,
        ]);
      });
    } else if (activeTab === 'MARGIN' && marginData) {
      rows.push(['SKU', 'Nama Produk', 'Kategori', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP / COGS (Rp)', 'Laba Kotor (Rp)', 'Margin (%)', 'Kelas ABC']);
      const items = marginData.items || marginData.products || [];
      items.forEach((p: any) => {
        rows.push([
          p.sku || p.code,
          p.name || p.productName,
          p.categoryName || '-',
          p.qtySold || p.quantitySold || 0,
          p.revenue || p.totalRevenue || 0,
          p.cogs || p.totalCOGS || 0,
          p.grossProfit || 0,
          `${(p.marginPercent || 0).toFixed(2)}%`,
          p.abcClass || '-',
        ]);
      });
    } else if (activeTab === 'SESSIONS' && sessionData) {
      rows.push(['ID Sesi', 'Outlet', 'Kasir', 'Register', 'Buka Sesi', 'Tutup Sesi', 'Modal Awal', 'Kas Diharapkan', 'Kas Fisik Dihitung', 'Selisih Kas']);
      (sessionData.sessions || []).forEach((s: any) => {
        rows.push([
          s.sessionNumber || s.id,
          s.outlet || '-',
          s.cashier || s.cashier?.displayName || '-',
          s.register || s.register?.name || '-',
          new Date(s.openedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US'),
          s.closedAt ? new Date(s.closedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US') : 'Masih Terbuka',
          s.openingFloat ?? s.openingCash ?? 0,
          s.expectedCash || 0,
          s.actualCash != null ? s.actualCash : '-',
          s.difference != null ? s.difference : (s.cashDiscrepancy || 0),
        ]);
      });
    } else if (activeTab === 'INVENTORY' && inventoryData) {
      rows.push(['SKU', 'Nama Produk', 'Kategori', 'Gudang', 'Stok Fisik', 'Stok Reserved', 'Stok Tersedia', 'Moving Avg Cost (Rp)', 'Total Nilai Aset (Rp)', 'Status']);
      const items = inventoryData.items || inventoryData.products || [];
      items.forEach((p: any) => {
        rows.push([
          p.sku || p.productCode || p.code,
          p.productName || p.name,
          p.categoryName || '-',
          p.warehouse || p.warehouseName || '-',
          p.qtyOnHand ?? p.onHand ?? 0,
          p.qtyReserved ?? p.reserved ?? 0,
          p.qtyAvailable ?? p.available ?? 0,
          p.avgCost || 0,
          p.totalValuation || 0,
          p.stockStatus || '-',
        ]);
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
      {/* Header */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>📊</span> Pusat Laporan &amp; Analitik Transaksi
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            Analisis multi-dimensi transaksi penjualan, margin keuntungan produk, performa kasir &amp; valuasi inventaris
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/marketing/insights" className="btn btn-secondary">
            💡 Marketing &amp; Business Insights →
          </Link>
          <button type="button" onClick={handleExportCsv} className="btn btn-primary" disabled={loading}>
            📥 Export CSV ({activeTab})
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div
        className="card"
        style={{
          padding: '16px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { key: 'SALES', label: '💰 Penjualan & Pendapatan' },
            { key: 'MARGIN', label: '📈 Analisis Margin & Laba' },
            { key: 'SESSIONS', label: '🧾 Sesi Kasir & Shift' },
            { key: 'INVENTORY', label: '📦 Valuasi Aset Stok' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`btn ${activeTab === tab.key ? 'btn-primary' : 'btn-secondary'} btn-sm`}
              style={{ fontWeight: activeTab === tab.key ? 700 : 500 }}
              onClick={() => setActiveTab(tab.key as any)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Periode:</span>
            <input
              type="date"
              className="form-input"
              style={{ fontSize: '12px', padding: '4px 8px', height: '34px' }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>s/d</span>
            <input
              type="date"
              className="form-input"
              style={{ fontSize: '12px', padding: '4px 8px', height: '34px' }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <button type="button" onClick={loadActiveReport} className="btn btn-secondary btn-sm" disabled={loading}>
            🔄 Terapkan
          </button>
        </div>
      </div>

      {/* Tab 1: Sales & Revenue Report */}
      {activeTab === 'SALES' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {salesData?.summary && (
            <div className="grid-4" style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Penjualan Bersih
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalSalesNet || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Kotor: Rp {(salesData.summary.totalSalesGross || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Diskon Promosi
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalDiscount || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Pajak: Rp {(salesData.summary.totalTax || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Rata-rata / Struk (AOV)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  Rp {(salesData.summary.avgOrderValue || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Basket: ~{salesData.summary.avgBasketSize || 0} unit / transaksi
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

          {/* Hourly Traffic & Category Breakdown Grid */}
          {salesData && (
            <div className="grid-2" style={{ gap: '16px' }}>
              {/* Category Breakdown */}
              <div className="card" style={{ padding: '18px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>🏷️</span> Penjualan Berdasarkan Kategori Produk
                </h3>
                {(!salesData.categoryBreakdown || salesData.categoryBreakdown.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '20px' }}>
                    Belum ada data kategori produk terjual.
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '12.5px' }}>
                      <thead>
                        <tr>
                          <th>Kategori</th>
                          <th style={{ textAlign: 'right' }}>Qty Terjual</th>
                          <th style={{ textAlign: 'right' }}>Total Omset</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesData.categoryBreakdown.map((c: any, idx: number) => (
                          <tr key={idx}>
                            <td><strong>{c.categoryName}</strong></td>
                            <td style={{ textAlign: 'right' }}>{c.qty} pcs</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              Rp {c.amount.toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Payment Method Breakdown */}
              <div className="card" style={{ padding: '18px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>💳</span> Penjualan Berdasarkan Metode Pembayaran
                </h3>
                {(!salesData.paymentBreakdown || salesData.paymentBreakdown.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '20px' }}>
                    Belum ada data pembayaran.
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '12.5px' }}>
                      <thead>
                        <tr>
                          <th>Metode</th>
                          <th style={{ textAlign: 'center' }}>Frekuensi</th>
                          <th style={{ textAlign: 'right' }}>Total Nominal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesData.paymentBreakdown.map((p: any, idx: number) => (
                          <tr key={idx}>
                            <td>
                              <strong>{p.name}</strong>
                              <span className="badge badge-ghost" style={{ marginLeft: '6px', fontSize: '10px' }}>{p.type}</span>
                            </td>
                            <td style={{ textAlign: 'center' }}>{p.count}x</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                              Rp {p.amount.toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Orders Transaction Table */}
          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0 }}>
                📋 Rincian Transaksi Penjualan ({salesData?.orders?.length || 0} Transaksi)
              </h3>
            </div>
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
                        <td>{typeof o.outlet === 'object' ? o.outlet?.name : o.outlet || '-'}</td>
                        <td>{typeof o.cashier === 'object' ? o.cashier?.displayName : o.cashier || '-'}</td>
                        <td>{typeof o.customer === 'object' ? o.customer?.name : o.customer || 'Umum'}</td>
                        <td>
                          {o.date || o.createdAt
                            ? new Date(o.date || o.createdAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')
                            : '-'}
                        </td>
                        <td style={{ textAlign: 'right' }}>Rp {(o.subtotal || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', color: 'var(--color-danger)' }}>
                          {(o.discount || o.discountAmount || 0) > 0
                            ? `-Rp ${(o.discount || o.discountAmount || 0).toLocaleString('id-ID')}`
                            : '-'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                          Rp {(o.total || o.totalAmount || 0).toLocaleString('id-ID')}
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
        <div>
          {marginData?.summary && (
            <div className="grid-4" style={{ gap: '14px', marginBottom: '20px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Omzet Penjualan
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(marginData.summary.totalRevenue || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Beban Pokok (HPP)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#ea580c', marginTop: '4px' }}>
                  Rp {(marginData.summary.totalCOGS || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Laba Kotor
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  Rp {(marginData.summary.totalGrossProfit || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Margin Laba Rata-rata
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                  {(marginData.summary.overallMarginPercent || 0).toFixed(2)}%
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'SKU & Nama Produk' : 'SKU & Product Name'}</th>
                    <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                    <th style={{ textAlign: 'center' }}>ABC Class</th>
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
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Memuat analisis margin produk...
                      </td>
                    </tr>
                  ) : (!marginData?.items || marginData.items.length === 0) && (!marginData?.products || marginData.products.length === 0) ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Belum ada data penjualan produk untuk dianalisis marginnya.
                      </td>
                    </tr>
                  ) : (
                    (marginData.items || marginData.products || []).map((p: any, idx: number) => {
                      const qty = p.qtySold ?? p.quantitySold ?? 0;
                      const rev = p.revenue ?? p.totalRevenue ?? 0;
                      const cogs = p.cogs ?? p.totalCOGS ?? 0;
                      const profit = p.grossProfit ?? rev - cogs;
                      const margin = p.marginPercent ?? (rev > 0 ? (profit / rev) * 100 : 0);
                      const isGood = margin >= 25;
                      const isLow = margin < 10;

                      return (
                        <tr key={p.productId || p.id || idx}>
                          <td>
                            <strong>{p.name || p.productName}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {p.sku || p.code || p.productCode}
                            </div>
                          </td>
                          <td>{p.categoryName || '-'}</td>
                          <td style={{ textAlign: 'center' }}>
                            {p.abcClass ? (
                              <span className={`badge ${p.abcClass === 'A' ? 'badge-primary' : p.abcClass === 'B' ? 'badge-warning' : 'badge-ghost'}`}>
                                Kelas {p.abcClass}
                              </span>
                            ) : '-'}
                          </td>
                          <td style={{ textAlign: 'right' }}>{qty}</td>
                          <td style={{ textAlign: 'right' }}>Rp {rev.toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', color: '#ea580c' }}>Rp {cogs.toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-success)' }}>
                            Rp {profit.toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <span className={`badge ${isGood ? 'badge-success' : isLow ? 'badge-danger' : 'badge-warning'}`}>
                              {margin.toFixed(2)}%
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
        </div>
      )}

      {/* Tab 3: Cashier Sessions Reconciliation */}
      {activeTab === 'SESSIONS' && (
        <div>
          {sessionData?.summary && (
            <div className="grid-4" style={{ gap: '14px', marginBottom: '20px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Sesi Shift
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {sessionData.summary.totalSessions || 0} Sesi ({sessionData.summary.totalOrdersProcessed || 0} Trx)
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Modal Awal (Float)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                  Rp {(sessionData.summary.totalOpeningFloat || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Penjualan Sesi
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  Rp {(sessionData.summary.totalSalesThroughSessions || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Net Selisih Fisik Kas
                </div>
                <div
                  style={{
                    fontSize: '20px',
                    fontWeight: 800,
                    color:
                      (sessionData.summary.totalNetDiscrepancy || 0) < 0
                        ? 'var(--color-danger)'
                        : (sessionData.summary.totalNetDiscrepancy || 0) > 0
                        ? 'var(--color-success)'
                        : 'var(--brand-ocean)',
                    marginTop: '4px',
                  }}
                >
                  Rp {(sessionData.summary.totalNetDiscrepancy || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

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
                      const diff = s.difference ?? s.cashDiscrepancy ?? 0;
                      const isDiscrepancy = diff !== 0 && s.closedAt;
                      const cashierName = typeof s.cashier === 'object' ? s.cashier?.displayName || s.cashier?.email : s.cashier || 'Kasir';
                      const regName = typeof s.register === 'object' ? s.register?.name : s.register || 'Register';
                      const openingVal = s.openingFloat ?? s.openingCash ?? 0;

                      return (
                        <tr key={s.id}>
                          <td>
                            <strong>{cashierName}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{regName}</div>
                          </td>
                          <td>{s.openedAt ? new Date(s.openedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US') : '-'}</td>
                          <td>
                            {s.closedAt ? (
                              new Date(s.closedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')
                            ) : (
                              <span className="badge badge-warning">Sedang Berjalan</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>Rp {openingVal.toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right' }}>Rp {(s.expectedCash || 0).toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {s.actualCash != null ? `Rp ${s.actualCash.toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 800,
                              color: diff < 0 ? 'var(--color-danger)' : diff > 0 ? 'var(--color-success)' : undefined,
                            }}
                          >
                            {diff === 0 ? 'Rp 0 (Sesuai)' : `Rp ${diff.toLocaleString('id-ID')}`}
                          </td>
                          <td>
                            {s.status === 'CLOSED' ? (
                              isDiscrepancy ? (
                                <span className="badge badge-warning">Tutup (Ada Selisih)</span>
                              ) : (
                                <span className="badge badge-success">✓ Selesai Imbang</span>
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
        </div>
      )}

      {/* Tab 4: Inventory Asset Valuation */}
      {activeTab === 'INVENTORY' && (
        <div>
          {inventoryData?.summary && (
            <div className="grid-4" style={{ gap: '14px', marginBottom: '20px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Jenis Produk
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {inventoryData.summary.totalItems || 0} SKU
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Fisik Stok (On-Hand)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                  {(inventoryData.summary.totalOnHandQty || 0).toLocaleString('id-ID')} Unit
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Stok Tersedia (Available)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  {(inventoryData.summary.totalAvailableQty || 0).toLocaleString('id-ID')} Unit
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Nilai Valuasi Aset
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(inventoryData.summary.totalValuation || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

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
                  ) : (!inventoryData?.items || inventoryData.items.length === 0) && (!inventoryData?.products || inventoryData.products.length === 0) ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Tidak ada data inventaris untuk gudang terpilih.
                      </td>
                    </tr>
                  ) : (
                    (inventoryData.items || inventoryData.products || []).map((p: any, idx: number) => {
                      const onHand = p.qtyOnHand ?? p.onHand ?? 0;
                      const reserved = p.qtyReserved ?? p.reserved ?? 0;
                      const available = p.qtyAvailable ?? p.available ?? 0;
                      const cost = p.avgCost ?? 0;
                      const val = p.totalValuation ?? (onHand * cost);

                      return (
                        <tr key={p.productId || p.id || idx}>
                          <td>
                            <strong>{p.productName || p.name}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {p.sku || p.productCode || p.code}
                            </div>
                          </td>
                          <td>{p.warehouse || p.warehouseName || 'Gudang Utama'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{onHand}</td>
                          <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{reserved}</td>
                          <td style={{ textAlign: 'right', color: 'var(--color-success)', fontWeight: 700 }}>{available}</td>
                          <td style={{ textAlign: 'right' }}>Rp {cost.toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                            Rp {val.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
