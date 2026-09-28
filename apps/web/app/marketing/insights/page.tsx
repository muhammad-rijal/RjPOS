'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { getApiUrl, getAuthHeaders } from '@/lib/api';

export default function MarketingInsightsPage() {
  const [loading, setLoading] = useState(true);
  const [marketingData, setMarketingData] = useState<any | null>(null);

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

  const handleExportCsv = () => {
    if (!marketingData) return;
    const rows: (string | number)[][] = [];
    rows.push(['Kategori Analisis', 'Rekomendasi / Item', 'Detail Target', 'Tindakan Disarankan', 'Proyeksi Hemat / Diskon']);
    (marketingData.marketBasketRules || []).forEach((m: any) => {
      rows.push(['Frequently Bought Together', `${m.productAName} + ${m.productBName}`, `Frekuensi dibeli bersama: ${m.pairCount}x`, 'Buat Promo Bundle Hemat', `Estimasi diskon: ${m.estimatedSavingPercent}%`]);
    });
    (marketingData.deadstock || []).forEach((d: any) => {
      rows.push(['Dead Stock Liquidation', d.productName, `Stok: ${d.stockOnHand} pcs (Modal mengendap: Rp ${(d.stalledCapital || 0).toLocaleString('id-ID')})`, d.recommendedAction, `Diskon disarankan: ${d.recommendedDiscountPercent}%`]);
    });
    if (rows.length <= 1) return;
    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Marketing_Insights_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Page Header */}
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💡</span> Rekomendasi Marketing &amp; Insights
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            Analisis cerdas berbasis data transaksi: Market Basket, RFM, Dead Stock &amp; ROI Promo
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

      {/* Hero Banner */}
      <div
        style={{
          background: 'linear-gradient(135deg, rgba(2, 132, 199, 0.12) 0%, rgba(3, 105, 161, 0.08) 100%)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          borderRadius: 'var(--radius-lg)',
          padding: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💡</span> Marketing Intelligence &amp; Recommendations
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
            Rekomendasi otomatis berbasis analisis algoritma transaksi, pola pembelian bersama (Market Basket), segmentasi RFM pelanggan, dan valuasi stok mati.
          </p>
        </div>
        <Link href="/promotions" className="btn btn-primary btn-sm" style={{ whiteSpace: 'nowrap' }}>
          ➕ Buat Promosi Baru →
        </Link>
      </div>

      {/* Content */}
      {loading ? (
        <div className="card" style={{ padding: '64px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>⏳</div>
          <div style={{ fontWeight: 600 }}>Memuat analisis intelijen marketing...</div>
          <div style={{ fontSize: '13px', marginTop: '4px' }}>Mohon tunggu, algoritma sedang menganalisis data transaksi Anda</div>
        </div>
      ) : !marketingData ? (
        <div className="card" style={{ padding: '64px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>📭</div>
          <div style={{ fontWeight: 600 }}>Belum ada data yang cukup</div>
          <div style={{ fontSize: '13px', marginTop: '4px' }}>
            Diperlukan minimal beberapa transaksi untuk menghasilkan rekomendasi marketing cerdas.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* 1. Market Basket Rules */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '4px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>🎯</span> Pasangan Produk Sering Dibeli Bersamaan (Market Basket)
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Pelanggan yang membeli Produk A cenderung membeli Produk B secara bersamaan. Buat promo paket bundling untuk meningkatkan <em>Average Order Value (AOV)</em>.
            </p>

            {!marketingData.marketBasketRules || marketingData.marketBasketRules.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Belum ditemukan pola pasangan produk yang signifikan dalam histori transaksi.
              </p>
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
                        <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 700 }}>Rekomendasi Harga Paket Hemat:</div>
                        <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--color-success)' }}>
                          Rp {(m.recommendedBundlePrice || 0).toLocaleString('id-ID')}{' '}
                          <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>(Hemat {m.estimatedSavingPercent}%)</span>
                        </div>
                      </div>
                      <Link href={`/promotions?type=BUY_X_GET_Y&code=BUNDLE-${m.productASku}`} className="btn btn-secondary btn-xs">
                        🏷️ Buat Promo
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. RFM Customer Segmentation */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '4px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>👥</span> Segmentasi Pelanggan RFM &amp; Strategi Voucher Target
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Analisis perilaku belanja pelanggan berdasarkan Recency, Frequency, &amp; Monetary untuk mengoptimalkan retensi &amp; omzet.
            </p>

            {!marketingData.rfmSegments || marketingData.rfmSegments.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Belum ada data pelanggan untuk dianalisis segmentasi RFM-nya.
              </p>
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
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Dead Stock Liquidation */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '4px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>📦</span> Rencana Cuci Gudang Stok Mati (Dead Stock Liquidation)
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Produk dengan stok tinggi namun tidak ada penjualan dalam 30+ hari terakhir. Lakukan tindakan pencairan modal.
            </p>

            {!marketingData.deadstock || marketingData.deadstock.length === 0 ? (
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
                      <th>{locale === 'id' ? 'SKU & Produk Mengendap' : 'SKU & Slow-Moving Products'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik' : 'On-Hand Stock'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Modal Mengendap (Rp)' : 'Dead Stock Capital (Rp)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Hari Tanpa Penjualan' : 'Days Without Sales'}</th>
                      <th>{locale === 'id' ? 'Tindakan Disarankan' : 'Suggested Action'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Disarankan' : 'Suggested Discount'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {marketingData.deadstock.map((d: any, idx: number) => (
                      <tr key={idx}>
                        <td>
                          <strong>{d.productName}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{d.sku}</div>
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

          {/* 4. Traffic Booster */}
          {marketingData.trafficBooster && (
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '4px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>⏰</span> Penggejot Trafik Jam &amp; Hari Sepi (Traffic Booster)
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Jadwal promosi Happy Hour yang disarankan untuk mendongkrak omzet pada waktu transaksi sepi.
              </p>

              <div className="grid-2" style={{ gap: '14px' }}>
                <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 700 }}>🌆 REKOMENDASI HAPPY HOUR JAM SEPI:</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                    {marketingData.trafficBooster.recommendedHappyHour?.timeLabel || 'Pukul 14.00 - 16.00'}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-main)', marginTop: '6px' }}>
                    Promo Disarankan:{' '}
                    <strong>{marketingData.trafficBooster.recommendedHappyHour?.suggestedPromoName || 'Happy Hour Sore Diskon 15%'}</strong>
                  </div>
                </div>

                <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 700 }}>📅 REKOMENDASI PROMO HARI SEPI:</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#ca8a04', marginTop: '4px' }}>
                    Hari {marketingData.trafficBooster.recommendedSlowDayPromo?.dayName || 'Selasa'}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-main)', marginTop: '6px' }}>
                    Promo Disarankan:{' '}
                    <strong>{marketingData.trafficBooster.recommendedSlowDayPromo?.suggestedPromoName || 'Selasa Ceria Diskon 10%'}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. Promo ROI Evaluation */}
          {marketingData.promoRoi && marketingData.promoRoi.length > 0 && (
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '4px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>📊</span> Evaluasi ROI &amp; Efektivitas Promosi Aktif
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                Perbandingan total diskon yang diberikan dengan omzet penjualan yang dihasilkan dari promo tersebut.
              </p>

              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Kode & Nama Promo' : 'Promo Code & Name'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Penggunaan' : 'Total Usage'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Diberikan (Rp)' : 'Discount Given (Rp)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Omzet Dihasilkan (Rp)' : 'Revenue Generated (Rp)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'ROI Multiplier' : 'ROI Multiplier'}</th>
                      <th>{locale === 'id' ? 'Status & Saran Aksi' : 'Status & Action Advice'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {marketingData.promoRoi.map((p: any) => {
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
