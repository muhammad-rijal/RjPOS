'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { getApiUrl, getAuthHeaders } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';

export default function MarketingInsightsPage() {
  const { locale } = useI18n();
  const [loading, setLoading] = useState(true);
  const [marketingData, setMarketingData] = useState<any | null>(null);
  const [selectedRfmSegment, setSelectedRfmSegment] = useState<any | null>(null);
  const [searchCustomerQuery, setSearchCustomerQuery] = useState('');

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
    (marketingData.rfmSegments || []).forEach((rfm: any) => {
      (rfm.customers || []).forEach((c: any) => {
        rows.push([
          `RFM Segment: ${rfm.title}`,
          `${c.name} (${c.code || '-'})`,
          `Telp: ${c.phone || '-'} | Total Belanja: Rp ${c.totalSpent || 0} | Order: ${c.orderCount || 0}x`,
          rfm.recommendedAction,
          `Voucher: ${rfm.suggestedVoucherPrefix} (${rfm.suggestedDiscountPercent}% OFF)`
        ]);
      });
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

      {/* Customer RFM Segment Detail Modal (Mounted to Document Body via ModalPortal) */}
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
