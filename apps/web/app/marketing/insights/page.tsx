'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { getApiUrl, getAuthHeaders } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';

type InsightTab = 'ALL' | 'CSAT_INSIGHTS' | 'PRODUCT_MATRIX' | 'BUNDLING' | 'RFM' | 'HOURLY' | 'STAFF' | 'PAYMENTS' | 'DEADSTOCK' | 'PROMO_ROI';

export default function MarketingInsightsPage() {
  const { locale } = useI18n();
  const [loading, setLoading] = useState(true);
  const [marketingData, setMarketingData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<InsightTab>('ALL');
  const [selectedRfmSegment, setSelectedRfmSegment] = useState<any | null>(null);
  const [searchCustomerQuery, setSearchCustomerQuery] = useState('');
  const [selectedMatrixQuadrant, setSelectedMatrixQuadrant] = useState<'ALL' | 'STARS' | 'PLOWHORSES' | 'PUZZLES' | 'DOGS'>('ALL');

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
      }
    } catch (e) {
      console.error('Failed to load marketing insights:', e);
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
    const rows: (string | number)[][] = [];
    rows.push(['Kategori Analisis', 'Rekomendasi / Item', 'Detail Target', 'Tindakan Disarankan', 'Proyeksi Hemat / Metrik']);

    // CSAT Insights Export
    if (csatData && csatData.hasData) {
      (csatData.cashierLeaderboard || []).forEach((c: any) => {
        rows.push(['CSAT Kasir', c.cashierName, `Skor Rata-rata: ${c.avgCsat}/5 (${c.ratedCount} ulasan)`, `Kekuatan Utama: ${c.topTag}`, `Bintang 5: ${c.fiveStarRate}%`]);
      });
    }

    // Product Matrix Export
    if (productMatrix && productMatrix.hasData) {
      ['stars', 'plowhorses', 'puzzles', 'dogs'].forEach((quadKey) => {
        (productMatrix[quadKey] || []).forEach((p: any) => {
          rows.push([`Matriks Produk: ${p.quadrant}`, p.name, `Terjual: ${p.totalQty} pcs (Omset: Rp ${p.totalRevenue.toLocaleString('id-ID')})`, p.strategy, `Margin: ${p.marginPercent}% (Laba: Rp ${p.grossProfit.toLocaleString('id-ID')})`]);
        });
      });
    }

    (marketingData.marketBasketRules || []).forEach((m: any) => {
      rows.push(['Frequently Bought Together', `${m.productAName} + ${m.productBName}`, `Frekuensi dibeli bersama: ${m.pairCount}x`, 'Buat Promo Bundle Hemat', `Estimasi diskon: ${m.estimatedSavingPercent}%`]);
    });

    deadstockItems.forEach((d: any) => {
      rows.push(['Dead Stock Liquidation', d.productName, `Stok: ${d.stockOnHand} pcs (Modal: Rp ${(d.stalledCapital || 0).toLocaleString('id-ID')})`, d.recommendedAction, `Diskon: ${d.recommendedDiscountPercent}%`]);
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
        'Kinerja Kasir & Up-Selling',
        s.cashierName,
        `Transaksi: ${s.orderCount}x | Omset: Rp ${s.totalRevenue.toLocaleString('id-ID')}`,
        `Grade: ${s.performanceGrade} | Rata-rata per Struk: Rp ${s.avgOrderValue.toLocaleString('id-ID')}`,
        `Produk Top: ${s.topSoldProduct || '-'}`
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

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Page Header */}
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💡</span> Rekomendasi Marketing &amp; Business Insights
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            Intelijen bisnis berbasis transaksi: Market Basket Bundling, RFM Pelanggan, Jam Ramai, Kinerja Kasir &amp; ROI Promo
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" onClick={loadInsights} className="btn btn-secondary">
            🔄 Refresh Analisis
          </button>
          <Link href="/reports" className="btn btn-secondary">
            📊 Pusat Laporan →
          </Link>
          <button type="button" onClick={handleExportCsv} className="btn btn-primary">
            📥 Export CSV
          </button>
        </div>
      </div>

      {/* Hero Banner & KPI Summary Cards */}
      {marketingData?.kpis && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '20px' }}>
          <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--brand-ocean)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Omset Transaksi (90 Hari)</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
              Rp {(marketingData.kpis.totalRevenue90d || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Dari {marketingData.kpis.totalOrders90d || 0} transaksi berhasil
            </div>
          </div>

          <div className="card" style={{ padding: '16px', borderLeft: '4px solid #10b981' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Rata-rata Nilai Belanja (AOV)</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
              Rp {(marketingData.kpis.avgOrderValue || 0).toLocaleString('id-ID')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Basket: ~{marketingData.kpis.avgBasketSize || 0} pcs / keranjang
            </div>
          </div>

          <div className="card" style={{ padding: '16px', borderLeft: '4px solid #8b5cf6' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Tingkat Retensi Pelanggan</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#8b5cf6', marginTop: '4px' }}>
              {(marketingData.kpis.retentionRate || 0)}%
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Pelanggan Loyal &amp; Juara (RFM)
            </div>
          </div>

          {hourlyCategory?.peakHour && (
            <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Jam Puncak Belanja (Peak Hour)</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#f59e0b', marginTop: '4px' }}>
                {hourlyCategory.peakHour.hourLabel}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {hourlyCategory.peakHour.orderCount} transaksi (Rp {hourlyCategory.peakHour.totalRevenue.toLocaleString('id-ID')})
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '12px', marginBottom: '16px' }}>
        {[
          { key: 'ALL', label: '🌟 Semua Analisis' },
          { key: 'CSAT_INSIGHTS', label: '⭐ Kepuasan Pelanggan (CSAT)' },
          { key: 'PRODUCT_MATRIX', label: '📊 Matriks Produk 4-Kuadran' },
          { key: 'HOURLY', label: '⏰ Jam Ramai & Kategori' },
          { key: 'STAFF', label: '👨‍💼 Kinerja & Up-Selling Kasir' },
          { key: 'BUNDLING', label: '🎯 Bundling Produk (Market Basket)' },
          { key: 'RFM', label: '👥 Segmentasi Pelanggan (RFM)' },
          { key: 'PAYMENTS', label: '💳 Preferensi Pembayaran' },
          { key: 'DEADSTOCK', label: '📦 Cuci Gudang Stok Mati' },
          { key: 'PROMO_ROI', label: '📈 Evaluasi ROI Promo' },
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
          <div style={{ fontWeight: 600 }}>Memuat analisis intelijen transaksi...</div>
          <div style={{ fontSize: '13px', marginTop: '4px' }}>Algoritma sedang memproses data transaksi Anda</div>
        </div>
      ) : !marketingData ? (
        <div className="card" style={{ padding: '64px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>📭</div>
          <div style={{ fontWeight: 600 }}>Belum ada data transaksi yang cukup</div>
          <div style={{ fontSize: '13px', marginTop: '4px' }}>
            Lakukan transaksi di POS kasir untuk melihat rekomendasi &amp; analitik otomatis.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* SECTION: CSAT & CUSTOMER EXPERIENCE INTELLIGENCE */}
          {(activeTab === 'ALL' || activeTab === 'CSAT_INSIGHTS') && (
            <div className="card" style={{ padding: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '8px' }}>
                <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>⭐</span> Intelijen Kepuasan Pelanggan &amp; Mutu Pelayanan Kasir (CSAT)
                </h3>
                {csatData?.hasData && (
                  <span className="badge badge-warning" style={{ fontSize: '12px', padding: '4px 12px', fontWeight: 800 }}>
                    ⭐ Skor CSAT: {csatData.averageCsat} / 5.0 ({csatData.totalRatings} ulasan)
                  </span>
                )}
              </div>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '18px', lineHeight: 1.5 }}>
                Analisis kepuasan pelanggan secara per kasir dan sentimen pelayanan, beserta korelasi nilai belanja pelanggan yang puas.
              </p>

              {!csatData || !csatData.hasData ? (
                <div style={{ padding: '32px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border-subtle)' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>⭐</div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>Belum ada data rating kepuasan yang terkumpul</div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    Pastikan pengaturan rating outlet diaktifkan dan pelanggan mengisi rating di layar kedua saat pembayaran selesai.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  {/* CSAT Metric Cards */}
                  <div className="grid-4" style={{ gap: '12px' }}>
                    <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Rata-rata Skor Bintang</div>
                      <div style={{ fontSize: '24px', fontWeight: 900, color: '#f59e0b', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                        ⭐ {csatData.averageCsat} <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>/ 5.0</span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Dari {csatData.totalRatings} transaksi dinilai
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Tingkat Bintang 5 (Delight)</div>
                      <div style={{ fontSize: '24px', fontWeight: 900, color: 'var(--color-success)', marginTop: '4px' }}>
                        {csatData.fiveStarRate}%
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Sangat puas dengan pelayanan
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Belanja Pelanggan Puas</div>
                      <div style={{ fontSize: '20px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                        Rp {csatData.basketSizeComparison?.highCsatAvgSpending?.toLocaleString('id-ID') || 0}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--color-success)', marginTop: '2px', fontWeight: 600 }}>
                        {csatData.basketSizeComparison?.upliftPercent > 0
                          ? `+${csatData.basketSizeComparison.upliftPercent}% vs pelanggan netral`
                          : 'Rata-rata per struk belanja'}
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Faktor Paling Disukai</div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', marginTop: '8px' }}>
                        {csatData.tagBreakdown?.[0]?.tag || 'Pelayanan Standar'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {csatData.tagBreakdown?.[0]?.count || 0} suara ({csatData.tagBreakdown?.[0]?.percent || 0}%)
                      </div>
                    </div>
                  </div>

                  {/* Cashier Leaderboard & Sentiment Tag Breakdown */}
                  <div className="grid-2" style={{ gap: '16px' }}>
                    {/* Cashier Leaderboard */}
                    <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                      <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>🏆</span> Peringkat Kinerja &amp; Kepuasan Staf Kasir:
                      </h4>
                      <div style={{ overflowX: 'auto' }}>
                        <table className="data-table" style={{ margin: 0, fontSize: '12px' }}>
                          <thead>
                            <tr>
                              <th>Kasir</th>
                              <th style={{ textAlign: 'center' }}>Total Rating</th>
                              <th style={{ textAlign: 'center' }}>Skor CSAT</th>
                              <th style={{ textAlign: 'center' }}>Bintang 5</th>
                              <th>Kekuatan Utama</th>
                            </tr>
                          </thead>
                          <tbody>
                            {csatData.cashierLeaderboard?.map((c: any, cIdx: number) => (
                              <tr key={c.cashierId || cIdx}>
                                <td>
                                  <strong>{c.cashierName}</strong>
                                  {cIdx === 0 && <span className="badge badge-warning" style={{ marginLeft: '6px', fontSize: '10px' }}>👑 Juara Pelayanan</span>}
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
                        <span>💬</span> Faktor &amp; Sentimen Pendorong Kepuasan:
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
                            💡 Rekomendasi Peningkatan Mutu:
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
                  <span>📊</span> Matriks Portofolio Produk 4-Kuadran (Product Portfolio Matrix)
                </h3>
                {productMatrix?.hasData && (
                  <span className="badge badge-primary" style={{ fontSize: '12px', padding: '4px 12px' }}>
                    Ambang Batas: ~{productMatrix.summary?.avgVolume} pcs / {productMatrix.summary?.avgMargin}% Margin
                  </span>
                )}
              </div>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '18px', lineHeight: 1.5 }}>
                Klasifikasi produk berdasarkan volume penjualan vs persentase margin keuntungan untuk menentukan strategi pricing, promosi, dan restock.
              </p>

              {!productMatrix || !productMatrix.hasData ? (
                <div style={{ padding: '32px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border-subtle)' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>📦</div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>Belum ada data penjualan produk yang memadai</div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    Lakukan penjualan barang melalui POS kasir untuk menghitung matriks kuadran produk.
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
                        <span className="badge badge-success" style={{ fontWeight: 800 }}>{productMatrix.summary?.starsCount || 0} Produk</span>
                      </div>
                      <strong style={{ fontSize: '14px', color: '#22c55e', display: 'block' }}>STARS (Bintang)</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>Volume Tinggi • Margin Tinggi</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>Produk unggulan: Jaga ketersediaan stok &amp; prioritaskan di rak depan/etalase.</em>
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
                        <span className="badge badge-primary" style={{ fontWeight: 800 }}>{productMatrix.summary?.plowhorsesCount || 0} Produk</span>
                      </div>
                      <strong style={{ fontSize: '14px', color: 'var(--brand-ocean)', display: 'block' }}>PLOWHORSES (Penarik Omset)</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>Volume Tinggi • Margin Tipis</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>Penarik traffic: Jadikan pemicu bundle atau naikkan harga sedikit secara bertahap.</em>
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
                        <span className="badge badge-warning" style={{ fontWeight: 800 }}>{productMatrix.summary?.puzzlesCount || 0} Produk</span>
                      </div>
                      <strong style={{ fontSize: '14px', color: '#f59e0b', display: 'block' }}>PUZZLES (Potensial Laba)</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>Volume Rendah • Margin Tinggi</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>Potensi tinggi: Pasang diskon bundling atau upselling kasir untuk genjot volume.</em>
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
                        <span className="badge badge-danger" style={{ fontWeight: 800 }}>{productMatrix.summary?.dogsCount || 0} Produk</span>
                      </div>
                      <strong style={{ fontSize: '14px', color: '#ef4444', display: 'block' }}>DOGS (Performa Rendah)</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0' }}>Volume Rendah • Margin Tipis</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '8px', lineHeight: 1.4 }}>
                        🎯 <em>Evaluasi: Lakukan cuci gudang (clearance) dan pertimbangkan stop order SKU ini.</em>
                      </div>
                    </div>
                  </div>

                  {/* Quadrant Products Table */}
                  <div style={{ background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                      <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                        📋 Daftar Produk per Kuadran:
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
                            {q === 'ALL' ? 'Semua Kuadran' : q}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                      <table className="data-table" style={{ margin: 0, fontSize: '12px' }}>
                        <thead>
                          <tr>
                            <th>Produk &amp; Kategori</th>
                            <th>Kuadran</th>
                            <th style={{ textAlign: 'right' }}>Terjual (Pcs)</th>
                            <th style={{ textAlign: 'right' }}>Total Omset</th>
                            <th style={{ textAlign: 'right' }}>Laba Kotor (Rp)</th>
                            <th style={{ textAlign: 'center' }}>Margin %</th>
                            <th>Rekomendasi Tindakan</th>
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
                                    Tidak ada produk di kuadran yang dipilih.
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

          {/* SECTION 1: HOURLY & CATEGORY TRAFFIC (JAM RAMAI & KATEGORI) */}
          {(activeTab === 'ALL' || activeTab === 'HOURLY') && hourlyCategory && (
            <div className="card" style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>⏰</span> Analisis Jam Ramai &amp; Kategori Produk Paling Diminati
                </h3>
                <span className="badge badge-warning" style={{ fontSize: '12px', padding: '4px 10px' }}>
                  🔥 Puncak Transaksi: {hourlyCategory.peakHour.hourLabel}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Distribusi waktu belanja pelanggan berdasarkan jam dan preferensi kategori per rentang waktu (pagi, siang, sore, malam).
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
                      <span className="badge badge-primary">{slot.revenuePercent}% Omset</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', margin: '4px 0' }}>
                      <span>Total Transaksi: <strong>{slot.orderCount} struk</strong></span>
                      <span style={{ fontWeight: 700, color: 'var(--color-success)' }}>Rp {slot.totalRevenue.toLocaleString('id-ID')}</span>
                    </div>

                    <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '8px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '4px' }}>
                        🏆 Top Kategori Paling Laku:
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
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Belum ada data kategori</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Hourly Heatmap Progress Bars */}
              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px' }}>
                  📊 Grafik Distribusi Transaksi 24 Jam:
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
                          {h.orderCount} order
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
                      💡 Rekomendasi Promo Jam &amp; Hari Sepi:
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--text-main)', marginTop: '2px', fontWeight: 600 }}>
                      Happy Hour: <strong>{marketingData.trafficBooster.recommendedHappyHour?.suggestedPromoName}</strong> ({marketingData.trafficBooster.recommendedHappyHour?.timeLabel})
                      &bull; Promo Hari Sepi: <strong>{marketingData.trafficBooster.recommendedSlowDayPromo?.suggestedPromoName}</strong> (Hari {marketingData.trafficBooster.recommendedSlowDayPromo?.dayName})
                    </div>
                  </div>
                  <Link href="/promotions" className="btn btn-warning btn-sm">
                    🏷️ Buat Promo Happy Hour →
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
                  <span>👨‍💼</span> Kartu Skor Produktivitas &amp; Up-Selling Kasir (Staff Scorecard)
                </h3>
                <span className="badge badge-primary">
                  {staffItems.length} Karyawan Aktif
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Evaluasi kinerja kasir berdasarkan volume transaksi, total omset yang dihasilkan, rata-rata belanja per struk (AOV), dan keberhasilan up-selling.
              </p>

              {staffItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  Belum ada data kasir yang tercatat dalam transaksi.
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>Nama Kasir / Karyawan</th>
                        <th style={{ textAlign: 'center' }}>Grade Kinerja</th>
                        <th style={{ textAlign: 'right' }}>Total Transaksi</th>
                        <th style={{ textAlign: 'right' }}>Total Omset Dihasilkan</th>
                        <th style={{ textAlign: 'right' }}>Rata-rata / Struk (AOV)</th>
                        <th style={{ textAlign: 'right' }}>Rata-rata Item / Struk</th>
                        <th>Produk Paling Banyak Dijual</th>
                        <th style={{ textAlign: 'right' }}>Total Diskon Diberikan</th>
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
                                      ⭐ Star Up-Seller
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
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{s.orderCount}x order</td>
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
                  <span>🎯</span> Pasangan Produk Sering Dibeli Bersamaan (Market Basket Analysis)
                </h3>
                <Link href="/promotions" className="btn btn-primary btn-sm">
                  ➕ Buat Promo Bundling →
                </Link>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Pelanggan yang membeli Produk A cenderung membeli Produk B secara bersamaan dalam 1 keranjang. Buat paket bundling promo untuk melipatgandakan nilai belanja.
              </p>

              {!marketingData.marketBasketRules || marketingData.marketBasketRules.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  Belum ditemukan pola pasangan produk yang signifikan dalam histori transaksi.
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
                            Frekuensi: {m.pairCount}x Transaksi
                          </span>
                          <span className="badge badge-success" style={{ fontSize: '11px' }}>
                            Keyakinan: {m.confidencePercent}%
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)' }}>
                          📦 {m.productAName} <span style={{ color: 'var(--brand-ocean)' }}>+</span> {m.productBName}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          Harga Normal: Rp {((m.productAPrice || 0) + (m.productBPrice || 0)).toLocaleString('id-ID')}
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
                          <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 700 }}>Rekomendasi Harga Paket Bundling:</div>
                          <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--color-success)' }}>
                            Rp {(m.recommendedBundlePrice || 0).toLocaleString('id-ID')}{' '}
                            <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>(Hemat {m.estimatedSavingPercent}%)</span>
                          </div>
                        </div>
                        <Link href={`/promotions?type=BUY_X_GET_Y&code=BUNDLE-${m.productASku || 'PROMO'}`} className="btn btn-secondary btn-xs">
                          🏷️ Buat Promo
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
                  <span>👥</span> Segmentasi Pelanggan RFM &amp; Strategi Voucher Sasaran
                </h3>
                <span className="badge badge-primary">
                  {marketingData.kpis?.totalCustomers || 0} Total Pelanggan
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Klasifikasi perilaku belanja pelanggan berdasarkan Recency (waktu terakhir), Frequency (jumlah order), dan Monetary (total belanja).
              </p>

              {!marketingData.rfmSegments || marketingData.rfmSegments.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  Belum ada data pelanggan untuk dianalisis segmentasi RFM-nya.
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
                            {rfm.customerCount} Pelanggan
                          </span>
                        </div>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>{rfm.description}</p>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginTop: '4px' }}>
                          Rata-rata Belanja: Rp {(rfm.averageSpending || 0).toLocaleString('id-ID')}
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
                          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)' }}>💡 Rekomendasi Aksi:</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-main)', marginTop: '2px' }}>{rfm.recommendedAction}</div>
                          {rfm.suggestedVoucherPrefix && (
                            <div style={{ fontSize: '11px', color: 'var(--color-success)', fontWeight: 700, marginTop: '4px' }}>
                              🎟️ Kode Voucher Disarankan: {rfm.suggestedVoucherPrefix} ({rfm.suggestedDiscountPercent}% OFF)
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
                  <span>💳</span> Analisis Preferensi Metode Pembayaran Pelanggan
                </h3>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Proporsi channel pembayaran (Tunai, QRIS, Transfer, EDC) untuk evaluasi kemitraan perbankan &amp; promosi cashback.
              </p>

              {paymentPrefs.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  Belum ada data pembayaran transaksi.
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
                        {p.transactionCount}x transaksi digunakan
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
                  <span>📦</span> Rencana Cuci Gudang Stok Mati (Dead Stock Liquidation)
                </h3>
                {marketingData.kpis?.totalStalledCapital > 0 && (
                  <span className="badge badge-danger">
                    Modal Mengendap: Rp {marketingData.kpis.totalStalledCapital.toLocaleString('id-ID')}
                  </span>
                )}
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Produk dengan stok tinggi namun tidak ada penjualan dalam 30+ hari terakhir. Lakukan tindakan pencairan modal.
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
                  ✓ Luar biasa! Tidak ada stok mati atau barang mengendap di gudang Anda. Semua inventaris bergerak lancar.
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>SKU &amp; Produk Mengendap</th>
                        <th style={{ textAlign: 'right' }}>Stok Fisik</th>
                        <th style={{ textAlign: 'right' }}>Modal Mengendap (Rp)</th>
                        <th style={{ textAlign: 'right' }}>Hari Tanpa Penjualan</th>
                        <th>Tindakan Disarankan</th>
                        <th style={{ textAlign: 'right' }}>Diskon Disarankan</th>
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
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{d.daysWithoutSales} hari</td>
                          <td>
                            <span className="badge badge-warning">
                              {d.recommendedAction === 'CLEARANCE_SALE'
                                ? '🔥 Obral Diskon Khusus'
                                : d.recommendedAction === 'BUY_1_GET_1'
                                ? '🎁 Promo Beli 1 Gratis 1'
                                : '🤝 Bundling Item Terlaris'}
                            </span>
                            {d.heroProductToPair && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                Pasangkan dengan: {d.heroProductToPair.name}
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
                  <span>📊</span> Evaluasi ROI &amp; Efektivitas Promosi Aktif
                </h3>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Perbandingan total diskon yang diberikan dengan omzet penjualan yang dihasilkan dari promo tersebut.
              </p>

              {promoRoiItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-md)' }}>
                  Belum ada data penggunaan promosi / kupon voucher pada histori transaksi.
                </div>
              ) : (
                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>Kode &amp; Nama Promo</th>
                        <th style={{ textAlign: 'right' }}>Total Penggunaan</th>
                        <th style={{ textAlign: 'right' }}>Diskon Diberikan (Rp)</th>
                        <th style={{ textAlign: 'right' }}>Omzet Dihasilkan (Rp)</th>
                        <th style={{ textAlign: 'right' }}>ROI Multiplier</th>
                        <th>Status &amp; Saran Aksi</th>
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
                                {isScale ? '🚀 Tingkatkan Kuota / Banner' : isPause ? '⚠️ Evaluasi Ulang Syarat' : '⚙️ Berjalan Baik'}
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
                title="Tutup Popup (Esc)"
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
                    💡 Rekomendasi Tindakan Strategis:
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
                    🎟️ Buat Voucher {selectedRfmSegment.suggestedVoucherPrefix} ({selectedRfmSegment.suggestedDiscountPercent}% OFF)
                  </Link>
                )}
              </div>

              {/* Search filter bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="🔍 Cari nama, kode, atau no. telepon pelanggan..."
                  value={searchCustomerQuery}
                  onChange={(e) => setSearchCustomerQuery(e.target.value)}
                  style={{ width: '340px', height: '38px' }}
                  autoFocus
                />
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  Menampilkan <strong style={{ color: 'var(--text-main)' }}>{filteredCustomers.length}</strong> dari {selectedRfmSegment.customers?.length || 0} pelanggan
                </div>
              </div>

              {/* Customers Table */}
              <div className="table-responsive" style={{ maxHeight: '380px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                <table className="data-table" style={{ fontSize: '13px', width: '100%', margin: 0 }}>
                  <thead>
                    <tr>
                      <th>Kode &amp; Nama Pelanggan</th>
                      <th>Kontak / WhatsApp</th>
                      <th style={{ textAlign: 'right' }}>Total Belanja</th>
                      <th style={{ textAlign: 'center' }}>Total Order</th>
                      <th style={{ textAlign: 'right' }}>Terakhir Belanja</th>
                      <th style={{ textAlign: 'center' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {searchCustomerQuery ? 'Tidak ada pelanggan yang cocok dengan pencarian.' : 'Belum ada data pelanggan di segmen ini.'}
                        </td>
                      </tr>
                    ) : (
                      filteredCustomers.map((c: any) => {
                        const cleanPhone = c.phone ? c.phone.replace(/[^0-9]/g, '') : '';
                        const waNumber = cleanPhone.startsWith('0')
                          ? '62' + cleanPhone.slice(1)
                          : cleanPhone;
                        const waMessage = encodeURIComponent(
                          `Halo Kak ${c.name}, terima kasih telah berbelanja di toko kami! Kami ada penawaran/voucher spesial (${selectedRfmSegment.suggestedVoucherPrefix}) diskon ${selectedRfmSegment.suggestedDiscountPercent}% khusus untuk Anda.`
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
                                    title="Hubungi langsung via WhatsApp"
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
                                ? 'Belum pernah'
                                : c.daysSinceLastPurchase === 0
                                ? 'Hari ini'
                                : `${c.daysSinceLastPurchase} hari lalu`}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <Link
                                href={`/contacts/customers?search=${encodeURIComponent(c.name)}`}
                                className="btn btn-ghost btn-xs"
                                target="_blank"
                                title="Lihat profil pelanggan di master data"
                              >
                                👤 Profil
                              </Link>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedRfmSegment(null)}
              >
                Tutup Popup
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
