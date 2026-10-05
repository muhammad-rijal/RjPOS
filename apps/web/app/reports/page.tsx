'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';

export default function ReportsCenterPage() {
  const { locale } = useI18n();
  const { selectedOutletIds } = useAuth();
  const [activeTab, setActiveTab] = useState<'SALES' | 'MARGIN' | 'SESSIONS' | 'INVENTORY' | 'RATINGS' | 'COHORT' | 'PROMOTIONS' | 'PROCUREMENT'>('SALES');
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
  const [ratingsData, setRatingsData] = useState<any | null>(null);
  const [cohortData, setCohortData] = useState<any | null>(null);
  const [promotionData, setPromotionData] = useState<any | null>(null);
  const [procurementData, setProcurementData] = useState<any | null>(null);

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
      } else if (activeTab === 'RATINGS') {
        const res = await api.get<any>(`/pos/reports/customer-ratings?${baseQuery}&limit=100`);
        if (reqId === latestReqIdRef.current) setRatingsData(res);
      } else if (activeTab === 'COHORT') {
        const res = await api.get<any>(`/finance/reports/customer-cohort?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setCohortData(res);
      } else if (activeTab === 'PROMOTIONS') {
        const res = await api.get<any>(`/finance/reports/promotions?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setPromotionData(res);
      } else if (activeTab === 'PROCUREMENT') {
        const res = await api.get<any>(`/finance/reports/procurement?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setProcurementData(res);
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
    } else if (activeTab === 'RATINGS' && ratingsData) {
      rows.push(['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal & Waktu', 'Skor Bintang (1-5)', 'Tag Feedback', 'Komentar Ulasan', 'Total Belanja (Rp)']);
      (ratingsData.ratings || []).forEach((r: any) => {
        rows.push([
          r.orderNumber,
          r.outletName || '-',
          r.cashierName || '-',
          r.customerName || 'Walk-in',
          new Date(r.ratingCreatedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US'),
          r.ratingScore,
          r.ratingTags || '-',
          r.ratingFeedback || '-',
          r.grandTotal || 0,
        ]);
      });
    } else if (activeTab === 'COHORT' && cohortData) {
      rows.push(['ID Pelanggan', 'Nama Pelanggan', 'No. Telepon', 'Tier Level', 'Jumlah Transaksi', 'Total Belanja (Rp)', 'Poin Aktif']);
      (cohortData.topSpenders || []).forEach((c: any) => {
        rows.push([
          c.code || c.id,
          c.name || '-',
          c.phone || '-',
          c.tier || 'Standard',
          c.periodOrders || 0,
          c.periodSpent || 0,
          c.redeemablePoints || 0,
        ]);
      });
    } else if (activeTab === 'PROMOTIONS' && promotionData) {
      rows.push(['Kode Promo/Voucher', 'Nama Program', 'Tipe', 'Total Penggunaan', 'Total Diskon Diberikan (Rp)', 'Omset Dihasilkan (Rp)']);
      (promotionData.promotionBreakdown || []).forEach((p: any) => {
        rows.push([
          p.code || '-',
          p.name || '-',
          p.isVoucher ? 'Voucher' : 'Promosi Otomatis',
          p.usageCount || 0,
          p.totalDiscount || 0,
          p.salesGenerated || 0,
        ]);
      });
    } else if (activeTab === 'PROCUREMENT' && procurementData) {
      rows.push(['No. PO', 'Supplier', 'Gudang Tujuan', 'Tanggal PO', 'Total Nominal (Rp)', 'Status PO']);
      (procurementData.orders || []).forEach((po: any) => {
        rows.push([
          po.poNumber || '-',
          po.supplierName || '-',
          po.warehouseName || '-',
          new Date(po.orderDate || po.createdAt).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US'),
          po.totalAmount || 0,
          po.status || '-',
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
            <span>📊</span> {locale === 'id' ? 'Pusat Laporan & Analitik Transaksi' : 'Reports & Analytics Center'}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {locale === 'id'
              ? 'Analisis multi-dimensi transaksi penjualan, margin laba, sesi kasir, kepuasan pelanggan, loyalitas member & pengadaan'
              : 'Multi-dimensional analytics for sales, profit margins, shifts, customer CSAT, member loyalty & procurement'}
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
            { key: 'SALES', label: locale === 'id' ? '💰 Penjualan & Omset' : '💰 Sales & Revenue' },
            { key: 'MARGIN', label: locale === 'id' ? '📈 Margin & Laba ABC' : '📈 Margin & ABC Profit' },
            { key: 'SESSIONS', label: locale === 'id' ? '🧾 Sesi Kasir & Shift' : '🧾 Cashier Shifts' },
            { key: 'INVENTORY', label: locale === 'id' ? '📦 Valuasi Aset Stok' : '📦 Stock Valuation' },
            { key: 'RATINGS', label: locale === 'id' ? '⭐ Rating & Kepuasan' : '⭐ Customer CSAT' },
            { key: 'COHORT', label: locale === 'id' ? '👥 Retensi & Member' : '👥 Member Cohort' },
            { key: 'PROMOTIONS', label: locale === 'id' ? '🎁 Efektivitas Promo' : '🎁 Promo ROI' },
            { key: 'PROCUREMENT', label: locale === 'id' ? '🚚 Pengadaan & Supplier' : '🚚 Procurement' },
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
                    salesData.orders.map((o: any, idx: number) => (
                      <tr key={o.id ? `order-${o.id}-${idx}` : `order-${idx}`}>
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
                        <tr key={p.productId ? `margin-${p.productId}-${idx}` : (p.id ? `margin-${p.id}-${idx}` : `margin-${idx}`)}>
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
                    sessionData.sessions.map((s: any, idx: number) => {
                      const diff = s.difference ?? s.cashDiscrepancy ?? 0;
                      const isDiscrepancy = diff !== 0 && s.closedAt;
                      const cashierName = typeof s.cashier === 'object' ? s.cashier?.displayName || s.cashier?.email : s.cashier || 'Kasir';
                      const regName = typeof s.register === 'object' ? s.register?.name : s.register || 'Register';
                      const openingVal = s.openingFloat ?? s.openingCash ?? 0;

                      return (
                        <tr key={s.id ? `session-${s.id}-${idx}` : `session-${idx}`}>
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
                        <tr key={`inv-${p.productId || p.id || 'prod'}-${p.warehouse || p.warehouseName || 'wh'}-${idx}`}>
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

      {/* Tab 5: Customer Satisfaction & Rating Report (CSAT) */}
      {activeTab === 'RATINGS' && (
        <div>
          {/* Rating Summary Metric Cards */}
          <div className="grid-4" style={{ gap: '14px', marginBottom: '20px' }}>
            <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(245, 158, 11, 0.02) 100%)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Skor Kepuasan Rata-rata (CSAT)' : 'Average CSAT Star Score'}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '6px' }}>
                <span style={{ fontSize: '28px', fontWeight: 900, color: '#f59e0b', fontFamily: 'var(--font-mono)' }}>
                  ⭐ {ratingsData?.summary?.averageRating ? Number(ratingsData.summary.averageRating).toFixed(2) : '0.00'}
                </span>
                <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>/ 5.0</span>
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Total Ulasan Diterima' : 'Total Reviews Received'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '6px' }}>
                {(ratingsData?.summary?.ratedTransactions || 0).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')} {locale === 'id' ? 'Ulasan' : 'Ratings'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Tingkat Partisipasi (Response Rate)' : 'Customer Response Rate'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '6px' }}>
                {(ratingsData?.summary?.responseRatePercent || 0).toFixed(1)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {locale === 'id' ? `dari ${ratingsData?.summary?.totalTransactions || 0} total transaksi` : `from ${ratingsData?.summary?.totalTransactions || 0} total sales`}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Persentase Bintang 5 (Sangat Puas)' : '5-Star Delight Rate'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-success)', marginTop: '6px' }}>
                {(ratingsData?.summary?.starDistribution?.star5?.percent || 0).toFixed(1)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {(ratingsData?.summary?.starDistribution?.star5?.count || 0)} {locale === 'id' ? 'pelanggan' : 'customers'}
              </div>
            </div>
          </div>

          {/* Star Distribution Progress Breakdown */}
          {ratingsData?.summary?.starDistribution && (
            <div className="card" style={{ padding: '18px 20px', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '14px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>📊</span> {locale === 'id' ? 'Distribusi Penilaian Bintang 1 s/d 5' : '1 to 5 Star Distribution'}
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[
                  { star: 5, label: '⭐⭐⭐⭐⭐', key: 'star5', color: '#22c55e' },
                  { star: 4, label: '⭐⭐⭐⭐☆', key: 'star4', color: '#84cc16' },
                  { star: 3, label: '⭐⭐⭐☆☆', key: 'star3', color: '#eab308' },
                  { star: 2, label: '⭐⭐☆☆☆', key: 'star2', color: '#f97316' },
                  { star: 1, label: '⭐☆☆☆☆', key: 'star1', color: '#ef4444' },
                ].map((item) => {
                  const dist = ratingsData.summary.starDistribution[item.key] || { count: 0, percent: 0 };
                  return (
                    <div key={item.star} style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px' }}>
                      <span style={{ width: '80px', flexShrink: 0, letterSpacing: '1px' }}>{item.label}</span>
                      <div style={{ flex: 1, height: '10px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-full)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                        <div
                          style={{
                            width: `${dist.percent}%`,
                            height: '100%',
                            background: item.color,
                            borderRadius: 'var(--radius-full)',
                            transition: 'width 0.5s ease',
                          }}
                        />
                      </div>
                      <span style={{ width: '50px', textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                        {dist.count}
                      </span>
                      <span style={{ width: '45px', textAlign: 'right', color: 'var(--text-muted)', fontSize: '11px' }}>
                        ({dist.percent.toFixed(1)}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Rating Feedback Log Table */}
          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? 'Log Ulasan & Masukan Pelanggan' : 'Customer Feedback & Review Log'}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {locale === 'id' ? 'Ulasan per transaksi POS yang diinput oleh pelanggan di layar kedua' : 'Per-transaction reviews submitted by customers on the secondary display'}
                </p>
              </div>
              <span className="badge badge-primary">
                {ratingsData?.ratings?.length || 0} {locale === 'id' ? 'Data' : 'Entries'}
              </span>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Tanggal & Waktu' : 'Date & Time'}</th>
                    <th>{locale === 'id' ? 'No. Order Transaksi' : 'Order Number'}</th>
                    <th>{locale === 'id' ? 'Outlet & Kasir' : 'Outlet & Cashier'}</th>
                    <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Skor Rating' : 'Rating Score'}</th>
                    <th>{locale === 'id' ? 'Tag Pelayanan' : 'Service Tags'}</th>
                    <th>{locale === 'id' ? 'Komentar / Saran' : 'Feedback Comments'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Memuat data ulasan pelanggan...' : 'Loading customer reviews...'}
                      </td>
                    </tr>
                  ) : !ratingsData?.ratings || ratingsData.ratings.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada data ulasan rating pelanggan pada periode ini.' : 'No customer rating records found for the selected period.'}
                      </td>
                    </tr>
                  ) : (
                    ratingsData.ratings.map((r: any, idx: number) => {
                      const starEmojis: Record<number, string> = { 1: '😡', 2: '🙁', 3: '😐', 4: '😊', 5: '😍' };
                      const starColors: Record<number, string> = { 1: '#ef4444', 2: '#f97316', 3: '#eab308', 4: '#84cc16', 5: '#22c55e' };
                      const score = r.ratingScore || 5;

                      return (
                        <tr key={r.orderId ? `rating-${r.orderId}-${idx}` : `rating-${idx}`}>
                          <td style={{ whiteSpace: 'nowrap', fontSize: '12px', color: 'var(--text-muted)' }}>
                            {new Date(r.ratingCreatedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </td>
                          <td>
                            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)' }}>
                              {r.orderNumber}
                            </strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              Rp {(r.grandTotal || 0).toLocaleString('id-ID')}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{r.outletName || '-'}</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              👤 {r.cashierName || 'Kasir'}
                            </div>
                          </td>
                          <td>
                            <span style={{ fontWeight: 500 }}>{r.customerName || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</span>
                          </td>
                          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <span
                              className="badge"
                              style={{
                                background: `${starColors[score]}18`,
                                color: starColors[score],
                                border: `1px solid ${starColors[score]}40`,
                                fontSize: '12px',
                                fontWeight: 800,
                                padding: '4px 10px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <span>{starEmojis[score]}</span>
                              <span>{'★'.repeat(score)}{'☆'.repeat(5 - score)}</span>
                            </span>
                          </td>
                          <td>
                            {r.ratingTags ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                {r.ratingTags.split(',').map((tag: string, tIdx: number) => (
                                  <span
                                    key={tIdx}
                                    className="badge"
                                    style={{
                                      fontSize: '10px',
                                      padding: '2px 7px',
                                      background: 'rgba(56, 189, 248, 0.1)',
                                      color: 'var(--text-main)',
                                      border: '1px solid rgba(56, 189, 248, 0.25)',
                                      borderRadius: 'var(--radius-full)',
                                    }}
                                  >
                                    {tag.trim()}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>-</span>
                            )}
                          </td>
                          <td style={{ maxWidth: '300px' }}>
                            {r.ratingFeedback ? (
                              <div style={{ fontSize: '12px', fontStyle: 'italic', color: 'var(--text-main)', lineHeight: 1.4 }}>
                                &ldquo;{r.ratingFeedback}&rdquo;
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>-</span>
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

      {/* Tab 6: Customer Cohort & Loyalty Report */}
      {activeTab === 'COHORT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {cohortData?.summary && (
            <div className="grid-4" style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Member Terdaftar' : 'Registered Members'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(cohortData.summary.totalRegisteredMembers || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id' ? `+${cohortData.summary.newMembersInPeriod || 0} baru periode ini` : `+${cohortData.summary.newMembersInPeriod || 0} new in period`}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Member Aktif Belanja' : 'Active Shoppers'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  {(cohortData.summary.activeMembersInPeriod || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id'
                    ? `${cohortData.summary.totalRegisteredMembers > 0 ? Math.round((cohortData.summary.activeMembersInPeriod / cohortData.summary.totalRegisteredMembers) * 100) : 0}% rasio keaktifan`
                    : 'Activity ratio'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Omset dari Member' : 'Member Sales Revenue'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  Rp {(cohortData.summary.totalSalesFromMembers || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id' ? 'Kontribusi omset terdaftar' : 'Registered member contribution'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Liabilitas Poin Reward' : 'Points Liability'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(cohortData.summary.totalPointsLiability || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {(cohortData.summary.totalOutstandingPoints || 0).toLocaleString('id-ID')} {locale === 'id' ? 'poin belum ditukar' : 'unredeemed points'}
                </div>
              </div>
            </div>
          )}

          {/* Top Spenders Table */}
          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? '🏆 Pelanggan Member Teratas (Top Spenders)' : '🏆 Top Member Spenders'}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {locale === 'id' ? 'Member dengan total transaksi dan kontribusi omset tertinggi pada periode ini' : 'Members with the highest spend and transactions during this period'}
                </p>
              </div>
              <span className="badge badge-primary">
                {cohortData?.topSpenders?.length || 0} {locale === 'id' ? 'Member' : 'Members'}
              </span>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '50px', textAlign: 'center' }}>#</th>
                    <th>{locale === 'id' ? 'Nama Pelanggan / Member' : 'Customer / Member'}</th>
                    <th>{locale === 'id' ? 'No. Kontak' : 'Contact'}</th>
                    <th>{locale === 'id' ? 'Tier Membership' : 'Membership Tier'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Frekuensi Order' : 'Orders'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Belanja (Rp)' : 'Total Spent (Rp)'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Poin' : 'Points Balance'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Memuat data retensi member...' : 'Loading member cohort data...'}
                      </td>
                    </tr>
                  ) : !cohortData?.topSpenders || cohortData.topSpenders.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada transaksi dari member pada periode ini.' : 'No member transactions found for this period.'}
                      </td>
                    </tr>
                  ) : (
                    cohortData.topSpenders.map((c: any, idx: number) => (
                      <tr key={c.id || idx}>
                        <td style={{ textAlign: 'center', fontWeight: 700, color: idx < 3 ? 'var(--brand-ocean)' : 'var(--text-muted)' }}>
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{c.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            {c.code || '-'}
                          </div>
                        </td>
                        <td style={{ fontSize: '12px' }}>{c.phone || '-'}</td>
                        <td>
                          <span className="badge" style={{ background: 'rgba(56, 189, 248, 0.12)', color: 'var(--brand-ocean)', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                            {c.tier || 'Standard'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{c.periodOrders}x</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-main)' }}>
                          Rp {(c.periodSpent || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600, color: '#eab308' }}>
                          ⭐ {(c.redeemablePoints || 0).toLocaleString('id-ID')}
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

      {/* Tab 7: Promotions & Vouchers Usage Report */}
      {activeTab === 'PROMOTIONS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {promotionData?.summary && (
            <div className="grid-3" style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Penukaran Promo & Voucher' : 'Total Redemptions'}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(promotionData.summary.totalRedemptions || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 500 }}>kali</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id' ? 'Frekuensi voucher & diskon terpakai' : 'Voucher & discount usages'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Diskon Diberikan' : 'Total Discounts Given'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(promotionData.summary.totalDiscountsGiven || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id' ? 'Biaya subsidi diskon promosi' : 'Promo subsidy expense'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Omset Penjualan Terstimulasi' : 'Generated Sales'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  Rp {(promotionData.summary.totalSalesGenerated || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id'
                    ? `ROI: ${promotionData.summary.totalDiscountsGiven > 0 ? (promotionData.summary.totalSalesGenerated / promotionData.summary.totalDiscountsGiven).toFixed(1) : 0}x lipat omset`
                    : 'Sales multiplier'}
                </div>
              </div>
            </div>
          )}

          {/* Promotion Breakdown Table */}
          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {locale === 'id' ? '📊 Ringkasan Kinerja Program Promosi & Voucher' : '📊 Promotion & Voucher Performance'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Evaluasi omset yang dihasilkan dan subsidi diskon per program promosi' : 'Evaluation of sales generated vs discounts given per program'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Kode Promo' : 'Promo Code'}</th>
                    <th>{locale === 'id' ? 'Nama Program' : 'Program Name'}</th>
                    <th>{locale === 'id' ? 'Tipe' : 'Type'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Penggunaan' : 'Usage'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Diberikan (Rp)' : 'Discounts Given'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Omset Terhasil (Rp)' : 'Sales Generated'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Efektivitas (ROI)' : 'ROI'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Memuat data evaluasi promo...' : 'Loading promo evaluation data...'}
                      </td>
                    </tr>
                  ) : !promotionData?.promotionBreakdown || promotionData.promotionBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada penggunaan promo atau voucher pada periode ini.' : 'No promo or voucher redemptions found for this period.'}
                      </td>
                    </tr>
                  ) : (
                    promotionData.promotionBreakdown.map((p: any, idx: number) => {
                      const roi = p.totalDiscount > 0 ? p.salesGenerated / p.totalDiscount : 0;
                      return (
                        <tr key={idx}>
                          <td>
                            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)' }}>
                              {p.code || '-'}
                            </strong>
                          </td>
                          <td style={{ fontWeight: 600 }}>{p.name}</td>
                          <td>
                            <span className={`badge ${p.isVoucher ? 'badge-primary' : 'badge-secondary'}`}>
                              {p.isVoucher ? 'Voucher' : 'Diskon Otomatis'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{p.usageCount}x</td>
                          <td style={{ textAlign: 'right', color: 'var(--color-danger)', fontWeight: 600 }}>
                            Rp {(p.totalDiscount || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'right', color: '#10b981', fontWeight: 700 }}>
                            Rp {(p.salesGenerated || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span
                              className="badge"
                              style={{
                                background: roi >= 5 ? 'rgba(16, 185, 129, 0.15)' : roi >= 2 ? 'rgba(56, 189, 248, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                color: roi >= 5 ? '#10b981' : roi >= 2 ? 'var(--brand-ocean)' : '#ef4444',
                                fontWeight: 800,
                              }}
                            >
                              {roi.toFixed(1)}x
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

      {/* Tab 8: Procurement & Supplier Performance Report */}
      {activeTab === 'PROCUREMENT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {procurementData?.summary && (
            <div className="grid-4" style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Purchase Order (PO)' : 'Total POs'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(procurementData.summary.totalOrders || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 500 }}>pesanan</span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id' ? 'Pesanan pengadaan stok' : 'Procurement POs created'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Belanja Pengadaan' : 'Total Procurement Spend'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  Rp {(procurementData.summary.totalSpend || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {locale === 'id' ? 'Pengeluaran pembelian inventaris' : 'Inventory purchase spend'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Tingkat Pemenuhan (Fulfillment)' : 'Fulfillment Rate'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  {procurementData.summary.fulfillmentRate || 0}%
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {(procurementData.summary.totalQtyReceived || 0).toLocaleString('id-ID')} / {(procurementData.summary.totalQtyOrdered || 0).toLocaleString('id-ID')} unit diterima
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Tingkat Retur Pembelian' : 'Return Rate'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: (procurementData.summary.returnRate || 0) > 3 ? '#ef4444' : '#10b981', marginTop: '4px' }}>
                  {procurementData.summary.returnRate || 0}%
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {(procurementData.summary.totalQtyReturned || 0).toLocaleString('id-ID')} {locale === 'id' ? 'unit diretur ke supplier' : 'units returned'}
                </div>
              </div>
            </div>
          )}

          {/* Supplier Breakdown Table */}
          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {locale === 'id' ? '🏢 Evaluasi Performa & Pembelian per Supplier' : '🏢 Supplier Performance Breakdown'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Analisis tingkat pemenuhan pesanan dan total pembelanjaan pengadaan per vendor' : 'Fulfillment rate and spend analysis per vendor'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Nama Supplier' : 'Supplier Name'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total PO' : 'POs'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Belanja (Rp)' : 'Total Spend'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Dipesan' : 'Ordered'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Diterima' : 'Received'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Retur' : 'Returned'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Fulfillment' : 'Fulfillment'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Memuat data supplier...' : 'Loading supplier performance...'}
                      </td>
                    </tr>
                  ) : !procurementData?.supplierBreakdown || procurementData.supplierBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada data pengadaan atau supplier pada periode ini.' : 'No procurement records found for this period.'}
                      </td>
                    </tr>
                  ) : (
                    procurementData.supplierBreakdown.map((s: any, idx: number) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>{s.supplierName}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{s.poCount}x</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                          Rp {(s.totalSpend || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'right' }}>{(s.qtyOrdered || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', color: '#10b981', fontWeight: 600 }}>
                          {(s.qtyReceived || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'right', color: s.qtyReturned > 0 ? '#ef4444' : 'inherit' }}>
                          {(s.qtyReturned || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span
                            className="badge"
                            style={{
                              background: s.fulfillmentRate >= 90 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                              color: s.fulfillmentRate >= 90 ? '#10b981' : '#ef4444',
                              fontWeight: 800,
                            }}
                          >
                            {s.fulfillmentRate}%
                          </span>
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

    </div>
  );
}
