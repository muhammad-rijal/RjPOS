'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { getApiUrl, getAuthHeaders } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { useToast } from '@/lib/toast-context';

type InsightTab = 'ALL' | 'CSAT_INSIGHTS' | 'PRODUCT_MATRIX' | 'BUNDLING' | 'RFM' | 'HOURLY' | 'STAFF' | 'PAYMENTS' | 'DEADSTOCK' | 'PROMO_ROI';

export default function MarketingInsightsPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [marketingData, setMarketingData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<InsightTab>('ALL');
  const [selectedRfmSegment, setSelectedRfmSegment] = useState<any | null>(null);
  const [searchCustomerQuery, setSearchCustomerQuery] = useState('');
  const [selectedMatrixQuadrant, setSelectedMatrixQuadrant] = useState<'ALL' | 'STARS' | 'PLOWHORSES' | 'PUZZLES' | 'DOGS'>('ALL');
  const [rfmModalPage, setRfmModalPage] = useState(1);
  const RFM_MODAL_PAGE_SIZE = 15;

  useEffect(() => {
    const handleOutletChanged = () => {
      loadInsights();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const loadInsights = async () => {
    setLoading(true);
    try {
      const url = getApiUrl('/finance/marketing/insights');
      const res = await fetch(url, { headers: getAuthHeaders() });
      if (res.ok) {
        setMarketingData(await res.json());
      } else {
        showToast(locale === 'id' ? 'Gagal memuat analitik marketing' : 'Failed to load marketing insights', 'error');
      }
    } catch (e: any) {
      console.error('Failed to load marketing insights:', e);
      showToast(locale === 'id' ? 'Gagal memuat analitik marketing' : 'Failed to load marketing insights', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, []);

  const deadstockItems = marketingData?.deadstockRecommendations || marketingData?.deadstock || [];
  const promoRoiItems = marketingData?.promoEvaluations || marketingData?.promoRoi || [];
  const staffItems = marketingData?.staffPerformance || [];
  const hourlyCategory = marketingData?.hourlyCategoryInsights;
  const paymentPrefs = marketingData?.paymentPreferences || [];
  const csatData = marketingData?.csatIntelligence;
  const productMatrix = marketingData?.productPortfolioMatrix;

  const handleExportCsv = () => {
    if (!marketingData) return;
    const isId = locale === 'id';
    const rows: (string | number)[][] = [];
    rows.push([
      isId ? 'Kategori Analisis' : 'Analysis Category',
      isId ? 'Rekomendasi / Item' : 'Recommendation / Item',
      isId ? 'Detail Target' : 'Target Detail',
      isId ? 'Tindakan Disarankan' : 'Recommended Action',
      isId ? 'Proyeksi Hemat / Metrik' : 'Projected Savings / Metric'
    ]);

    // CSAT Insights Export
    if (csatData && csatData.hasData) {
      (csatData.cashierLeaderboard || []).forEach((c: any) => {
        rows.push([
          isId ? 'CSAT Kasir' : 'Cashier CSAT',
          c.cashierName,
          isId ? `Skor Rata-rata: ${c.avgCsat}/5 (${c.ratedCount} ulasan)` : `Average Score: ${c.avgCsat}/5 (${c.ratedCount} reviews)`,
          isId ? `Kekuatan Utama: ${c.topTag}` : `Primary Strength: ${c.topTag}`,
          isId ? `Bintang 5: ${c.fiveStarRate}%` : `5-Star: ${c.fiveStarRate}%`
        ]);
      });
    }

    // Product Matrix Export
    if (productMatrix && productMatrix.hasData) {
      ['stars', 'plowhorses', 'puzzles', 'dogs'].forEach((quadKey) => {
        (productMatrix[quadKey] || []).forEach((p: any) => {
          rows.push([
            `${isId ? 'Matriks Produk' : 'Product Matrix'}: ${p.quadrant}`,
            p.name,
            isId ? `Terjual: ${p.totalQty} pcs (Omset: Rp ${p.totalRevenue.toLocaleString('id-ID')})` : `Sold: ${p.totalQty} pcs (Revenue: Rp ${p.totalRevenue.toLocaleString('en-US')})`,
            p.strategy,
            isId ? `Margin: ${p.marginPercent}% (Laba: Rp ${p.grossProfit.toLocaleString('id-ID')})` : `Margin: ${p.marginPercent}% (Profit: Rp ${p.grossProfit.toLocaleString('en-US')})`
          ]);
        });
      });
    }

    (marketingData.marketBasketRules || []).forEach((m: any) => {
      rows.push([
        'Frequently Bought Together',
        `${m.productAName} + ${m.productBName}`,
        isId ? `Frekuensi dibeli bersama: ${m.pairCount}x` : `Purchased together: ${m.pairCount}x`,
        isId ? 'Buat Promo Bundle Hemat' : 'Create Value Bundle Promo',
        isId ? `Estimasi diskon: ${m.estimatedSavingPercent}%` : `Estimated discount: ${m.estimatedSavingPercent}%`
      ]);
    });

    deadstockItems.forEach((d: any) => {
      rows.push([
        'Dead Stock Liquidation',
        d.productName,
        isId ? `Stok: ${d.stockOnHand} pcs (Modal: Rp ${(d.stalledCapital || 0).toLocaleString('id-ID')})` : `Stock: ${d.stockOnHand} pcs (Capital: Rp ${(d.stalledCapital || 0).toLocaleString('en-US')})`,
        d.recommendedAction,
        isId ? `Diskon: ${d.recommendedDiscountPercent}%` : `Discount: ${d.recommendedDiscountPercent}%`
      ]);
    });

    (marketingData.rfmSegments || []).forEach((rfm: any) => {
      (rfm.customers || []).forEach((c: any) => {
        rows.push([
          `RFM Segment: ${rfm.title}`,
          `${c.name} (${c.code || '-'})`,
          `Telp: ${c.phone || '-'} | Belanja: Rp ${c.totalSpent || 0} | Order: ${c.orderCount || 0}x`,
          rfm.recommendedAction,
          `Voucher: ${rfm.suggestedVoucherPrefix} (${rfm.suggestedDiscountPercent}% OFF)`
        ]);
      });
    });

    staffItems.forEach((s: any) => {
      rows.push([
        isId ? 'Kinerja Kasir & Up-Selling' : 'Cashier & Up-Selling Performance',
        s.cashierName,
        isId ? `Transaksi: ${s.orderCount}x | Omset: Rp ${s.totalRevenue.toLocaleString('id-ID')}` : `Orders: ${s.orderCount}x | Revenue: Rp ${s.totalRevenue.toLocaleString('en-US')}`,
        isId ? `Grade: ${s.performanceGrade} | Rata-rata per Struk: Rp ${s.avgOrderValue.toLocaleString('id-ID')}` : `Grade: ${s.performanceGrade} | Avg per Receipt: Rp ${s.avgOrderValue.toLocaleString('en-US')}`,
        isId ? `Produk Top: ${s.topSoldProduct || '-'}` : `Top Product: ${s.topSoldProduct || '-'}`
      ]);
    });

    if (rows.length <= 1) return;
    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Marketing_Analytics_Insights_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filteredCustomers = (selectedRfmSegment?.customers || []).filter((c: any) => {
    if (!searchCustomerQuery.trim()) return true;
    const q = searchCustomerQuery.toLowerCase();
    return (
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.code && c.code.toLowerCase().includes(q)) ||
      (c.phone && c.phone.toLowerCase().includes(q))
    );
  });

  const totalModalPages = Math.ceil(filteredCustomers.length / RFM_MODAL_PAGE_SIZE) || 1;
  const paginatedModalCustomers = filteredCustomers.slice((rfmModalPage - 1) * RFM_MODAL_PAGE_SIZE, rfmModalPage * RFM_MODAL_PAGE_SIZE);

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Page Header */}
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💡</span> {locale === 'id' ? 'Rekomendasi Marketing & Business Insights' : 'Marketing Recommendations & Business Insights'}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {locale === 'id'
              ? 'Intelijen bisnis berbasis transaksi: Market Basket Bundling, RFM Pelanggan, Jam Ramai, Kinerja Kasir & ROI Promo'
              : 'Transaction-based business intelligence: Market Basket Bundling, Customer RFM, Peak Hours, Staff Performance & Promo ROI'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" onClick={loadInsights} className="btn btn-secondary">
            🔄 {locale === 'id' ? 'Refresh Analisis' : 'Refresh Insights'}
          </button>
          <Link href="/reports" className="btn btn-secondary">
            📊 {locale === 'id' ? 'Pusat Laporan →' : 'Reports Center →'}
          </Link>
          <button type="button" onClick={handleExportCsv} className="btn btn-primary">
            📥 {locale === 'id' ? 'Export CSV' : 'Export CSV'}
          </button>
        </div>
      </div>

      {/* Hero Banner & KPI Summary Cards */}
      {marketingData?.kpis && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '20px' }}>
          <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--brand-ocean)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
              {locale === 'id' ? 'Omset Transaksi (90 Hari)' : 'Transaction Revenue (90 Days)'}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
              Rp {(marketingData.kpis.totalRevenue90d || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {locale === 'id'
                ? `Dari ${marketingData.kpis.totalOrders90d || 0} transaksi berhasil`
                : `From ${marketingData.kpis.totalOrders90d || 0} completed orders`}
            </div>
          </div>

          <div className="card" style={{ padding: '16px', borderLeft: '4px solid #10b981' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
              {locale === 'id' ? 'Rata-rata Nilai Belanja (AOV)' : 'Average Order Value (AOV)'}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
              Rp {(marketingData.kpis.avgOrderValue || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {locale === 'id'
                ? `Basket: ~${marketingData.kpis.avgBasketSize || 0} pcs / keranjang`
                : `Basket: ~${marketingData.kpis.avgBasketSize || 0} pcs / cart`}
            </div>
          </div>

          <div className="card" style={{ padding: '16px', borderLeft: '4px solid #8b5cf6' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
              {locale === 'id' ? 'Tingkat Retensi Pelanggan' : 'Customer Retention Rate'}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#8b5cf6', marginTop: '4px' }}>
              {(marketingData.kpis.retentionRate || 0)}%
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {locale === 'id' ? 'Pelanggan Loyal & Juara (RFM)' : 'Loyal & Champion Customers (RFM)'}
            </div>
          </div>

          {hourlyCategory?.peakHour && (
            <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                {locale === 'id' ? 'Jam Puncak Belanja (Peak Hour)' : 'Peak Shopping Hour'}
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#f59e0b', marginTop: '4px' }}>
                {hourlyCategory.peakHour.hourLabel}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {locale === 'id'
                  ? `${hourlyCategory.peakHour.orderCount} transaksi (Rp ${hourlyCategory.peakHour.totalRevenue.toLocaleString('id-ID')})`
                  : `${hourlyCategory.peakHour.orderCount} orders (Rp ${hourlyCategory.peakHour.totalRevenue.toLocaleString('en-US')})`}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '12px', marginBottom: '16px' }}>
        {[
          { key: 'ALL', label: locale === 'id' ? '🌟 Semua Analisis' : '🌟 All Analyses' },
          { key: 'CSAT_INSIGHTS', label: locale === 'id' ? '⭐ Kepuasan Pelanggan (CSAT)' : '⭐ Customer Satisfaction (CSAT)' },
          { key: 'PRODUCT_MATRIX', label: locale === 'id' ? '📊 Matriks Produk 4-Kuadran' : '📊 4-Quadrant Product Matrix' },
          { key: 'HOURLY', label: locale === 'id' ? '⏰ Jam Ramai & Kategori' : '⏰ Peak Hours & Categories' },
          { key: 'STAFF', label: locale === 'id' ? '👨‍💼 Kinerja & Up-Selling Kasir' : '👨‍💼 Cashier Performance & Up-Selling' },
          { key: 'BUNDLING', label: locale === 'id' ? '🎯 Bundling Produk (Market Basket)' : '🎯 Product Bundling (Market Basket)' },
          { key: 'RFM', label: locale === 'id' ? '👥 Segmentasi Pelanggan (RFM)' : '👥 Customer Segmentation (RFM)' },
          { key: 'PAYMENTS', label: locale === 'id' ? '💳 Preferensi Pembayaran' : '💳 Payment Preferences' },
          { key: 'DEADSTOCK', label: locale === 'id' ? '📦 Cuci Gudang Stok Mati' : '📦 Dead Stock Liquidation' },
          { key: 'PROMO_ROI', label: locale === 'id' ? '📈 Evaluasi ROI Promo' : '📈 Promo ROI Evaluation' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`btn ${activeTab === tab.key ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            style={{ whiteSpace: 'nowrap', borderRadius: '20px', padding: '6px 16px', fontWeight: activeTab === tab.key ? 700 : 500 }}
            onClick={() => setActiveTab(tab.key as InsightTab)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="card" style={{ padding: '64px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>⏳</div>
          <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Memuat analisis intelijen transaksi...' : 'Loading transaction intelligence...'}</div>
          <div style={{ fontSize: '13px', marginTop: '4px' }}>{locale === 'id' ? 'Algoritma sedang memproses data transaksi Anda' : 'Algorithm is processing your transaction data'}</div>
        </div>
      ) : !marketingData ? (
        <div className="card" style={{ padding: '64px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>📭</div>
          <div style={{ fontWeight: 600 }}>{locale === 'id' ? 'Belum ada data transaksi yang cukup' : 'Not enough transaction data yet'}</div>
          <div style={{ fontSize: '13px', marginTop: '4px' }}>
            {locale === 'id'
              ? 'Lakukan transaksi di POS kasir untuk melihat rekomendasi & analitik otomatis.'
              : 'Perform sales in POS cashier to view automated recommendations & analytics.'}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* SECTION: CSAT & CUSTOMER EXPERIENCE INTELLIGENCE */}
          {(activeTab === 'ALL' || activeTab === 'CSAT_INSIGHTS') && (
            <div className="card" style={{ padding: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '8px' }}>
                <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>⭐</span> {locale === 'id' ? 'Intelijen Kepuasan Pelanggan & Mutu Pelayanan Kasir (CSAT)' : 'Customer Satisfaction & Cashier Service Intelligence (CSAT)'}
                </h3>
                {csatData?.hasData && (
                  <span className="badge badge-warning" style={{ fontSize: '12px', padding: '4px 12px', fontWeight: 800 }}>
                    ⭐ {locale === 'id' ? `Skor CSAT: ${csatData.averageCsat} / 5.0 (${csatData.totalRatings} ulasan)` : `CSAT Score: ${csatData.averageCsat} / 5.0 (${csatData.totalRatings} reviews)`}
                  </span>
                )}
              </div>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '18px', lineHeight: 1.5 }}>
                {locale === 'id'
                  ? 'Analisis kepuasan pelanggan secara per kasir dan sentimen pelayanan, beserta korelasi nilai belanja pelanggan yang puas.'
                  : 'Customer satisfaction analysis per cashier and service sentiment, with basket size correlation for satisfied shoppers.'}
              </p>

              {!csatData || !csatData.hasData ? (
                <div style={{ padding: '32px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border-subtle)' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>⭐</div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>{locale === 'id' ? 'Belum ada data rating kepuasan yang terkumpul' : 'No satisfaction rating data collected yet'}</div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    {locale === 'id'
                      ? 'Pastikan pengaturan rating outlet diaktifkan dan pelanggan mengisi rating di layar kedua saat pembayaran selesai.'
                      : 'Ensure outlet rating setting is enabled and customers submit ratings on the customer-facing screen after checkout.'}
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  {/* CSAT Metric Cards */}
                  <div className="grid-4" style={{ gap: '12px' }}>
                    <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {locale === 'id' ? 'Rata-rata Skor Bintang' : 'Average Star Rating'}
                      </div>
                      <div style={{ fontSize: '24px', fontWeight: 900, color: '#f59e0b', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                        ⭐ {csatData.averageCsat} <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>/ 5.0</span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {locale === 'id' ? `Dari ${csatData.totalRatings} transaksi dinilai` : `From ${csatData.totalRatings} rated transactions`}
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {locale === 'id' ? 'Tingkat Bintang 5 (Delight)' : '5-Star Rate (Delight)'}
                      </div>
                      <div style={{ fontSize: '24px', fontWeight: 900, color: 'var(--color-success)', marginTop: '4px' }}>
                        {csatData.fiveStarRate}%
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {locale === 'id' ? 'Sangat puas dengan pelayanan' : 'Highly satisfied with service'}
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {locale === 'id' ? 'Belanja Pelanggan Puas' : 'Satisfied Customer Spending'}
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                        Rp {csatData.basketSizeComparison?.highCsatAvgSpending?.toLocaleString('id-ID') || 0}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--color-success)', marginTop: '2px', fontWeight: 600 }}>
                        {csatData.basketSizeComparison?.upliftPercent > 0
                          ? `+${csatData.basketSizeComparison.upliftPercent}% ${locale === 'id' ? 'vs pelanggan netral' : 'vs neutral customers'}`
                          : (locale === 'id' ? 'Rata-rata per struk belanja' : 'Average per receipt')}
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {locale === 'id' ? 'Faktor Paling Disukai' : 'Top Satisfaction Factor'}
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', marginTop: '8px' }}>
                        {csatData.tagBreakdown?.[0]?.tag || (locale === 'id' ? 'Pelayanan Standar' : 'Standard Service')}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {csatData.tagBreakdown?.[0]?.count || 0} {locale === 'id' ? 'suara' : 'votes'} ({csatData.tagBreakdown?.[0]?.percent || 0}%)
                      </div>
                    </div>
                  </div>

                  {/* Cashier Leaderboard & Sentiment Tag Breakdown */}
                  <div className="grid-2" style={{ gap: '16px' }}>
                    {/* Cashier Leaderboard */}
                    <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                      <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>🏆</span> {locale === 'id' ? 'Peringkat Kinerja & Kepuasan Staf Kasir:' : 'Cashier Performance & CSAT Leaderboard:'}
                      </h4>
                      <div className="table-responsive" style={{ overflowX: 'auto' }}>
                        <table className="data-table" style={{ margin: 0, fontSize: '12px', width: '100%' }}>
                          <thead>
                            <tr>
                              <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Total Rating' : 'Total Ratings'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Skor CSAT' : 'CSAT Score'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Bintang 5' : '5-Star'}</th>
                              <th>{locale === 'id' ? 'Kekuatan Utama' : 'Key Strength'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {csatData.cashierLeaderboard?.map((c: any, cIdx: number) => (
                              <tr key={c.cashierId || cIdx}>
                                <td>
                                  <strong>{c.cashierName}</strong>
                                  {cIdx === 0 && <span className="badge badge-warning" style={{ marginLeft: '6px', fontSize: '10px' }}>👑 {locale === 'id' ? 'Juara Pelayanan' : 'Service Champion'}</span>}
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: 600 }}>{c.ratedCount}x</td>
                                <td style={{ textAlign: 'center' }}>
                                  <span className="badge badge-warning" style={{ fontWeight: 800 }}>⭐ {c.avgCsat}</span>
                                </td>
                                <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--color-success)' }}>
                                  {c.fiveStarRate}%
                                </td>
                                <td>
                                  <span className="badge badge-ghost" style={{ fontSize: '11px' }}>{c.topTag}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Sentiment Tag Driver Breakdown */}
                    <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                      <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>💬</span> {locale === 'id' ? 'Faktor & Sentimen Pendorong Kepuasan:' : 'Drivers & Sentiment Breakdown:'}
                      </h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {csatData.tagBreakdown?.map((tagItem: any, tIdx: number) => (
                          <div key={tIdx} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px' }}>
                            <span style={{ width: '130px', fontWeight: 600, flexShrink: 0 }}>{tagItem.tag}</span>
                            <div style={{ flex: 1, height: '8px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-full)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                              <div
                                style={{
                                  width: `${Math.min(100, tagItem.percent)}%`,
                                  height: '100%',
                                  background: 'var(--brand-ocean)',
                                  borderRadius: 'var(--radius-full)',
                                }}
                              />
                            </div>
                            <span style={{ width: '50px', textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                              {tagItem.count}x
                            </span>
                            <span style={{ width: '45px', textAlign: 'right', color: 'var(--text-muted)', fontSize: '11px' }}>
                              ({tagItem.percent}%)
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Actionable Advice */}
                      {csatData.actionableAdvice && csatData.actionableAdvice.length > 0 && (
                        <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px dashed var(--border-subtle)' }}>
                          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)', marginBottom: '6px' }}>
                            💡 {locale === 'id' ? 'Rekomendasi Peningkatan Mutu:' : 'Quality Improvement Recommendations:'}
                          </div>
                          {csatData.actionableAdvice.map((adv: string, aIdx: number) => (
                            <div key={aIdx} style={{ fontSize: '12px', color: 'var(--text-main)', marginBottom: '4px', lineHeight: 1.4 }}>
                              • {adv}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION: PRODUCT PORTFOLIO 4-QUADRANT MATRIX (BOSTON CONSULTING / MENU ENGINEERING) */}
          {(activeTab === 'ALL' || activeTab === 'PRODUCT_MATRIX') && (
            <div className="card" style={{ padding: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '8px' }}>
                <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📊</span> {locale === 'id' ? 'Matriks Portofolio Produk 4-Kuadran (Product Portfolio Matrix)' : '4-Quadrant Product Portfolio Matrix'}
                </h3>
                {productMatrix?.hasData && (
                  <span className="badge badge-primary" style={{ fontSize: '12px', padding: '4px 12px' }}>
                    {locale === 'id'
                      ? `Ambang Batas: ~${productMatrix.summary?.avgVolume} pcs / ${productMatrix.summary?.avgMargin}% Margin`
                      : `Threshold: ~${productMatrix.summary?.avgVolume} pcs / ${productMatrix.summary?.avgMargin}% Margin`}
                  </span>
                )}
              </div>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '18px', lineHeight: 1.5 }}>
                {locale === 'id'
                  ? 'Klasifikasi produk berdasarkan volume penjualan vs persentase margin keuntungan untuk menentukan strategi pricing, promosi, dan restock.'
                  : 'Classify products by sales volume vs profit margin percentage to guide pricing, promotions, and restocking strategy.'}
              </p>

              {!productMatrix || !productMatrix.hasData ? (
                <div style={{ padding: '32px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border-subtle)' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>📦</div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>{locale === 'id' ? 'Belum ada data penjualan produk yang memadai' : 'No adequate product sales data yet'}</div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    {locale === 'id'
                      ? 'Lakukan penjualan barang melalui POS kasir untuk menghitung matriks kuadran produk.'
                      : 'Complete sales via POS cashier to calculate the product quadrant matrix.'}
                  </p>
                </div>
              ) : (
                <div>
                  {/* 4 Quadrants Summary Cards */}
                  <div className="grid-4" style={{ gap: '14px', marginBottom: '18px' }}>
                    {/* Quadrant 1: Stars */}
                    <div
                      onClick={() => setSelectedMatrixQuadrant(selectedMatrixQuadrant === 'STARS' ? 'ALL' : 'STARS')}
                      style={{
                        padding: '16px',
                        borderRadius: 'var(--radius-md)',
                        background: 'rgba(34, 197, 94, 0.08)',
                        border: selectedMatrixQuadrant === 'STARS' ? '2px solid #22c55e' : '1px solid rgba(34, 197, 94, 0.3)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '18px' }}>⭐</span>
                        <span className="badge badge-success" style={{ fontWeight: 800 }}>
                          {productMatrix.summary?.starsCount || 0} {locale === 'id' ? 'Produk' : 'Products'}
                        </span>
                      </div>
                      <strong style={{ fontSize: '14px', color: '#22c55e', display: 'block' }}>
                        STARS ({locale === 'id' ? 'Bintang' : 'Stars'})
                      </strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>
                        {locale === 'id' ? 'Volume Tinggi • Margin Tinggi' : 'High Volume • High Margin'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>{locale === 'id' ? 'Produk unggulan: Jaga ketersediaan stok & prioritaskan di rak depan/etalase.' : 'Star products: Maintain stock availability & prioritize in front displays.'}</em>
                      </div>
                    </div>

                    {/* Quadrant 2: Plowhorses */}
                    <div
                      onClick={() => setSelectedMatrixQuadrant(selectedMatrixQuadrant === 'PLOWHORSES' ? 'ALL' : 'PLOWHORSES')}
                      style={{
                        padding: '16px',
                        borderRadius: 'var(--radius-md)',
                        background: 'rgba(56, 189, 248, 0.08)',
                        border: selectedMatrixQuadrant === 'PLOWHORSES' ? '2px solid #38bdf8' : '1px solid rgba(56, 189, 248, 0.3)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '18px' }}>🐴</span>
                        <span className="badge badge-primary" style={{ fontWeight: 800 }}>
                          {productMatrix.summary?.plowhorsesCount || 0} {locale === 'id' ? 'Produk' : 'Products'}
                        </span>
                      </div>
                      <strong style={{ fontSize: '14px', color: 'var(--brand-ocean)', display: 'block' }}>
                        PLOWHORSES ({locale === 'id' ? 'Penarik Omset' : 'Revenue Drivers'})
                      </strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>
                        {locale === 'id' ? 'Volume Tinggi • Margin Tipis' : 'High Volume • Low Margin'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>{locale === 'id' ? 'Penarik traffic: Jadikan pemicu bundle atau naikkan harga sedikit secara bertahap.' : 'Traffic drivers: Use as bundle anchors or raise prices gradually.'}</em>
                      </div>
                    </div>

                    {/* Quadrant 3: Puzzles */}
                    <div
                      onClick={() => setSelectedMatrixQuadrant(selectedMatrixQuadrant === 'PUZZLES' ? 'ALL' : 'PUZZLES')}
                      style={{
                        padding: '16px',
                        borderRadius: 'var(--radius-md)',
                        background: 'rgba(245, 158, 11, 0.08)',
                        border: selectedMatrixQuadrant === 'PUZZLES' ? '2px solid #f59e0b' : '1px solid rgba(245, 158, 11, 0.3)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '18px' }}>🧩</span>
                        <span className="badge badge-warning" style={{ fontWeight: 800 }}>
                          {productMatrix.summary?.puzzlesCount || 0} {locale === 'id' ? 'Produk' : 'Products'}
                        </span>
                      </div>
                      <strong style={{ fontSize: '14px', color: '#f59e0b', display: 'block' }}>
                        PUZZLES ({locale === 'id' ? 'Potensial Laba' : 'High Profit Potential'})
                      </strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>
                        {locale === 'id' ? 'Volume Rendah • Margin Tinggi' : 'Low Volume • High Margin'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>{locale === 'id' ? 'Potensi tinggi: Pasang diskon bundling atau upselling kasir untuk genjot volume.' : 'High potential: Offer bundle discounts or cashier upselling to boost volume.'}</em>
                      </div>
                    </div>

                    {/* Quadrant 4: Dogs */}
                    <div
                      onClick={() => setSelectedMatrixQuadrant(selectedMatrixQuadrant === 'DOGS' ? 'ALL' : 'DOGS')}
                      style={{
                        padding: '16px',
                        borderRadius: 'var(--radius-md)',
                        background: 'rgba(239, 68, 68, 0.08)',
                        border: selectedMatrixQuadrant === 'DOGS' ? '2px solid #ef4444' : '1px solid rgba(239, 68, 68, 0.3)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '18px' }}>🐕</span>
                        <span className="badge badge-danger" style={{ fontWeight: 800 }}>
                          {productMatrix.summary?.dogsCount || 0} {locale === 'id' ? 'Produk' : 'Products'}
                        </span>
                      </div>
                      <strong style={{ fontSize: '14px', color: '#ef4444', display: 'block' }}>
                        DOGS ({locale === 'id' ? 'Performa Rendah' : 'Underperformers'})
                      </strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>
                        {locale === 'id' ? 'Volume Rendah • Margin Tipis' : 'Low Volume • Low Margin'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>{locale === 'id' ? 'Evaluasi: Lakukan cuci gudang (clearance) dan pertimbangkan stop order SKU ini.' : 'Evaluate: Run clearance sales and consider discontinuing this SKU.'}</em>
                      </div>
                    </div>
                  </div>

                  {/* Quadrant Products Table */}
                  <div style={{ background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                      <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                        📋 {locale === 'id' ? 'Daftar Produk per Kuadran:' : 'Product List by Quadrant:'}
                      </h4>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {['ALL', 'STARS', 'PLOWHORSES', 'PUZZLES', 'DOGS'].map((q) => (
                          <button
                            key={q}
                            type="button"
                            className={`btn btn-xs ${selectedMatrixQuadrant === q ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setSelectedMatrixQuadrant(q as any)}
                            style={{ fontWeight: selectedMatrixQuadrant === q ? 700 : 500 }}
                          >
                            {q === 'ALL' ? (locale === 'id' ? 'Semua Kuadran' : 'All Quadrants') : q}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="table-responsive" style={{ overflowX: 'auto' }}>
                      <table className="data-table" style={{ margin: 0, fontSize: '12px', width: '100%' }}>
                        <thead>
                          <tr>
                            <th>{locale === 'id' ? 'Produk & Kategori' : 'Product & Category'}</th>
                            <th>{locale === 'id' ? 'Kuadran' : 'Quadrant'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Terjual (Pcs)' : 'Sold (Pcs)'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omset' : 'Total Revenue'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Laba Kotor (Rp)' : 'Gross Profit (Rp)'}</th>
                            <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Margin %' : 'Margin %'}</th>
                            <th>{locale === 'id' ? 'Rekomendasi Tindakan' : 'Recommended Strategy'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const itemsToShow = [
                              ...(selectedMatrixQuadrant === 'ALL' || selectedMatrixQuadrant === 'STARS' ? (productMatrix.stars || []) : []),
                              ...(selectedMatrixQuadrant === 'ALL' || selectedMatrixQuadrant === 'PLOWHORSES' ? (productMatrix.plowhorses || []) : []),
                              ...(selectedMatrixQuadrant === 'ALL' || selectedMatrixQuadrant === 'PUZZLES' ? (productMatrix.puzzles || []) : []),
                              ...(selectedMatrixQuadrant === 'ALL' || selectedMatrixQuadrant === 'DOGS' ? (productMatrix.dogs || []) : []),
                            ];

                            if (itemsToShow.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                                    {locale === 'id' ? 'Tidak ada produk di kuadran yang dipilih.' : 'No products found in the selected quadrant.'}
                                  </td>
                                </tr>
                              );
                            }

                            return itemsToShow.slice(0, 30).map((p: any) => {
                              const badgeStyle =
                                p.quadrant === 'STARS' ? 'badge-success' :
                                p.quadrant === 'PLOWHORSES' ? 'badge-primary' :
                                p.quadrant === 'PUZZLES' ? 'badge-warning' : 'badge-danger';

                              return (
                                <tr key={p.id}>
                                  <td>
                                    <strong>{p.name}</strong>
                                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                      {p.category} • SKU: {p.sku}
                                    </div>
                                  </td>
                                  <td>
                                    <span className={`badge ${badgeStyle}`} style={{ fontWeight: 800 }}>
                                      {p.quadrant}
                                    </span>
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                    {p.totalQty.toLocaleString('id-ID')} pcs
                                  </td>
                                  <td style={{ textAlign: 'right' }}>
                                    Rp {p.totalRevenue.toLocaleString('id-ID')}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                                    Rp {p.grossProfit.toLocaleString('id-ID')}
                                  </td>
                                  <td style={{ textAlign: 'center', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                                    {p.marginPercent}%
                                  </td>
                                  <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                    {p.strategy}
                                  </td>
                                </tr>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 1: HOURLY & CATEGORY TRAFFIC */}
          {(activeTab === 'ALL' || activeTab === 'HOURLY') && hourlyCategory && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>⏰</span> {locale === 'id' ? 'Analisis Jam Ramai & Kategori Produk Paling Diminati' : 'Peak Hours & Top Product Categories Analysis'}
                </h3>
                <span className="badge badge-warning" style={{ fontSize: '12px', padding: '4px 10px' }}>
                  🔥 {locale === 'id' ? `Puncak Transaksi: ${hourlyCategory.peakHour.hourLabel}` : `Peak Orders: ${hourlyCategory.peakHour.hourLabel}`}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Distribusi waktu belanja pelanggan berdasarkan jam dan preferensi kategori per rentang waktu (pagi, siang, sore, malam).'
                  : 'Customer shopping distribution by hour and category preferences across time slots (morning, afternoon, evening, night).'}
              </p>

              {/* Time Slots Cards */}
              <div className="grid-2" style={{ gap: '14px', marginBottom: '20px' }}>
                {hourlyCategory.timeSlotSummary?.map((slot: any, idx: number) => (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: '14px', color: 'var(--brand-ocean)' }}>{slot.slotName}</strong>
                      <span className="badge badge-primary">{slot.revenuePercent}% {locale === 'id' ? 'Omset' : 'Revenue'}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', margin: '4px 0' }}>
                      <span>{locale === 'id' ? 'Total Transaksi:' : 'Total Orders:'} <strong>{slot.orderCount} {locale === 'id' ? 'struk' : 'receipts'}</strong></span>
                      <span style={{ fontWeight: 700, color: 'var(--color-success)' }}>Rp {slot.totalRevenue.toLocaleString('id-ID')}</span>
                    </div>

                    <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '8px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '4px' }}>
                        🏆 {locale === 'id' ? 'Top Kategori Paling Laku:' : 'Top Selling Categories:'}
                      </div>
                      {slot.topCategories && slot.topCategories.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {slot.topCategories.map((c: any, cIdx: number) => (
                            <span key={cIdx} className="badge badge-ghost" style={{ fontSize: '11px' }}>
                              {c.categoryName} ({c.quantity} pcs - Rp {c.revenue.toLocaleString('id-ID')})
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Belum ada data kategori' : 'No category data yet'}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Hourly Heatmap Progress Bars */}
              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px' }}>
                  📊 {locale === 'id' ? 'Grafik Distribusi Transaksi 24 Jam:' : '24-Hour Transaction Distribution:'}
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                  {hourlyCategory.hourlyDistribution?.map((h: any) => {
                    const isPeak = h.hour === hourlyCategory.peakHour.hour;
                    const maxOrders = hourlyCategory.peakHour.orderCount || 1;
                    const pct = Math.round((h.orderCount / maxOrders) * 100);

                    return (
                      <div
                        key={h.hour}
                        style={{
                          background: isPeak ? 'rgba(245, 158, 11, 0.12)' : 'var(--bg-canvas)',
                          border: `1px solid ${isPeak ? '#f59e0b' : 'var(--border-subtle)'}`,
                          borderRadius: 'var(--radius-sm)',
                          padding: '8px 10px',
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: '11px', fontWeight: isPeak ? 800 : 600, color: isPeak ? '#d97706' : 'var(--text-main)' }}>
                          {String(h.hour).padStart(2, '0')}:00 {isPeak && '🔥'}
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: 700, margin: '2px 0' }}>
                          {h.orderCount} {locale === 'id' ? 'order' : 'orders'}
                        </div>
                        <div style={{ width: '100%', height: '4px', background: 'var(--bg-secondary)', borderRadius: '2px', overflow: 'hidden', margin: '4px 0' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: isPeak ? '#f59e0b' : 'var(--brand-ocean)' }} />
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {h.topCategoryName !== '-' ? h.topCategoryName : 'Rp ' + h.totalRevenue.toLocaleString('id-ID')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Traffic booster recommendation strip */}
              {marketingData.trafficBooster && (
                <div
                  style={{
                    background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.04) 100%)',
                    border: '1px solid rgba(245, 158, 11, 0.25)',
                    borderRadius: 'var(--radius-md)',
                    padding: '14px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    marginTop: '16px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '11px', color: '#d97706', fontWeight: 700, textTransform: 'uppercase' }}>
                      💡 {locale === 'id' ? 'Rekomendasi Promo Jam & Hari Sepi:' : 'Slow Hours & Days Promo Recommendation:'}
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--text-main)', marginTop: '2px', fontWeight: 600 }}>
                      Happy Hour: <strong>{marketingData.trafficBooster.recommendedHappyHour?.suggestedPromoName}</strong> ({marketingData.trafficBooster.recommendedHappyHour?.timeLabel})
                      &bull; {locale === 'id' ? 'Promo Hari Sepi: ' : 'Slow Day Promo: '}<strong>{marketingData.trafficBooster.recommendedSlowDayPromo?.suggestedPromoName}</strong> ({locale === 'id' ? `Hari ${marketingData.trafficBooster.recommendedSlowDayPromo?.dayName}` : marketingData.trafficBooster.recommendedSlowDayPromo?.dayName})
                    </div>
                  </div>
                  <Link href="/promotions" className="btn btn-warning btn-sm">
                    🏷️ {locale === 'id' ? 'Buat Promo Happy Hour →' : 'Create Happy Hour Promo →'}
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: STAFF & CASHIER PRODUCTIVITY SCORECARD */}
          {(activeTab === 'ALL' || activeTab === 'STAFF') && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>👨‍💼</span> {locale === 'id' ? 'Kartu Skor Produktivitas & Up-Selling Kasir (Staff Scorecard)' : 'Cashier Productivity & Up-Selling Scorecard'}
                </h3>
                <span className="badge badge-primary">
                  {staffItems.length} {locale === 'id' ? 'Karyawan Aktif' : 'Active Staff'}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Evaluasi kinerja kasir berdasarkan volume transaksi, total omset yang dihasilkan, rata-rata belanja per struk (AOV), dan keberhasilan up-selling.'
                  : 'Evaluate cashier performance based on transaction volume, total revenue generated, average order value (AOV), and up-selling success.'}
              </p>

              {staffItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  {locale === 'id' ? 'Belum ada data kasir yang tercatat dalam transaksi.' : 'No cashier data recorded in transactions yet.'}
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Nama Kasir / Karyawan' : 'Cashier / Staff Name'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Grade Kinerja' : 'Performance Grade'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Transaksi' : 'Total Transactions'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omset Dihasilkan' : 'Revenue Generated'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rata-rata / Struk (AOV)' : 'Avg / Receipt (AOV)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rata-rata Item / Struk' : 'Avg Items / Receipt'}</th>
                        <th>{locale === 'id' ? 'Produk Paling Banyak Dijual' : 'Top Sold Product'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Diskon Diberikan' : 'Total Discounts Given'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {staffItems.map((s: any, idx: number) => {
                        const isTop = s.performanceGrade === 'A+';
                        const isGood = s.performanceGrade === 'A';

                        return (
                          <tr key={idx} style={{ background: isTop ? 'rgba(16, 185, 129, 0.03)' : undefined }}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--brand-ocean)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '12px' }}>
                                  {s.cashierName?.charAt(0)?.toUpperCase() || 'K'}
                                </div>
                                <div>
                                  <strong>{s.cashierName}</strong>
                                  {isTop && (
                                    <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 700, marginLeft: '6px' }}>
                                      ⭐ {locale === 'id' ? 'Star Up-Seller' : 'Star Up-Seller'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span className={`badge ${isTop ? 'badge-success' : isGood ? 'badge-primary' : 'badge-ghost'}`} style={{ fontWeight: 800 }}>
                                Grade {s.performanceGrade}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{s.orderCount}x {locale === 'id' ? 'order' : 'orders'}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              Rp {s.totalRevenue.toLocaleString('id-ID')}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: isTop ? '#10b981' : 'var(--text-main)' }}>
                              Rp {s.avgOrderValue.toLocaleString('id-ID')}
                            </td>
                            <td style={{ textAlign: 'right' }}>{s.avgItemsPerOrder} pcs</td>
                            <td>
                              <span style={{ fontSize: '12px', color: 'var(--text-main)' }}>{s.topSoldProduct || '-'}</span>
                            </td>
                            <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                              Rp {s.totalDiscountGiven.toLocaleString('id-ID')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: MARKET BASKET ANALYSIS (FREQUENTLY BOUGHT TOGETHER) */}
          {(activeTab === 'ALL' || activeTab === 'BUNDLING') && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🎯</span> {locale === 'id' ? 'Pasangan Produk Sering Dibeli Bersamaan (Market Basket Analysis)' : 'Frequently Bought Together Pairs (Market Basket Analysis)'}
                </h3>
                <Link href="/promotions" className="btn btn-primary btn-sm">
                  ➕ {locale === 'id' ? 'Buat Promo Bundling →' : 'Create Bundling Promo →'}
                </Link>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Pelanggan yang membeli Produk A cenderung membeli Produk B secara bersamaan dalam 1 keranjang. Buat paket bundling promo untuk melipatgandakan nilai belanja.'
                  : 'Customers who buy Product A frequently buy Product B in the same basket. Create bundle promotions to increase basket size.'}
              </p>

              {!marketingData.marketBasketRules || marketingData.marketBasketRules.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  {locale === 'id' ? 'Belum ditemukan pola pasangan produk yang signifikan dalam histori transaksi.' : 'No significant product pairing patterns detected in transaction history yet.'}
                </div>
              ) : (
                <div className="grid-2" style={{ gap: '14px' }}>
                  {marketingData.marketBasketRules.map((m: any, idx: number) => (
                    <div
                      key={idx}
                      style={{
                        background: 'var(--bg-canvas)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '14px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '10px',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <span className="badge badge-primary" style={{ fontSize: '11px' }}>
                            {locale === 'id' ? `Frekuensi: ${m.pairCount}x Transaksi` : `Frequency: ${m.pairCount}x Orders`}
                          </span>
                          <span className="badge badge-success" style={{ fontSize: '11px' }}>
                            {locale === 'id' ? `Keyakinan: ${m.confidencePercent}%` : `Confidence: ${m.confidencePercent}%`}
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>
                          📦 {m.productAName} <span style={{ color: 'var(--brand-ocean)' }}>+</span> {m.productBName}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {locale === 'id' ? 'Harga Normal:' : 'Normal Price:'} Rp {((m.productAPrice || 0) + (m.productBPrice || 0)).toLocaleString('id-ID')}
                        </div>
                      </div>

                      <div
                        style={{
                          background: 'rgba(56, 189, 248, 0.08)',
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px dashed rgba(56, 189, 248, 0.3)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 700 }}>
                            {locale === 'id' ? 'Rekomendasi Harga Paket Bundling:' : 'Recommended Bundle Price:'}
                          </div>
                          <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--color-success)' }}>
                            Rp {(m.recommendedBundlePrice || 0).toLocaleString('id-ID')}{' '}
                            <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>
                              ({locale === 'id' ? `Hemat ${m.estimatedSavingPercent}%` : `Save ${m.estimatedSavingPercent}%`})
                            </span>
                          </div>
                        </div>
                        <Link href={`/promotions?type=BUY_X_GET_Y&code=BUNDLE-${m.productASku || 'PROMO'}`} className="btn btn-secondary btn-xs">
                          🏷️ {locale === 'id' ? 'Buat Promo' : 'Create Promo'}
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 4: RFM CUSTOMER SEGMENTATION */}
          {(activeTab === 'ALL' || activeTab === 'RFM') && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>👥</span> {locale === 'id' ? 'Segmentasi Pelanggan RFM & Strategi Voucher Sasaran' : 'RFM Customer Segmentation & Targeted Voucher Strategy'}
                </h3>
                <span className="badge badge-primary">
                  {marketingData.kpis?.totalCustomers || 0} {locale === 'id' ? 'Total Pelanggan' : 'Total Customers'}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Klasifikasi perilaku belanja pelanggan berdasarkan Recency (waktu terakhir), Frequency (jumlah order), dan Monetary (total belanja).'
                  : 'Classify customer shopping behaviors based on Recency (last visit), Frequency (order count), and Monetary (total spend).'}
              </p>

              {!marketingData.rfmSegments || marketingData.rfmSegments.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  {locale === 'id' ? 'Belum ada data pelanggan untuk dianalisis segmentasi RFM-nya.' : 'No customer data available for RFM segmentation analysis yet.'}
                </div>
              ) : (
                <div className="grid-3" style={{ gap: '14px' }}>
                  {marketingData.rfmSegments.map((rfm: any, idx: number) => {
                    const isChampion = rfm.segment === 'CHAMPIONS';
                    const isAtRisk = rfm.segment === 'AT_RISK' || rfm.segment === 'DORMANT';

                    return (
                      <div
                        key={idx}
                        style={{
                          background: 'var(--bg-canvas)',
                          border: `1px solid ${isChampion ? '#22c55e' : isAtRisk ? '#ef4444' : 'var(--border-subtle)'}`,
                          borderRadius: 'var(--radius-md)',
                          padding: '14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ fontSize: '14px', color: isChampion ? '#16a34a' : isAtRisk ? '#dc2626' : 'var(--brand-ocean)' }}>
                            {rfm.title}
                          </strong>
                          <span className={`badge ${isChampion ? 'badge-success' : isAtRisk ? 'badge-danger' : 'badge-primary'}`}>
                            {rfm.customerCount} {locale === 'id' ? 'Pelanggan' : 'Customers'}
                          </span>
                        </div>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>{rfm.description}</p>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginTop: '4px' }}>
                          {locale === 'id' ? 'Rata-rata Belanja:' : 'Average Spending:'} Rp {(rfm.averageSpending || 0).toLocaleString('id-ID')}
                        </div>
                        <div
                          style={{
                            background: 'var(--bg-card)',
                            padding: '8px 10px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-subtle)',
                            marginTop: '4px',
                          }}
                        >
                          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                            💡 {locale === 'id' ? 'Rekomendasi Aksi:' : 'Recommended Action:'}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-main)', marginTop: '2px' }}>{rfm.recommendedAction}</div>
                          {rfm.suggestedVoucherPrefix && (
                            <div style={{ fontSize: '11px', color: 'var(--color-success)', fontWeight: 700, marginTop: '4px' }}>
                              🎟️ {locale === 'id' ? `Kode Voucher Disarankan: ${rfm.suggestedVoucherPrefix} (${rfm.suggestedDiscountPercent}% OFF)` : `Suggested Voucher Code: ${rfm.suggestedVoucherPrefix} (${rfm.suggestedDiscountPercent}% OFF)`}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{
                            marginTop: '6px',
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            fontWeight: 700,
                          }}
                          onClick={() => {
                            setSelectedRfmSegment(rfm);
                            setSearchCustomerQuery('');
                            setRfmModalPage(1);
                          }}
                        >
                          👥 {locale === 'id' ? `Lihat ${rfm.customerCount} Pelanggan` : `View ${rfm.customerCount} Customers`} →
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SECTION 5: PAYMENT METHOD PREFERENCES */}
          {(activeTab === 'ALL' || activeTab === 'PAYMENTS') && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>💳</span> {locale === 'id' ? 'Analisis Preferensi Metode Pembayaran Pelanggan' : 'Customer Payment Method Preferences Analysis'}
                </h3>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Proporsi channel pembayaran (Tunai, QRIS, Transfer, EDC) untuk evaluasi kemitraan perbankan & promosi cashback.'
                  : 'Payment channel share (Cash, QRIS, Transfer, EDC) for banking partnerships and cashback promo evaluation.'}
              </p>

              {paymentPrefs.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  {locale === 'id' ? 'Belum ada data pembayaran transaksi.' : 'No payment transaction data yet.'}
                </div>
              ) : (
                <div className="grid-3" style={{ gap: '14px' }}>
                  {paymentPrefs.map((p: any, idx: number) => (
                    <div
                      key={idx}
                      style={{
                        background: 'var(--bg-canvas)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        padding: '14px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '14px', color: 'var(--brand-ocean)' }}>{p.paymentMethod}</strong>
                        <span className="badge badge-primary">{p.percentage}%</span>
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', margin: '8px 0 4px' }}>
                        Rp {p.totalAmount.toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {p.transactionCount}x {locale === 'id' ? 'transaksi digunakan' : 'transactions used'}
                      </div>
                      <div style={{ width: '100%', height: '6px', background: 'var(--bg-secondary)', borderRadius: '3px', overflow: 'hidden', marginTop: '8px' }}>
                        <div style={{ width: `${p.percentage}%`, height: '100%', background: 'var(--brand-ocean)' }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 6: DEAD STOCK LIQUIDATION */}
          {(activeTab === 'ALL' || activeTab === 'DEADSTOCK') && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📦</span> {locale === 'id' ? 'Rencana Cuci Gudang Stok Mati (Dead Stock Liquidation)' : 'Dead Stock Liquidation Plan'}
                </h3>
                {marketingData.kpis?.totalStalledCapital > 0 && (
                  <span className="badge badge-danger">
                    {locale === 'id' ? 'Modal Mengendap: Rp ' : 'Tied-Up Capital: Rp '}
                    {marketingData.kpis.totalStalledCapital.toLocaleString('id-ID')}
                  </span>
                )}
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Produk dengan stok tinggi namun tidak ada penjualan dalam 30+ hari terakhir. Lakukan tindakan pencairan modal.'
                  : 'Products with high inventory but zero sales in the last 30+ days. Recommended actions for capital recovery.'}
              </p>

              {deadstockItems.length === 0 ? (
                <div
                  style={{
                    padding: '16px',
                    background: 'rgba(34, 197, 94, 0.08)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid rgba(34, 197, 94, 0.2)',
                    color: '#16a34a',
                    fontSize: '13px',
                    fontWeight: 600,
                  }}
                >
                  ✓ {locale === 'id'
                    ? 'Luar biasa! Tidak ada stok mati atau barang mengendap di gudang Anda. Semua inventaris bergerak lancar.'
                    : 'Awesome! No dead stock or stalled inventory found. All items are moving smoothly.'}
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'SKU & Produk Mengendap' : 'SKU & Stalled Product'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik' : 'Physical Stock'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Modal Mengendap (Rp)' : 'Tied-Up Capital (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Hari Tanpa Penjualan' : 'Days Without Sales'}</th>
                        <th>{locale === 'id' ? 'Tindakan Disarankan' : 'Recommended Action'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Disarankan' : 'Recommended Discount'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deadstockItems.map((d: any, idx: number) => (
                        <tr key={idx}>
                          <td>
                            <strong>{d.productName}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{d.sku || d.productCode}</div>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{d.stockOnHand} pcs</td>
                          <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>
                            Rp {(d.stalledCapital || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{d.daysWithoutSales} {locale === 'id' ? 'hari' : 'days'}</td>
                          <td>
                            <span className="badge badge-warning">
                              {d.recommendedAction === 'CLEARANCE_SALE'
                                ? (locale === 'id' ? '🔥 Obral Diskon Khusus' : '🔥 Clearance Discount Sale')
                                : d.recommendedAction === 'BUY_1_GET_1'
                                ? (locale === 'id' ? '🎁 Promo Beli 1 Gratis 1' : '🎁 Buy 1 Get 1 Free Promo')
                                : (locale === 'id' ? '🤝 Bundling Item Terlaris' : '🤝 Bundle with Top Seller')}
                            </span>
                            {d.heroProductToPair && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {locale === 'id' ? `Pasangkan dengan: ${d.heroProductToPair.name}` : `Pair with: ${d.heroProductToPair.name}`}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-success)' }}>
                            {d.recommendedDiscountPercent}% OFF
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION 7: PROMO ROI EVALUATION */}
          {(activeTab === 'ALL' || activeTab === 'PROMO_ROI') && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📊</span> {locale === 'id' ? 'Evaluasi ROI & Efektivitas Promosi Aktif' : 'Active Promotions ROI & Effectiveness Evaluation'}
                </h3>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {locale === 'id'
                  ? 'Perbandingan total diskon yang diberikan dengan omzet penjualan yang dihasilkan dari promo tersebut.'
                  : 'Comparison of total discounts granted against generated sales revenue from each promotion.'}
              </p>

              {promoRoiItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  {locale === 'id' ? 'Belum ada data penggunaan promosi / kupon voucher pada histori transaksi.' : 'No promo or voucher usage recorded in transaction history yet.'}
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Kode & Nama Promo' : 'Promo Code & Name'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Penggunaan' : 'Total Uses'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Diberikan (Rp)' : 'Discounts Given (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Omzet Dihasilkan (Rp)' : 'Revenue Generated (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'ROI Multiplier' : 'ROI Multiplier'}</th>
                        <th>{locale === 'id' ? 'Status & Saran Aksi' : 'Status & Recommended Action'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {promoRoiItems.map((p: any) => {
                        const isScale = p.statusRecommendation === 'SCALE_UP';
                        const isPause = p.statusRecommendation === 'PAUSE_OR_REVISE';

                        return (
                          <tr key={p.id}>
                            <td>
                              <strong>{p.name}</strong>
                              <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>{p.code}</div>
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{p.usageCount}x</td>
                            <td style={{ textAlign: 'right', color: '#dc2626' }}>Rp {(p.totalDiscountGiven || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', color: '#16a34a', fontWeight: 700 }}>Rp {(p.salesGenerated || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', fontWeight: 800 }}>
                              <span className={`badge ${isScale ? 'badge-success' : isPause ? 'badge-danger' : 'badge-warning'}`}>
                                {p.roiMultiplier ? `${p.roiMultiplier.toFixed(1)}x ROI` : '-'}
                              </span>
                            </td>
                            <td>
                              <div style={{ fontWeight: 700, color: isScale ? '#16a34a' : isPause ? '#dc2626' : '#ca8a04' }}>
                                {isScale ? (locale === 'id' ? '🚀 Tingkatkan Kuota / Banner' : '🚀 Scale Up Quota / Banners') : isPause ? (locale === 'id' ? '⚠️ Evaluasi Ulang Syarat' : '⚠️ Revise Terms & Conditions') : (locale === 'id' ? '⚙️ Berjalan Baik' : '⚙️ Performing Well')}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{p.advice}</div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* Customer RFM Segment Detail Modal */}
      <ModalPortal isOpen={!!selectedRfmSegment} onClose={() => setSelectedRfmSegment(null)} zIndex={90000}>
        {selectedRfmSegment && (
          <div
            className="card"
            style={{
              maxWidth: '920px',
              width: '100%',
              maxHeight: 'calc(100vh - 48px)',
              overflowY: 'auto',
              padding: '24px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
              background: 'var(--bg-surface)',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid var(--border-subtle)',
              margin: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '16px',
                marginBottom: '16px',
                gap: '12px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>👥</span> {selectedRfmSegment.title}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
                  {selectedRfmSegment.description}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedRfmSegment(null)}
                style={{ fontSize: '18px', padding: '6px 10px', borderRadius: 'var(--radius-md)' }}
                title={locale === 'id' ? 'Tutup Popup (Esc)' : 'Close Popup (Esc)'}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Recommendation action strip */}
              <div
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '14px 16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    💡 {locale === 'id' ? 'Rekomendasi Tindakan Strategis:' : 'Strategic Recommended Action:'}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-main)', marginTop: '3px', fontWeight: 500 }}>
                    {selectedRfmSegment.recommendedAction}
                  </div>
                </div>
                {selectedRfmSegment.suggestedVoucherPrefix && (
                  <Link
                    href={`/promotions?type=VOUCHER&code=${selectedRfmSegment.suggestedVoucherPrefix}`}
                    className="btn btn-primary btn-sm"
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    🎟️ {locale === 'id' ? `Buat Voucher ${selectedRfmSegment.suggestedVoucherPrefix} (${selectedRfmSegment.suggestedDiscountPercent}% OFF)` : `Create Voucher ${selectedRfmSegment.suggestedVoucherPrefix} (${selectedRfmSegment.suggestedDiscountPercent}% OFF)`}
                  </Link>
                )}
              </div>

              {/* Search filter bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? '🔍 Cari nama, kode, atau no. telepon pelanggan...' : '🔍 Search customer name, code, or phone number...'}
                  value={searchCustomerQuery}
                  onChange={(e) => {
                    setSearchCustomerQuery(e.target.value);
                    setRfmModalPage(1);
                  }}
                  style={{ width: '340px', height: '38px' }}
                  autoFocus
                />
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {locale === 'id'
                    ? `Menampilkan ${filteredCustomers.length} dari ${selectedRfmSegment.customers?.length || 0} pelanggan`
                    : `Showing ${filteredCustomers.length} of ${selectedRfmSegment.customers?.length || 0} customers`}
                </div>
              </div>

              {/* Customers Table */}
              <div className="table-responsive" style={{ maxHeight: '380px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                <table className="data-table" style={{ fontSize: '13px', width: '100%', margin: 0 }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Kode & Nama Pelanggan' : 'Customer Code & Name'}</th>
                      <th>{locale === 'id' ? 'Kontak / WhatsApp' : 'Contact / WhatsApp'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Belanja' : 'Total Spent'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Total Order' : 'Total Orders'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Terakhir Belanja' : 'Last Purchase'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedModalCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {searchCustomerQuery
                            ? (locale === 'id' ? 'Tidak ada pelanggan yang cocok dengan pencarian.' : 'No customers match your search.')
                            : (locale === 'id' ? 'Belum ada data pelanggan di segmen ini.' : 'No customer data in this segment.')}
                        </td>
                      </tr>
                    ) : (
                      paginatedModalCustomers.map((c: any) => {
                        const cleanPhone = c.phone ? c.phone.replace(/[^0-9]/g, '') : '';
                        const waNumber = cleanPhone.startsWith('0')
                          ? '62' + cleanPhone.slice(1)
                          : cleanPhone;
                        const waMessage = encodeURIComponent(
                          locale === 'id'
                            ? `Halo Kak ${c.name}, terima kasih telah berbelanja di toko kami! Kami ada penawaran/voucher spesial (${selectedRfmSegment.suggestedVoucherPrefix}) diskon ${selectedRfmSegment.suggestedDiscountPercent}% khusus untuk Anda.`
                            : `Hello ${c.name}, thank you for shopping with us! We have a special voucher offer (${selectedRfmSegment.suggestedVoucherPrefix}) with ${selectedRfmSegment.suggestedDiscountPercent}% OFF just for you.`
                        );

                        return (
                          <tr key={c.id}>
                            <td>
                              <strong>{c.name}</strong>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                {c.code || '-'}
                              </div>
                            </td>
                            <td>
                              {c.phone ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span>{c.phone}</span>
                                  <a
                                    href={`https://wa.me/${waNumber}?text=${waMessage}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="badge badge-success"
                                    style={{ textDecoration: 'none', fontSize: '11px', padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}
                                    title={locale === 'id' ? 'Hubungi langsung via WhatsApp' : 'Contact directly via WhatsApp'}
                                  >
                                    💬 WA
                                  </a>
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>-</span>
                              )}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              Rp {(c.totalSpent || 0).toLocaleString('id-ID')}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span className="badge badge-ghost">{c.orderCount || 0}x</span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              {c.daysSinceLastPurchase === 999
                                ? (locale === 'id' ? 'Belum pernah' : 'Never')
                                : c.daysSinceLastPurchase === 0
                                ? (locale === 'id' ? 'Hari ini' : 'Today')
                                : (locale === 'id' ? `${c.daysSinceLastPurchase} hari lalu` : `${c.daysSinceLastPurchase} days ago`)}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <Link
                                href={`/contacts/customers?search=${encodeURIComponent(c.name)}`}
                                className="btn btn-ghost btn-xs"
                                target="_blank"
                                title={locale === 'id' ? 'Lihat profil pelanggan di master data' : 'View customer profile in master data'}
                              >
                                👤 {locale === 'id' ? 'Profil' : 'Profile'}
                              </Link>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Modal Pagination */}
              {totalModalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {locale === 'id' ? `Halaman ${rfmModalPage} dari ${totalModalPages}` : `Page ${rfmModalPage} of ${totalModalPages}`}
                  </span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={rfmModalPage <= 1}
                      onClick={() => setRfmModalPage((p) => Math.max(1, p - 1))}
                    >
                      {locale === 'id' ? '← Sebelumnya' : '← Previous'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      disabled={rfmModalPage >= totalModalPages}
                      onClick={() => setRfmModalPage((p) => Math.min(totalModalPages, p + 1))}
                    >
                      {locale === 'id' ? 'Selanjutnya →' : 'Next →'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedRfmSegment(null)}
              >
                {locale === 'id' ? 'Tutup Popup' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
