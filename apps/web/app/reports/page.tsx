'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { exportReportToExcel, exportReportToCsv, ReportMetadata, ExcelSheetData } from '@/lib/report-export';
import { Pagination } from '@/components/common/Pagination';

type ReportTab = 'SALES' | 'MARGIN' | 'SESSIONS' | 'INVENTORY' | 'RATINGS' | 'COHORT' | 'PROMOTIONS' | 'PROCUREMENT';

function TableLoadingState({ colSpan, message }: { colSpan: number; message?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} style={{ textAlign: 'center', padding: '48px 20px' }}>
        <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          <span className="spinner spinner-md" />
          <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
            {message || 'Memuat & mengkalkulasi data laporan real-time...'}
          </span>
          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            Mohon tunggu sebentar, sedang sinkronisasi dengan database
          </span>
        </div>
      </td>
    </tr>
  );
}

export default function ReportsCenterPage() {
  const { locale } = useI18n();
  const { activeOutlet, selectedOutletIds, user } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>('SALES');
  const [activePreset, setActivePreset] = useState<string>('30days');
  const [searchTerm, setSearchTerm] = useState('');

  // Date states (Default: Last 30 Days)
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, startDate, endDate, searchTerm]);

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

  // Preset Date Handlers
  const applyPreset = (preset: string) => {
    setActivePreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    if (preset === 'today') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'yesterday') {
      const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      setStartDate(y);
      setEndDate(y);
    } else if (preset === '7days') {
      setStartDate(new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10));
      setEndDate(todayStr);
    } else if (preset === '30days') {
      setStartDate(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
      setEndDate(todayStr);
    } else if (preset === 'thisMonth') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      setStartDate(firstDay);
      setEndDate(todayStr);
    } else if (preset === 'lastMonth') {
      const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
      const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);
      setStartDate(firstDayLastMonth);
      setEndDate(lastDayLastMonth);
    } else if (preset === 'thisYear') {
      const firstDayYear = new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
      setStartDate(firstDayYear);
      setEndDate(todayStr);
    }
  };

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

  // Report Metadata for Export and Print
  const getReportMeta = (): ReportMetadata => {
    const tabTitles: Record<ReportTab, string> = {
      SALES: 'Laporan Penjualan & Omset Transaksi',
      MARGIN: 'Laporan Laba Kotor & Analisis Margin Produk',
      SESSIONS: 'Laporan Rekonsiliasi Sesi & Shift Kasir',
      INVENTORY: 'Laporan Valuasi Aset & Saldo Stok Persediaan',
      RATINGS: 'Laporan Kepuasan & Ulasan Pelanggan (CSAT)',
      COHORT: 'Laporan Analisis Retensi & Anggota Member',
      PROMOTIONS: 'Laporan Efektivitas Promosi & Voucher Diskon',
      PROCUREMENT: 'Laporan Pengadaan Barang & Kinerja Supplier',
    };

    return {
      outletName: activeOutlet?.name || (selectedOutletIds.length > 1 ? 'Konsolidasi Seluruh Cabang' : 'Semua Outlet'),
      outletAddress: activeOutlet?.address || '',
      outletPhone: activeOutlet?.phone || '',
      outletEmail: activeOutlet?.email || '',
      reportTitle: tabTitles[activeTab],
      periodLabel: `${startDate} s/d ${endDate}`,
      printedBy: user?.displayName || user?.email || 'Staff Kasir',
      printedAt: new Date().toLocaleString(locale === 'id' ? 'id-ID' : 'en-US'),
    };
  };

  // EXPORT EXCEL HANDLER
  const handleExportExcel = () => {
    const meta = getReportMeta();
    const sheets: ExcelSheetData[] = [];
    const filename = `RjPOS_${activeTab}_${startDate}_sd_${endDate}.xlsx`;

    if (activeTab === 'SALES' && salesData) {
      const summaryRows = [
        ['Total Transaksi (Orders)', salesData.summary?.orderCount || 0],
        ['Total Penjualan Bersih (Net Sales)', salesData.summary?.totalSalesNet || 0],
        ['Total Penjualan Kotor (Gross Sales)', salesData.summary?.totalSalesGross || 0],
        ['Total Diskon Diberikan', salesData.summary?.totalDiscount || 0],
        ['Total Pajak (PPN)', salesData.summary?.totalTax || 0],
        ['Rata-rata per Nota (AOV)', salesData.summary?.avgOrderValue || 0],
        ['Total Item Terjual', salesData.summary?.totalItemsSold || 0],
      ];

      sheets.push({
        name: 'Ringkasan Eksekutif',
        headers: ['Metrik Finansial', 'Nilai / Total'],
        rows: summaryRows,
      });

      const orderRows = (salesData.orders || []).map((o: any) => [
        o.orderNumber,
        typeof o.outlet === 'object' ? o.outlet?.name : o.outlet || '-',
        typeof o.cashier === 'object' ? o.cashier?.displayName : o.cashier || '-',
        typeof o.customer === 'object' ? o.customer?.name : o.customer || 'Umum',
        new Date(o.date || o.createdAt).toLocaleString('id-ID'),
        o.subtotal || 0,
        o.discount || o.discountAmount || 0,
        o.tax || o.taxAmount || 0,
        o.total || o.totalAmount || 0,
        o.status || 'COMPLETED',
      ]);

      sheets.push({
        name: 'Daftar Transaksi',
        headers: ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Subtotal (Rp)', 'Diskon (Rp)', 'Pajak (Rp)', 'Total Bersih (Rp)', 'Status'],
        rows: orderRows,
        totals: ['GRAND TOTAL', '', '', '', '', salesData.summary?.totalSalesGross || 0, salesData.summary?.totalDiscount || 0, salesData.summary?.totalTax || 0, salesData.summary?.totalSalesNet || 0, ''],
      });

      if (salesData.cashierBreakdown && salesData.cashierBreakdown.length > 0) {
        sheets.push({
          name: 'Kinerja Kasir',
          headers: ['Nama Kasir', 'Jumlah Transaksi', 'Omset Kotor (Rp)', 'Diskon (Rp)', 'Omset Bersih (Rp)', 'Rata-rata/Nota (Rp)'],
          rows: salesData.cashierBreakdown.map((c: any) => [c.cashierName, c.orderCount, c.gross, c.discount, c.net, c.avgOrderValue]),
        });
      }
    } else if (activeTab === 'MARGIN' && marginData) {
      const items = marginData.items || marginData.products || [];
      const rows = items.map((p: any) => [
        p.sku || p.code || p.productCode,
        p.name || p.productName,
        p.categoryName || '-',
        p.abcClass || '-',
        p.qtySold ?? p.quantitySold ?? 0,
        p.revenue ?? p.totalRevenue ?? 0,
        p.cogs ?? p.totalCOGS ?? 0,
        p.grossProfit ?? (p.revenue - p.cogs),
        `${(p.marginPercent || 0).toFixed(2)}%`,
      ]);

      sheets.push({
        name: 'Margin Produk',
        headers: ['SKU', 'Nama Produk', 'Kategori', 'Kelas ABC', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP / COGS (Rp)', 'Laba Kotor (Rp)', 'Margin (%)'],
        rows,
        totals: ['TOTAL', '', '', '', '', marginData.summary?.totalRevenue || 0, marginData.summary?.totalCOGS || 0, marginData.summary?.totalGrossProfit || 0, `${(marginData.summary?.overallMarginPercent || 0).toFixed(2)}%`],
      });
    } else if (activeTab === 'INVENTORY' && inventoryData) {
      const items = inventoryData.items || inventoryData.products || [];
      const rows = items.map((p: any) => [
        p.sku || p.productCode || p.code,
        p.productName || p.name,
        p.categoryName || '-',
        p.warehouse || p.warehouseName || '-',
        p.qtyOnHand ?? p.onHand ?? 0,
        p.qtyReserved ?? p.reserved ?? 0,
        p.qtyAvailable ?? p.available ?? 0,
        p.avgCost || 0,
        p.totalValuation || 0,
        p.stockStatus || 'AMAN',
      ]);

      sheets.push({
        name: 'Valuasi Stok',
        headers: ['SKU', 'Nama Produk', 'Kategori', 'Gudang', 'Stok Fisik', 'Stok Reserved', 'Stok Tersedia', 'Moving Avg Cost (Rp)', 'Total Valuasi Aset (Rp)', 'Status'],
        rows,
        totals: ['TOTAL NILAI ASET', '', '', '', inventoryData.summary?.totalOnHandQty || 0, '', inventoryData.summary?.totalAvailableQty || 0, '', inventoryData.summary?.totalValuation || 0, ''],
      });
    } else if (activeTab === 'SESSIONS' && sessionData) {
      const rows = (sessionData.sessions || []).map((s: any) => [
        s.sessionNumber || s.id,
        s.outlet || '-',
        typeof s.cashier === 'object' ? s.cashier?.displayName : s.cashier || '-',
        typeof s.register === 'object' ? s.register?.name : s.register || '-',
        new Date(s.openedAt).toLocaleString('id-ID'),
        s.closedAt ? new Date(s.closedAt).toLocaleString('id-ID') : 'Masih Buka',
        s.openingFloat ?? s.openingCash ?? 0,
        s.expectedCash || 0,
        s.actualCash != null ? s.actualCash : '-',
        s.difference != null ? s.difference : (s.cashDiscrepancy || 0),
        s.status === 'CLOSED' ? 'TUTUP' : 'AKTIF',
      ]);

      sheets.push({
        name: 'Rekonsiliasi Sesi Kasir',
        headers: ['ID Sesi', 'Outlet', 'Kasir', 'Register', 'Waktu Buka', 'Waktu Tutup', 'Modal Awal (Rp)', 'Kas Diharapkan (Rp)', 'Kas Fisik (Rp)', 'Selisih (Rp)', 'Status'],
        rows,
      });
    } else if (activeTab === 'RATINGS' && ratingsData) {
      const rows = (ratingsData.ratings || []).map((r: any) => [
        r.orderNumber,
        r.outletName || '-',
        r.cashierName || '-',
        r.customerName || 'Umum',
        new Date(r.ratingCreatedAt).toLocaleString('id-ID'),
        r.ratingScore,
        r.ratingTags || '-',
        r.ratingFeedback || '-',
        r.grandTotal || 0,
      ]);

      sheets.push({
        name: 'Ulasan Pelanggan',
        headers: ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Bintang (1-5)', 'Tag Pelayanan', 'Komentar', 'Total Belanja (Rp)'],
        rows,
      });
    } else if (activeTab === 'COHORT' && cohortData) {
      const rows = (cohortData.topSpenders || []).map((c: any, idx: number) => [
        idx + 1,
        c.code || c.id,
        c.name || '-',
        c.phone || '-',
        c.tier || 'Standard',
        c.periodOrders || 0,
        c.periodSpent || 0,
        c.redeemablePoints || 0,
      ]);

      sheets.push({
        name: 'Top Spenders Member',
        headers: ['Ranking', 'Kode Member', 'Nama Member', 'No. Telepon', 'Tier', 'Frekuensi Transaksi', 'Total Belanja (Rp)', 'Poin Aktif'],
        rows,
      });
    } else if (activeTab === 'PROMOTIONS' && promotionData) {
      const rows = (promotionData.promotionBreakdown || []).map((p: any) => [
        p.code || '-',
        p.name || '-',
        p.isVoucher ? 'Voucher' : 'Diskon Otomatis',
        p.usageCount || 0,
        p.totalDiscount || 0,
        p.salesGenerated || 0,
        p.totalDiscount > 0 ? (p.salesGenerated / p.totalDiscount).toFixed(1) + 'x' : '-',
      ]);

      sheets.push({
        name: 'Kinerja Promosi',
        headers: ['Kode Promo', 'Nama Program', 'Tipe', 'Penggunaan', 'Diskon Diberikan (Rp)', 'Omset Terhasil (Rp)', 'ROI Omset'],
        rows,
      });
    } else if (activeTab === 'PROCUREMENT' && procurementData) {
      const rows = (procurementData.supplierBreakdown || []).map((s: any) => [
        s.supplierName || '-',
        s.poCount || 0,
        s.totalSpend || 0,
        s.qtyOrdered || 0,
        s.qtyReceived || 0,
        s.qtyReturned || 0,
        `${s.fulfillmentRate || 0}%`,
      ]);

      sheets.push({
        name: 'Kinerja Supplier',
        headers: ['Nama Supplier', 'Total PO', 'Total Belanja (Rp)', 'Qty Dipesan', 'Qty Diterima', 'Qty Retur', 'Tingkat Pemenuhan'],
        rows,
      });
    }

    if (sheets.length > 0) {
      exportReportToExcel(filename, sheets, meta);
    }
  };

  // EXPORT CSV HANDLER
  const handleExportCsv = () => {
    const meta = getReportMeta();
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    const filename = `RjPOS_${activeTab}_${startDate}_sd_${endDate}.csv`;

    if (activeTab === 'SALES' && salesData) {
      headers = ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Subtotal (Rp)', 'Diskon (Rp)', 'Pajak (Rp)', 'Total Bersih (Rp)', 'Status'];
      rows = (salesData.orders || []).map((o: any) => [
        o.orderNumber,
        typeof o.outlet === 'object' ? o.outlet?.name : o.outlet || '-',
        typeof o.cashier === 'object' ? o.cashier?.displayName : o.cashier || '-',
        typeof o.customer === 'object' ? o.customer?.name : o.customer || 'Umum',
        new Date(o.date || o.createdAt).toLocaleString('id-ID'),
        o.subtotal || 0,
        o.discount || o.discountAmount || 0,
        o.tax || o.taxAmount || 0,
        o.total || o.totalAmount || 0,
        o.status || 'COMPLETED',
      ]);
    } else if (activeTab === 'MARGIN' && marginData) {
      headers = ['SKU', 'Nama Produk', 'Kategori', 'Kelas ABC', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP / COGS (Rp)', 'Laba Kotor (Rp)', 'Margin (%)'];
      const items = marginData.items || marginData.products || [];
      rows = items.map((p: any) => [
        p.sku || p.code || p.productCode,
        p.name || p.productName,
        p.categoryName || '-',
        p.abcClass || '-',
        p.qtySold ?? p.quantitySold ?? 0,
        p.revenue ?? p.totalRevenue ?? 0,
        p.cogs ?? p.totalCOGS ?? 0,
        p.grossProfit ?? (p.revenue - p.cogs),
        `${(p.marginPercent || 0).toFixed(2)}%`,
      ]);
    } else if (activeTab === 'INVENTORY' && inventoryData) {
      headers = ['SKU', 'Nama Produk', 'Kategori', 'Gudang', 'Stok Fisik', 'Stok Reserved', 'Stok Tersedia', 'Moving Avg Cost (Rp)', 'Total Nilai Aset (Rp)', 'Status'];
      const items = inventoryData.items || inventoryData.products || [];
      rows = items.map((p: any) => [
        p.sku || p.productCode || p.code,
        p.productName || p.name,
        p.categoryName || '-',
        p.warehouse || p.warehouseName || '-',
        p.qtyOnHand ?? p.onHand ?? 0,
        p.qtyReserved ?? p.reserved ?? 0,
        p.qtyAvailable ?? p.available ?? 0,
        p.avgCost || 0,
        p.totalValuation || 0,
        p.stockStatus || 'AMAN',
      ]);
    } else if (activeTab === 'SESSIONS' && sessionData) {
      headers = ['ID Sesi', 'Outlet', 'Kasir', 'Register', 'Waktu Buka', 'Waktu Tutup', 'Modal Awal', 'Kas Diharapkan', 'Kas Fisik', 'Selisih Kas'];
      rows = (sessionData.sessions || []).map((s: any) => [
        s.sessionNumber || s.id,
        s.outlet || '-',
        typeof s.cashier === 'object' ? s.cashier?.displayName : s.cashier || '-',
        typeof s.register === 'object' ? s.register?.name : s.register || '-',
        new Date(s.openedAt).toLocaleString('id-ID'),
        s.closedAt ? new Date(s.closedAt).toLocaleString('id-ID') : 'Masih Terbuka',
        s.openingFloat ?? s.openingCash ?? 0,
        s.expectedCash || 0,
        s.actualCash != null ? s.actualCash : '-',
        s.difference != null ? s.difference : (s.cashDiscrepancy || 0),
      ]);
    } else if (activeTab === 'RATINGS' && ratingsData) {
      headers = ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Bintang (1-5)', 'Tag', 'Ulasan', 'Total Belanja (Rp)'];
      rows = (ratingsData.ratings || []).map((r: any) => [
        r.orderNumber,
        r.outletName || '-',
        r.cashierName || '-',
        r.customerName || 'Walk-in',
        new Date(r.ratingCreatedAt).toLocaleString('id-ID'),
        r.ratingScore,
        r.ratingTags || '-',
        r.ratingFeedback || '-',
        r.grandTotal || 0,
      ]);
    } else if (activeTab === 'COHORT' && cohortData) {
      headers = ['ID Pelanggan', 'Nama Member', 'No. Kontak', 'Tier', 'Frekuensi', 'Total Belanja (Rp)', 'Poin Aktif'];
      rows = (cohortData.topSpenders || []).map((c: any) => [
        c.code || c.id,
        c.name || '-',
        c.phone || '-',
        c.tier || 'Standard',
        c.periodOrders || 0,
        c.periodSpent || 0,
        c.redeemablePoints || 0,
      ]);
    } else if (activeTab === 'PROMOTIONS' && promotionData) {
      headers = ['Kode Promo', 'Nama Program', 'Tipe', 'Total Pakai', 'Total Diskon (Rp)', 'Omset Terhasil (Rp)'];
      rows = (promotionData.promotionBreakdown || []).map((p: any) => [
        p.code || '-',
        p.name || '-',
        p.isVoucher ? 'Voucher' : 'Diskon Otomatis',
        p.usageCount || 0,
        p.totalDiscount || 0,
        p.salesGenerated || 0,
      ]);
    } else if (activeTab === 'PROCUREMENT' && procurementData) {
      headers = ['Supplier', 'Total PO', 'Total Belanja (Rp)', 'Qty Order', 'Qty Terima', 'Qty Retur', 'Fulfillment %'];
      rows = (procurementData.supplierBreakdown || []).map((s: any) => [
        s.supplierName || '-',
        s.poCount || 0,
        s.totalSpend || 0,
        s.qtyOrdered || 0,
        s.qtyReceived || 0,
        s.qtyReturned || 0,
        `${s.fulfillmentRate || 0}%`,
      ]);
    }

    if (headers.length > 0) {
      exportReportToCsv(filename, headers, rows, meta);
    }
  };

  // PRINT FORMAL A4 HANDLER
  const handlePrintFormalA4 = () => {
    window.print();
  };

  const meta = getReportMeta();

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Printable Formal Report Header (Visible only on Print) */}
      <div id="formal-print-header" className="print-only" style={{ display: 'none', marginBottom: '24px', borderBottom: '2px solid #0f172a', paddingBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ fontSize: '20px', fontWeight: 900, margin: 0, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {meta.reportTitle}
            </h1>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginTop: '4px' }}>
              {meta.outletName}
            </div>
            {meta.outletAddress && (
              <div style={{ fontSize: '11px', color: '#64748b' }}>{meta.outletAddress}</div>
            )}
            {(meta.outletPhone || meta.outletEmail) && (
              <div style={{ fontSize: '11px', color: '#64748b' }}>
                {meta.outletPhone && `Telp: ${meta.outletPhone} `}
                {meta.outletEmail && `| Email: ${meta.outletEmail}`}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right', fontSize: '11px', color: '#475569' }}>
            <div><strong>Periode:</strong> {meta.periodLabel}</div>
            <div><strong>Dicetak:</strong> {meta.printedAt}</div>
            <div><strong>Oleh:</strong> {meta.printedBy}</div>
          </div>
        </div>
      </div>

      {/* Screen Page Header */}
      <div
        className="page-header no-print"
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
            <span>📊</span> {locale === 'id' ? 'Pusat Laporan & Analitik Terpadu' : 'Reports & Analytics Center'}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {locale === 'id'
              ? 'Laporan real-time penjualan, laba kotor, sesi kasir, stok valuasi, kepuasan pelanggan, loyalitas member & pengadaan'
              : 'Real-time multi-dimensional reporting for sales, profit margins, shifts, stock valuation, CSAT & procurement'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link href="/marketing/insights" className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>💡</span> Marketing BI Insights →
          </Link>
          <button
            type="button"
            onClick={handleExportExcel}
            className="btn btn-secondary"
            style={{ fontWeight: 700, color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.3)', display: 'flex', alignItems: 'center', gap: '6px' }}
            disabled={loading}
            title="Ekspor Laporan ke Spreadsheet Excel (.xlsx) dengan Format Lengkap"
          >
            <span>📗</span> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn btn-secondary"
            style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}
            disabled={loading}
            title="Ekspor Data Mentah ke File CSV"
          >
            <span>📄</span> CSV
          </button>
          <button
            type="button"
            onClick={handlePrintFormalA4}
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            disabled={loading}
            title="Cetak Dokumen Laporan Formal A4 dengan Kop Resmi & Tanda Tangan"
          >
            <span>🖨️</span> Cetak PDF / A4
          </button>
        </div>
      </div>

      {/* Date Presets & Date Range Filter Bar */}
      <div
        className="card no-print"
        style={{
          padding: '16px 20px',
          marginBottom: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          background: 'var(--bg-surface)',
        }}
      >
        {/* Preset Buttons */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginRight: '4px' }}>
            {locale === 'id' ? 'Rentang Cepat:' : 'Quick Range:'}
          </span>
          {[
            { id: 'today', label: 'Hari Ini' },
            { id: 'yesterday', label: 'Kemarin' },
            { id: '7days', label: '7 Hari Terakhir' },
            { id: '30days', label: '30 Hari Terakhir' },
            { id: 'thisMonth', label: 'Bulan Ini' },
            { id: 'lastMonth', label: 'Bulan Lalu' },
            { id: 'thisYear', label: 'Tahun Ini' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${activePreset === p.id ? 'btn-primary' : 'btn-secondary'}`}
              style={{ fontSize: '11.5px', padding: '4px 10px', height: '30px', borderRadius: 'var(--radius-full)' }}
              onClick={() => applyPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Date Inputs & Refresh Action */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Mulai:</span>
            <input
              type="date"
              className="form-input"
              style={{ fontSize: '12px', padding: '4px 8px', height: '32px' }}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setActivePreset('custom');
              }}
            />
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>s/d:</span>
            <input
              type="date"
              className="form-input"
              style={{ fontSize: '12px', padding: '4px 8px', height: '32px' }}
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setActivePreset('custom');
              }}
            />
          </div>
          <button
            type="button"
            onClick={loadActiveReport}
            className="btn btn-secondary btn-sm"
            style={{ height: '32px', display: 'flex', alignItems: 'center', gap: '6px' }}
            disabled={loading}
          >
            {loading ? (
              <>
                <span className="spinner spinner-sm" style={{ width: 14, height: 14 }} />
                <span>Memuat...</span>
              </>
            ) : (
              <>
                <span>🔄</span>
                <span>Refresh</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Animated Loading Bar Banner */}
      {loading && (
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            background: 'linear-gradient(90deg, rgba(56, 189, 248, 0.12) 0%, rgba(14, 165, 233, 0.05) 100%)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            borderRadius: 'var(--radius-md)',
            padding: '10px 16px',
            marginBottom: '20px',
          }}
        >
          <span className="spinner spinner-sm" style={{ flexShrink: 0 }} />
          <div style={{ fontSize: '12.5px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <strong style={{ color: 'var(--brand-ocean)' }}>{locale === 'id' ? 'Sedang Memuat & Menghitung Laporan...' : 'Loading & Calculating Report...'}</strong>
            <span style={{ color: 'var(--text-muted)' }}>
              {locale === 'id' ? 'Mengagregasi transaksi penjualan, HPP, stok & sesi kasir' : 'Aggregating sales, COGS, inventory & shifts'}
            </span>
          </div>
        </div>
      )}

      {/* Module Navigation Tabs */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          gap: '8px',
          overflowX: 'auto',
          paddingBottom: '8px',
          marginBottom: '20px',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        {[
          { key: 'SALES', label: locale === 'id' ? '💰 Penjualan & Kasir' : '💰 Sales & Cashier' },
          { key: 'MARGIN', label: locale === 'id' ? '📈 Laba Kotor & Margin' : '📈 Gross Profit & Margin' },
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
            className={`btn ${activeTab === tab.key ? 'btn-primary' : 'btn-secondary'}`}
            style={{
              fontWeight: activeTab === tab.key ? 800 : 500,
              fontSize: '13px',
              padding: '8px 14px',
              whiteSpace: 'nowrap',
              borderRadius: 'var(--radius-md)',
            }}
            onClick={() => setActiveTab(tab.key as any)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: SALES & REVENUE REPORT */}
      {activeTab === 'SALES' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {salesData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(56, 189, 248, 0.02) 100%)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Penjualan Bersih (Net Sales)
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalSalesNet || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Kotor: Rp {(salesData.summary.totalSalesGross || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Diskon Promosi
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalDiscount || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Pajak (PPN): Rp {(salesData.summary.totalTax || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Rata-rata per Struk (AOV)
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  Rp {(salesData.summary.avgOrderValue || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Keranjang: ~{salesData.summary.avgBasketSize || 0} item / transaksi
                </div>
              </div>

              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Volume &amp; Transaksi
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--text-main)', marginTop: '4px' }}>
                  {salesData.summary.orderCount || 0} <span style={{ fontSize: '14px', fontWeight: 600 }}>Nota</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {salesData.summary.totalItemsSold || 0} Unit produk terjual
                </div>
              </div>
            </div>
          )}

          {/* Cashier & Outlet Performance Breakdown Grid */}
          {salesData && (
            <div className={`grid-2 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '16px' }}>
              {/* Cashier Performance Table */}
              <div className="card" style={{ padding: '18px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>👤</span> Performa &amp; Kontribusi Kasir
                </h3>
                {(!salesData.cashierBreakdown || salesData.cashierBreakdown.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
                    Belum ada data transaksi per kasir.
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '12.5px' }}>
                      <thead>
                        <tr>
                          <th>Kasir</th>
                          <th style={{ textAlign: 'center' }}>Nota</th>
                          <th style={{ textAlign: 'right' }}>Omset Bersih</th>
                          <th style={{ textAlign: 'right' }}>AOV</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesData.cashierBreakdown.map((c: any, idx: number) => (
                          <tr key={idx}>
                            <td><strong>{c.cashierName}</strong></td>
                            <td style={{ textAlign: 'center' }}>{c.orderCount}x</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              Rp {c.net.toLocaleString('id-ID')}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              Rp {c.avgOrderValue.toLocaleString('id-ID')}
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
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
                    Belum ada data pembayaran.
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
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

          {/* 24-Hour Traffic Heatmap & Category Breakdown */}
          {salesData && (
            <div className={`grid-2 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '16px' }}>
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
                  <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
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

              {/* 24-Hour Heatmap */}
              <div className="card" style={{ padding: '18px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '12px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>⏰</span> Pola Jam Ramai Transaksi (24-Hour Traffic)
                </h3>
                {(!salesData.hourlyHeatmap || salesData.hourlyHeatmap.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '20px' }}>
                    Belum ada data transaksi jam ramai.
                  </div>
                ) : (
                  <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {salesData.hourlyHeatmap.filter((h: any) => h.count > 0).length === 0 ? (
                      <div style={{ color: 'var(--text-muted)', fontSize: '12px', textAlign: 'center', padding: '20px' }}>
                        Tidak ada transaksi pada jam operasional ini.
                      </div>
                    ) : (
                      salesData.hourlyHeatmap.filter((h: any) => h.count > 0).map((h: any) => {
                        const maxHourly = Math.max(...salesData.hourlyHeatmap.map((x: any) => x.total || 0), 1);
                        const percent = Math.min((h.total / maxHourly) * 100, 100);
                        return (
                          <div key={h.hour} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px' }}>
                            <span style={{ width: '90px', flexShrink: 0, fontFamily: 'var(--font-mono)' }}>{h.label}</span>
                            <div style={{ flex: 1, height: '8px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                              <div style={{ width: `${percent}%`, height: '100%', background: 'var(--brand-ocean)', borderRadius: 'var(--radius-full)' }} />
                            </div>
                            <span style={{ width: '40px', textAlign: 'right', fontWeight: 700 }}>{h.count}x</span>
                            <span style={{ width: '95px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              Rp {h.total.toLocaleString('id-ID')}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Orders Transaction Table with Live Filter */}
          <div className="card">
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  📋 Rincian Transaksi Penjualan ({salesData?.orders?.length || 0} Nota)
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  Daftar transaksi penjualan POS dan Back-Office Orders pada periode terpilih
                </p>
              </div>

              <div className="no-print" style={{ width: '260px' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="🔍 Cari No. Order / Pelanggan..."
                  style={{ fontSize: '12px', height: '32px' }}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>No. Order</th>
                    <th>Outlet</th>
                    <th>Kasir</th>
                    <th>Pelanggan</th>
                    <th>Waktu Transaksi</th>
                    <th style={{ textAlign: 'right' }}>Subtotal</th>
                    <th style={{ textAlign: 'right' }}>Diskon</th>
                    <th style={{ textAlign: 'right' }}>Total Bayar</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={8} message="Memuat dan merekap transaksi penjualan..." />
                  ) : !salesData?.orders || salesData.orders.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Tidak ada transaksi penjualan pada rentang tanggal ini.
                      </td>
                    </tr>
                  ) : (
                    salesData.orders
                      .filter((o: any) => {
                        if (!searchTerm) return true;
                        const matchNo = o.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase());
                        const matchCust = typeof o.customer === 'object' ? o.customer?.name?.toLowerCase().includes(searchTerm.toLowerCase()) : o.customer?.toLowerCase().includes(searchTerm.toLowerCase());
                        return matchNo || matchCust;
                      })
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((o: any, idx: number) => (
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

            {salesData?.orders && salesData.orders.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={salesData.orders.filter((o: any) => {
                  if (!searchTerm) return true;
                  const matchNo = o.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase());
                  const matchCust = typeof o.customer === 'object' ? o.customer?.name?.toLowerCase().includes(searchTerm.toLowerCase()) : o.customer?.toLowerCase().includes(searchTerm.toLowerCase());
                  return matchNo || matchCust;
                }).length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemLabel={locale === 'id' ? 'transaksi' : 'orders'}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MARGIN & GROSS PROFIT REPORT */}
      {activeTab === 'MARGIN' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {marginData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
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
                  Total Beban Pokok (COGS / HPP)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#ea580c', marginTop: '4px' }}>
                  Rp {(marginData.summary.totalCOGS || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Laba Kotor (Gross Profit)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  Rp {(marginData.summary.totalGrossProfit || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Rata-rata Margin Laba Kotor
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                  {(marginData.summary.overallMarginPercent || 0).toFixed(2)}%
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                📈 Analisis Margin &amp; Profitabilitas per Produk
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Perhitungan laba kotor dan margin riil produk berdasarkan harga jual netto dan HPP/COGS
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>SKU &amp; Nama Produk</th>
                    <th>Kategori</th>
                    <th style={{ textAlign: 'center' }}>ABC Class</th>
                    <th style={{ textAlign: 'right' }}>Qty Terjual</th>
                    <th style={{ textAlign: 'right' }}>Total Omzet (Rp)</th>
                    <th style={{ textAlign: 'right' }}>Total HPP / COGS (Rp)</th>
                    <th style={{ textAlign: 'right' }}>Laba Kotor (Rp)</th>
                    <th style={{ textAlign: 'right' }}>Margin Laba (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={8} message="Mengkalkulasi HPP dan laba kotor produk..." />
                  ) : (!marginData?.items || marginData.items.length === 0) && (!marginData?.products || marginData.products.length === 0) ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Belum ada data penjualan produk untuk dianalisis marginnya.
                      </td>
                    </tr>
                  ) : (
                    (marginData.items || marginData.products || [])
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((p: any, idx: number) => {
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

            {(marginData?.items || marginData?.products) && (marginData.items || marginData.products).length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={(marginData.items || marginData.products).length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemLabel={locale === 'id' ? 'produk' : 'products'}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CASHIER SESSIONS RECONCILIATION */}
      {activeTab === 'SESSIONS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {sessionData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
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
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                🧾 Buku Rekonsiliasi Sesi &amp; Shift Kasir
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Audit setoran uang tunai kasir fisik vs kalkulasi sistem saat penutupan register
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>Kasir &amp; Register</th>
                    <th>Waktu Buka Shift</th>
                    <th>Waktu Tutup Shift</th>
                    <th style={{ textAlign: 'right' }}>Modal Awal</th>
                    <th style={{ textAlign: 'right' }}>Kas Diharapkan</th>
                    <th style={{ textAlign: 'right' }}>Kas Fisik Dihitung</th>
                    <th style={{ textAlign: 'right' }}>Selisih Kas</th>
                    <th>Status Shift</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={8} message="Memuat rekonsiliasi sesi shift kasir..." />
                  ) : !sessionData?.sessions || sessionData.sessions.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Tidak ada rekonsiliasi sesi kasir pada rentang waktu ini.
                      </td>
                    </tr>
                  ) : (
                    sessionData.sessions
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((s: any, idx: number) => {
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

            {sessionData?.sessions && sessionData.sessions.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={sessionData.sessions.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemLabel={locale === 'id' ? 'sesi shift' : 'shift sessions'}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 4: INVENTORY VALUATION REPORT */}
      {activeTab === 'INVENTORY' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {inventoryData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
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
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(56, 189, 248, 0.02) 100%)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Nilai Valuasi Modal Aset
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(inventoryData.summary.totalValuation || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                📦 Buku Valuasi Modal &amp; Saldo Fisik Stok Persediaan
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Valuasi persediaan on-hand per gudang dihitung berdasarkan Moving Average Cost (HPP)
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>SKU &amp; Nama Produk</th>
                    <th>Lokasi Gudang</th>
                    <th style={{ textAlign: 'right' }}>Stok Fisik (On-Hand)</th>
                    <th style={{ textAlign: 'right' }}>Reserved</th>
                    <th style={{ textAlign: 'right' }}>Tersedia (Available)</th>
                    <th style={{ textAlign: 'right' }}>Moving Avg Cost (HPP)</th>
                    <th style={{ textAlign: 'right' }}>Total Nilai Modal Aset</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message="Memuat dan menghitung valuasi aset inventaris..." />
                  ) : (!inventoryData?.items || inventoryData.items.length === 0) && (!inventoryData?.products || inventoryData.products.length === 0) ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Tidak ada data inventaris untuk gudang terpilih.
                      </td>
                    </tr>
                  ) : (
                    (inventoryData.items || inventoryData.products || [])
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((p: any, idx: number) => {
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

            {(inventoryData?.items || inventoryData?.products) && (inventoryData.items || inventoryData.products).length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={(inventoryData.items || inventoryData.products).length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemLabel={locale === 'id' ? 'item persediaan' : 'inventory items'}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 5: CSAT RATINGS */}
      {activeTab === 'RATINGS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
            <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(245, 158, 11, 0.02) 100%)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Skor Kepuasan Rata-rata (CSAT)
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
                Total Ulasan Diterima
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '6px' }}>
                {(ratingsData?.summary?.ratedTransactions || 0).toLocaleString('id-ID')} Ulasan
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Tingkat Partisipasi Ulasan
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '6px' }}>
                {(ratingsData?.summary?.responseRatePercent || 0).toFixed(1)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                dari {ratingsData?.summary?.totalTransactions || 0} total penjualan
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Persentase Bintang 5 (Sangat Puas)
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-success)', marginTop: '6px' }}>
                {(ratingsData?.summary?.starDistribution?.star5?.percent || 0).toFixed(1)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {(ratingsData?.summary?.starDistribution?.star5?.count || 0)} pelanggan
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  ⭐ Log Ulasan &amp; Masukan Pelanggan
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  Ulasan per transaksi POS yang diinput oleh pelanggan di layar kedua
                </p>
              </div>
              <span className="badge badge-primary">
                {ratingsData?.ratings?.length || 0} Ulasan
              </span>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>Tanggal &amp; Waktu</th>
                    <th>No. Order Transaksi</th>
                    <th>Outlet &amp; Kasir</th>
                    <th>Pelanggan</th>
                    <th style={{ textAlign: 'center' }}>Skor Rating</th>
                    <th>Tag Pelayanan</th>
                    <th>Komentar / Saran</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message="Memuat log ulasan kepuasan pelanggan..." />
                  ) : !ratingsData?.ratings || ratingsData.ratings.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Belum ada data ulasan rating pelanggan pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    ratingsData.ratings
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((r: any, idx: number) => {
                      const score = r.ratingScore || 5;
                      return (
                        <tr key={r.orderId ? `rating-${r.orderId}-${idx}` : `rating-${idx}`}>
                          <td>{new Date(r.ratingCreatedAt).toLocaleString('id-ID')}</td>
                          <td><strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>{r.orderNumber}</strong></td>
                          <td>
                            <div>{r.outletName || '-'}</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>👤 {r.cashierName || 'Kasir'}</div>
                          </td>
                          <td>{r.customerName || 'Umum'}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span className="badge badge-warning" style={{ fontWeight: 800 }}>
                              ⭐ {score} / 5
                            </span>
                          </td>
                          <td>{r.ratingTags || '-'}</td>
                          <td style={{ maxWidth: '300px', fontStyle: r.ratingFeedback ? 'italic' : 'normal' }}>
                            {r.ratingFeedback ? `"${r.ratingFeedback}"` : '-'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {ratingsData?.ratings && ratingsData.ratings.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={ratingsData.ratings.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemLabel={locale === 'id' ? 'ulasan' : 'ratings'}
              />
            )}
          </div>
        </div>
      )}

      {/* TAB 6: COHORT & MEMBER RETENTION */}
      {activeTab === 'COHORT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {cohortData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Member Terdaftar
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(cohortData.summary.totalRegisteredMembers || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Member Aktif Belanja
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  {(cohortData.summary.activeMembersInPeriod || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Omset dari Member
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  Rp {(cohortData.summary.totalSalesFromMembers || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Liabilitas Poin Reward
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(cohortData.summary.totalPointsLiability || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                🏆 Pelanggan Member Teratas (Top Spenders)
              </h3>
              <span className="badge badge-primary">{cohortData?.topSpenders?.length || 0} Member</span>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '50px', textAlign: 'center' }}>#</th>
                    <th>Nama Pelanggan / Member</th>
                    <th>No. Kontak</th>
                    <th>Tier Membership</th>
                    <th style={{ textAlign: 'right' }}>Frekuensi Order</th>
                    <th style={{ textAlign: 'right' }}>Total Belanja (Rp)</th>
                    <th style={{ textAlign: 'right' }}>Sisa Poin</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message="Memuat dan mengurutkan peringkat member..." />
                  ) : !cohortData?.topSpenders || cohortData.topSpenders.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Belum ada transaksi dari member pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    cohortData.topSpenders.map((c: any, idx: number) => (
                      <tr key={c.id || idx}>
                        <td style={{ textAlign: 'center', fontWeight: 700, color: idx < 3 ? 'var(--brand-ocean)' : 'var(--text-muted)' }}>
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{c.code || '-'}</div>
                        </td>
                        <td>{c.phone || '-'}</td>
                        <td>
                          <span className="badge badge-ghost">{c.tier || 'Standard'}</span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{c.periodOrders}x</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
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

      {/* TAB 7: PROMOTIONS */}
      {activeTab === 'PROMOTIONS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {promotionData?.summary && (
            <div className={`grid-3 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Penukaran Promo &amp; Voucher
                </div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(promotionData.summary.totalRedemptions || 0).toLocaleString('id-ID')} kali
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Diskon Diberikan
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(promotionData.summary.totalDiscountsGiven || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Omset Penjualan Terstimulasi
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  Rp {(promotionData.summary.totalSalesGenerated || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                🎁 Ringkasan Kinerja Program Promosi &amp; Voucher
              </h3>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>Kode Promo</th>
                    <th>Nama Program</th>
                    <th>Tipe</th>
                    <th style={{ textAlign: 'right' }}>Penggunaan</th>
                    <th style={{ textAlign: 'right' }}>Diskon Diberikan (Rp)</th>
                    <th style={{ textAlign: 'right' }}>Omset Terhasil (Rp)</th>
                    <th style={{ textAlign: 'center' }}>Efektivitas (ROI)</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message="Memuat dan menghitung ROI promosi..." />
                  ) : !promotionData?.promotionBreakdown || promotionData.promotionBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Belum ada penggunaan promo atau voucher pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    promotionData.promotionBreakdown.map((p: any, idx: number) => {
                      const roi = p.totalDiscount > 0 ? p.salesGenerated / p.totalDiscount : 0;
                      return (
                        <tr key={idx}>
                          <td><strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)' }}>{p.code || '-'}</strong></td>
                          <td><strong>{p.name}</strong></td>
                          <td><span className={`badge ${p.isVoucher ? 'badge-primary' : 'badge-secondary'}`}>{p.isVoucher ? 'Voucher' : 'Otomatis'}</span></td>
                          <td style={{ textAlign: 'right' }}>{p.usageCount}x</td>
                          <td style={{ textAlign: 'right', color: 'var(--color-danger)' }}>Rp {(p.totalDiscount || 0).toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', color: '#10b981', fontWeight: 700 }}>Rp {(p.salesGenerated || 0).toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span className={`badge ${roi >= 5 ? 'badge-success' : 'badge-primary'}`}>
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

      {/* TAB 8: PROCUREMENT */}
      {activeTab === 'PROCUREMENT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {procurementData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Purchase Order (PO)
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(procurementData.summary.totalOrders || 0).toLocaleString('id-ID')} PO
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Total Belanja Pengadaan
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  Rp {(procurementData.summary.totalSpend || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Tingkat Pemenuhan
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  {procurementData.summary.fulfillmentRate || 0}%
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Tingkat Retur Pembelian
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: (procurementData.summary.returnRate || 0) > 3 ? '#ef4444' : '#10b981', marginTop: '4px' }}>
                  {procurementData.summary.returnRate || 0}%
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                🏢 Evaluasi Performa &amp; Pembelian per Supplier
              </h3>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>Nama Supplier</th>
                    <th style={{ textAlign: 'right' }}>Total PO</th>
                    <th style={{ textAlign: 'right' }}>Total Belanja (Rp)</th>
                    <th style={{ textAlign: 'right' }}>Qty Dipesan</th>
                    <th style={{ textAlign: 'right' }}>Qty Diterima</th>
                    <th style={{ textAlign: 'right' }}>Qty Retur</th>
                    <th style={{ textAlign: 'center' }}>Fulfillment</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message="Memuat dan menghitung performa supplier..." />
                  ) : !procurementData?.supplierBreakdown || procurementData.supplierBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        Belum ada data pengadaan atau supplier pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    procurementData.supplierBreakdown.map((s: any, idx: number) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700 }}>{s.supplierName}</td>
                        <td style={{ textAlign: 'right' }}>{s.poCount}x</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                          Rp {(s.totalSpend || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'right' }}>{(s.qtyOrdered || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', color: '#10b981' }}>{(s.qtyReceived || 0).toLocaleString('id-ID')}</td>
                        <td style={{ textAlign: 'right', color: s.qtyReturned > 0 ? '#ef4444' : 'inherit' }}>
                          {(s.qtyReturned || 0).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`badge ${s.fulfillmentRate >= 90 ? 'badge-success' : 'badge-danger'}`}>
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

      {/* Printable Formal A4 Authorization Footer Block */}
      <div
        id="formal-print-signatures"
        className="print-only"
        style={{
          display: 'none',
          marginTop: '40px',
          paddingTop: '20px',
          borderTop: '1px solid #cbd5e1',
          pageBreakInside: 'avoid',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px', textAlign: 'center' }}>
          <div>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Dibuat Oleh:</div>
            <div style={{ height: '60px' }} />
            <div style={{ fontSize: '12px', fontWeight: 700, borderTop: '1px dotted #94a3b8', paddingTop: '4px' }}>
              {meta.printedBy || 'Staff Kasir'}
            </div>
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>Kasir / Operator</div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Diperiksa Oleh:</div>
            <div style={{ height: '60px' }} />
            <div style={{ fontSize: '12px', fontWeight: 700, borderTop: '1px dotted #94a3b8', paddingTop: '4px' }}>
              ( _______________________ )
            </div>
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>Supervisor / Head Store</div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Disetujui Oleh:</div>
            <div style={{ height: '60px' }} />
            <div style={{ fontSize: '12px', fontWeight: 700, borderTop: '1px dotted #94a3b8', paddingTop: '4px' }}>
              ( _______________________ )
            </div>
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>Store Manager / Finance</div>
          </div>
        </div>
      </div>
    </div>
  );
}
