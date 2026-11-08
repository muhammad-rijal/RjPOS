'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { exportReportToExcel, exportReportToCsv, ReportMetadata, ExcelSheetData } from '@/lib/report-export';
import { Pagination } from '@/components/common/Pagination';
import { ModalPortal } from '@/components/common/Modal';
import { useToast } from '@/lib/toast-context';

type ReportTab =
  | 'SALES'
  | 'PAYMENT_RECONCILIATION'
  | 'DISCOUNTS_VOID'
  | 'TAX_SERVICE'
  | 'MARGIN'
  | 'INVENTORY'
  | 'STOCK_MOVEMENTS'
  | 'TABLE_OCCUPANCY'
  | 'KITCHEN_SPEED'
  | 'MANUFACTURING'
  | 'SESSIONS'
  | 'PETTY_CASH'
  | 'KITCHEN_WASTE'
  | 'PROCUREMENT'
  | 'PROMOTIONS'
  | 'COHORT'
  | 'RATINGS';

type ReportCategory = 'SALES_TRANSACTIONS' | 'FINANCE_TAX' | 'CASHIER_DRAWER' | 'RESTAURANT_OPS' | 'CUSTOMERS';

const REPORT_CATEGORIES: {
  id: ReportCategory;
  label: { id: string; en: string };
  icon: string;
  tabs: {
    key: ReportTab;
    label: { id: string; en: string };
    icon: string;
  }[];
}[] = [
  {
    id: 'SALES_TRANSACTIONS',
    label: { id: 'Penjualan & Transaksi', en: 'Sales & Transactions' },
    icon: '💰',
    tabs: [
      { key: 'SALES', label: { id: 'Penjualan & Kasir', en: 'Sales & Orders' }, icon: '💵' },
      { key: 'PAYMENT_RECONCILIATION', label: { id: 'Rekonsiliasi Pembayaran & MDR', en: 'Payments & MDR' }, icon: '💳' },
    ],
  },
  {
    id: 'FINANCE_TAX',
    label: { id: 'Keuangan & Pajak', en: 'Finance & Tax' },
    icon: '📊',
    tabs: [
      { key: 'MARGIN', label: { id: 'Laba Kotor & Margin', en: 'Gross Profit & Margin' }, icon: '📈' },
    ],
  },
  {
    id: 'CASHIER_DRAWER',
    label: { id: 'Kasir & Laci Kas', en: 'Cashier & Drawer' },
    icon: '🧾',
    tabs: [
      { key: 'SESSIONS', label: { id: 'Sesi Kasir & Shift', en: 'Cashier Shifts' }, icon: '⏱️' },
      { key: 'PETTY_CASH', label: { id: 'Kas Masuk & Keluar', en: 'Cash In & Out' }, icon: '📥' },
    ],
  },
  {
    id: 'RESTAURANT_OPS',
    label: { id: 'Operasional & Restoran', en: 'Operations & Kitchen' },
    icon: '📦',
    tabs: [
      { key: 'INVENTORY', label: { id: 'Valuasi Aset Stok', en: 'Stock Valuation' }, icon: '🏷️' },
      { key: 'STOCK_MOVEMENTS', label: { id: 'Mutasi Stok & Opname', en: 'Stock Movement & Opname' }, icon: '🔄' },
      { key: 'TABLE_OCCUPANCY', label: { id: 'Meja, Okupansi & Dine-In', en: 'Table Occupancy & Dine-In' }, icon: '🪑' },
      { key: 'KITCHEN_SPEED', label: { id: 'Kecepatan Dapur & KDS', en: 'Kitchen Speed & KDS' }, icon: '⏱️' },
      { key: 'MANUFACTURING', label: { id: 'Manufaktur & Varian Resep', en: 'Manufacturing & Recipe' }, icon: '🍳' },
      { key: 'KITCHEN_WASTE', label: { id: 'Limbah Dapur / Waste', en: 'Kitchen Waste' }, icon: '🗑️' },
    ],
  },
  {
    id: 'CUSTOMERS',
    label: { id: 'Pelanggan & Pemasaran', en: 'Customers & Marketing' },
    icon: '👥',
    tabs: [
      { key: 'COHORT', label: { id: 'Retensi & Member', en: 'Member Cohort' }, icon: '🎖️' },
      { key: 'RATINGS', label: { id: 'Rating & Kepuasan (CSAT)', en: 'CSAT & Ratings' }, icon: '⭐' },
    ],
  },
];

function TableLoadingState({ colSpan, message }: { colSpan: number; message?: string }) {
  const { locale } = useI18n();
  return (
    <tr>
      <td colSpan={colSpan} style={{ textAlign: 'center', padding: '48px 20px' }}>
        <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          <span className="spinner spinner-md" />
          <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
            {message || (locale === 'id' ? 'Memuat & mengkalkulasi data laporan real-time...' : 'Loading & calculating real-time report data...')}
          </span>
          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            {locale === 'id' ? 'Mohon tunggu sebentar, sedang sinkronisasi dengan database' : 'Please wait a moment, syncing with database'}
          </span>
        </div>
      </td>
    </tr>
  );
}

export default function ReportsCenterPage() {
  const { locale } = useI18n();
  const isId = locale === 'id';
  const { showToast } = useToast();
  const { activeOutlet, selectedOutletIds, user } = useAuth();
  const [activeCategory, setActiveCategory] = useState<ReportCategory>('SALES_TRANSACTIONS');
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

  // Report Data States
  const [salesData, setSalesData] = useState<any | null>(null);
  const [salesSubTab, setSalesSubTab] = useState<'OVERVIEW' | 'VOID_AUDIT'>('OVERVIEW');
  const [voidAuditType, setVoidAuditType] = useState<'VOID' | 'DISCOUNT'>('VOID');
  const [marginData, setMarginData] = useState<any | null>(null);
  const [profitLossData, setProfitLossData] = useState<any | null>(null);
  const [marginSubTab, setMarginSubTab] = useState<'STATEMENT' | 'PRODUCTS' | 'CATEGORIES' | 'TAX_SERVICE'>('STATEMENT');
  const [sessionData, setSessionData] = useState<any | null>(null);
  const [inventoryData, setInventoryData] = useState<any | null>(null);
  const [inventorySubTab, setInventorySubTab] = useState<'VALUATION' | 'PROCUREMENT'>('VALUATION');
  const [ratingsData, setRatingsData] = useState<any | null>(null);
  const [cohortData, setCohortData] = useState<any | null>(null);
  const [loyaltyData, setLoyaltyData] = useState<any | null>(null);
  const [cohortSubTab, setCohortSubTab] = useState<'MEMBERS' | 'POINTS' | 'PROMOTIONS'>('MEMBERS');
  const [promotionData, setPromotionData] = useState<any | null>(null);
  const [procurementData, setProcurementData] = useState<any | null>(null);
  const [taxServiceData, setTaxServiceData] = useState<any | null>(null);
  const [discountVoidData, setDiscountVoidData] = useState<any | null>(null);
  const [pettyCashData, setPettyCashData] = useState<any | null>(null);
  const [kitchenWasteData, setKitchenWasteData] = useState<any | null>(null);
  const [stockMovementData, setStockMovementData] = useState<any | null>(null);
  const [stockMovementSubTab, setStockMovementSubTab] = useState<'SUMMARY' | 'LOGS' | 'OPNAME'>('SUMMARY');
  const [paymentReconciliationData, setPaymentReconciliationData] = useState<any | null>(null);
  const [paymentRecSubTab, setPaymentRecSubTab] = useState<'CHANNELS' | 'LOGS'>('CHANNELS');
  const [tableOccupancyData, setTableOccupancyData] = useState<any | null>(null);
  const [tableOccSubTab, setTableOccSubTab] = useState<'TABLES' | 'DINING_TYPES' | 'SECTIONS'>('TABLES');
  const [kitchenSpeedData, setKitchenSpeedData] = useState<any | null>(null);
  const [kitchenSpeedSubTab, setKitchenSpeedSubTab] = useState<'STATIONS' | 'ITEMS' | 'LOGS'>('STATIONS');
  const [manufacturingData, setManufacturingData] = useState<any | null>(null);
  const [manufacturingSubTab, setManufacturingSubTab] = useState<'ORDERS' | 'MATERIALS' | 'BOM_RECIPES'>('ORDERS');
  const [selectedMoDetail, setSelectedMoDetail] = useState<any | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    startDate,
    endDate,
    searchTerm,
    stockMovementSubTab,
    paymentRecSubTab,
    tableOccSubTab,
    cohortSubTab,
    kitchenSpeedSubTab,
    manufacturingSubTab,
    marginSubTab,
    salesSubTab,
    voidAuditType,
    inventorySubTab,
  ]);

  useEffect(() => {
    const cat = REPORT_CATEGORIES.find((c) => c.tabs.some((t) => t.key === activeTab));
    if (cat && cat.id !== activeCategory) {
      setActiveCategory(cat.id);
    }
  }, [activeTab, activeCategory]);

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
        const [sRes, dvRes] = await Promise.all([
          api.get<any>(`/finance/reports/sales?${baseQuery}`),
          api.get<any>(`/finance/reports/discounts-void?${baseQuery}`),
        ]);
        if (reqId === latestReqIdRef.current) {
          setSalesData(sRes);
          setDiscountVoidData(dvRes);
        }
      } else if (activeTab === 'PAYMENT_RECONCILIATION') {
        const res = await api.get<any>(`/finance/reports/payment-reconciliation?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setPaymentReconciliationData(res);
      } else if (activeTab === 'MARGIN') {
        const [mRes, pnlRes, tsRes] = await Promise.all([
          api.get<any>(`/finance/reports/margin-analysis?${baseQuery}`),
          api.get<any>(`/finance/reports/profit-loss?${baseQuery}`),
          api.get<any>(`/finance/reports/tax-service?${baseQuery}`),
        ]);
        if (reqId === latestReqIdRef.current) {
          setMarginData(mRes);
          setProfitLossData(pnlRes);
          setTaxServiceData(tsRes);
        }
      } else if (activeTab === 'SESSIONS') {
        const res = await api.get<any>(`/finance/reports/sessions?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setSessionData(res);
      } else if (activeTab === 'INVENTORY') {
        const [invRes, procRes] = await Promise.all([
          api.get<any>(`/finance/reports/inventory-valuation?${baseQuery}`),
          api.get<any>(`/finance/reports/procurement?${baseQuery}`),
        ]);
        if (reqId === latestReqIdRef.current) {
          setInventoryData(invRes);
          setProcurementData(procRes);
        }
      } else if (activeTab === 'RATINGS') {
        const res = await api.get<any>(`/pos/reports/customer-ratings?${baseQuery}&limit=100`);
        if (reqId === latestReqIdRef.current) setRatingsData(res);
      } else if (activeTab === 'COHORT') {
        const [cRes, lRes, pRes] = await Promise.all([
          api.get<any>(`/finance/reports/customer-cohort?${baseQuery}`),
          api.get<any>(`/finance/reports/loyalty?${baseQuery}`),
          api.get<any>(`/finance/reports/promotions?${baseQuery}`),
        ]);
        if (reqId === latestReqIdRef.current) {
          setCohortData(cRes);
          setLoyaltyData(lRes);
          setPromotionData(pRes);
        }
      } else if (activeTab === 'PROMOTIONS') {
        const res = await api.get<any>(`/finance/reports/promotions?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setPromotionData(res);
      } else if (activeTab === 'PROCUREMENT') {
        const res = await api.get<any>(`/finance/reports/procurement?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setProcurementData(res);
      } else if (activeTab === 'TAX_SERVICE') {
        const res = await api.get<any>(`/finance/reports/tax-service?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setTaxServiceData(res);
      } else if (activeTab === 'DISCOUNTS_VOID') {
        const res = await api.get<any>(`/finance/reports/discounts-void?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setDiscountVoidData(res);
      } else if (activeTab === 'PETTY_CASH') {
        const res = await api.get<any>(`/finance/reports/petty-cash?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setPettyCashData(res);
      } else if (activeTab === 'KITCHEN_WASTE') {
        const res = await api.get<any>(`/finance/reports/kitchen-waste?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setKitchenWasteData(res);
      } else if (activeTab === 'STOCK_MOVEMENTS') {
        const res = await api.get<any>(`/finance/reports/stock-movements?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setStockMovementData(res);
      } else if (activeTab === 'TABLE_OCCUPANCY') {
        const res = await api.get<any>(`/finance/reports/table-occupancy?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setTableOccupancyData(res);
      } else if (activeTab === 'KITCHEN_SPEED') {
        const res = await api.get<any>(`/finance/reports/kitchen-speed?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setKitchenSpeedData(res);
      } else if (activeTab === 'MANUFACTURING') {
        const res = await api.get<any>(`/finance/reports/manufacturing?${baseQuery}`);
        if (reqId === latestReqIdRef.current) setManufacturingData(res);
      }
    } catch (e: any) {
      if (reqId === latestReqIdRef.current) {
        console.error('Failed to load report data:', e);
        showToast(e?.message || (locale === 'id' ? 'Gagal memuat data laporan real-time' : 'Failed to load report data'), 'error');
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
      SALES: locale === 'id' ? 'Laporan Penjualan & Omset Transaksi' : 'Sales & Revenue Report',
      PAYMENT_RECONCILIATION: locale === 'id' ? 'Laporan Rekonsiliasi Pembayaran & Estimasi MDR' : 'Payment Reconciliation & MDR Settlement Report',
      MARGIN: locale === 'id' ? 'Laporan Laba Kotor & Analisis Margin Produk' : 'Gross Profit & Product Margin Report',
      SESSIONS: locale === 'id' ? 'Laporan Rekonsiliasi Sesi & Shift Kasir' : 'Cashier Shifts & Reconciliation Report',
      INVENTORY: locale === 'id' ? 'Laporan Valuasi Aset & Saldo Stok Persediaan' : 'Inventory Valuation & Stock Balance Report',
      RATINGS: locale === 'id' ? 'Laporan Kepuasan & Ulasan Pelanggan (CSAT)' : 'Customer Satisfaction & Reviews Report (CSAT)',
      COHORT: locale === 'id' ? 'Laporan Analisis Retensi & Anggota Member' : 'Customer Retention & Member Cohort Report',
      PROMOTIONS: locale === 'id' ? 'Laporan Efektivitas Promosi & Voucher Diskon' : 'Promotions & Discount Vouchers Effectiveness Report',
      PROCUREMENT: locale === 'id' ? 'Laporan Pengadaan Barang & Kinerja Supplier' : 'Procurement & Supplier Performance Report',
      TAX_SERVICE: locale === 'id' ? 'Laporan Pajak & Biaya Layanan (Service Charge)' : 'Tax, Service Charge & Packaging Fee Report',
      DISCOUNTS_VOID: locale === 'id' ? 'Laporan Audit Diskon & Void Transaksi' : 'Discounts, Promos & Void Transaction Audit Report',
      PETTY_CASH: locale === 'id' ? 'Laporan Kas Kecil & Penyesuaian Laci Kasir' : 'Petty Cash & Drawer Adjustments Report',
      KITCHEN_WASTE: locale === 'id' ? 'Laporan Kerugian Limbah Makanan Dapur' : 'Kitchen Food Waste & Spoilage Loss Report',
      STOCK_MOVEMENTS: locale === 'id' ? 'Laporan Mutasi Stok & Selisih Opname' : 'Stock Movement Ledger & Opname Discrepancy Report',
      TABLE_OCCUPANCY: locale === 'id' ? 'Laporan Okupansi Meja & Pendapatan Restoran' : 'Table Occupancy & Dining Revenue Report',
      KITCHEN_SPEED: locale === 'id' ? 'Laporan Kecepatan Masak & Performa Dapur (KDS)' : 'Kitchen Prep Time & Speed of Service Report',
      MANUFACTURING: locale === 'id' ? 'Laporan Perintah Kerja Manufaktur & Deviasi Resep' : 'Manufacturing Orders & Recipe Variance Report',
    };

    return {
      outletName: activeOutlet?.name || (selectedOutletIds.length > 1 ? (locale === 'id' ? 'Konsolidasi Seluruh Cabang' : 'All Branches Consolidated') : (locale === 'id' ? 'Semua Outlet' : 'All Outlets')),
      outletAddress: activeOutlet?.address || '',
      outletPhone: activeOutlet?.phone || '',
      outletEmail: activeOutlet?.email || '',
      reportTitle: tabTitles[activeTab],
      periodLabel: `${startDate} ${locale === 'id' ? 's/d' : 'to'} ${endDate}`,
      printedBy: user?.displayName || user?.email || (locale === 'id' ? 'Staff Kasir' : 'Cashier Staff'),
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
        [locale === 'id' ? 'Total Penjualan Bersih (Net Sales)' : 'Net Sales', salesData.summary?.totalSalesNet || 0],
        ['Total Penjualan Kotor (Gross Sales)', salesData.summary?.totalSalesGross || 0],
        [locale === 'id' ? 'Total Diskon Diberikan' : 'Total Discounts Given', salesData.summary?.totalDiscount || 0],
        ['Total Pajak (PPN)', salesData.summary?.totalTax || 0],
        ['Rata-rata per Nota (AOV)', salesData.summary?.avgOrderValue || 0],
        ['Total Item Terjual', salesData.summary?.totalItemsSold || 0],
      ];

      sheets.push({
        name: isId ? 'Ringkasan Eksekutif' : 'Executive Summary',
        headers: isId ? ['Metrik Finansial', 'Nilai / Total'] : ['Financial Metric', 'Value / Total'],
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
        name: isId ? 'Daftar Transaksi' : 'Transaction List',
        headers: isId ? ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Subtotal (Rp)', 'Diskon (Rp)', 'Pajak (Rp)', 'Total Bersih (Rp)', 'Status'] : ['Order No.', 'Outlet', 'Cashier', 'Customer', 'Date', 'Subtotal (Rp)', 'Discount (Rp)', 'Tax (Rp)', 'Net Total (Rp)', 'Status'],
        rows: orderRows,
        totals: ['GRAND TOTAL', '', '', '', '', salesData.summary?.totalSalesGross || 0, salesData.summary?.totalDiscount || 0, salesData.summary?.totalTax || 0, salesData.summary?.totalSalesNet || 0, ''],
      });

      if (salesData.cashierBreakdown && salesData.cashierBreakdown.length > 0) {
        sheets.push({
          name: isId ? 'Kinerja Kasir' : 'Cashier Performance',
          headers: isId ? ['Nama Kasir', 'Jumlah Transaksi', 'Omset Kotor (Rp)', 'Diskon (Rp)', 'Omset Bersih (Rp)', 'Rata-rata/Nota (Rp)'] : ['Cashier Name', 'Transactions', 'Gross Revenue (Rp)', 'Discount (Rp)', 'Net Revenue (Rp)', 'Avg/Order (Rp)'],
          rows: salesData.cashierBreakdown.map((c: any) => [c.cashierName, c.orderCount, c.gross, c.discount, c.net, c.avgOrderValue]),
        });
      }

      if (discountVoidData?.voidOrders && discountVoidData.voidOrders.length > 0) {
        sheets.push({
          name: isId ? 'Audit Nota Void' : 'Void Orders Audit',
          headers: isId ? ['No. Nota', 'Tanggal', 'Outlet', 'Kasir', 'Pelanggan', 'Nilai Void (Rp)', 'Alasan Void'] : ['Order No.', 'Date', 'Outlet', 'Cashier', 'Customer', 'Void Amount (Rp)', 'Void Reason'],
          rows: discountVoidData.voidOrders.map((v: any) => [
            v.orderNumber,
            new Date(v.date).toLocaleString('id-ID'),
            v.outlet,
            v.cashier,
            v.customer,
            v.totalAmount,
            v.voidReason,
          ]),
        });
      }

      if (discountVoidData?.discountOrders && discountVoidData.discountOrders.length > 0) {
        sheets.push({
          name: isId ? 'Audit Diskon Kasir' : 'Cashier Discount Audit',
          headers: isId ? ['No. Nota', 'Tanggal', 'Outlet', 'Kasir', 'Pelanggan', 'Subtotal (Rp)', 'Diskon (Rp)', '% Diskon', 'Voucher', 'Total (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Cashier', 'Customer', 'Subtotal (Rp)', 'Discount (Rp)', '% Discount', 'Voucher', 'Total (Rp)'],
          rows: discountVoidData.discountOrders.map((d: any) => [
            d.orderNumber,
            new Date(d.date).toLocaleString('id-ID'),
            d.outlet,
            d.cashier,
            d.customer,
            d.subtotal,
            d.discountAmount,
            `${d.discountPercent}%`,
            d.voucherCode || '-',
            d.totalAmount,
          ]),
        });
      }
    } else if (activeTab === 'PAYMENT_RECONCILIATION' && paymentReconciliationData) {
      sheets.push({
        name: isId ? 'Kanal & Metode Pembayaran' : 'Payment Methods & Channels',
        headers: isId ? ['Kode', 'Metode Pembayaran', 'Tipe', 'Jumlah Transaksi', 'Penerimaan Bruto (Rp)', 'Pangsa Pasar (%)', 'Estimasi MDR (%)', 'Estimasi Potongan MDR (Rp)', 'Dana Bersih Cair (Rp)'] : ['Code', 'Payment Method', 'Type', 'Transactions', 'Gross Receipts (Rp)', 'Market Share (%)', 'Est MDR (%)', 'Est MDR Fee (Rp)', 'Net Settlement (Rp)'],
        rows: (paymentReconciliationData.methodBreakdown || []).map((m: any) => [
          m.code,
          m.name,
          m.type,
          m.transactionCount || 0,
          m.grossAmount || 0,
          `${m.sharePercent}%`,
          `${m.estimatedMdrRate}%`,
          m.estimatedMdrFee || 0,
          m.netSettlement || 0,
        ]),
        totals: [
          'TOTAL',
          '',
          '',
          paymentReconciliationData.summary?.totalTransactions || 0,
          paymentReconciliationData.summary?.totalGrossCollected || 0,
          '100%',
          '',
          paymentReconciliationData.summary?.totalEstimatedMdrFee || 0,
          paymentReconciliationData.summary?.totalNetSettlement || 0,
        ],
      });
      sheets.push({
        name: isId ? 'Rincian Transaksi Pembayaran' : 'Payment Transaction Details',
        headers: isId ? ['No. Pembayaran', 'No. Order', 'Waktu Transaksi', 'Outlet', 'Kasir', 'Metode Bayar', 'No. Referensi / Trace', 'Status', 'Nominal Bruto (Rp)', 'Estimasi Potongan MDR (Rp)', 'Dana Bersih Cair (Rp)', 'Catatan'] : ['Payment #', 'Order #', 'Transaction Time', 'Outlet', 'Cashier', 'Payment Method', 'Ref / Trace #', 'Status', 'Gross Amount (Rp)', 'Est MDR Fee (Rp)', 'Net Settlement (Rp)', 'Notes'],
        rows: (paymentReconciliationData.payments || []).map((p: any) => [
          p.paymentNumber,
          p.orderNumber,
          new Date(p.date).toLocaleString('id-ID'),
          p.outlet,
          p.cashier,
          p.methodName,
          p.referenceNumber || '-',
          p.status,
          p.grossAmount || 0,
          p.estimatedMdrFee || 0,
          p.netSettlement || 0,
          p.notes || '-',
        ]),
      });
    } else if (activeTab === 'MARGIN') {
      if (profitLossData?.statementRows) {
        sheets.push({
          name: isId ? 'Laba Rugi (P&L)' : 'Profit & Loss (P&L)',
          headers: isId ? ['Baris Laporan', 'Nilai Finansial (Rp)', '% Turnover', 'Tipe', 'Catatan'] : ['Line Item', 'Financial Value (Rp)', '% Turnover', 'Type', 'Notes'],
          rows: profitLossData.statementRows.map((r: any) => [
            r.label,
            r.amount ?? '',
            r.percentage !== null && r.percentage !== undefined ? `${r.percentage.toFixed(2)}%` : '',
            r.type,
            r.note || '',
          ]),
        });
      }
      if (marginData) {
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
          name: isId ? 'Margin Produk' : 'Product Margins',
          headers: isId ? ['SKU', 'Nama Produk', 'Kategori', 'Kelas ABC', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP / COGS (Rp)', 'Laba Kotor (Rp)', 'Margin (%)'] : ['SKU', 'Product Name', 'Category', 'ABC Class', 'Sold Qty', 'Revenue (Rp)', 'COGS (Rp)', 'Gross Profit (Rp)', 'Margin (%)'],
          rows,
          totals: ['TOTAL', '', '', '', '', marginData.summary?.totalRevenue || 0, marginData.summary?.totalCOGS || 0, marginData.summary?.totalGrossProfit || 0, `${(marginData.summary?.overallMarginPercent || 0).toFixed(2)}%`],
        });
      }
      if (profitLossData?.categoryBreakdown) {
        sheets.push({
          name: isId ? 'Margin Kategori' : 'Category Margins',
          headers: isId ? ['Kategori', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP (Rp)', 'Laba Kotor (Rp)', 'Margin (%)'] : ['Category', 'Sold Qty', 'Revenue (Rp)', 'COGS (Rp)', 'Gross Profit (Rp)', 'Margin (%)'],
          rows: profitLossData.categoryBreakdown.map((c: any) => [
            c.categoryName,
            c.qtySold || 0,
            c.revenue || 0,
            c.cogs || 0,
            c.grossProfit || 0,
            `${(c.marginPercent || 0).toFixed(2)}%`,
          ]),
        });
      }
      if (taxServiceData?.outletBreakdown) {
        sheets.push({
          name: isId ? 'Pajak & Service (Outlet)' : 'Tax & Service (Outlet)',
          headers: isId ? ['Outlet / Cabang', 'Penjualan Kena Pajak (Rp)', 'Pajak PPN (Rp)', 'Service Charge (Rp)', 'Biaya Kemasan (Rp)', 'Total Himpunan (Rp)', 'Total Nota'] : ['Outlet / Branch', 'Taxable Sales (Rp)', 'VAT (Rp)', 'Service Charge (Rp)', 'Packaging Fee (Rp)', 'Total Collected (Rp)', 'Orders Count'],
          rows: taxServiceData.outletBreakdown.map((o: any) => [
            o.outletName,
            o.taxableSales || 0,
            o.taxAmount || 0,
            o.serviceCharge || 0,
            o.packagingFee || 0,
            o.totalCollected || 0,
            o.orderCount || 0,
          ]),
        });
      }
      if (taxServiceData?.orders) {
        sheets.push({
          name: isId ? 'Pajak & Service (Log Nota)' : 'Tax & Service (Order Logs)',
          headers: isId ? ['No. Nota', 'Tanggal', 'Outlet', 'Subtotal (Rp)', 'Pajak (Rp)', 'Service Charge (Rp)', 'Kemasan (Rp)', 'Total (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Subtotal (Rp)', 'Tax (Rp)', 'Service Charge (Rp)', 'Packaging (Rp)', 'Total (Rp)'],
          rows: taxServiceData.orders.map((o: any) => [
            o.orderNumber,
            new Date(o.date).toLocaleString('id-ID'),
            o.outlet,
            o.subtotal || 0,
            o.tax || 0,
            o.serviceCharge || 0,
            o.packagingFee || 0,
            o.total || 0,
          ]),
        });
      }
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
        name: isId ? 'Valuasi Stok' : 'Stock Valuation',
        headers: isId ? ['SKU', 'Nama Produk', 'Kategori', 'Gudang', 'Stok Fisik', 'Stok Reserved', 'Stok Tersedia', 'Moving Avg Cost (Rp)', 'Total Valuasi Aset (Rp)', 'Status'] : ['SKU', 'Product Name', 'Category', 'Warehouse', 'Physical Stock', 'Reserved Stock', 'Available Stock', 'Moving Avg Cost (Rp)', 'Total Asset Valuation (Rp)', 'Status'],
        rows,
        totals: ['TOTAL NILAI ASET', '', '', '', inventoryData.summary?.totalOnHandQty || 0, '', inventoryData.summary?.totalAvailableQty || 0, '', inventoryData.summary?.totalValuation || 0, ''],
      });

      if (procurementData?.supplierBreakdown) {
        sheets.push({
          name: isId ? 'Pengadaan & Pemasok' : 'Procurement & Suppliers',
          headers: isId ? ['Nama Pemasok', 'Jumlah PO', 'Total Belanja (Rp)', 'Qty Dipesan', 'Qty Diterima', 'Qty Diretur', 'Tingkat Pemenuhan %'] : ['Supplier Name', 'Total POs', 'Total Spend (Rp)', 'Ordered Qty', 'Received Qty', 'Returned Qty', 'Fulfillment %'],
          rows: procurementData.supplierBreakdown.map((s: any) => [
            s.supplierName,
            s.poCount,
            s.totalSpend,
            s.qtyOrdered,
            s.qtyReceived,
            s.qtyReturned,
            `${s.fulfillmentRate}%`,
          ]),
        });
      }

      if (procurementData?.orders) {
        sheets.push({
          name: isId ? 'Daftar PO Pembelian' : 'Purchase Orders List',
          headers: isId ? ['No. PO', 'Tanggal', 'Pemasok', 'Gudang Tujuan', 'Total Belanja (Rp)', 'Status'] : ['PO No.', 'Date', 'Supplier', 'Destination Warehouse', 'Total Spend (Rp)', 'Status'],
          rows: procurementData.orders.map((po: any) => [
            po.poNumber,
            new Date(po.orderDate).toLocaleDateString('id-ID'),
            po.supplierName,
            po.warehouseName,
            po.totalAmount,
            po.status,
          ]),
        });
      }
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
        name: isId ? 'Rekonsiliasi Sesi Kasir' : 'Cashier Session Reconciliation',
        headers: isId ? ['ID Sesi', 'Outlet', 'Kasir', 'Register', 'Waktu Buka', 'Waktu Tutup', 'Modal Awal (Rp)', 'Kas Diharapkan (Rp)', 'Kas Fisik (Rp)', 'Selisih (Rp)', 'Status'] : ['Session ID', 'Outlet', 'Cashier', 'Register', 'Open Time', 'Close Time', 'Opening Float (Rp)', 'Expected Cash (Rp)', 'Actual Cash (Rp)', 'Variance (Rp)', 'Status'],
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
        name: isId ? 'Ulasan Pelanggan' : 'Customer Reviews',
        headers: isId ? ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Bintang (1-5)', 'Tag Pelayanan', 'Komentar', 'Total Belanja (Rp)'] : ['Order No.', 'Outlet', 'Cashier', 'Customer', 'Date', 'Stars (1-5)', 'Service Tags', 'Comments', 'Total Spend (Rp)'],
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
        name: isId ? 'Top Spenders Member' : 'Top Spending Members',
        headers: isId ? ['Ranking', 'Kode Member', 'Nama Member', 'No. Telepon', 'Tier', 'Frekuensi Transaksi', 'Total Belanja (Rp)', 'Poin Aktif'] : ['Rank', 'Member Code', 'Member Name', 'Phone #', 'Tier', 'Order Frequency', 'Total Spend (Rp)', 'Active Points'],
        rows,
      });

      if (loyaltyData?.recentActivities?.length) {
        sheets.push({
          name: isId ? 'Buku Poin Loyalitas' : 'Loyalty Points Ledger',
          headers: isId ? ['Waktu', 'Member', 'Tier', 'Tipe Mutasi', 'Poin', 'No. Dokumen', 'Catatan'] : ['Date/Time', 'Member', 'Tier', 'Type', 'Points', 'Document #', 'Notes'],
          rows: loyaltyData.recentActivities.map((l: any) => [
            new Date(l.createdAt).toLocaleString('id-ID'),
            l.customerName,
            l.customerTier || 'Standard',
            l.type,
            l.points,
            l.referenceDocNumber || '-',
            l.notes || '-',
          ]),
        });
      }

      if (promotionData?.promotionBreakdown?.length) {
        sheets.push({
          name: isId ? 'Kinerja Promosi & Voucher' : 'Promotion & Voucher Performance',
          headers: isId ? ['Kode Promo', 'Nama Program', 'Tipe', 'Total Penggunaan', 'Total Diskon (Rp)', 'Omset Terhasil (Rp)', 'ROI'] : ['Promo Code', 'Program Name', 'Type', 'Total Uses', 'Total Discounts (Rp)', 'Revenue Generated (Rp)', 'ROI'],
          rows: promotionData.promotionBreakdown.map((p: any) => {
            const roi = p.totalDiscount > 0 ? (p.salesGenerated / p.totalDiscount).toFixed(1) : '0';
            return [
              p.code,
              p.name,
              p.isVoucher ? 'Voucher' : 'Diskon Otomatis',
              p.usageCount,
              p.totalDiscount,
              p.salesGenerated,
              `${roi}x`,
            ];
          }),
        });
      }

      if (promotionData?.recentUsages?.length) {
        sheets.push({
          name: isId ? 'Riwayat Klaim Kupon' : 'Coupon Claim History',
          headers: isId ? ['Waktu Klaim', 'No. Order', 'Nama Pelanggan', 'Kode Kupon', 'Diskon Diberikan (Rp)'] : ['Claim Date', 'Order No.', 'Customer Name', 'Coupon Code', 'Discount Given (Rp)'],
          rows: promotionData.recentUsages.map((u: any) => [
            new Date(u.usedAt).toLocaleString('id-ID'),
            u.orderNumber || '-',
            u.customerName,
            u.voucherCode || u.promotionCode,
            u.discountAmount,
          ]),
        });
      }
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
        name: isId ? 'Kinerja Promosi' : 'Promo Performance',
        headers: isId ? ['Kode Promo', 'Nama Program', 'Tipe', 'Penggunaan', 'Diskon Diberikan (Rp)', 'Omset Terhasil (Rp)', 'ROI Omset'] : ['Promo Code', 'Program Name', 'Type', 'Usage', 'Discounts Given (Rp)', 'Revenue Generated (Rp)', 'ROI Sales'],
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
        headers: ['Nama Supplier', 'Total PO', 'Total Belanja (Rp)', 'Qty Dipesan', 'Qty Diterima', 'Qty Retur', locale === 'id' ? 'Tingkat Pemenuhan' : 'Fulfillment Rate'],
        rows,
      });
    } else if (activeTab === 'TAX_SERVICE' && taxServiceData) {
      sheets.push({
        name: isId ? 'Rekapitulasi Pajak' : 'Tax Recapitulation',
        headers: isId ? ['Cabang / Outlet', 'Jumlah Transaksi', 'Kena Pajak (Rp)', 'Pajak PB1/PPN (Rp)', 'Service Charge (Rp)', 'Biaya Kemasan (Rp)', 'Total Penerimaan (Rp)'] : ['Branch / Outlet', 'Transaction Count', 'Taxable (Rp)', 'VAT/PB1 Tax (Rp)', 'Service Charge (Rp)', 'Packaging Fee (Rp)', 'Total Receipts (Rp)'],
        rows: (taxServiceData.outletBreakdown || []).map((o: any) => [
          o.outletName,
          o.orderCount || 0,
          o.taxableSales || 0,
          o.taxAmount || 0,
          o.serviceCharge || 0,
          o.packagingFee || 0,
          o.totalCollected || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Rincian Transaksi Pajak' : 'Tax Transaction Details',
        headers: isId ? ['No. Order', 'Tanggal', 'Outlet', 'Subtotal (Rp)', 'Pajak (Rp)', 'Service Charge (Rp)', 'Biaya Kemasan (Rp)', 'Total Bersih (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Subtotal (Rp)', 'Tax (Rp)', 'Service Charge (Rp)', 'Packaging Fee (Rp)', 'Net Total (Rp)'],
        rows: (taxServiceData.orders || []).map((ord: any) => [
          ord.orderNumber,
          new Date(ord.date).toLocaleString('id-ID'),
          ord.outlet,
          ord.subtotal || 0,
          ord.tax || 0,
          ord.serviceCharge || 0,
          ord.packagingFee || 0,
          ord.total || 0,
        ]),
      });
    } else if (activeTab === 'DISCOUNTS_VOID' && discountVoidData) {
      sheets.push({
        name: isId ? 'Audit Diskon' : 'Discount Audit',
        headers: isId ? ['No. Order', 'Tanggal', 'Outlet', 'Kasir', 'Pelanggan', 'Subtotal (Rp)', 'Diskon (Rp)', '% Diskon', 'Voucher', 'Total Bayar (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Cashier', 'Customer', 'Subtotal (Rp)', 'Discount (Rp)', '% Discount', 'Voucher', 'Total Paid (Rp)'],
        rows: (discountVoidData.discountOrders || []).map((d: any) => [
          d.orderNumber,
          new Date(d.date).toLocaleString('id-ID'),
          d.outlet,
          d.cashier,
          d.customer,
          d.subtotal || 0,
          d.discountAmount || 0,
          `${d.discountPercent}%`,
          d.voucherCode || '-',
          d.totalAmount || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Audit Transaksi Void' : 'Void Transaction Audit',
        headers: isId ? ['No. Order', 'Tanggal', 'Outlet', 'Kasir', 'Nilai Void (Rp)', 'Alasan Void', 'Dibatalkan Oleh'] : ['Order No.', 'Date', 'Outlet', 'Cashier', 'Void Amount (Rp)', 'Void Reason', 'Cancelled By'],
        rows: (discountVoidData.voidOrders || []).map((v: any) => [
          v.orderNumber,
          new Date(v.date).toLocaleString('id-ID'),
          v.outlet,
          v.cashier,
          v.totalAmount || 0,
          v.voidReason || '-',
          v.voidedById || '-',
        ]),
      });
    } else if (activeTab === 'PETTY_CASH' && pettyCashData) {
      sheets.push({
        name: isId ? 'Kas Masuk & Keluar' : 'Petty Cash In & Out',
        headers: isId ? ['Waktu', 'Outlet', 'Register', 'No. Sesi', 'Kasir', 'Tipe', 'Nominal (Rp)', 'Alasan / Keperluan'] : ['Date/Time', 'Outlet', 'Register', 'Session #', 'Cashier', 'Type', 'Amount (Rp)', 'Reason / Purpose'],
        rows: (pettyCashData.adjustments || []).map((a: any) => [
          new Date(a.date).toLocaleString('id-ID'),
          a.outletName,
          a.registerName,
          a.sessionNumber,
          a.cashier,
          a.type === 'CASH_IN' ? 'KAS MASUK' : 'KAS KELUAR',
          a.amount || 0,
          a.reason || '-',
        ]),
      });
    } else if (activeTab === 'KITCHEN_WASTE' && kitchenWasteData) {
      sheets.push({
        name: isId ? 'Ringkasan Alasan' : 'Waste Reasons Summary',
        headers: isId ? ['Kategori Alasan', 'Frekuensi', 'Total Kerugian (Rp)'] : ['Reason Category', 'Frequency', 'Total Loss (Rp)'],
        rows: (kitchenWasteData.reasonBreakdown || []).map((r: any) => [
          r.reason,
          r.count || 0,
          r.totalCost || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Rincian Limbah Makanan' : 'Kitchen Waste Details',
        headers: isId ? ['Tanggal', 'Outlet', 'Produk', 'SKU', 'Qty Terbuang', 'Biaya Satuan (Rp)', 'Total Kerugian (Rp)', 'Alasan', 'No. Order Terkait', 'Dicatat Oleh'] : ['Date', 'Outlet', 'Product', 'SKU', 'Waste Qty', 'Unit Cost (Rp)', 'Total Loss (Rp)', 'Reason', 'Related Order', 'Logged By'],
        rows: (kitchenWasteData.wasteLogs || []).map((w: any) => [
          new Date(w.date).toLocaleString('id-ID'),
          w.outlet,
          w.product,
          w.sku || '-',
          w.quantity || 0,
          w.unitCost || 0,
          w.totalCost || 0,
          w.reason || '-',
          w.salesOrderId || '-',
          w.loggedBy || '-',
        ]),
      });
    } else if (activeTab === 'STOCK_MOVEMENTS' && stockMovementData) {
      sheets.push({
        name: isId ? 'Ringkasan per SKU' : 'Summary per SKU',
        headers: isId ? ['SKU', 'Nama Produk', 'Kategori', 'Gudang', 'Qty Masuk', 'Nilai Masuk (Rp)', 'Qty Keluar', 'Nilai Keluar (Rp)', 'Mutasi Bersih (Qty)', 'Nilai Bersih (Rp)'] : ['SKU', 'Product Name', 'Category', 'Warehouse', 'Qty In', 'Value In (Rp)', 'Qty Out', 'Value Out (Rp)', 'Net Qty', 'Net Value (Rp)'],
        rows: (stockMovementData.productSummary || []).map((p: any) => [
          p.sku,
          p.productName,
          p.categoryName,
          p.warehouseName,
          p.inQty || 0,
          p.inCost || 0,
          p.outQty || 0,
          p.outCost || 0,
          p.netQty || 0,
          p.netCost || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Buku Besar Mutasi (Log)' : 'Stock Movement Ledger (Log)',
        headers: isId ? ['Tanggal & Waktu', 'No. Referensi', 'Tipe Ref', 'Gudang', 'SKU', 'Produk', 'Tipe Mutasi', 'Qty Mutasi', 'Biaya/Unit (Rp)', 'Total Nilai (Rp)', 'Operator', 'Catatan'] : ['Date & Time', 'Reference #', 'Ref Type', 'Warehouse', 'SKU', 'Product', 'Movement Type', 'Movement Qty', 'Unit Cost (Rp)', 'Total Value (Rp)', 'Operator', 'Notes'],
        rows: (stockMovementData.movements || []).map((m: any) => [
          new Date(m.date).toLocaleString('id-ID'),
          m.referenceId || '-',
          m.referenceType || '-',
          m.warehouse,
          m.sku,
          m.productName,
          m.movementType,
          m.quantity,
          m.unitCost || 0,
          m.totalCost || 0,
          m.actor,
          m.notes || '-',
        ]),
      });
      sheets.push({
        name: isId ? 'Selisih Stock Opname' : 'Stock Opname Variances',
        headers: isId ? ['No. Dokumen', 'Tanggal Opname', 'Gudang', 'SKU', 'Nama Produk', 'Stok Sistem', 'Stok Fisik', 'Selisih (Qty)', 'Nilai Selisih (Rp)', 'Status', 'Pemeriksa', 'Catatan'] : ['Document #', 'Opname Date', 'Warehouse', 'SKU', 'Product Name', 'System Stock', 'Physical Stock', 'Variance Qty', 'Variance Value (Rp)', 'Status', 'Inspector', 'Notes'],
        rows: (stockMovementData.opnameDiscrepancies || []).map((o: any) => [
          o.opnameNumber,
          new Date(o.date).toLocaleString('id-ID'),
          o.warehouse,
          o.sku,
          o.productName,
          o.expectedQty || 0,
          o.actualQty || 0,
          o.varianceQty || 0,
          o.varianceCost || 0,
          o.status,
          o.inspector,
          o.notes || '-',
        ]),
      });
    } else if (activeTab === 'TABLE_OCCUPANCY' && tableOccupancyData) {
      sheets.push({
        name: isId ? 'Performa Meja Restoran' : 'Restaurant Table Performance',
        headers: isId ? ['Kode Meja', 'Nama Meja', 'Area / Section', 'Kapasitas (Pax)', 'Jumlah Order', 'Total Tamu', 'Total Omset (Rp)', 'Rata-rata Durasi (Menit)', 'Belanja/Tamu (Rp)'] : ['Table Code', 'Table Name', 'Area / Section', 'Capacity (Pax)', 'Orders', 'Guests', 'Total Revenue (Rp)', 'Avg Duration (Min)', 'Spend/Guest (Rp)'],
        rows: (tableOccupancyData.tablePerformance || []).map((t: any) => [
          t.code,
          t.name,
          t.sectionName,
          t.capacity || 4,
          t.orderCount || 0,
          t.totalGuests || 0,
          t.totalRevenue || 0,
          t.avgDurationMinutes || 0,
          t.avgSpendPerGuest || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Tipe Bersantap' : 'Dining Types',
        headers: isId ? ['Tipe Bersantap', 'Jumlah Transaksi', 'Total Omset (Rp)', 'Total Tamu (Pax)', 'Rata-rata per Nota (Rp)'] : ['Dining Type', 'Transactions', 'Total Revenue (Rp)', 'Total Guests (Pax)', 'Avg/Order (Rp)'],
        rows: (tableOccupancyData.diningBreakdown || []).map((d: any) => [
          d.label,
          d.count || 0,
          d.totalSales || 0,
          d.guestCount || 0,
          d.avgOrderValue || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Performa Area / Section' : 'Area / Section Performance',
        headers: isId ? ['Nama Area', 'Jumlah Transaksi', 'Total Tamu', 'Total Omset (Rp)'] : ['Area Name', 'Transactions', 'Total Guests', 'Total Revenue (Rp)'],
        rows: (tableOccupancyData.sectionBreakdown || []).map((s: any) => [
          s.sectionName,
          s.orderCount || 0,
          s.totalGuests || 0,
          s.totalRevenue || 0,
        ]),
      });
    } else if (activeTab === 'KITCHEN_SPEED' && kitchenSpeedData) {
      sheets.push({
        name: isId ? 'Performa Stasiun Dapur' : 'Kitchen Station Performance',
        headers: isId ? ['Kode', 'Nama Stasiun', 'Cabang / Outlet', 'Total Tiket', 'Total Menu', 'Menu Selesai', 'Rata-rata Durasi (Menit)', '% Tepat Waktu (<=15m)'] : ['Code', 'Station Name', 'Branch / Outlet', 'Total Tickets', 'Total Items', 'Completed Items', 'Avg Duration (Min)', '% On-Time (<=15m)'],
        rows: (kitchenSpeedData.stationBreakdown || []).map((st: any) => [
          st.stationCode,
          st.stationName,
          st.outletName,
          st.totalTickets || 0,
          st.totalItems || 0,
          st.completedItems || 0,
          st.avgPrepMinutes || 0,
          `${st.onTimeRatePercent || 0}%`,
        ]),
      });
      sheets.push({
        name: isId ? 'Durasi Masak Menu' : 'Menu Cooking Times',
        headers: isId ? ['Nama Menu / Produk', 'Varian', 'Total Dipesan', 'Selesai Dimasak', 'Rata-rata Durasi (Menit)', 'Durasi Terlama (Menit)'] : ['Menu / Product Name', 'Variant', 'Total Ordered', 'Finished Cooking', 'Avg Duration (Min)', 'Max Duration (Min)'],
        rows: (kitchenSpeedData.itemSpeedBreakdown || []).map((i: any) => [
          i.productName,
          i.variantName || '-',
          i.totalOrdered || 0,
          i.completedCount || 0,
          i.avgPrepMinutes || 0,
          i.maxDurationMinutes || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Log Tiket Pesanan' : 'Kitchen Order Ticket Logs',
        headers: isId ? ['No. Tiket', 'No. Order', 'Layanan', 'Meja', 'Stasiun', 'Menu', 'Qty', 'Status', 'Waktu Tiket', 'Mulai Masak', 'Selesai Masak', 'Durasi (Menit)', 'Kecepatan'] : ['Ticket #', 'Order #', 'Service', 'Table', 'Station', 'Item', 'Qty', 'Status', 'Ticket Time', 'Start Cook', 'Finish Cook', 'Duration (Min)', 'Speed'],
        rows: (kitchenSpeedData.logs || []).map((l: any) => [
          l.ticketNumber,
          l.orderNumber,
          l.diningType,
          l.tableName,
          l.stationName,
          l.productName,
          l.quantity,
          l.status,
          new Date(l.orderedAt).toLocaleString('id-ID'),
          l.cookingStartedAt ? new Date(l.cookingStartedAt).toLocaleString('id-ID') : '-',
          l.doneAt ? new Date(l.doneAt).toLocaleString('id-ID') : '-',
          l.prepDurationMinutes != null ? l.prepDurationMinutes : '-',
          l.speedCategory,
        ]),
      });
    } else if (activeTab === 'MANUFACTURING' && manufacturingData) {
      sheets.push({
        name: isId ? 'Perintah Kerja (MO)' : 'Manufacturing Orders (MO)',
        headers: isId ? ['No. MO', 'Resep / Formula BOM', 'Outlet', 'Gudang', 'Status', 'Biaya Rencana (Rp)', 'Biaya Aktual (Rp)', 'Deviasi Biaya (Rp)', 'Deviasi (%)', 'Rendemen Hasil (%)', 'Waktu Dibuat', 'Waktu Selesai', 'Operator'] : ['MO #', 'Recipe / BOM Formula', 'Outlet', 'Warehouse', 'Status', 'Planned Cost (Rp)', 'Actual Cost (Rp)', 'Cost Variance (Rp)', 'Deviation (%)', 'Yield (%)', 'Created Time', 'Finished Time', 'Operator'],
        rows: (manufacturingData.orders || []).map((mo: any) => [
          mo.moNumber,
          mo.bomName,
          mo.outletName,
          mo.warehouseName,
          mo.status,
          mo.plannedCost || 0,
          mo.actualCost || 0,
          mo.costVariance || 0,
          `${mo.costVariancePercent || 0}%`,
          `${mo.yieldRatePercent || 0}%`,
          new Date(mo.createdAt).toLocaleString('id-ID'),
          mo.completedAt ? new Date(mo.completedAt).toLocaleString('id-ID') : '-',
          mo.createdByName || '-',
        ]),
      });
      sheets.push({
        name: isId ? 'Pemakaian Bahan Baku' : 'Raw Material Usage',
        headers: isId ? ['Bahan Baku', 'SKU', 'Satuan', 'Qty Rencana', 'Qty Terpakai', 'Selisih (Variance)', 'Selisih (%)', 'Total Biaya Terpakai (Rp)'] : ['Raw Material', 'SKU', 'Unit', 'Planned Qty', 'Consumed Qty', 'Variance (Qty)', 'Variance (%)', 'Total Cost Consumed (Rp)'],
        rows: (manufacturingData.materialBreakdown || []).map((m: any) => [
          m.productName,
          m.sku,
          m.uomSymbol,
          m.totalQtyRequired || 0,
          m.totalQtyConsumed || 0,
          m.varianceQty || 0,
          `${m.variancePercent || 0}%`,
          m.totalCost || 0,
        ]),
      });
      sheets.push({
        name: isId ? 'Performa Formula Resep' : 'Recipe BOM Performance',
        headers: isId ? ['Kode Resep', 'Nama Resep / BOM', 'Total Runs', 'Selesai', 'Biaya Rencana (Rp)', 'Biaya Aktual (Rp)', 'Selisih Biaya (Rp)', 'Rata-rata Rendemen (%)'] : ['Recipe Code', 'Recipe / BOM Name', 'Total Runs', 'Completed', 'Planned Cost (Rp)', 'Actual Cost (Rp)', 'Cost Variance (Rp)', 'Avg Yield (%)'],
        rows: (manufacturingData.bomBreakdown || []).map((b: any) => [
          b.bomCode,
          b.bomName,
          b.totalRuns || 0,
          b.completedRuns || 0,
          b.totalPlannedCost || 0,
          b.totalActualCost || 0,
          b.costVariance || 0,
          `${b.avgYieldRate || 0}%`,
        ]),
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

    if (activeTab === 'SALES') {
      if (salesSubTab === 'VOID_AUDIT' && voidAuditType === 'VOID' && discountVoidData?.voidOrders) {
        headers = isId ? ['No. Order', 'Tanggal', 'Outlet', 'Kasir', 'Pelanggan', 'Nilai Void (Rp)', 'Alasan Void'] : ['Order No.', 'Date', 'Outlet', 'Cashier', 'Customer', 'Void Value (Rp)', 'Void Reason'];
        rows = discountVoidData.voidOrders.map((v: any) => [
          v.orderNumber,
          new Date(v.date).toLocaleString('id-ID'),
          v.outlet,
          v.cashier,
          v.customer,
          v.totalAmount,
          v.voidReason,
        ]);
      } else if (salesSubTab === 'VOID_AUDIT' && voidAuditType === 'DISCOUNT' && discountVoidData?.discountOrders) {
        headers = isId ? ['No. Order', 'Tanggal', 'Outlet', 'Kasir', 'Pelanggan', 'Subtotal (Rp)', 'Diskon (Rp)', '% Diskon', 'Voucher', 'Total (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Cashier', 'Customer', 'Subtotal (Rp)', 'Discount (Rp)', '% Discount', 'Voucher', 'Total (Rp)'];
        rows = discountVoidData.discountOrders.map((d: any) => [
          d.orderNumber,
          new Date(d.date).toLocaleString('id-ID'),
          d.outlet,
          d.cashier,
          d.customer,
          d.subtotal,
          d.discountAmount,
          `${d.discountPercent}%`,
          d.voucherCode || '-',
          d.totalAmount,
        ]);
      } else if (salesData) {
        headers = isId ? ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Subtotal (Rp)', 'Diskon (Rp)', 'Pajak (Rp)', 'Total Bersih (Rp)', 'Status'] : ['Order No.', 'Outlet', 'Cashier', 'Customer', 'Date', 'Subtotal (Rp)', 'Discount (Rp)', 'Tax (Rp)', 'Net Total (Rp)', 'Status'];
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
      }
    } else if (activeTab === 'PAYMENT_RECONCILIATION' && paymentReconciliationData) {
      headers = isId ? ['No. Pembayaran', 'No. Order', 'Waktu', 'Outlet', 'Kasir', 'Metode Bayar', 'Tipe', 'No. Ref/Trace', 'Status', 'Nominal Bruto (Rp)', 'Estimasi Potongan MDR (Rp)', 'Dana Bersih Cair (Rp)'] : ['Payment #', 'Order #', 'Time', 'Outlet', 'Cashier', 'Method', 'Type', 'Ref/Trace #', 'Status', 'Gross (Rp)', 'Est MDR Fee (Rp)', 'Net Settlement (Rp)'];
      rows = (paymentReconciliationData.payments || []).map((p: any) => [
        p.paymentNumber,
        p.orderNumber,
        new Date(p.date).toLocaleString('id-ID'),
        p.outlet,
        p.cashier,
        p.methodName,
        p.methodType,
        p.referenceNumber || '-',
        p.status,
        p.grossAmount || 0,
        p.estimatedMdrFee || 0,
        p.netSettlement || 0,
      ]);
    } else if (activeTab === 'MARGIN') {
      if (marginSubTab === 'STATEMENT' && profitLossData?.statementRows) {
        headers = isId ? ['Baris Laporan', 'Nilai Finansial (Rp)', '% Turnover', 'Tipe', 'Catatan'] : ['Report Line', 'Financial Value (Rp)', '% Turnover', 'Type', 'Notes'];
        rows = profitLossData.statementRows.map((r: any) => [
          r.label,
          r.amount ?? '',
          r.percentage !== null && r.percentage !== undefined ? `${r.percentage.toFixed(2)}%` : '',
          r.type,
          r.note || '',
        ]);
      } else if (marginSubTab === 'CATEGORIES' && profitLossData?.categoryBreakdown) {
        headers = isId ? ['Kategori', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP (Rp)', 'Laba Kotor (Rp)', 'Margin (%)'] : ['Category', 'Sold Qty', 'Revenue (Rp)', 'COGS (Rp)', 'Gross Profit (Rp)', 'Margin (%)'];
        rows = profitLossData.categoryBreakdown.map((c: any) => [
          c.categoryName,
          c.qtySold || 0,
          c.revenue || 0,
          c.cogs || 0,
          c.grossProfit || 0,
          `${(c.marginPercent || 0).toFixed(2)}%`,
        ]);
      } else if (marginSubTab === 'TAX_SERVICE' && taxServiceData?.orders) {
        headers = isId ? ['No. Order', 'Tanggal', 'Outlet', 'Subtotal (Rp)', 'Pajak PPN (Rp)', 'Service Charge (Rp)', 'Biaya Kemasan (Rp)', 'Total Bersih (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Subtotal (Rp)', 'VAT (Rp)', 'Service Charge (Rp)', 'Packaging Fee (Rp)', 'Net Total (Rp)'];
        rows = taxServiceData.orders.map((o: any) => [
          o.orderNumber,
          new Date(o.date).toLocaleString('id-ID'),
          o.outlet,
          o.subtotal || 0,
          o.tax || 0,
          o.serviceCharge || 0,
          o.packagingFee || 0,
          o.total || 0,
        ]);
      } else if (marginData) {
        headers = isId ? ['SKU', 'Nama Produk', 'Kategori', 'Kelas ABC', 'Qty Terjual', 'Pendapatan (Rp)', 'HPP / COGS (Rp)', 'Laba Kotor (Rp)', 'Margin (%)'] : ['SKU', 'Product Name', 'Category', 'ABC Class', 'Sold Qty', 'Revenue (Rp)', 'COGS (Rp)', 'Gross Profit (Rp)', 'Margin (%)'];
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
      }
    } else if (activeTab === 'INVENTORY') {
      if (inventorySubTab === 'PROCUREMENT' && procurementData?.supplierBreakdown) {
        headers = isId ? ['Nama Supplier', 'Total PO', 'Total Belanja (Rp)', 'Qty Dipesan', 'Qty Diterima', 'Qty Diretur', 'Tingkat Pemenuhan %'] : ['Supplier Name', 'Total POs', 'Total Spend (Rp)', 'Ordered Qty', 'Received Qty', 'Returned Qty', 'Fulfillment %'];
        rows = (procurementData.supplierBreakdown || []).map((s: any) => [
          s.supplierName || '-',
          s.poCount || 0,
          s.totalSpend || 0,
          s.qtyOrdered || 0,
          s.qtyReceived || 0,
          s.qtyReturned || 0,
          `${s.fulfillmentRate || 0}%`,
        ]);
      } else if (inventoryData) {
        headers = isId ? ['SKU', 'Nama Produk', 'Kategori', 'Gudang', 'Stok Fisik', 'Stok Reserved', 'Stok Tersedia', 'Moving Avg Cost (Rp)', 'Total Nilai Aset (Rp)', 'Status'] : ['SKU', 'Product Name', 'Category', 'Warehouse', 'Physical Stock', 'Reserved Stock', 'Available Stock', 'Moving Avg Cost (Rp)', 'Asset Valuation (Rp)', 'Status'];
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
      }
    } else if (activeTab === 'SESSIONS' && sessionData) {
      headers = isId ? ['ID Sesi', 'Outlet', 'Kasir', 'Register', 'Waktu Buka', 'Waktu Tutup', 'Modal Awal', 'Kas Diharapkan', 'Kas Fisik', 'Selisih Kas'] : ['Session ID', 'Outlet', 'Cashier', 'Register', 'Open Time', 'Close Time', 'Opening Float', 'Expected Cash', 'Actual Cash', 'Cash Variance'];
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
      headers = isId ? ['No. Order', 'Outlet', 'Kasir', 'Pelanggan', 'Tanggal', 'Bintang (1-5)', 'Tag', 'Ulasan', 'Total Belanja (Rp)'] : ['Order No.', 'Outlet', 'Cashier', 'Customer', 'Date', 'Stars (1-5)', 'Tags', 'Review', 'Total Spend (Rp)'];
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
    } else if (activeTab === 'COHORT') {
      if (cohortSubTab === 'POINTS' && loyaltyData) {
        headers = isId ? ['Waktu', 'Member', 'Tier', 'Tipe Mutasi', 'Poin', 'No. Referensi', 'Catatan'] : ['Date/Time', 'Member', 'Tier', 'Mutation Type', 'Points', 'Reference #', 'Notes'];
        rows = (loyaltyData.recentActivities || []).map((l: any) => [
          new Date(l.createdAt).toLocaleString('id-ID'),
          l.customerName,
          l.customerTier || 'Standard',
          l.type,
          l.points,
          l.referenceDocNumber || '-',
          l.notes || '-',
        ]);
      } else if (cohortSubTab === 'PROMOTIONS' && promotionData?.promotionBreakdown) {
        headers = isId ? ['Kode Promo', 'Nama Program', 'Tipe', 'Total Penggunaan', 'Total Diskon (Rp)', 'Omset Terstimulasi (Rp)', 'Efektivitas (ROI)'] : ['Promo Code', 'Program Name', 'Type', 'Total Usage', 'Discounts Given (Rp)', 'Stimulated Sales (Rp)', 'ROI'];
        rows = (promotionData.promotionBreakdown || []).map((p: any) => {
          const roi = p.totalDiscount > 0 ? (p.salesGenerated / p.totalDiscount).toFixed(1) : '0';
          return [
            p.code || '-',
            p.name || '-',
            p.isVoucher ? 'Voucher' : 'Diskon Otomatis',
            p.usageCount || 0,
            p.totalDiscount || 0,
            p.salesGenerated || 0,
            `${roi}x`,
          ];
        });
      } else if (cohortData) {
        headers = isId ? ['ID Pelanggan', 'Nama Member', 'No. Kontak', 'Tier', 'Frekuensi', 'Total Belanja (Rp)', 'Poin Aktif'] : ['Customer ID', 'Member Name', 'Contact #', 'Tier', 'Frequency', 'Total Spend (Rp)', 'Active Points'];
        rows = (cohortData.topSpenders || []).map((c: any) => [
          c.code || c.id,
          c.name || '-',
          c.phone || '-',
          c.tier || 'Standard',
          c.periodOrders || 0,
          c.periodSpent || 0,
          c.redeemablePoints || 0,
        ]);
      }
    } else if (activeTab === 'PROMOTIONS' && promotionData) {
      headers = isId ? ['Kode Promo', 'Nama Program', 'Tipe', 'Total Pakai', 'Total Diskon (Rp)', 'Omset Terhasil (Rp)'] : ['Promo Code', 'Program Name', 'Type', 'Total Uses', 'Total Discounts (Rp)', 'Revenue Generated (Rp)'];
      rows = (promotionData.promotionBreakdown || []).map((p: any) => [
        p.code || '-',
        p.name || '-',
        p.isVoucher ? 'Voucher' : 'Diskon Otomatis',
        p.usageCount || 0,
        p.totalDiscount || 0,
        p.salesGenerated || 0,
      ]);
    } else if (activeTab === 'PROCUREMENT' && procurementData) {
      headers = isId ? ['Supplier', 'Total PO', 'Total Belanja (Rp)', 'Qty Order', 'Qty Terima', 'Qty Retur', 'Fulfillment %'] : ['Supplier', 'Total POs', 'Total Spend (Rp)', 'Ordered Qty', 'Received Qty', 'Returned Qty', 'Fulfillment %'];
      rows = (procurementData.supplierBreakdown || []).map((s: any) => [
        s.supplierName || '-',
        s.poCount || 0,
        s.totalSpend || 0,
        s.qtyOrdered || 0,
        s.qtyReceived || 0,
        s.qtyReturned || 0,
        `${s.fulfillmentRate || 0}%`,
      ]);
    } else if (activeTab === 'TAX_SERVICE' && taxServiceData) {
      headers = isId ? ['No. Order', 'Tanggal', 'Outlet', 'Subtotal (Rp)', 'Pajak (Rp)', 'Service Charge (Rp)', 'Biaya Kemasan (Rp)', 'Total (Rp)'] : ['Order No.', 'Date', 'Outlet', 'Subtotal (Rp)', 'Tax (Rp)', 'Service Charge (Rp)', 'Packaging Fee (Rp)', 'Total (Rp)'];
      rows = (taxServiceData.orders || []).map((o: any) => [
        o.orderNumber,
        new Date(o.date).toLocaleString('id-ID'),
        o.outlet,
        o.subtotal || 0,
        o.tax || 0,
        o.serviceCharge || 0,
        o.packagingFee || 0,
        o.total || 0,
      ]);
    } else if (activeTab === 'DISCOUNTS_VOID' && discountVoidData) {
      headers = isId ? ['Tipe', 'No. Order', 'Tanggal', 'Outlet', 'Kasir', 'Nominal (Rp)', 'Keterangan / Alasan'] : ['Type', 'Order No.', 'Date', 'Outlet', 'Cashier', 'Amount (Rp)', 'Notes / Reason'];
      rows = [
        ...(discountVoidData.discountOrders || []).map((d: any) => [
          'DISKON',
          d.orderNumber,
          new Date(d.date).toLocaleString('id-ID'),
          d.outlet,
          d.cashier,
          d.discountAmount || 0,
          `Diskon ${d.discountPercent}% (Voucher: ${d.voucherCode || '-'})`,
        ]),
        ...(discountVoidData.voidOrders || []).map((v: any) => [
          'VOID',
          v.orderNumber,
          new Date(v.date).toLocaleString('id-ID'),
          v.outlet,
          v.cashier,
          v.totalAmount || 0,
          v.voidReason || '-',
        ]),
      ];
    } else if (activeTab === 'PETTY_CASH' && pettyCashData) {
      headers = isId ? ['Waktu', 'Outlet', 'Register', 'No. Sesi', 'Kasir', 'Tipe', 'Nominal (Rp)', 'Alasan'] : ['Time', 'Outlet', 'Register', 'Session #', 'Cashier', 'Type', 'Amount (Rp)', 'Reason'];
      rows = (pettyCashData.adjustments || []).map((a: any) => [
        new Date(a.date).toLocaleString('id-ID'),
        a.outletName,
        a.registerName,
        a.sessionNumber,
        a.cashier,
        a.type,
        a.amount || 0,
        a.reason || '-',
      ]);
    } else if (activeTab === 'KITCHEN_WASTE' && kitchenWasteData) {
      headers = isId ? ['Tanggal', 'Outlet', 'Produk', 'SKU', 'Qty', 'Biaya Satuan (Rp)', 'Total Kerugian (Rp)', 'Alasan', 'No. Order', 'Dicatat Oleh'] : ['Date', 'Outlet', 'Product', 'SKU', 'Qty', 'Unit Cost (Rp)', 'Total Loss (Rp)', 'Reason', 'Order No.', 'Logged By'];
      rows = (kitchenWasteData.wasteLogs || []).map((w: any) => [
        new Date(w.date).toLocaleString('id-ID'),
        w.outlet,
        w.product,
        w.sku || '-',
        w.quantity || 0,
        w.unitCost || 0,
        w.totalCost || 0,
        w.reason || '-',
        w.salesOrderId || '-',
        w.loggedBy || '-',
      ]);
    } else if (activeTab === 'STOCK_MOVEMENTS' && stockMovementData) {
      headers = isId ? ['Tanggal', 'No. Referensi', 'Gudang', 'SKU', 'Produk', 'Tipe Mutasi', 'Qty', 'Total Nilai (Rp)', 'Operator'] : ['Date', 'Reference #', 'Warehouse', 'SKU', 'Product', 'Movement Type', 'Qty', 'Total Value (Rp)', 'Operator'];
      rows = (stockMovementData.movements || []).map((m: any) => [
        new Date(m.date).toLocaleString('id-ID'),
        m.referenceId || '-',
        m.warehouse,
        m.sku,
        m.productName,
        m.movementType,
        m.quantity,
        m.totalCost || 0,
        m.actor,
      ]);
    } else if (activeTab === 'TABLE_OCCUPANCY' && tableOccupancyData) {
      headers = isId ? ['Kode Meja', 'Nama Meja', 'Area', 'Kapasitas', 'Order', 'Tamu', 'Total Omset (Rp)', 'Durasi (Menit)'] : ['Table Code', 'Table Name', 'Area', 'Capacity', 'Orders', 'Guests', 'Total Revenue (Rp)', 'Duration (Min)'];
      rows = (tableOccupancyData.tablePerformance || []).map((t: any) => [
        t.code,
        t.name,
        t.sectionName,
        t.capacity,
        t.orderCount,
        t.totalGuests,
        t.totalRevenue,
        t.avgDurationMinutes,
      ]);
    } else if (activeTab === 'KITCHEN_SPEED' && kitchenSpeedData) {
      if (kitchenSpeedSubTab === 'STATIONS') {
        headers = isId ? ['Kode Stasiun', 'Nama Stasiun', 'Cabang', 'Total Tiket', 'Total Menu', 'Selesai', 'Rata-rata Durasi (Menit)', '% Tepat Waktu'] : ['Station Code', 'Station Name', 'Branch', 'Total Tickets', 'Total Items', 'Completed', 'Avg Duration (Min)', '% On-Time'];
        rows = (kitchenSpeedData.stationBreakdown || []).map((st: any) => [
          st.stationCode,
          st.stationName,
          st.outletName,
          st.totalTickets || 0,
          st.totalItems || 0,
          st.completedItems || 0,
          st.avgPrepMinutes || 0,
          `${st.onTimeRatePercent || 0}%`,
        ]);
      } else if (kitchenSpeedSubTab === 'ITEMS') {
        headers = isId ? ['Nama Menu', 'Varian', 'Total Dipesan', 'Selesai Dimasak', 'Rata-rata Durasi (Menit)', 'Durasi Terlama (Menit)'] : ['Item Name', 'Variant', 'Total Ordered', 'Completed', 'Avg Duration (Min)', 'Max Duration (Min)'];
        rows = (kitchenSpeedData.itemSpeedBreakdown || []).map((i: any) => [
          i.productName,
          i.variantName || '-',
          i.totalOrdered || 0,
          i.completedCount || 0,
          i.avgPrepMinutes || 0,
          i.maxDurationMinutes || 0,
        ]);
      } else {
        headers = isId ? ['No. Tiket', 'No. Order', 'Layanan', 'Meja', 'Stasiun', 'Menu', 'Qty', 'Status', 'Durasi (Menit)', 'Kecepatan'] : ['Ticket #', 'Order #', 'Service', 'Table', 'Station', 'Item', 'Qty', 'Status', 'Duration (Min)', 'Speed'];
        rows = (kitchenSpeedData.logs || []).map((l: any) => [
          l.ticketNumber,
          l.orderNumber,
          l.diningType,
          l.tableName,
          l.stationName,
          l.productName,
          l.quantity,
          l.status,
          l.prepDurationMinutes != null ? l.prepDurationMinutes : '-',
          l.speedCategory,
        ]);
      }
    } else if (activeTab === 'MANUFACTURING' && manufacturingData) {
      if (manufacturingSubTab === 'MATERIALS') {
        headers = isId ? ['Bahan Baku', 'SKU', 'Satuan', 'Qty Rencana', 'Qty Terpakai', 'Selisih Qty', 'Selisih %', 'Total Biaya (Rp)'] : ['Raw Material', 'SKU', 'Unit', 'Planned Qty', 'Consumed Qty', 'Qty Variance', 'Variance %', 'Total Cost (Rp)'];
        rows = (manufacturingData.materialBreakdown || []).map((m: any) => [
          m.productName,
          m.sku,
          m.uomSymbol,
          m.totalQtyRequired || 0,
          m.totalQtyConsumed || 0,
          m.varianceQty || 0,
          `${m.variancePercent || 0}%`,
          m.totalCost || 0,
        ]);
      } else if (manufacturingSubTab === 'BOM_RECIPES') {
        headers = isId ? ['Kode Resep', 'Nama Resep', 'Total Runs', 'Selesai', 'Biaya Rencana (Rp)', 'Biaya Aktual (Rp)', 'Selisih (Rp)', 'Rendemen (%)'] : ['Recipe Code', 'Recipe Name', 'Total Runs', 'Completed', 'Planned Cost (Rp)', 'Actual Cost (Rp)', 'Variance (Rp)', 'Yield (%)'];
        rows = (manufacturingData.bomBreakdown || []).map((b: any) => [
          b.bomCode,
          b.bomName,
          b.totalRuns || 0,
          b.completedRuns || 0,
          b.totalPlannedCost || 0,
          b.totalActualCost || 0,
          b.costVariance || 0,
          `${b.avgYieldRate || 0}%`,
        ]);
      } else {
        headers = isId ? ['No. MO', 'Resep BOM', 'Outlet', 'Gudang', 'Status', 'Biaya Rencana (Rp)', 'Biaya Aktual (Rp)', 'Selisih Biaya (Rp)', 'Rendemen (%)'] : ['MO #', 'BOM Recipe', 'Outlet', 'Warehouse', 'Status', 'Planned Cost (Rp)', 'Actual Cost (Rp)', 'Cost Variance (Rp)', 'Yield (%)'];
        rows = (manufacturingData.orders || []).map((mo: any) => [
          mo.moNumber,
          mo.bomName,
          mo.outletName,
          mo.warehouseName,
          mo.status,
          mo.plannedCost || 0,
          mo.actualCost || 0,
          mo.costVariance || 0,
          `${mo.yieldRatePercent || 0}%`,
        ]);
      }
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
            <div><strong>{locale === 'id' ? 'Periode:' : 'Period:'}</strong> {meta.periodLabel}</div>
            <div><strong>{locale === 'id' ? 'Dicetak:' : 'Printed:'}</strong> {meta.printedAt}</div>
            <div><strong>{locale === 'id' ? 'Oleh:' : 'By:'}</strong> {meta.printedBy}</div>
          </div>
        </div>
      </div>

      {/* Modern Floating Sticky Filter & Action Bar */}
      <div
        className="card no-print"
        style={{
          position: 'sticky',
          top: '12px',
          zIndex: 40,
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          padding: '14px 20px',
          marginBottom: '18px',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {/* Row 1: Title, BI Link, and Export Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>📊</span> {locale === 'id' ? 'Pusat Laporan & Analitik Terpadu' : 'Reports & Analytics Center'}
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: '2px 0 0 0' }}>
              {locale === 'id'
                ? 'Laporan real-time penjualan, margin P&L, sesi kasir, stok valuasi, kepuasan CSAT & pengadaan'
                : 'Real-time multi-dimensional reporting for sales, profit margins, shifts, stock valuation & CSAT'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <Link
              href="/marketing/insights"
              className="btn btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', borderRadius: 'var(--radius-full)' }}
            >
              <span>💡</span> Marketing BI Insights →
            </Link>
            <button
              type="button"
              onClick={handleExportExcel}
              className="btn btn-secondary btn-sm"
              style={{ fontWeight: 700, color: 'var(--color-success)', borderColor: 'rgba(16, 185, 129, 0.35)', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', borderRadius: 'var(--radius-full)' }}
              disabled={loading}
              title={isId ? 'Ekspor Laporan ke Spreadsheet Excel (.xlsx) dengan Format Lengkap' : 'Export Report to Excel (.xlsx) Spreadsheet'}
            >
              <span>📗</span> Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn btn-secondary btn-sm"
              style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', borderRadius: 'var(--radius-full)' }}
              disabled={loading}
              title={isId ? 'Ekspor Data Mentah ke File CSV' : 'Export Raw Data to CSV File'}
            >
              <span>📄</span> CSV
            </button>
            <button
              type="button"
              onClick={handlePrintFormalA4}
              className="btn btn-primary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, borderRadius: 'var(--radius-full)' }}
              disabled={loading}
              title={isId ? 'Cetak Dokumen Laporan Formal A4 dengan Kop Resmi & Tanda Tangan' : 'Print Formal A4 Document with Official Header & Signature'}
            >
              <span>🖨️</span> {isId ? 'Cetak PDF / A4' : 'Print PDF / A4'}
            </button>
          </div>
        </div>

        {/* Row 2: Date Presets & Custom Date Pickers */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            paddingTop: '10px',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          {/* Preset Pills */}
          <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginRight: '4px' }}>
              {locale === 'id' ? 'Rentang Cepat:' : 'Quick Range:'}
            </span>
            {[
              { id: 'today', label: locale === 'id' ? 'Hari Ini' : 'Today' },
              { id: 'yesterday', label: locale === 'id' ? 'Kemarin' : 'Yesterday' },
              { id: '7days', label: locale === 'id' ? '7 Hari' : 'Last 7 Days' },
              { id: '30days', label: locale === 'id' ? '30 Hari' : 'Last 30 Days' },
              { id: 'thisMonth', label: locale === 'id' ? 'Bulan Ini' : 'This Month' },
              { id: 'lastMonth', label: locale === 'id' ? 'Bulan Lalu' : 'Last Month' },
              { id: 'thisYear', label: locale === 'id' ? 'Tahun Ini' : 'This Year' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn btn-sm ${activePreset === p.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ fontSize: '11px', padding: '3px 10px', height: '28px', borderRadius: 'var(--radius-full)', fontWeight: activePreset === p.id ? 800 : 500 }}
                onClick={() => applyPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Date Pickers & Refresh Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'var(--bg-subtle)',
                padding: '2px 8px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Mulai:' : 'From:'}</span>
              <input
                type="date"
                className="form-input"
                style={{ fontSize: '11.5px', padding: '2px 6px', height: '26px', border: 'none', background: 'transparent' }}
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset('custom');
                }}
              />
              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{locale === 'id' ? 's/d:' : 'To:'}</span>
              <input
                type="date"
                className="form-input"
                style={{ fontSize: '11.5px', padding: '2px 6px', height: '26px', border: 'none', background: 'transparent' }}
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
              style={{ height: '30px', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', borderRadius: 'var(--radius-full)' }}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner spinner-sm" style={{ width: 13, height: 13 }} />
                  <span>{locale === 'id' ? 'Memuat...' : 'Loading...'}</span>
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

      {/* 2-Tier Modular Navigation */}
      <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '22px' }}>
        {/* Tier 1: Main Category Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            overflowX: 'auto',
            paddingBottom: '4px',
            borderBottom: '2px solid var(--border-subtle)',
          }}
        >
          {REPORT_CATEGORIES.map((category) => {
            const isCatActive = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => {
                  setActiveCategory(category.id);
                  const isCurrentTabInCat = category.tabs.some((t) => t.key === activeTab);
                  const firstTab = category.tabs[0];
                  if (!isCurrentTabInCat && firstTab) {
                    setActiveTab(firstTab.key);
                  }
                }}
                style={{
                  background: isCatActive ? 'var(--bg-surface)' : 'transparent',
                  border: 'none',
                  borderBottom: isCatActive ? '3px solid var(--brand-ocean)' : '3px solid transparent',
                  padding: '10px 16px',
                  borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13.5px',
                  fontWeight: isCatActive ? 800 : 600,
                  color: isCatActive ? 'var(--brand-ocean)' : 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease',
                  marginBottom: '-2px',
                }}
              >
                <span style={{ fontSize: '15px' }}>{category.icon}</span>
                <span>{category.label[locale === 'id' ? 'id' : 'en']}</span>
              </button>
            );
          })}
        </div>

        {/* Tier 2: Sub-report Pills under the Active Category */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            overflowX: 'auto',
            padding: '6px 4px',
            alignItems: 'center',
          }}
        >
          {REPORT_CATEGORIES.find((c) => c.id === activeCategory)?.tabs.map((tab) => {
            const isTabActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`btn btn-sm ${isTabActive ? 'btn-primary' : 'btn-secondary'}`}
                style={{
                  fontWeight: isTabActive ? 800 : 600,
                  fontSize: '12.5px',
                  padding: '6px 14px',
                  whiteSpace: 'nowrap',
                  borderRadius: 'var(--radius-full)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: isTabActive ? '0 2px 8px rgba(14, 165, 233, 0.25)' : 'none',
                }}
              >
                <span>{tab.icon}</span>
                <span>{tab.label[locale === 'id' ? 'id' : 'en']}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: SALES & REVENUE REPORT */}
      {activeTab === 'SALES' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Sub-tab view switch for SALES */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setSalesSubTab('OVERVIEW')}
                  className={`btn btn-sm ${salesSubTab === 'OVERVIEW' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📊 {locale === 'id' ? 'Ringkasan & Tren Penjualan' : 'Sales Overview & Trends'}
                </button>
                <button
                  type="button"
                  onClick={() => setSalesSubTab('VOID_AUDIT')}
                  className={`btn btn-sm ${salesSubTab === 'VOID_AUDIT' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🛡️ {locale === 'id' ? 'Audit Pembatalan (Void) & Diskon' : 'Void & Discount Audit'}
                </button>
              </div>

              {salesSubTab === 'VOID_AUDIT' && (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setVoidAuditType('VOID')}
                    className={`btn btn-xs ${voidAuditType === 'VOID' ? 'btn-danger' : 'btn-ghost'}`}
                  >
                    ❌ {locale === 'id' ? 'Nota Batal (Void)' : 'Voided Orders'} ({discountVoidData?.summary?.voidOrderCount || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoidAuditType('DISCOUNT')}
                    className={`btn btn-xs ${voidAuditType === 'DISCOUNT' ? 'btn-warning' : 'btn-ghost'}`}
                  >
                    🏷️ {locale === 'id' ? 'Nota Berdiskon' : 'Discounted Orders'} ({discountVoidData?.summary?.discountOrderCount || 0})
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* SUB-VIEW 1: SALES OVERVIEW (EXISTING DASHBOARD) */}
          {salesSubTab === 'OVERVIEW' && (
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
                  {locale === 'id' ? 'Kotor: Rp ' : 'Gross: Rp '}{(salesData.summary.totalSalesGross || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Diskon Promosi' : 'Total Promo Discounts'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(salesData.summary.totalDiscount || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Pajak (PPN): Rp ' : 'Tax (VAT): Rp '}{(salesData.summary.totalTax || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Rata-rata per Struk (AOV)' : 'Average Order Value (AOV)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  Rp {(salesData.summary.avgOrderValue || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? `Keranjang: ~${salesData.summary.avgBasketSize || 0} item / transaksi` : `Basket: ~${salesData.summary.avgBasketSize || 0} items / order`}
                </div>
              </div>

              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Volume & Transaksi' : 'Total Volume & Orders'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--text-main)', marginTop: '4px' }}>
                  {salesData.summary.orderCount || 0} <span style={{ fontSize: '14px', fontWeight: 600 }}>{locale === 'id' ? 'Nota' : 'Orders'}</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {salesData.summary.totalItemsSold || 0} {locale === 'id' ? 'Unit produk terjual' : 'Items sold'}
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
                  <span>👤</span> {locale === 'id' ? 'Performa & Kontribusi Kasir' : 'Cashier Performance & Contribution'}
                </h3>
                {(!salesData.cashierBreakdown || salesData.cashierBreakdown.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
                    {locale === 'id' ? 'Belum ada data transaksi per kasir.' : 'No cashier transaction data yet.'}
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '12.5px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Nota' : 'Orders'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Omset Bersih' : 'Net Sales'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'AOV' : 'AOV'}</th>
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
                  <span>💳</span> {locale === 'id' ? 'Penjualan Berdasarkan Metode Pembayaran' : 'Sales by Payment Method'}
                </h3>
                {(!salesData.paymentBreakdown || salesData.paymentBreakdown.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
                    {locale === 'id' ? 'Belum ada data pembayaran.' : 'No payment data yet.'}
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '12.5px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Metode' : 'Method'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Frekuensi' : 'Frequency'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nominal' : 'Total Amount'}</th>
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
                  <span>🏷️</span> {locale === 'id' ? 'Penjualan Berdasarkan Kategori Produk' : 'Sales by Product Category'}
                </h3>
                {(!salesData.categoryBreakdown || salesData.categoryBreakdown.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '20px' }}>
                    {locale === 'id' ? 'Belum ada data kategori produk terjual.' : 'No sold category data yet.'}
                  </div>
                ) : (
                  <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '12.5px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Terjual' : 'Sold Qty'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omset' : 'Total Sales'}</th>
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
                  <span>⏰</span> {locale === 'id' ? 'Pola Jam Ramai Transaksi (24-Hour Traffic)' : 'Peak Shopping Hours Traffic (24-Hour)'}
                </h3>
                {(!salesData.hourlyHeatmap || salesData.hourlyHeatmap.length === 0) ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '20px' }}>
                    {locale === 'id' ? 'Belum ada data transaksi jam ramai.' : 'No peak hour traffic data yet.'}
                  </div>
                ) : (
                  <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {salesData.hourlyHeatmap.filter((h: any) => h.count > 0).length === 0 ? (
                      <div style={{ color: 'var(--text-muted)', fontSize: '12px', textAlign: 'center', padding: '20px' }}>
                        {locale === 'id' ? 'Tidak ada transaksi pada jam operasional ini.' : 'No transactions in these operational hours.'}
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
                  📋 {locale === 'id' ? `Rincian Transaksi Penjualan (${salesData?.orders?.length || 0} Nota)` : `Sales Transaction Details (${salesData?.orders?.length || 0} Orders)`}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {locale === 'id' ? 'Daftar transaksi penjualan POS dan Back-Office Orders pada periode terpilih' : 'List of POS and Back-Office sales transactions for the selected period'}
                </p>
              </div>

              <div className="no-print" style={{ width: '260px' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? '🔍 Cari No. Order / Pelanggan...' : '🔍 Search Order No. / Customer...'}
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
                    <th>{locale === 'id' ? 'No. Order' : 'Order No.'}</th>
                    <th>{locale === 'id' ? 'Outlet' : 'Outlet'}</th>
                    <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                    <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th>{locale === 'id' ? 'Waktu Transaksi' : 'Transaction Time'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon' : 'Discount'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Bayar' : 'Total Paid'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={8} message={locale === 'id' ? 'Memuat dan merekap transaksi penjualan...' : 'Loading and summarizing sales transactions...'} />
                  ) : !salesData?.orders || salesData.orders.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Tidak ada transaksi penjualan pada rentang tanggal ini.' : 'No sales transactions in this date range.'}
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

          {/* SUB-VIEW 2: VOID & DISCOUNT AUDIT LOGS */}
          {salesSubTab === 'VOID_AUDIT' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Audit Top KPI Cards */}
              <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
                <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--color-danger)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    {locale === 'id' ? 'Total Nota Dibatalkan (Void)' : 'Total Voided Orders'}
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--color-danger)', marginTop: '4px' }}>
                    {discountVoidData?.summary?.voidOrderCount || 0} <span style={{ fontSize: '13px', fontWeight: 600 }}>{locale === 'id' ? 'Nota' : 'Orders'}</span>
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {locale === 'id' ? 'Nominal batal: ' : 'Voided value: '}
                    <strong>Rp {(discountVoidData?.summary?.totalVoidAmount || 0).toLocaleString('id-ID')}</strong>
                  </div>
                </div>

                <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    {locale === 'id' ? 'Total Diskon Kasir Diberikan' : 'Total Cashier Discounts'}
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 900, color: '#f59e0b', marginTop: '4px' }}>
                    Rp {(discountVoidData?.summary?.totalDiscountGiven || 0).toLocaleString('id-ID')}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {locale === 'id' ? 'Diberikan pada ' : 'Applied on '}
                    <strong>{discountVoidData?.summary?.discountOrderCount || 0} {locale === 'id' ? 'transaksi' : 'orders'}</strong>
                  </div>
                </div>

                <div className="card" style={{ padding: '16px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    {locale === 'id' ? 'Rasio Nota Void' : 'Void Order Ratio'}
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--text-main)', marginTop: '4px' }}>
                    {(
                      ((discountVoidData?.summary?.voidOrderCount || 0) /
                        Math.max(1, (salesData?.summary?.orderCount || 0) + (discountVoidData?.summary?.voidOrderCount || 0))) *
                      100
                    ).toFixed(1)}%
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {locale === 'id' ? 'Dari total seluruh nota terbit' : 'Of total generated tickets'}
                  </div>
                </div>

                <div className="card" style={{ padding: '16px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    {locale === 'id' ? 'Fungsi Pengawasan' : 'Internal Control'}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-teal)', marginTop: '6px' }}>
                    🛡️ {locale === 'id' ? 'Pencegahan Kecurangan Kasir' : 'Cashier Fraud Prevention'}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {locale === 'id' ? 'Audit pembatalan & diskon tidak wajar' : 'Audit suspicious cancellations & discounts'}
                  </div>
                </div>
              </div>

              {/* TABLE 1: VOID ORDERS */}
              {voidAuditType === 'VOID' && (
                <div className="card">
                  <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                        ❌ {locale === 'id' ? 'Daftar Audit Transaksi Batal (Voided Orders)' : 'Voided Orders Audit Log'}
                      </h3>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {locale === 'id' ? 'Daftar transaksi yang dibatalkan oleh kasir beserta alasan pembatalan dan supervisor yang bertugas' : 'Tickets canceled by cashier along with stated cancellation reason and active staff'}
                      </p>
                    </div>
                  </div>

                  <div className="table-responsive" style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'No. Nota Order' : 'Order Number'}</th>
                          <th>{locale === 'id' ? 'Tanggal & Waktu' : 'Date & Time'}</th>
                          <th>{locale === 'id' ? 'Outlet / Cabang' : 'Outlet'}</th>
                          <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                          <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nilai Void (Rp)' : 'Void Value (Rp)'}</th>
                          <th>{locale === 'id' ? 'Alasan Pembatalan (Void Reason)' : 'Void Reason'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loading ? (
                          <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat log transaksi void...' : 'Loading void audit logs...'} />
                        ) : !discountVoidData?.voidOrders || discountVoidData.voidOrders.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                              🎉 {locale === 'id' ? 'Tidak ada transaksi yang dibatalkan (void) pada periode ini.' : 'No voided transactions recorded in this period.'}
                            </td>
                          </tr>
                        ) : (
                          discountVoidData.voidOrders
                            .filter((v: any) =>
                              !searchTerm ||
                              v.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              v.cashier?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              v.voidReason?.toLowerCase().includes(searchTerm.toLowerCase())
                            )
                            .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                            .map((v: any, idx: number) => (
                              <tr key={`void-row-${v.id || idx}`}>
                                <td>
                                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{v.orderNumber}</strong>
                                </td>
                                <td>{new Date(v.date).toLocaleString('id-ID')}</td>
                                <td>{v.outlet}</td>
                                <td>
                                  <span className="badge badge-ghost">{v.cashier}</span>
                                </td>
                                <td>{v.customer}</td>
                                <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-danger)' }}>
                                  Rp {(v.totalAmount || 0).toLocaleString('id-ID')}
                                </td>
                                <td>
                                  <span style={{ color: 'var(--color-danger)', fontWeight: 600 }}>
                                    ⚠️ {v.voidReason || (locale === 'id' ? 'Tidak ada alasan dicatat' : 'No reason recorded')}
                                  </span>
                                </td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {discountVoidData?.voidOrders && discountVoidData.voidOrders.length > 0 && (
                    <Pagination
                      currentPage={currentPage}
                      totalItems={
                        discountVoidData.voidOrders.filter((v: any) =>
                          !searchTerm ||
                          v.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          v.cashier?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          v.voidReason?.toLowerCase().includes(searchTerm.toLowerCase())
                        ).length
                      }
                      pageSize={pageSize}
                      onPageChange={setCurrentPage}
                      onPageSizeChange={setPageSize}
                      itemLabel={locale === 'id' ? 'nota void' : 'void orders'}
                    />
                  )}
                </div>
              )}

              {/* TABLE 2: DISCOUNT ORDERS */}
              {voidAuditType === 'DISCOUNT' && (
                <div className="card">
                  <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                        🏷️ {locale === 'id' ? 'Daftar Audit Transaksi Berdiskon & Promosi Kasir' : 'Discounted Orders Audit Log'}
                      </h3>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {locale === 'id' ? 'Audit potongan harga kasir untuk mendeteksi pemberian diskon berlebih atau tidak resmi' : 'Audit of cashier manual & promo discounts to detect excess discounting'}
                      </p>
                    </div>
                  </div>

                  <div className="table-responsive" style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'No. Nota Order' : 'Order Number'}</th>
                          <th>{locale === 'id' ? 'Tanggal & Waktu' : 'Date & Time'}</th>
                          <th>{locale === 'id' ? 'Outlet / Cabang' : 'Outlet'}</th>
                          <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal (Rp)' : 'Subtotal (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon (Rp)' : 'Discount (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? '% Diskon' : '% Discount'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Voucher / Kupon' : 'Voucher Code'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Akhir (Rp)' : 'Final Total (Rp)'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loading ? (
                          <TableLoadingState colSpan={9} message={locale === 'id' ? 'Memuat log transaksi berdiskon...' : 'Loading discount audit logs...'} />
                        ) : !discountVoidData?.discountOrders || discountVoidData.discountOrders.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Tidak ada transaksi berdiskon pada periode ini.' : 'No discounted orders in this period.'}
                            </td>
                          </tr>
                        ) : (
                          discountVoidData.discountOrders
                            .filter((d: any) =>
                              !searchTerm ||
                              d.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              d.cashier?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              d.voucherCode?.toLowerCase().includes(searchTerm.toLowerCase())
                            )
                            .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                            .map((d: any, idx: number) => (
                              <tr key={`disc-row-${d.id || idx}`}>
                                <td>
                                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{d.orderNumber}</strong>
                                </td>
                                <td>{new Date(d.date).toLocaleString('id-ID')}</td>
                                <td>{d.outlet}</td>
                                <td>
                                  <span className="badge badge-ghost">{d.cashier}</span>
                                </td>
                                <td style={{ textAlign: 'right' }}>Rp {(d.subtotal || 0).toLocaleString('id-ID')}</td>
                                <td style={{ textAlign: 'right', fontWeight: 800, color: '#f59e0b' }}>
                                  -Rp {(d.discountAmount || 0).toLocaleString('id-ID')}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <span className={`badge ${d.discountPercent >= 20 ? 'badge-danger' : 'badge-warning'}`}>
                                    {d.discountPercent}%
                                  </span>
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <code style={{ fontSize: '11px', color: 'var(--brand-teal)' }}>{d.voucherCode || '-'}</code>
                                </td>
                                <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-success)' }}>
                                  Rp {(d.totalAmount || 0).toLocaleString('id-ID')}
                                </td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {discountVoidData?.discountOrders && discountVoidData.discountOrders.length > 0 && (
                    <Pagination
                      currentPage={currentPage}
                      totalItems={
                        discountVoidData.discountOrders.filter((d: any) =>
                          !searchTerm ||
                          d.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          d.cashier?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          d.voucherCode?.toLowerCase().includes(searchTerm.toLowerCase())
                        ).length
                      }
                      pageSize={pageSize}
                      onPageChange={setCurrentPage}
                      onPageSizeChange={setPageSize}
                      itemLabel={locale === 'id' ? 'nota diskon' : 'discounted orders'}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB: PAYMENT RECONCILIATION & MDR SETTLEMENT */}
      {activeTab === 'PAYMENT_RECONCILIATION' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {paymentReconciliationData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Penerimaan Bruto' : 'Gross Payments Collected'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  Rp {(paymentReconciliationData.summary.totalGrossCollected || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {paymentReconciliationData.summary.totalTransactions || 0} {locale === 'id' ? 'transaksi pembayaran sukses' : 'successful payments'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(59, 130, 246, 0.02) 100%)', border: '1px solid rgba(59, 130, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Penerimaan Tunai (Kas Fisik)' : 'Cash Receipts (Drawer)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#3b82f6', marginTop: '4px' }}>
                  Rp {(paymentReconciliationData.summary.totalCashAmount || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {paymentReconciliationData.summary.cashSharePercent || 0}% {locale === 'id' ? 'dari total pembayaran' : 'of total payments'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Penerimaan Non-Tunai (Digital)' : 'Non-Cash Receipts (Digital)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#8b5cf6', marginTop: '4px' }}>
                  Rp {(paymentReconciliationData.summary.totalCashlessAmount || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {paymentReconciliationData.summary.cashlessSharePercent || 0}% {locale === 'id' ? 'QRIS, Kartu & Transfer' : 'QRIS, Cards & Transfer'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.08) 0%, rgba(14, 165, 233, 0.02) 100%)', border: '1px solid rgba(14, 165, 233, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Estimasi Bersih Cair ke Bank' : 'Estimated Net Settlement'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(paymentReconciliationData.summary.totalNetSettlement || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--color-danger)', marginTop: '4px', fontWeight: 600 }}>
                  -Rp {(paymentReconciliationData.summary.totalEstimatedMdrFee || 0).toLocaleString('id-ID')} {locale === 'id' ? '(potongan MDR)' : '(MDR fees)'}
                </div>
              </div>
            </div>
          )}

          {/* Visual Cash vs Cashless Ratio Progress Card */}
          {paymentReconciliationData?.summary && (
            <div className="card" style={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', fontSize: '13px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 700, color: '#3b82f6' }}>💵 Tunai: {paymentReconciliationData.summary.cashSharePercent || 0}%</span>
                  <span style={{ color: 'var(--text-muted)' }}>(Rp {(paymentReconciliationData.summary.totalCashAmount || 0).toLocaleString('id-ID')})</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>(Rp {(paymentReconciliationData.summary.totalCashlessAmount || 0).toLocaleString('id-ID')})</span>
                  <span style={{ fontWeight: 700, color: '#8b5cf6' }}>💳 Non-Tunai: {paymentReconciliationData.summary.cashlessSharePercent || 0}%</span>
                </div>
              </div>
              <div style={{ height: '10px', width: '100%', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-full)', overflow: 'hidden', display: 'flex' }}>
                <div style={{ width: `${paymentReconciliationData.summary.cashSharePercent || 0}%`, background: '#3b82f6', height: '100%', transition: 'width 0.4s ease' }} />
                <div style={{ width: `${paymentReconciliationData.summary.cashlessSharePercent || 0}%`, background: '#8b5cf6', height: '100%', transition: 'width 0.4s ease' }} />
              </div>
            </div>
          )}

          {/* Sub-tab view switch */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {[
                  { id: 'CHANNELS', label: locale === 'id' ? '💳 Kanal & Metode Pembayaran' : '💳 Payment Methods' },
                  { id: 'LOGS', label: locale === 'id' ? '📜 Rincian Transaksi Pembayaran' : '📜 Payment Transactions' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`btn btn-sm ${paymentRecSubTab === st.id ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontWeight: paymentRecSubTab === st.id ? 800 : 500 }}
                    onClick={() => {
                      setPaymentRecSubTab(st.id as any);
                      setCurrentPage(1);
                    }}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div style={{ width: '280px' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ height: '34px', fontSize: '12.5px' }}
                  placeholder={locale === 'id' ? 'Cari no bayar, order, metode...' : 'Search payment #, order, method...'}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            {/* View 1: Kanal & Metode Pembayaran */}
            {paymentRecSubTab === 'CHANNELS' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'}</th>
                      <th>{locale === 'id' ? 'Tipe Kanal' : 'Channel Type'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Jumlah Transaksi' : 'Trx Count'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Penerimaan Bruto' : 'Gross Amount'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pangsa Pasar' : 'Share (%)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Estimasi MDR' : 'MDR Rate'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Potongan Fee (MDR)' : 'Estimated Fee'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Dana Bersih Cair' : 'Net Settlement'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={8} message="Memuat rekonsiliasi metode pembayaran..." />
                    ) : !paymentReconciliationData?.methodBreakdown || paymentReconciliationData.methodBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Tidak ada data transaksi pembayaran pada periode ini.' : 'No payment records in this period.'}
                        </td>
                      </tr>
                    ) : (
                      paymentReconciliationData.methodBreakdown
                        .filter((m: any) => !searchTerm || m.name?.toLowerCase().includes(searchTerm.toLowerCase()) || m.code?.toLowerCase().includes(searchTerm.toLowerCase()) || m.type?.toLowerCase().includes(searchTerm.toLowerCase()))
                        .map((m: any) => (
                          <tr key={m.id}>
                            <td style={{ fontWeight: 700 }}>
                              {m.name} <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>({m.code})</span>
                            </td>
                            <td>
                              <span
                                className="badge"
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  background: m.type === 'CASH' ? 'rgba(16, 185, 129, 0.12)' : m.type === 'CARD' ? 'rgba(59, 130, 246, 0.12)' : 'rgba(139, 92, 246, 0.12)',
                                  color: m.type === 'CASH' ? '#10b981' : m.type === 'CARD' ? '#3b82f6' : '#8b5cf6',
                                }}
                              >
                                {m.type}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{(m.transactionCount || 0).toLocaleString('id-ID')}x</td>
                            <td style={{ textAlign: 'right', fontWeight: 800 }}>Rp {(m.grossAmount || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>{m.sharePercent}%</td>
                            <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{m.estimatedMdrRate}%</td>
                            <td style={{ textAlign: 'right', color: m.estimatedMdrFee > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontWeight: 600 }}>
                              {m.estimatedMdrFee > 0 ? `-Rp ${(m.estimatedMdrFee || 0).toLocaleString('id-ID')}` : 'Rp 0'}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 800, color: '#10b981' }}>
                              Rp {(m.netSettlement || 0).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* View 2: Daftar Transaksi Pembayaran */}
            {paymentRecSubTab === 'LOGS' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Waktu' : 'Date'}</th>
                      <th>{locale === 'id' ? 'No. Pembayaran' : 'Payment #'}</th>
                      <th>{locale === 'id' ? 'No. Order' : 'Order #'}</th>
                      <th>{locale === 'id' ? 'Outlet' : 'Outlet'}</th>
                      <th>{locale === 'id' ? 'Kasir' : 'Cashier'}</th>
                      <th>{locale === 'id' ? 'Metode Bayar' : 'Method'}</th>
                      <th>{locale === 'id' ? 'No. Ref / Trace' : 'Trace / Ref #'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Bruto' : 'Gross Amount'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Est. Potongan MDR' : 'Est. MDR Fee'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Dana Bersih' : 'Net Settlement'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={10} message="Memuat daftar rincian transaksi pembayaran..." />
                    ) : !paymentReconciliationData?.payments || paymentReconciliationData.payments.length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Tidak ada rincian transaksi pembayaran pada periode ini.' : 'No payment transactions in this period.'}
                        </td>
                      </tr>
                    ) : (
                      paymentReconciliationData.payments
                        .filter((p: any) => !searchTerm || p.paymentNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || p.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || p.methodName?.toLowerCase().includes(searchTerm.toLowerCase()) || p.referenceNumber?.toLowerCase().includes(searchTerm.toLowerCase()))
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((p: any) => (
                          <tr key={p.id}>
                            <td style={{ fontSize: '12px' }}>{new Date(p.date).toLocaleString('id-ID')}</td>
                            <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.paymentNumber}</td>
                            <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{p.orderNumber}</td>
                            <td>{p.outlet}</td>
                            <td>{p.cashier}</td>
                            <td>
                              <span style={{ fontWeight: 600 }}>{p.methodName}</span>
                            </td>
                            <td style={{ fontFamily: 'monospace', fontSize: '11.5px', color: 'var(--text-muted)' }}>{p.referenceNumber || '-'}</td>
                            <td style={{ textAlign: 'right', fontWeight: 800 }}>Rp {(p.grossAmount || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', color: p.estimatedMdrFee > 0 ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                              {p.estimatedMdrFee > 0 ? `-Rp ${(p.estimatedMdrFee || 0).toLocaleString('id-ID')}` : '-'}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 800, color: '#10b981' }}>
                              Rp {(p.netSettlement || 0).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {paymentReconciliationData && (
              <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    paymentRecSubTab === 'CHANNELS'
                      ? (paymentReconciliationData.methodBreakdown || []).filter((m: any) => !searchTerm || m.name?.toLowerCase().includes(searchTerm.toLowerCase()) || m.type?.toLowerCase().includes(searchTerm.toLowerCase())).length
                      : (paymentReconciliationData.payments || []).filter((p: any) => !searchTerm || p.paymentNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || p.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || p.methodName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'baris data' : 'records'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MARGIN & PROFIT LOSS (P&L) REPORT */}
      {activeTab === 'MARGIN' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Top KPI Cards (P&L & Margin Overview) */}
          {(profitLossData?.summary || marginData?.summary) && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Penjualan Bersih (Net Turnover)' : 'Net Turnover / Sales'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(profitLossData?.summary?.totalNetTurnover ?? marginData?.summary?.totalRevenue ?? 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  {locale === 'id' ? 'Termasuk Service Charge & Kemasan' : 'Incl. Service Charge & Packaging'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Beban Pokok Penjualan (HPP / COGS)' : 'Total Cost of Sales (COGS)'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#ea580c', marginTop: '4px' }}>
                  Rp {(profitLossData?.summary?.totalCostOfSales ?? marginData?.summary?.totalCOGS ?? 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  {locale === 'id' ? 'HPP Produk Terjual + Waste Dapur' : 'Product COGS + Waste Loss'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Laba Kotor (Gross Profit)' : 'Total Gross Profit'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  Rp {(profitLossData?.summary?.grossProfit ?? marginData?.summary?.totalGrossProfit ?? 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--color-success)', marginTop: '3px', fontWeight: 600 }}>
                  {(profitLossData?.summary?.grossProfitMarginPercent ?? marginData?.summary?.overallMarginPercent ?? 0).toFixed(1)}% {locale === 'id' ? 'margin kotor' : 'gross margin'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(59, 130, 246, 0.02) 100%)', border: '1px solid rgba(59, 130, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Laba Operasional Bersih (EBIT)' : 'Net Operating Profit (EBIT)'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: (profitLossData?.summary?.netOperatingProfit ?? 0) >= 0 ? 'var(--brand-teal)' : 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(profitLossData?.summary?.netOperatingProfit ?? 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--brand-teal)', marginTop: '3px', fontWeight: 600 }}>
                  ~{(profitLossData?.summary?.netOperatingMarginPercent || 0).toFixed(1)}% {locale === 'id' ? 'margin operasional' : 'operating margin'}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab view switch */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setMarginSubTab('STATEMENT')}
                  className={`btn btn-sm ${marginSubTab === 'STATEMENT' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📄 {locale === 'id' ? 'Laporan Laba Rugi Komprehensif (P&L)' : 'Income Statement (P&L)'}
                </button>
                <button
                  type="button"
                  onClick={() => setMarginSubTab('PRODUCTS')}
                  className={`btn btn-sm ${marginSubTab === 'PRODUCTS' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📊 {locale === 'id' ? 'Analisis Margin per Produk' : 'Product Margin Analysis'}
                </button>
                <button
                  type="button"
                  onClick={() => setMarginSubTab('CATEGORIES')}
                  className={`btn btn-sm ${marginSubTab === 'CATEGORIES' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🏷️ {locale === 'id' ? 'Profitabilitas per Kategori' : 'Category Profitability'}
                </button>
                <button
                  type="button"
                  onClick={() => setMarginSubTab('TAX_SERVICE')}
                  className={`btn btn-sm ${marginSubTab === 'TAX_SERVICE' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🏛️ {locale === 'id' ? 'Pajak & Service Charge' : 'Tax & Service Charge'}
                </button>
              </div>

              {marginSubTab === 'PRODUCTS' && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Diurutkan berdasarkan kontribusi laba kotor tertinggi' : 'Sorted by highest gross profit contribution'}
                </div>
              )}
            </div>

            {/* SUB-VIEW 1: FORMAL MULTI-STEP INCOME STATEMENT (P&L) */}
            {marginSubTab === 'STATEMENT' && (
              <div style={{ padding: '24px' }}>
                <div style={{ marginBottom: '20px', borderBottom: '1px dashed var(--border-subtle)', paddingBottom: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                        {locale === 'id' ? 'Laporan Laba Rugi Komprehensif (Multi-Step Income Statement)' : 'Comprehensive Income Statement'}
                      </h3>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                        {locale === 'id'
                          ? 'Perhitungan formal pendapatan operasional, biaya pokok (HPP), beban operasional kas kecil (petty cash), hingga laba bersih operasional (EBIT)'
                          : 'Formal accounting breakdown of revenue, COGS, operational expenses, and net operating profit (EBIT)'}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span className="badge badge-primary" style={{ padding: '6px 12px', fontSize: '12px' }}>
                        {locale === 'id' ? 'Metode Akrual Standar POS' : 'Standard POS Accrual Method'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '45%' }}>{locale === 'id' ? 'Komponen Akuntansi & Laporan' : 'Accounting Line Item'}</th>
                        <th style={{ width: '25%', textAlign: 'right' }}>{locale === 'id' ? 'Nilai Finansial (Rp)' : 'Financial Value (Rp)'}</th>
                        <th style={{ width: '15%', textAlign: 'right' }}>{locale === 'id' ? '% Turnover' : '% Turnover'}</th>
                        <th style={{ width: '15%', textAlign: 'center' }}>{locale === 'id' ? 'Tipe' : 'Type'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingState colSpan={4} message={locale === 'id' ? 'Menyusun laporan laba rugi komprehensif...' : 'Compiling comprehensive income statement...'} />
                      ) : !profitLossData?.statementRows || profitLossData.statementRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Belum ada data keuangan untuk periode yang dipilih.' : 'No financial data available for selected period.'}
                          </td>
                        </tr>
                      ) : (
                        profitLossData.statementRows.map((row: any, idx: number) => {
                          const isTotal = row.type === 'TOTAL';
                          const isSubtotal = row.type === 'SUBTOTAL';
                          const isMemo = row.type === 'MEMO';
                          const isHeader = row.type === 'HEADER';

                          const rowStyle: React.CSSProperties = {
                            fontWeight: isTotal ? 800 : isSubtotal ? 700 : isHeader ? 700 : 400,
                            backgroundColor: isTotal
                              ? 'var(--bg-subtle, rgba(59, 130, 246, 0.05))'
                              : isSubtotal
                              ? 'var(--bg-hover, rgba(0,0,0,0.02))'
                              : isHeader
                              ? 'var(--bg-surface)'
                              : 'transparent',
                            borderTop: isTotal ? '2px solid var(--border-subtle)' : isSubtotal ? '1px solid var(--border-subtle)' : undefined,
                            borderBottom: isTotal ? '2px solid var(--border-subtle)' : undefined,
                          };

                          const amountColor = row.amount === null
                            ? 'var(--text-muted)'
                            : row.amount < 0
                            ? 'var(--color-danger)'
                            : isTotal
                            ? 'var(--brand-ocean)'
                            : isSubtotal
                            ? 'var(--text-main)'
                            : 'var(--text-main)';

                          return (
                            <tr key={`pnl-row-${idx}`} style={rowStyle}>
                              <td style={{ paddingLeft: `${(row.level || 0) * 20 + 12}px` }}>
                                {row.label}
                                {row.note && (
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px', fontWeight: 'normal' }}>
                                    ({row.note})
                                  </span>
                                )}
                              </td>
                              <td style={{ textAlign: 'right', color: amountColor, fontFamily: 'var(--font-mono)' }}>
                                {row.amount !== null ? `Rp ${row.amount.toLocaleString('id-ID')}` : '-'}
                              </td>
                              <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                                {row.percentage !== null && row.percentage !== undefined ? `${row.percentage.toFixed(1)}%` : '-'}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span
                                  className={`badge ${
                                    isTotal
                                      ? 'badge-primary'
                                      : isSubtotal
                                      ? 'badge-info'
                                      : isMemo
                                      ? 'badge-ghost'
                                      : isHeader
                                      ? 'badge-warning'
                                      : 'badge-ghost'
                                  }`}
                                  style={{ fontSize: '10px' }}
                                >
                                  {row.type}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div style={{ marginTop: '20px', padding: '16px', background: 'var(--bg-subtle)', borderRadius: '8px', border: '1px solid var(--border-subtle)', display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <div style={{ fontSize: '20px' }}>💡</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.6' }}>
                    <strong>{locale === 'id' ? 'Catatan Akuntansi Finansial:' : 'Financial Accounting Note:'}</strong>{' '}
                    {locale === 'id'
                      ? 'Laba Operasional Bersih (EBIT) mengkalkulasi selisih Laba Kotor dengan Pengeluaran Kas Kecil Shift (Petty Cash Drawer Out). Pajak PPN Restoran dihitung sebagai titipan liabilitas terpisah (bukan pendapatan netto perusahaan).'
                      : 'Net Operating Profit (EBIT) calculates Gross Profit minus register petty cash expenses. VAT/Sales Tax is treated as collected tax liability (excluded from net corporate turnover).'}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-VIEW 2: PRODUCT LEVEL MARGIN ANALYSIS */}
            {marginSubTab === 'PRODUCTS' && (
              <div>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                    📈 {locale === 'id' ? 'Analisis Margin & Profitabilitas per Produk' : 'Margin & Profitability Analysis per Product'}
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    {locale === 'id' ? 'Perhitungan laba kotor dan margin riil produk berdasarkan harga jual netto dan HPP/COGS' : 'Gross profit and net margin calculations based on selling price and COGS'}
                  </p>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'SKU & Nama Produk' : 'SKU & Product Name'}</th>
                        <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'ABC Class' : 'ABC Class'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Terjual' : 'Sold Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omzet (Rp)' : 'Total Revenue (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total HPP / COGS (Rp)' : 'Total COGS (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Laba Kotor (Rp)' : 'Gross Profit (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Margin Laba (%)' : 'Gross Margin (%)'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingState colSpan={8} message={locale === 'id' ? 'Mengkalkulasi HPP dan laba kotor produk...' : 'Calculating COGS and gross profit...'} />
                      ) : (!marginData?.items || marginData.items.length === 0) && (!marginData?.products || marginData.products.length === 0) ? (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Belum ada data penjualan produk untuk dianalisis marginnya.' : 'No product sales data to analyze margins for.'}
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
            )}

            {/* SUB-VIEW 3: CATEGORY LEVEL PROFITABILITY */}
            {marginSubTab === 'CATEGORIES' && (
              <div>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                    🏷️ {locale === 'id' ? 'Profitabilitas & Kontribusi per Kategori' : 'Category Profitability & Contribution'}
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    {locale === 'id' ? 'Evaluasi margin kotor dan performa finansial per kategori barang' : 'Gross margin and sales evaluation across product categories'}
                  </p>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Nama Kategori' : 'Category Name'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Terjual' : 'Sold Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omzet (Rp)' : 'Total Revenue (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total HPP / COGS (Rp)' : 'Total COGS (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Laba Kotor (Rp)' : 'Gross Profit (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Margin Kotor (%)' : 'Gross Margin (%)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pangsa Omzet' : 'Revenue Share'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingState colSpan={7} message={locale === 'id' ? 'Menghitung profitabilitas kategori...' : 'Aggregating category profitability...'} />
                      ) : !profitLossData?.categoryBreakdown || profitLossData.categoryBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Belum ada data penjualan kategori untuk periode ini.' : 'No category sales data for selected period.'}
                          </td>
                        </tr>
                      ) : (
                        profitLossData.categoryBreakdown.map((cat: any, idx: number) => {
                          const totalRev = profitLossData?.summary?.totalTurnover || 1;
                          const revShare = ((cat.revenue || 0) / (totalRev || 1)) * 100;

                          return (
                            <tr key={`cat-breakdown-${idx}`}>
                              <td>
                                <strong>{cat.categoryName}</strong>
                              </td>
                              <td style={{ textAlign: 'right' }}>{cat.qtySold?.toLocaleString('id-ID') || 0}</td>
                              <td style={{ textAlign: 'right' }}>Rp {(cat.revenue || 0).toLocaleString('id-ID')}</td>
                              <td style={{ textAlign: 'right', color: '#ea580c' }}>Rp {(cat.cogs || 0).toLocaleString('id-ID')}</td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-success)' }}>
                                Rp {(cat.grossProfit || 0).toLocaleString('id-ID')}
                              </td>
                              <td style={{ textAlign: 'right' }}>
                                <span className={`badge ${(cat.marginPercent || 0) >= 25 ? 'badge-success' : (cat.marginPercent || 0) < 10 ? 'badge-danger' : 'badge-warning'}`}>
                                  {(cat.marginPercent || 0).toFixed(2)}%
                                </span>
                              </td>
                              <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                                {revShare.toFixed(1)}%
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

            {/* SUB-VIEW 4: TAX, SERVICE CHARGE & PACKAGING FEE COLLECTION */}
            {marginSubTab === 'TAX_SERVICE' && (
              <div style={{ padding: '24px' }}>
                <div style={{ marginBottom: '20px', borderBottom: '1px dashed var(--border-subtle)', paddingBottom: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                      <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                        🏛️ {locale === 'id' ? 'Laporan Pemungutan Pajak (PPN/PB1), Service Charge & Biaya Kemasan' : 'Tax, Service Charge & Packaging Fee Report'}
                      </h3>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                        {locale === 'id'
                          ? 'Rekapitulasi kewajiban titipan fiskal pajak restoran, biaya layanan karyawan (service charge), dan biaya kemasan takeaway per outlet'
                          : 'Summary of collected restaurant taxes (VAT/PB1 liability), employee service charge, and takeaway packaging fees'}
                      </p>
                    </div>
                    <div>
                      <span className="badge badge-primary" style={{ padding: '6px 12px', fontSize: '12px' }}>
                        {locale === 'id' ? 'Kepatuhan Fiskal & Alokasi Tip' : 'Fiscal Compliance & Tip Allocation'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tax & Service KPI Cards */}
                {taxServiceData?.summary && (
                  <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px', marginBottom: '24px' }}>
                    <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(234, 88, 12, 0.08) 0%, rgba(234, 88, 12, 0.02) 100%)', border: '1px solid rgba(234, 88, 12, 0.25)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                        {locale === 'id' ? 'Total Pajak Terhimpun (PPN)' : 'Total Tax Collected'}
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: '#ea580c', marginTop: '4px' }}>
                        Rp {(taxServiceData.summary.totalTaxAmount || 0).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                        {locale === 'id' ? 'Titipan Kewajiban Fiskal SPT' : 'Fiscal Tax Liability'}
                      </div>
                    </div>

                    <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                        {locale === 'id' ? 'Total Service Charge' : 'Total Service Charge'}
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                        Rp {(taxServiceData.summary.totalServiceCharge || 0).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--color-success)', marginTop: '3px', fontWeight: 600 }}>
                        {locale === 'id' ? 'Alokasi Service Point Karyawan' : 'Staff Service Point Pool'}
                      </div>
                    </div>

                    <div className="card" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                        {locale === 'id' ? 'Biaya Kemasan (Packaging Fee)' : 'Packaging Fees'}
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                        Rp {(taxServiceData.summary.totalPackagingFee || 0).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                        {locale === 'id' ? 'Penjualan Takeaway & Delivery' : 'Takeaway & Delivery Sales'}
                      </div>
                    </div>

                    <div className="card" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                        {locale === 'id' ? 'Penjualan Kena Pajak' : 'Taxable Sales'}
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                        Rp {(taxServiceData.summary.totalTaxableSales || 0).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                        {locale === 'id' ? 'Bebas Pajak: Rp ' : 'Non-taxable: Rp '}{(taxServiceData.summary.totalNonTaxableSales || 0).toLocaleString('id-ID')}
                      </div>
                    </div>
                  </div>
                )}

                {/* TABLE 1: OUTLET BREAKDOWN */}
                <div style={{ marginBottom: '28px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 800, marginBottom: '10px', color: 'var(--text-main)' }}>
                    🏢 {locale === 'id' ? 'Rekapitulasi Pemungutan per Cabang / Outlet' : 'Collection Summary by Outlet'}
                  </h4>
                  <div className="table-responsive" style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Nama Outlet / Cabang' : 'Outlet Name'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Penjualan Kena Pajak (Rp)' : 'Taxable Sales (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pajak PPN (Rp)' : 'VAT Tax (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Service Charge (Rp)' : 'Service Charge (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Biaya Kemasan (Rp)' : 'Packaging Fee (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Himpunan (Rp)' : 'Total Collected (Rp)'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Jumlah Nota' : 'Order Count'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loading ? (
                          <TableLoadingState colSpan={7} message={locale === 'id' ? 'Menghitung rekapitulasi outlet...' : 'Aggregating outlet data...'} />
                        ) : !taxServiceData?.outletBreakdown || taxServiceData.outletBreakdown.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Belum ada data pemungutan per outlet.' : 'No outlet collection data recorded.'}
                            </td>
                          </tr>
                        ) : (
                          taxServiceData.outletBreakdown.map((out: any, idx: number) => (
                            <tr key={`out-tax-${out.outletId || idx}`}>
                              <td>
                                <strong>{out.outletName}</strong>
                              </td>
                              <td style={{ textAlign: 'right' }}>Rp {(out.taxableSales || 0).toLocaleString('id-ID')}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: '#ea580c' }}>
                                Rp {(out.taxAmount || 0).toLocaleString('id-ID')}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                                Rp {(out.serviceCharge || 0).toLocaleString('id-ID')}
                              </td>
                              <td style={{ textAlign: 'right' }}>Rp {(out.packagingFee || 0).toLocaleString('id-ID')}</td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                                Rp {(out.totalCollected || 0).toLocaleString('id-ID')}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span className="badge badge-ghost">{out.orderCount || 0}</span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* TABLE 2: ORDERS AUDIT LOG */}
                <div>
                  <h4 style={{ fontSize: '14px', fontWeight: 800, marginBottom: '10px', color: 'var(--text-main)' }}>
                    🧾 {locale === 'id' ? 'Rincian Log Nota Kena Pajak & Service Charge' : 'Individual Order Tax & Service Audit Log'}
                  </h4>
                  <div className="table-responsive" style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'No. Nota Order' : 'Order Number'}</th>
                          <th>{locale === 'id' ? 'Tanggal & Waktu' : 'Date & Time'}</th>
                          <th>{locale === 'id' ? 'Outlet' : 'Outlet'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal (Rp)' : 'Subtotal (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pajak PPN (Rp)' : 'VAT Tax (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Service Charge (Rp)' : 'Service Charge (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Biaya Kemasan (Rp)' : 'Packaging (Rp)'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Bersih (Rp)' : 'Net Total (Rp)'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loading ? (
                          <TableLoadingState colSpan={8} message={locale === 'id' ? 'Memuat log rincian nota...' : 'Loading order log...'} />
                        ) : !taxServiceData?.orders || taxServiceData.orders.length === 0 ? (
                          <tr>
                            <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Belum ada transaksi kena pajak/service pada periode ini.' : 'No taxable orders recorded in this period.'}
                            </td>
                          </tr>
                        ) : (
                          taxServiceData.orders
                            .filter((o: any) =>
                              !searchTerm ||
                              o.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                              o.outlet?.toLowerCase().includes(searchTerm.toLowerCase())
                            )
                            .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                            .map((o: any, idx: number) => (
                              <tr key={`tax-order-${o.id || idx}`}>
                                <td>
                                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{o.orderNumber}</strong>
                                </td>
                                <td>{new Date(o.date).toLocaleString('id-ID')}</td>
                                <td>{o.outlet}</td>
                                <td style={{ textAlign: 'right' }}>Rp {(o.subtotal || 0).toLocaleString('id-ID')}</td>
                                <td style={{ textAlign: 'right', color: '#ea580c', fontWeight: 600 }}>
                                  Rp {(o.tax || 0).toLocaleString('id-ID')}
                                </td>
                                <td style={{ textAlign: 'right', color: 'var(--color-success)', fontWeight: 600 }}>
                                  Rp {(o.serviceCharge || 0).toLocaleString('id-ID')}
                                </td>
                                <td style={{ textAlign: 'right' }}>Rp {(o.packagingFee || 0).toLocaleString('id-ID')}</td>
                                <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                                  Rp {(o.total || 0).toLocaleString('id-ID')}
                                </td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {taxServiceData?.orders && taxServiceData.orders.length > 0 && (
                    <Pagination
                      currentPage={currentPage}
                      totalItems={
                        taxServiceData.orders.filter((o: any) =>
                          !searchTerm ||
                          o.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          o.outlet?.toLowerCase().includes(searchTerm.toLowerCase())
                        ).length
                      }
                      pageSize={pageSize}
                      onPageChange={setCurrentPage}
                      onPageSizeChange={setPageSize}
                      itemLabel={locale === 'id' ? 'nota' : 'orders'}
                    />
                  )}
                </div>
              </div>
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
                  {locale === 'id' ? 'Total Sesi Shift' : 'Total Shift Sessions'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {sessionData.summary.totalSessions || 0} {locale === 'id' ? 'Sesi' : 'Shifts'} ({sessionData.summary.totalOrdersProcessed || 0} {locale === 'id' ? 'Trx' : 'Tx'})
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Modal Awal (Float)' : 'Total Opening Float'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                  Rp {(sessionData.summary.totalOpeningFloat || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Penjualan Sesi' : 'Total Session Sales'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  Rp {(sessionData.summary.totalSalesThroughSessions || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Net Selisih Fisik Kas' : 'Net Cash Discrepancy'}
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
                🧾 {locale === 'id' ? 'Buku Rekonsiliasi Sesi & Shift Kasir' : 'Cashier Shifts Reconciliation Log'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Audit setoran uang tunai kasir fisik vs kalkulasi sistem saat penutupan register' : 'Audit of physical cash count vs system calculation upon register closing'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Kasir & Register' : 'Cashier & Register'}</th>
                    <th>{locale === 'id' ? 'Waktu Buka Shift' : 'Shift Opened'}</th>
                    <th>{locale === 'id' ? 'Waktu Tutup Shift' : 'Shift Closed'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Modal Awal' : 'Opening Float'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Kas Diharapkan' : 'Expected Cash'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Kas Fisik Dihitung' : 'Actual Cash Count'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih Kas' : 'Cash Discrepancy'}</th>
                    <th>{locale === 'id' ? 'Status Shift' : 'Shift Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={8} message={locale === 'id' ? 'Memuat rekonsiliasi sesi shift kasir...' : 'Loading cashier shift reconciliation...'} />
                  ) : !sessionData?.sessions || sessionData.sessions.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Tidak ada rekonsiliasi sesi kasir pada rentang waktu ini.' : 'No cashier shift reconciliations found in this time range.'}
                      </td>
                    </tr>
                  ) : (
                    sessionData.sessions
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((s: any, idx: number) => {
                      const diff = s.difference ?? s.cashDiscrepancy ?? 0;
                      const isDiscrepancy = diff !== 0 && s.closedAt;
                      const cashierName = typeof s.cashier === 'object' ? s.cashier?.displayName || s.cashier?.email : s.cashier || (isId ? 'Kasir' : 'Cashier');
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
                              <span className="badge badge-warning">{locale === 'id' ? 'Sedang Berjalan' : 'In Progress'}</span>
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
                            {diff === 0 ? (locale === 'id' ? 'Rp 0 (Sesuai)' : 'Rp 0 (Balanced)') : `Rp ${diff.toLocaleString('id-ID')}`}
                          </td>
                          <td>
                            {s.status === 'CLOSED' ? (
                              isDiscrepancy ? (
                                <span className="badge badge-warning">{locale === 'id' ? 'Tutup (Ada Selisih)' : 'Closed (Discrepancy)'}</span>
                              ) : (
                                <span className="badge badge-success">{locale === 'id' ? '✓ Selesai Imbang' : '✓ Balanced'}</span>
                              )
                            ) : (
                              <span className="badge badge-primary">{locale === 'id' ? 'Aktif' : 'Active'}</span>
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

      {/* TAB: PETTY CASH & DRAWER ADJUSTMENTS */}
      {activeTab === 'PETTY_CASH' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {pettyCashData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Kas Masuk (In)' : 'Total Cash In'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  +Rp {(pettyCashData.summary.totalCashIn || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {pettyCashData.summary.cashInCount || 0} {locale === 'id' ? 'transaksi masuk' : 'inflow transactions'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(239, 68, 68, 0.02) 100%)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Kas Keluar (Out)' : 'Total Cash Out'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: 'var(--color-danger)', marginTop: '4px' }}>
                  -Rp {(pettyCashData.summary.totalCashOut || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {pettyCashData.summary.cashOutCount || 0} {locale === 'id' ? 'pengeluaran' : 'outflow transactions'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(56, 189, 248, 0.02) 100%)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Net Perubahan Kas Fisik' : 'Net Cash Adjustment'}
                </div>
                <div
                  style={{
                    fontSize: '20px',
                    fontWeight: 900,
                    color: (pettyCashData.summary.netCashAdjustment || 0) >= 0 ? 'var(--brand-ocean)' : 'var(--color-danger)',
                    marginTop: '4px',
                  }}
                >
                  {(pettyCashData.summary.netCashAdjustment || 0) > 0 ? '+' : ''}Rp {(pettyCashData.summary.netCashAdjustment || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Dampak kas laci register' : 'Impact on drawer cash'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Frekuensi Penyesuaian' : 'Adjustment Frequency'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#8b5cf6', marginTop: '4px' }}>
                  {(pettyCashData.summary.cashInCount || 0) + (pettyCashData.summary.cashOutCount || 0)} <span style={{ fontSize: '13px', fontWeight: 600 }}>aktivitas</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Audit log cash in & cash out' : 'Cash in & out audit logs'}
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                📥 {locale === 'id' ? 'Buku Kas Masuk & Kas Keluar Laci Register' : 'Cash In & Cash Out Drawer Adjustments'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Riwayat penambahan kas tengah hari (cash in) atau pengeluaran operasional darurat kasir (cash out)' : 'History of mid-day float top-ups (cash in) and emergency cashier expenses (cash out)'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Waktu & Tanggal' : 'Date & Time'}</th>
                    <th>{locale === 'id' ? 'Outlet / Cabang' : 'Outlet'}</th>
                    <th>{locale === 'id' ? 'Register POS' : 'POS Register'}</th>
                    <th>{locale === 'id' ? 'Kasir / Operator' : 'Cashier / Operator'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Tipe' : 'Type'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal (Rp)' : 'Amount (Rp)'}</th>
                    <th>{locale === 'id' ? 'Alasan / Keterangan' : 'Reason / Notes'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat log kas masuk & keluar...' : 'Loading petty cash logs...'} />
                  ) : !pettyCashData?.adjustments || pettyCashData.adjustments.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada aktivitas kas masuk atau keluar pada periode ini.' : 'No cash adjustment logs in this period.'}
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const filtered = (pettyCashData.adjustments || []).filter(
                        (p: any) =>
                          !searchTerm ||
                          p.outletName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.registerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.cashierName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.reason?.toLowerCase().includes(searchTerm.toLowerCase())
                      );
                      const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                      if (paged.length === 0) {
                        return (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Tidak ada data kas masuk/keluar yang cocok dengan pencarian.' : 'No records matching search.'}
                            </td>
                          </tr>
                        );
                      }
                      return paged.map((p: any) => (
                        <tr key={p.id}>
                          <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            {new Date(p.createdAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                          </td>
                          <td style={{ fontWeight: 600 }}>{p.outletName}</td>
                          <td>
                            <span className="badge badge-ghost">{p.registerName}</span>
                          </td>
                          <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>{p.cashierName}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span className={`badge ${p.type === 'CASH_IN' ? 'badge-success' : 'badge-danger'}`}>
                              {p.type === 'CASH_IN' ? (locale === 'id' ? '📥 Kas Masuk' : 'Cash In') : (locale === 'id' ? '📤 Kas Keluar' : 'Cash Out')}
                            </span>
                          </td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 800,
                              fontFamily: 'var(--font-mono)',
                              color: p.type === 'CASH_IN' ? '#10b981' : 'var(--color-danger)',
                            }}
                          >
                            {p.type === 'CASH_IN' ? '+' : '-'}Rp {(p.amount || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ color: 'var(--text-main)' }}>{p.reason || '-'}</td>
                        </tr>
                      ));
                    })()
                  )}
                </tbody>
              </table>
            </div>

            {pettyCashData?.adjustments?.length > 0 && (
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    (pettyCashData.adjustments || []).filter(
                      (p: any) =>
                        !searchTerm ||
                        p.outletName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        p.registerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        p.cashierName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        p.reason?.toLowerCase().includes(searchTerm.toLowerCase())
                    ).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'penyesuaian kas' : 'cash adjustments'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: INVENTORY VALUATION & PROCUREMENT REPORT */}
      {activeTab === 'INVENTORY' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Sub-tab view switch for INVENTORY */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setInventorySubTab('VALUATION')}
                  className={`btn btn-sm ${inventorySubTab === 'VALUATION' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📦 {locale === 'id' ? 'Valuasi Saldo Aset Stok' : 'Asset Valuation & Stock'}
                </button>
                <button
                  type="button"
                  onClick={() => setInventorySubTab('PROCUREMENT')}
                  className={`btn btn-sm ${inventorySubTab === 'PROCUREMENT' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🚚 {locale === 'id' ? 'Pengadaan & Performa Pemasok' : 'Procurement & Suppliers'}
                </button>
              </div>

              {inventorySubTab === 'VALUATION' && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? 'Valuasi persediaan dihitung dengan metode Moving Average Cost' : 'Valuation calculated using Moving Average Cost'}
                </div>
              )}
            </div>
          </div>

          {/* SUB-VIEW 1: INVENTORY VALUATION (EXISTING) */}
          {inventorySubTab === 'VALUATION' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {inventoryData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Jenis Produk' : 'Total Product Types'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {inventoryData.summary.totalItems || 0} SKU
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Fisik Stok (On-Hand)' : 'Physical Stock (On-Hand)'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                  {(inventoryData.summary.totalOnHandQty || 0).toLocaleString('id-ID')} {locale === 'id' ? 'Unit' : 'Units'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Stok Tersedia (Available)' : 'Available Stock'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                  {(inventoryData.summary.totalAvailableQty || 0).toLocaleString('id-ID')} {locale === 'id' ? 'Unit' : 'Units'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(56, 189, 248, 0.02) 100%)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Nilai Valuasi Modal Aset' : 'Total Inventory Asset Valuation'}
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
                📦 {locale === 'id' ? 'Buku Valuasi Modal & Saldo Fisik Stok Persediaan' : 'Asset Valuation & Physical Stock Balance Log'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Valuasi persediaan on-hand per gudang dihitung berdasarkan Moving Average Cost (HPP)' : 'On-hand inventory valuation per warehouse calculated via Moving Average Cost'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'SKU & Nama Produk' : 'SKU & Product Name'}</th>
                    <th>{locale === 'id' ? 'Lokasi Gudang' : 'Warehouse Location'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik (On-Hand)' : 'Physical Stock (On-Hand)'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Reserved' : 'Reserved'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Tersedia (Available)' : 'Available Stock'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Moving Avg Cost (HPP)' : 'Moving Avg Cost (COGS)'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai Modal Aset' : 'Total Asset Valuation'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat dan menghitung valuasi aset inventaris...' : 'Loading and calculating inventory asset valuation...'} />
                  ) : (!inventoryData?.items || inventoryData.items.length === 0) && (!inventoryData?.products || inventoryData.products.length === 0) ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Tidak ada data inventaris untuk gudang terpilih.' : 'No inventory data found for selected warehouse.'}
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

      {/* SUB-VIEW 2: PROCUREMENT & SUPPLIER PERFORMANCE */}
      {inventorySubTab === 'PROCUREMENT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {procurementData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Purchase Order (PO)' : 'Total Purchase Orders (PO)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(procurementData.summary.totalOrders || 0).toLocaleString('id-ID')} PO
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Dipesan: ' : 'Ordered: '}
                  {(procurementData.summary.totalQtyOrdered || 0).toLocaleString('id-ID')} unit
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Belanja Pengadaan' : 'Total Procurement Spending'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  Rp {(procurementData.summary.totalSpend || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Diterima: ' : 'Received: '}
                  {(procurementData.summary.totalQtyReceived || 0).toLocaleString('id-ID')} unit
                </div>
              </div>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Tingkat Pemenuhan Pemasok' : 'Supplier Fulfillment Rate'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  {procurementData.summary.fulfillmentRate || 0}%
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--color-success)', marginTop: '4px', fontWeight: 600 }}>
                  {locale === 'id' ? 'Rasio barang diterima vs dipesan' : 'Received vs ordered ratio'}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Tingkat Retur Pembelian' : 'Purchase Return Rate'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: (procurementData.summary.returnRate || 0) > 3 ? '#ef4444' : '#10b981', marginTop: '4px' }}>
                  {procurementData.summary.returnRate || 0}%
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {(procurementData.summary.totalQtyReturned || 0).toLocaleString('id-ID')} {locale === 'id' ? 'unit diretur' : 'units returned'}
                </div>
              </div>
            </div>
          )}

          {/* Supplier Performance Table */}
          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                🏢 {locale === 'id' ? 'Evaluasi Performa & Belanja per Pemasok (Supplier Performance)' : 'Supplier Purchasing & Performance Evaluation'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Analisis ketepatan pengiriman barang dan total alokasi belanja modal ke setiap vendor' : 'Vendor delivery accuracy and capital allocation analysis'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Nama Pemasok / Vendor' : 'Supplier Name'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total PO' : 'Total POs'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Belanja (Rp)' : 'Total Spend (Rp)'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Dipesan' : 'Qty Ordered'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Diterima' : 'Qty Received'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Diretur' : 'Qty Returned'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Fulfillment' : 'Fulfillment'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat dan menghitung performa supplier...' : 'Loading and calculating supplier performance...'} />
                  ) : !procurementData?.supplierBreakdown || procurementData.supplierBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada data pengadaan atau supplier pada periode ini.' : 'No procurement or supplier data in this period.'}
                      </td>
                    </tr>
                  ) : (
                    procurementData.supplierBreakdown.map((s: any, idx: number) => (
                      <tr key={`supp-${idx}`}>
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

          {/* PO List Table */}
          {procurementData?.orders && procurementData.orders.length > 0 && (
            <div className="card">
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  📋 {locale === 'id' ? 'Daftar Pesanan Pembelian (Purchase Orders)' : 'Purchase Order Records'}
                </h3>
              </div>

              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'No. PO' : 'PO Number'}</th>
                      <th>{locale === 'id' ? 'Tanggal Order' : 'Order Date'}</th>
                      <th>{locale === 'id' ? 'Pemasok' : 'Supplier'}</th>
                      <th>{locale === 'id' ? 'Gudang Tujuan' : 'Destination Warehouse'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai (Rp)' : 'Total Amount (Rp)'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Status' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {procurementData.orders
                      .filter((po: any) =>
                        !searchTerm ||
                        po.poNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        po.supplierName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        po.warehouseName?.toLowerCase().includes(searchTerm.toLowerCase())
                      )
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((po: any, idx: number) => (
                        <tr key={`po-${po.id || idx}`}>
                          <td>
                            <strong style={{ fontFamily: 'var(--font-mono)' }}>{po.poNumber}</strong>
                          </td>
                          <td>{new Date(po.orderDate).toLocaleDateString('id-ID')}</td>
                          <td>{po.supplierName}</td>
                          <td>{po.warehouseName}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                            Rp {(po.totalAmount || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span className={`badge ${po.status === 'COMPLETED' ? 'badge-success' : po.status === 'CANCELLED' ? 'badge-danger' : 'badge-primary'}`}>
                              {po.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={currentPage}
                totalItems={
                  procurementData.orders.filter((po: any) =>
                    !searchTerm ||
                    po.poNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    po.supplierName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    po.warehouseName?.toLowerCase().includes(searchTerm.toLowerCase())
                  ).length
                }
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemLabel={locale === 'id' ? 'dokumen PO' : 'PO documents'}
              />
            </div>
          )}
        </div>
      )}
        </div>
      )}

      {/* TAB 5: CSAT RATINGS */}
      {activeTab === 'RATINGS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
            <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(245, 158, 11, 0.02) 100%)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Skor Kepuasan Rata-rata (CSAT)' : 'Average Satisfaction Score (CSAT)'}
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
                {(ratingsData?.summary?.ratedTransactions || 0).toLocaleString('id-ID')} {locale === 'id' ? 'Ulasan' : 'Reviews'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Tingkat Partisipasi Ulasan' : 'Review Response Rate'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '6px' }}>
                {(ratingsData?.summary?.responseRatePercent || 0).toFixed(1)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {locale === 'id' ? `dari ${ratingsData?.summary?.totalTransactions || 0} total penjualan` : `of ${ratingsData?.summary?.totalTransactions || 0} total sales`}
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                {locale === 'id' ? 'Persentase Bintang 5 (Sangat Puas)' : '5-Star Rate (Highly Satisfied)'}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-success)', marginTop: '6px' }}>
                {(ratingsData?.summary?.starDistribution?.star5?.percent || 0).toFixed(1)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {(ratingsData?.summary?.starDistribution?.star5?.count || 0)} {locale === 'id' ? 'pelanggan' : 'customers'}
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  ⭐ {locale === 'id' ? 'Log Ulasan & Masukan Pelanggan' : 'Customer Reviews & Feedback Log'}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {locale === 'id' ? 'Ulasan per transaksi POS yang diinput oleh pelanggan di layar kedua' : 'Reviews per POS transaction submitted by customers on the secondary display'}
                </p>
              </div>
              <span className="badge badge-primary">
                {ratingsData?.ratings?.length || 0} {locale === 'id' ? 'Ulasan' : 'Reviews'}
              </span>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '920px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Tanggal & Waktu' : 'Date & Time'}</th>
                    <th>{locale === 'id' ? 'No. Order Transaksi' : 'Transaction Order No.'}</th>
                    <th>{locale === 'id' ? 'Outlet & Kasir' : 'Outlet & Cashier'}</th>
                    <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Skor Rating' : 'Rating Score'}</th>
                    <th>{locale === 'id' ? 'Tag Pelayanan' : 'Service Tags'}</th>
                    <th>{locale === 'id' ? 'Komentar / Saran' : 'Comment / Review'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat log ulasan kepuasan pelanggan...' : 'Loading customer satisfaction reviews...'} />
                  ) : !ratingsData?.ratings || ratingsData.ratings.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada data ulasan rating pelanggan pada periode ini.' : 'No customer rating reviews found in this period.'}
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
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>👤 {r.cashierName || (isId ? 'Kasir' : 'Cashier')}</div>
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
                  {locale === 'id' ? 'Total Member Terdaftar' : 'Total Registered Members'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {(cohortData.summary.totalRegisteredMembers || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Member Aktif Belanja' : 'Active Purchasing Members'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                  {(cohortData.summary.activeMembersInPeriod || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Omset dari Member' : 'Member Sales Revenue'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  Rp {(cohortData.summary.totalSalesFromMembers || 0).toLocaleString('id-ID')}
                </div>
              </div>
              <div className="card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Liabilitas Poin Reward' : 'Reward Points Liability'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(cohortData.summary.totalPointsLiability || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab navigation */}
          <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
            <button
              type="button"
              onClick={() => setCohortSubTab('MEMBERS')}
              className={`btn btn-sm ${cohortSubTab === 'MEMBERS' ? 'btn-primary' : 'btn-outline'}`}
            >
              🎖️ {locale === 'id' ? 'Peringkat & Belanja Member' : 'Top Spenders & Rankings'}
            </button>
            <button
              type="button"
              onClick={() => setCohortSubTab('POINTS')}
              className={`btn btn-sm ${cohortSubTab === 'POINTS' ? 'btn-primary' : 'btn-outline'}`}
            >
              🪙 {locale === 'id' ? 'Buku Besar & Liabilitas Poin Loyalitas' : 'Loyalty Points Ledger & Liability'}
            </button>
            <button
              type="button"
              onClick={() => setCohortSubTab('PROMOTIONS')}
              className={`btn btn-sm ${cohortSubTab === 'PROMOTIONS' ? 'btn-primary' : 'btn-outline'}`}
            >
              🏷️ {locale === 'id' ? 'Efektivitas Kupon & Voucher' : 'Promo & Voucher ROI'}
            </button>
          </div>

          {cohortSubTab === 'MEMBERS' && (
            <div className="card">
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                  🏆 {locale === 'id' ? 'Pelanggan Member Teratas (Top Spenders)' : 'Top Spenders (Member Rankings)'}
                </h3>
                <span className="badge badge-primary">{cohortData?.topSpenders?.length || 0} {locale === 'id' ? 'Member' : 'Members'}</span>
              </div>

              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '50px', textAlign: 'center' }}>#</th>
                      <th>{locale === 'id' ? 'Nama Pelanggan / Member' : 'Customer / Member Name'}</th>
                      <th>{locale === 'id' ? 'No. Kontak' : 'Contact No.'}</th>
                      <th>{locale === 'id' ? 'Tier Membership' : 'Membership Tier'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Frekuensi Order' : 'Order Frequency'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Belanja (Rp)' : 'Total Spend (Rp)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Poin' : 'Remaining Points'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat dan mengurutkan peringkat member...' : 'Loading and ranking member spenders...'} />
                    ) : !cohortData?.topSpenders || cohortData.topSpenders.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada transaksi dari member pada periode ini.' : 'No member transactions found in this period.'}
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const filteredMembers = (cohortData.topSpenders || []).filter((c: any) =>
                          !searchTerm ||
                          c.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          c.code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          c.phone?.toLowerCase().includes(searchTerm.toLowerCase())
                        );
                        const pagedMembers = filteredMembers.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                        if (pagedMembers.length === 0) {
                          return (
                            <tr>
                              <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? 'Tidak ada data member yang cocok dengan filter pencarian.' : 'No member data matching search filter.'}
                              </td>
                            </tr>
                          );
                        }
                        return pagedMembers.map((c: any, idx: number) => {
                          const globalIdx = (currentPage - 1) * pageSize + idx;
                          return (
                            <tr key={c.id || idx}>
                              <td style={{ textAlign: 'center', fontWeight: 700, color: globalIdx < 3 ? 'var(--brand-ocean)' : 'var(--text-muted)' }}>
                                {globalIdx === 0 ? '🥇' : globalIdx === 1 ? '🥈' : globalIdx === 2 ? '🥉' : globalIdx + 1}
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
                          );
                        });
                      })()
                    )}
                  </tbody>
                </table>
              </div>

              {cohortData?.topSpenders && cohortData.topSpenders.length > 0 && (
                <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
                  <Pagination
                    currentPage={currentPage}
                    totalItems={
                      cohortData.topSpenders.filter((c: any) =>
                        !searchTerm ||
                        c.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        c.code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        c.phone?.toLowerCase().includes(searchTerm.toLowerCase())
                      ).length
                    }
                    pageSize={pageSize}
                    onPageChange={setCurrentPage}
                    onPageSizeChange={setPageSize}
                    itemLabel={locale === 'id' ? 'member' : 'members'}
                  />
                </div>
              )}
            </div>
          )}

          {/* SUB-VIEW 2: POINTS */}
          {cohortSubTab === 'POINTS' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {loyaltyData?.summary && (
                <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Total Poin Diperoleh (Earned)' : 'Total Points Earned'}
                    </div>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                      +{(loyaltyData.summary.totalPointsEarned || 0).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Total Poin Ditukarkan (Redeemed)' : 'Total Points Redeemed'}
                    </div>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                      -{(loyaltyData.summary.totalPointsRedeemed || 0).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Diskon dari Poin (Reward)' : 'Discount from Points'}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                      Rp {(loyaltyData.summary.totalDiscountsFromPoints || 0).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Liabilitas Poin Beredar' : 'Outstanding Points Liability'}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                      Rp {(loyaltyData.summary.totalOutstandingLiability || 0).toLocaleString('id-ID')}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {(loyaltyData.summary.totalOutstandingPoints || 0).toLocaleString('id-ID')} {locale === 'id' ? 'poin aktif' : 'active points'}
                    </div>
                  </div>
                </div>
              )}

              {/* Transaction Type Breakdown */}
              {loyaltyData?.transactionTypeBreakdown && loyaltyData.transactionTypeBreakdown.length > 0 && (
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {loyaltyData.transactionTypeBreakdown.map((t: any) => (
                    <div key={t.type} className="card" style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className={`badge ${t.type === 'EARN' ? 'badge-success' : t.type === 'REDEEM' ? 'badge-danger' : 'badge-ghost'}`}>
                        {t.type}
                      </span>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                        {t.pointsTotal > 0 ? `+${t.pointsTotal.toLocaleString('id-ID')}` : t.pointsTotal.toLocaleString('id-ID')} {locale === 'id' ? 'Poin' : 'Pts'}
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>({t.count}x)</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="card">
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                      🪙 {locale === 'id' ? 'Buku Besar & Riwayat Aktivitas Poin' : 'Loyalty Points Ledger & Activity History'}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                      {locale === 'id' ? 'Log mutasi penambahan dan pemotongan poin loyalitas member' : 'Member point accumulation and redemption audit ledger'}
                    </p>
                  </div>
                  <span className="badge badge-primary">{loyaltyData?.recentActivities?.length || 0} {locale === 'id' ? 'Aktivitas' : 'Entries'}</span>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Waktu & Tanggal' : 'Date & Time'}</th>
                        <th>{locale === 'id' ? 'Member Pelanggan' : 'Customer Member'}</th>
                        <th>{locale === 'id' ? 'Tier' : 'Tier'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Tipe Mutasi' : 'Mutation Type'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Jumlah Poin' : 'Points Amount'}</th>
                        <th>{locale === 'id' ? 'No. Referensi Dokumen' : 'Reference Document #'}</th>
                        <th>{locale === 'id' ? 'Catatan / Keterangan' : 'Notes / Remarks'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat buku besar poin loyalitas...' : 'Loading loyalty points ledger...'} />
                      ) : !loyaltyData?.recentActivities || loyaltyData.recentActivities.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Belum ada aktivitas mutasi poin pada periode ini.' : 'No loyalty point activities found in this period.'}
                          </td>
                        </tr>
                      ) : (
                        (() => {
                          const filtered = (loyaltyData.recentActivities || []).filter((l: any) =>
                            !searchTerm ||
                            l.customerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            l.referenceDocNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            l.type?.toLowerCase().includes(searchTerm.toLowerCase())
                          );
                          const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                          if (paged.length === 0) {
                            return (
                              <tr>
                                <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                  {locale === 'id' ? 'Tidak ada catatan poin yang cocok dengan filter pencarian.' : 'No point records matching search filter.'}
                                </td>
                              </tr>
                            );
                          }
                          return paged.map((l: any) => (
                            <tr key={l.id}>
                              <td style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                {new Date(l.createdAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                              </td>
                              <td style={{ fontWeight: 600 }}>{l.customerName}</td>
                              <td>
                                <span className="badge badge-ghost">{l.customerTier || 'Standard'}</span>
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span className={`badge ${l.type === 'EARN' ? 'badge-success' : l.type === 'REDEEM' ? 'badge-danger' : 'badge-ghost'}`}>
                                  {l.type}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: l.points > 0 ? '#10b981' : 'var(--color-danger)' }}>
                                {l.points > 0 ? `+${l.points.toLocaleString('id-ID')}` : l.points.toLocaleString('id-ID')}
                              </td>
                              <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--brand-ocean)' }}>
                                {l.referenceDocNumber || '-'}
                              </td>
                              <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{l.notes || '-'}</td>
                            </tr>
                          ));
                        })()
                      )}
                    </tbody>
                  </table>
                </div>

                {loyaltyData?.recentActivities && loyaltyData.recentActivities.length > 0 && (
                  <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
                    <Pagination
                      currentPage={currentPage}
                      totalItems={
                        loyaltyData.recentActivities.filter((l: any) =>
                          !searchTerm ||
                          l.customerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          l.referenceDocNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          l.type?.toLowerCase().includes(searchTerm.toLowerCase())
                        ).length
                      }
                      pageSize={pageSize}
                      onPageChange={setCurrentPage}
                      onPageSizeChange={setPageSize}
                      itemLabel={locale === 'id' ? 'riwayat poin' : 'point entries'}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-VIEW 3: PROMOTION & VOUCHER PERFORMANCE */}
          {cohortSubTab === 'PROMOTIONS' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {promotionData?.summary && (
                <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Total Penukaran Promo & Voucher' : 'Total Promo Redemptions'}
                    </div>
                    <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                      {(promotionData.summary.totalRedemptions || 0).toLocaleString('id-ID')} {locale === 'id' ? 'kali' : 'times'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {locale === 'id' ? 'Klaim oleh member & pelanggan' : 'Claimed by members'}
                    </div>
                  </div>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Total Biaya Diskon Diberikan' : 'Total Promo Discounts'}
                    </div>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-danger)', marginTop: '4px' }}>
                      Rp {(promotionData.summary.totalDiscountsGiven || 0).toLocaleString('id-ID')}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {locale === 'id' ? 'Beban pengeluaran promosi' : 'Promotional expenditure'}
                    </div>
                  </div>
                  <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Omzet Penjualan Terstimulasi' : 'Stimulated Sales Revenue'}
                    </div>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                      Rp {(promotionData.summary.totalSalesGenerated || 0).toLocaleString('id-ID')}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--color-success)', marginTop: '4px', fontWeight: 600 }}>
                      {locale === 'id' ? 'Gross sales transaksi promo' : 'Gross sales from promo tickets'}
                    </div>
                  </div>
                  <div className="card" style={{ padding: '16px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                      {locale === 'id' ? 'Efektivitas Rata-rata (ROI)' : 'Average Promo ROI'}
                    </div>
                    <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--brand-teal)', marginTop: '4px' }}>
                      {(promotionData.summary.totalDiscountsGiven > 0
                        ? (promotionData.summary.totalSalesGenerated / promotionData.summary.totalDiscountsGiven).toFixed(1)
                        : '0')}x
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {locale === 'id' ? 'Hasil omzet per Rp 1 diskon' : 'Sales generated per Rp 1 discount'}
                    </div>
                  </div>
                </div>
              )}

              {/* Promo Breakdown Table */}
              <div className="card">
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                    🎁 {locale === 'id' ? 'Ringkasan Kinerja Program Promosi & Voucher' : 'Promotion & Voucher Performance Summary'}
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    {locale === 'id' ? 'Evaluasi rasio efektivitas (ROI) penjualan terhadap biaya potongan harga tiap promo' : 'Sales return evaluation against discount expenditure per campaign'}
                  </p>
                </div>

                <div className="table-responsive" style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Kode Promo' : 'Promo Code'}</th>
                        <th>{locale === 'id' ? 'Nama Program' : 'Program Name'}</th>
                        <th>{locale === 'id' ? 'Tipe' : 'Type'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Penggunaan' : 'Usage'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Diberikan (Rp)' : 'Discounts (Rp)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Omzet Terhasil (Rp)' : 'Sales Generated (Rp)'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Efektivitas (ROI)' : 'ROI'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingState colSpan={7} message={locale === 'id' ? 'Memuat dan menghitung ROI promosi...' : 'Loading and calculating promotion ROI...'} />
                      ) : !promotionData?.promotionBreakdown || promotionData.promotionBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? 'Belum ada penggunaan promo atau voucher pada periode ini.' : 'No promo or voucher usage recorded in this period.'}
                          </td>
                        </tr>
                      ) : (
                        promotionData.promotionBreakdown.map((p: any, idx: number) => {
                          const roi = p.totalDiscount > 0 ? p.salesGenerated / p.totalDiscount : 0;
                          return (
                            <tr key={`promo-${idx}`}>
                              <td>
                                <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)' }}>{p.code || '-'}</strong>
                              </td>
                              <td><strong>{p.name}</strong></td>
                              <td>
                                <span className={`badge ${p.isVoucher ? 'badge-primary' : 'badge-ghost'}`}>
                                  {p.isVoucher ? 'Voucher' : 'Diskon Otomatis'}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right' }}>{p.usageCount}x</td>
                              <td style={{ textAlign: 'right', color: 'var(--color-danger)' }}>
                                Rp {(p.totalDiscount || 0).toLocaleString('id-ID')}
                              </td>
                              <td style={{ textAlign: 'right', color: '#10b981', fontWeight: 700 }}>
                                Rp {(p.salesGenerated || 0).toLocaleString('id-ID')}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span className={`badge ${roi >= 5 ? 'badge-success' : roi >= 2 ? 'badge-warning' : 'badge-danger'}`}>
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

              {/* Recent Usages Log Table */}
              {promotionData?.recentUsages && promotionData.recentUsages.length > 0 && (
                <div className="card">
                  <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                      🧾 {locale === 'id' ? 'Riwayat Klaim Kupon & Voucher Terkini' : 'Recent Promo & Voucher Claims'}
                    </h3>
                  </div>

                  <div className="table-responsive" style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Waktu Klaim' : 'Claim Date'}</th>
                          <th>{locale === 'id' ? 'No. Nota Order' : 'Order Number'}</th>
                          <th>{locale === 'id' ? 'Nama Pelanggan' : 'Customer'}</th>
                          <th>{locale === 'id' ? 'Kode Promo / Voucher' : 'Code / Voucher'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Potongan Diskon (Rp)' : 'Discount (Rp)'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {promotionData.recentUsages
                          .filter((u: any) =>
                            !searchTerm ||
                            u.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            u.customerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            u.promotionCode?.toLowerCase().includes(searchTerm.toLowerCase())
                          )
                          .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                          .map((u: any, idx: number) => (
                            <tr key={`usage-${u.id || idx}`}>
                              <td>{new Date(u.usedAt).toLocaleString('id-ID')}</td>
                              <td>
                                <strong style={{ fontFamily: 'var(--font-mono)' }}>{u.orderNumber || '-'}</strong>
                              </td>
                              <td>{u.customerName}</td>
                              <td>
                                <code style={{ color: 'var(--brand-ocean)' }}>{u.voucherCode || u.promotionCode}</code>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-danger)' }}>
                                -Rp {(u.discountAmount || 0).toLocaleString('id-ID')}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    currentPage={currentPage}
                    totalItems={
                      promotionData.recentUsages.filter((u: any) =>
                        !searchTerm ||
                        u.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        u.customerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        u.promotionCode?.toLowerCase().includes(searchTerm.toLowerCase())
                      ).length
                    }
                    pageSize={pageSize}
                    onPageChange={setCurrentPage}
                    onPageSizeChange={setPageSize}
                    itemLabel={locale === 'id' ? 'klaim' : 'claims'}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB: STOCK MOVEMENTS & OPNAME DISCREPANCY */}
      {activeTab === 'STOCK_MOVEMENTS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {stockMovementData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Stok Masuk' : 'Total Stock In'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  +{(stockMovementData.summary.totalInQty || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 600 }}>unit</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Rp {(stockMovementData.summary.totalInCost || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(245, 158, 11, 0.02) 100%)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Stok Keluar' : 'Total Stock Out'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#f59e0b', marginTop: '4px' }}>
                  -{(stockMovementData.summary.totalOutQty || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 600 }}>unit</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Rp {(stockMovementData.summary.totalOutCost || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(56, 189, 248, 0.02) 100%)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Mutasi Bersih (Net Change)' : 'Net Stock Change'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: (stockMovementData.summary.netMovementQty || 0) >= 0 ? 'var(--brand-ocean)' : 'var(--color-danger)', marginTop: '4px' }}>
                  {(stockMovementData.summary.netMovementQty || 0) > 0 ? '+' : ''}{(stockMovementData.summary.netMovementQty || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 600 }}>unit</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {stockMovementData.summary.totalMovementsCount || 0} {locale === 'id' ? 'catatan mutasi' : 'movement logs'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Selisih Hasil Opname' : 'Opname Discrepancies'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#8b5cf6', marginTop: '4px' }}>
                  {stockMovementData.summary.totalOpnameDiscrepancies || 0} <span style={{ fontSize: '13px', fontWeight: 600 }}>SKU selisih</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Dampak Selisih: Rp ' : 'Variance Value: Rp '}{(stockMovementData.summary.totalOpnameVarianceCost || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab view switch */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {[
                  { id: 'SUMMARY', label: locale === 'id' ? '📊 Ringkasan per SKU' : '📊 SKU Summary' },
                  { id: 'LOGS', label: locale === 'id' ? '📜 Buku Besar Mutasi' : '📜 Movement Ledger' },
                  { id: 'OPNAME', label: locale === 'id' ? '⚖️ Audit Selisih Opname' : '⚖️ Opname Discrepancies' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`btn btn-sm ${stockMovementSubTab === st.id ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontWeight: stockMovementSubTab === st.id ? 800 : 500 }}
                    onClick={() => {
                      setStockMovementSubTab(st.id as any);
                      setCurrentPage(1);
                    }}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div style={{ width: '280px' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ height: '34px', fontSize: '12.5px' }}
                  placeholder={locale === 'id' ? 'Cari SKU, produk, no ref...' : 'Search SKU, product, ref...'}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            {/* View 1: Ringkasan SKU */}
            {stockMovementSubTab === 'SUMMARY' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                      <th>{locale === 'id' ? 'Nama Produk' : 'Product Name'}</th>
                      <th>{locale === 'id' ? 'Kategori' : 'Category'}</th>
                      <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Masuk' : 'Stock In'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Keluar' : 'Stock Out'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Perubahan Bersih' : 'Net Change'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nilai Bersih (Rp)' : 'Net Value (Rp)'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={8} message="Memuat ringkasan mutasi stok..." />
                    ) : !stockMovementData?.productSummary || stockMovementData.productSummary.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Tidak ada riwayat pergerakan stok pada periode ini.' : 'No stock movement records in this period.'}
                        </td>
                      </tr>
                    ) : (
                      stockMovementData.productSummary
                        .filter((p: any) => !searchTerm || p.sku?.toLowerCase().includes(searchTerm.toLowerCase()) || p.productName?.toLowerCase().includes(searchTerm.toLowerCase()) || p.warehouseName?.toLowerCase().includes(searchTerm.toLowerCase()))
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((p: any, idx: number) => (
                          <tr key={`${p.productId}_${idx}`}>
                            <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{p.sku}</td>
                            <td style={{ fontWeight: 700 }}>{p.productName}</td>
                            <td>{p.categoryName}</td>
                            <td>{p.warehouseName}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: '#10b981' }}>+{(p.inQty || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: '#f59e0b' }}>-{(p.outQty || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', fontWeight: 800, color: (p.netQty || 0) >= 0 ? 'var(--brand-ocean)' : 'var(--color-danger)' }}>
                              {(p.netQty || 0) > 0 ? '+' : ''}{(p.netQty || 0).toLocaleString('id-ID')}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              Rp {(p.netCost || 0).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* View 2: Buku Besar Mutasi (Detailed Ledger) */}
            {stockMovementSubTab === 'LOGS' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Waktu' : 'Date'}</th>
                      <th>{locale === 'id' ? 'No. Referensi' : 'Reference'}</th>
                      <th>{locale === 'id' ? 'Tipe Mutasi' : 'Movement Type'}</th>
                      <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                      <th>{locale === 'id' ? 'SKU & Produk' : 'SKU & Product'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Jumlah Qty' : 'Quantity'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Biaya Satuan' : 'Unit Cost'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai' : 'Total Cost'}</th>
                      <th>{locale === 'id' ? 'Petugas' : 'Staff'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={9} message="Memuat buku besar log mutasi..." />
                    ) : !stockMovementData?.movements || stockMovementData.movements.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Tidak ada catatan log mutasi pada periode ini.' : 'No movement logs in this period.'}
                        </td>
                      </tr>
                    ) : (
                      stockMovementData.movements
                        .filter((m: any) => !searchTerm || m.referenceId?.toLowerCase().includes(searchTerm.toLowerCase()) || m.productName?.toLowerCase().includes(searchTerm.toLowerCase()) || m.sku?.toLowerCase().includes(searchTerm.toLowerCase()) || m.warehouse?.toLowerCase().includes(searchTerm.toLowerCase()))
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((m: any) => {
                          const isPositive = m.isIn;
                          return (
                            <tr key={m.id}>
                              <td style={{ fontSize: '12px' }}>{new Date(m.date).toLocaleString('id-ID')}</td>
                              <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{m.referenceId || '-'}</td>
                              <td>
                                <span
                                  className="badge"
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    background: isPositive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                                    color: isPositive ? '#10b981' : '#ef4444',
                                  }}
                                >
                                  {m.movementType}
                                </span>
                              </td>
                              <td>{m.warehouse}</td>
                              <td>
                                <div style={{ fontWeight: 700 }}>{m.productName}</div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{m.sku}</div>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: isPositive ? '#10b981' : 'var(--color-danger)' }}>
                                {isPositive ? '+' : ''}{m.quantity}
                              </td>
                              <td style={{ textAlign: 'right' }}>Rp {(m.unitCost || 0).toLocaleString('id-ID')}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }}>Rp {(Math.abs(m.totalCost) || 0).toLocaleString('id-ID')}</td>
                              <td>{m.actor}</td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* View 3: Audit Selisih Opname (Opname Discrepancies) */}
            {stockMovementSubTab === 'OPNAME' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Tanggal' : 'Date'}</th>
                      <th>{locale === 'id' ? 'No. Dokumen Opname' : 'Opname Document #'}</th>
                      <th>{locale === 'id' ? 'Gudang' : 'Warehouse'}</th>
                      <th>{locale === 'id' ? 'SKU & Produk' : 'SKU & Product'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Sistem' : 'Expected'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik' : 'Actual'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih (Variance)' : 'Variance'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Dampak Finansial' : 'Variance Value'}</th>
                      <th>{locale === 'id' ? 'Pemeriksa' : 'Inspector'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={9} message="Memuat audit selisih opname..." />
                    ) : !stockMovementData?.opnameDiscrepancies || stockMovementData.opnameDiscrepancies.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Bagus! Tidak ada selisih opname yang ditemukan pada periode ini.' : 'No opname discrepancies found in this period.'}
                        </td>
                      </tr>
                    ) : (
                      stockMovementData.opnameDiscrepancies
                        .filter((o: any) => !searchTerm || o.opnameNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || o.productName?.toLowerCase().includes(searchTerm.toLowerCase()) || o.sku?.toLowerCase().includes(searchTerm.toLowerCase()))
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((o: any) => {
                          const isZero = o.varianceQty === 0;
                          return (
                            <tr key={o.id}>
                              <td style={{ fontSize: '12px' }}>{new Date(o.date).toLocaleDateString('id-ID')}</td>
                              <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{o.opnameNumber}</td>
                              <td>{o.warehouse}</td>
                              <td>
                                <div style={{ fontWeight: 700 }}>{o.productName}</div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{o.sku}</div>
                              </td>
                              <td style={{ textAlign: 'right' }}>{o.expectedQty}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{o.actualQty}</td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: isZero ? 'var(--text-muted)' : o.varianceQty > 0 ? '#10b981' : 'var(--color-danger)' }}>
                                {o.varianceQty > 0 ? `+${o.varianceQty}` : o.varianceQty}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: isZero ? 'var(--text-muted)' : 'var(--color-danger)' }}>
                                Rp {Math.abs(o.varianceCost || 0).toLocaleString('id-ID')}
                              </td>
                              <td>{o.inspector}</td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {stockMovementData && (
              <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    stockMovementSubTab === 'SUMMARY'
                      ? (stockMovementData.productSummary || []).filter((p: any) => !searchTerm || p.sku?.toLowerCase().includes(searchTerm.toLowerCase()) || p.productName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                      : stockMovementSubTab === 'LOGS'
                      ? (stockMovementData.movements || []).filter((m: any) => !searchTerm || m.referenceId?.toLowerCase().includes(searchTerm.toLowerCase()) || m.productName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                      : (stockMovementData.opnameDiscrepancies || []).filter((o: any) => !searchTerm || o.opnameNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || o.productName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'baris data' : 'records'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: TABLE OCCUPANCY & DINING REVENUE */}
      {activeTab === 'TABLE_OCCUPANCY' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {tableOccupancyData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(59, 130, 246, 0.02) 100%)', border: '1px solid rgba(59, 130, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Tamu / Pax Dilayani' : 'Total Guests Served (Pax)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#3b82f6', marginTop: '4px' }}>
                  {(tableOccupancyData.summary.totalGuestsServed || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 600 }}>Orang / Pax</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {tableOccupancyData.summary.totalDineInOrders || 0} {locale === 'id' ? 'pesanan meja makan di tempat' : 'dine-in table orders'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Rata-rata Durasi Meja' : 'Avg Table Turnaround'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#8b5cf6', marginTop: '4px' }}>
                  ~{tableOccupancyData.summary.avgTurnaroundMinutes || 0} <span style={{ fontSize: '13px', fontWeight: 600 }}>Menit / Sesi</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {tableOccupancyData.summary.activeTablesCount || 0} {locale === 'id' ? 'meja aktif menghasilkan omset' : 'active tables with sales'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Rata-rata Belanja / Tamu' : 'Spend per Guest (RevPASH)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  Rp {(tableOccupancyData.summary.avgSpendPerGuest || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Rata-rata pengeluaran tiap tamu' : 'Average spending per pax'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.08) 0%, rgba(14, 165, 233, 0.02) 100%)', border: '1px solid rgba(14, 165, 233, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Omset Makan di Tempat (Dine-In)' : 'Dine-In Table Revenue'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {(tableOccupancyData.summary.totalDineInSales || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Takeaway: Rp ' : 'Takeaway: Rp '}{(tableOccupancyData.summary.totalTakeawaySales || 0).toLocaleString('id-ID')}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab view switch */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {[
                  { id: 'TABLES', label: locale === 'id' ? '🪑 Performa Meja Restoran' : '🪑 Table Performance' },
                  { id: 'DINING_TYPES', label: locale === 'id' ? '🍽️ Tipe Bersantap (Dine-in vs Takeaway)' : '🍽️ Dining Types' },
                  { id: 'SECTIONS', label: locale === 'id' ? '🏛️ Performa Area / Lantai' : '🏛️ Sections & Areas' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`btn btn-sm ${tableOccSubTab === st.id ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontWeight: tableOccSubTab === st.id ? 800 : 500 }}
                    onClick={() => {
                      setTableOccSubTab(st.id as any);
                      setCurrentPage(1);
                    }}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div style={{ width: '280px' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ height: '34px', fontSize: '12.5px' }}
                  placeholder={locale === 'id' ? 'Cari meja, area, tipe...' : 'Search table, area, type...'}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            {/* View 1: Performa Meja Restoran */}
            {tableOccSubTab === 'TABLES' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Nomor / Kode Meja' : 'Table Code'}</th>
                      <th>{locale === 'id' ? 'Nama Meja' : 'Table Name'}</th>
                      <th>{locale === 'id' ? 'Area / Section' : 'Area / Section'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Kapasitas (Pax)' : 'Capacity'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Order' : 'Orders'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tamu' : 'Guests (Pax)'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omset Meja' : 'Total Revenue'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rata-rata Durasi' : 'Avg Duration'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Belanja / Tamu' : 'Spend / Guest'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={9} message="Memuat performa meja restoran..." />
                    ) : !tableOccupancyData?.tablePerformance || tableOccupancyData.tablePerformance.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada data pesanan meja makan di tempat pada periode ini.' : 'No dine-in table orders recorded in this period.'}
                        </td>
                      </tr>
                    ) : (
                      tableOccupancyData.tablePerformance
                        .filter((t: any) => !searchTerm || t.code?.toLowerCase().includes(searchTerm.toLowerCase()) || t.name?.toLowerCase().includes(searchTerm.toLowerCase()) || t.sectionName?.toLowerCase().includes(searchTerm.toLowerCase()))
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((t: any) => (
                          <tr key={t.tableId}>
                            <td style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--brand-ocean)' }}>{t.code}</td>
                            <td style={{ fontWeight: 700 }}>{t.name}</td>
                            <td>
                              <span className="badge badge-secondary" style={{ fontSize: '11px' }}>{t.sectionName}</span>
                            </td>
                            <td style={{ textAlign: 'center' }}>{t.capacity} Pax</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{(t.orderCount || 0).toLocaleString('id-ID')}x</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{(t.totalGuests || 0).toLocaleString('id-ID')} Pax</td>
                            <td style={{ textAlign: 'right', fontWeight: 800, color: '#10b981' }}>
                              Rp {(t.totalRevenue || 0).toLocaleString('id-ID')}
                            </td>
                            <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontWeight: 600 }}>
                              ~{t.avgDurationMinutes} mnt
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              Rp {(t.avgSpendPerGuest || 0).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* View 2: Tipe Bersantap (Dine-in vs Takeaway vs Delivery) */}
            {tableOccSubTab === 'DINING_TYPES' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Tipe Bersantap' : 'Dining Type'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Jumlah Transaksi' : 'Order Count'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tamu (Pax)' : 'Guests'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Penjualan' : 'Total Revenue'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rata-rata per Nota (AOV)' : 'Avg Order Value'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={5} message="Memuat komparasi tipe bersantap..." />
                    ) : !tableOccupancyData?.diningBreakdown || tableOccupancyData.diningBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Tidak ada data tipe bersantap pada periode ini.' : 'No dining type data recorded.'}
                        </td>
                      </tr>
                    ) : (
                      tableOccupancyData.diningBreakdown.map((d: any) => (
                        <tr key={d.type}>
                          <td style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{d.type === 'DINE_IN' ? '🍽️' : d.type === 'TAKE_AWAY' ? '🥡' : d.type === 'DELIVERY' ? '🛵' : '🏪'}</span>
                            <span>{d.label}</span>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{(d.count || 0).toLocaleString('id-ID')}x</td>
                          <td style={{ textAlign: 'right' }}>{d.guestCount > 0 ? `${(d.guestCount || 0).toLocaleString('id-ID')} Pax` : '-'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                            Rp {(d.totalSales || 0).toLocaleString('id-ID')}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            Rp {(d.avgOrderValue || 0).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* View 3: Performa Area / Section */}
            {tableOccSubTab === 'SECTIONS' && (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Nama Area / Lantai' : 'Area / Section Name'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Pesanan' : 'Total Orders'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tamu' : 'Total Guests'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Omset Area' : 'Total Revenue'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={4} message="Memuat performa area restoran..." />
                    ) : !tableOccupancyData?.sectionBreakdown || tableOccupancyData.sectionBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada data area meja pada periode ini.' : 'No area data recorded.'}
                        </td>
                      </tr>
                    ) : (
                      tableOccupancyData.sectionBreakdown.map((s: any, idx: number) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 700 }}>🏛️ {s.sectionName}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{(s.orderCount || 0).toLocaleString('id-ID')}x</td>
                          <td style={{ textAlign: 'right' }}>{(s.totalGuests || 0).toLocaleString('id-ID')} Pax</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#10b981' }}>
                            Rp {(s.totalRevenue || 0).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {tableOccupancyData && (
              <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    tableOccSubTab === 'TABLES'
                      ? (tableOccupancyData.tablePerformance || []).filter((t: any) => !searchTerm || t.code?.toLowerCase().includes(searchTerm.toLowerCase()) || t.name?.toLowerCase().includes(searchTerm.toLowerCase())).length
                      : tableOccSubTab === 'DINING_TYPES'
                      ? (tableOccupancyData.diningBreakdown || []).length
                      : (tableOccupancyData.sectionBreakdown || []).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'baris data' : 'records'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 12: KITCHEN SPEED & PREP TIME (RESTAURANT MODE) */}
      {activeTab === 'KITCHEN_SPEED' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {kitchenSpeedData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.08) 0%, rgba(14, 165, 233, 0.02) 100%)', border: '1px solid rgba(14, 165, 233, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Rata-rata Waktu Masak (Prep Time)' : 'Avg Kitchen Prep Time'}
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  ~{kitchenSpeedData.summary.avgPrepTimeMinutes || 0} <span style={{ fontSize: '14px', fontWeight: 600 }}>Menit / Menu</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Target kecepatan standar: <= 15 menit' : 'Standard target: <= 15 minutes'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Tingkat Tepat Waktu (<= 15 Min)' : 'On-Time Speed Rate (<= 15 Min)'}
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  {kitchenSpeedData.summary.onTimeRatePercent || 0}%
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {kitchenSpeedData.summary.completedItems || 0} {locale === 'id' ? 'menu selesai dimasak' : 'dishes completed'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(239, 68, 68, 0.02) 100%)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Pesanan Tertunda (> 25 Min)' : 'Delayed Dishes (> 25 Min)'}
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: 'var(--color-danger)', marginTop: '4px' }}>
                  {kitchenSpeedData.summary.delayedCount || 0} <span style={{ fontSize: '14px', fontWeight: 600 }}>Item</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Memerlukan evaluasi bottleneck stasiun' : 'Station bottleneck evaluation needed'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Tiket & Menu Masuk' : 'Total Tickets & Items'}
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: '#8b5cf6', marginTop: '4px' }}>
                  {kitchenSpeedData.summary.totalTickets || 0} <span style={{ fontSize: '14px', fontWeight: 600 }}>Tiket</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {kitchenSpeedData.summary.totalItems || 0} {locale === 'id' ? 'total menu diproses' : 'total items processed'}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab view switch */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setKitchenSpeedSubTab('STATIONS')}
                  className={`btn btn-sm ${kitchenSpeedSubTab === 'STATIONS' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🍳 {locale === 'id' ? 'Performa Stasiun Dapur' : 'Kitchen Stations'}
                </button>
                <button
                  type="button"
                  onClick={() => setKitchenSpeedSubTab('ITEMS')}
                  className={`btn btn-sm ${kitchenSpeedSubTab === 'ITEMS' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🍲 {locale === 'id' ? 'Durasi Masak Per Menu' : 'Menu Item Prep Times'}
                </button>
                <button
                  type="button"
                  onClick={() => setKitchenSpeedSubTab('LOGS')}
                  className={`btn btn-sm ${kitchenSpeedSubTab === 'LOGS' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📋 {locale === 'id' ? 'Log Tiket Pesanan' : 'Ticket Logs'}
                </button>
              </div>

              <span className="badge badge-primary">
                {kitchenSpeedSubTab === 'STATIONS'
                  ? `${kitchenSpeedData?.stationBreakdown?.length || 0} ${locale === 'id' ? 'Stasiun' : 'Stations'}`
                  : kitchenSpeedSubTab === 'ITEMS'
                  ? `${kitchenSpeedData?.itemSpeedBreakdown?.length || 0} ${locale === 'id' ? 'Menu' : 'Items'}`
                  : `${kitchenSpeedData?.logs?.length || 0} ${locale === 'id' ? 'Tiket Menu' : 'Ticket Items'}`}
              </span>
            </div>

            {kitchenSpeedSubTab === 'STATIONS' && (
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '900px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Kode Stasiun' : 'Station Code'}</th>
                      <th>{locale === 'id' ? 'Nama Stasiun Dapur' : 'Kitchen Station Name'}</th>
                      <th>{locale === 'id' ? 'Outlet / Cabang' : 'Outlet'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tiket' : 'Total Tickets'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Menu' : 'Total Items'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selesai Dimasak' : 'Completed Items'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rata-rata Waktu Masak' : 'Avg Cook Time'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? '% Tepat Waktu (<=15m)' : '% On-Time (<=15m)'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={8} message={locale === 'id' ? 'Menghitung statistik stasiun dapur...' : 'Calculating kitchen station statistics...'} />
                    ) : !kitchenSpeedData?.stationBreakdown || kitchenSpeedData.stationBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada data stasiun dapur pada periode ini.' : 'No kitchen station data for this period.'}
                        </td>
                      </tr>
                    ) : (
                      kitchenSpeedData.stationBreakdown.map((st: any) => (
                        <tr key={st.stationId}>
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{st.stationCode}</td>
                          <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>{st.stationName}</td>
                          <td>{st.outletName}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{st.totalTickets}</td>
                          <td style={{ textAlign: 'right' }}>{st.totalItems}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600, color: '#10b981' }}>{st.completedItems}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                            ~{st.avgPrepMinutes} Menit
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span
                              className={`badge ${
                                st.onTimeRatePercent >= 80 ? 'badge-success' : st.onTimeRatePercent >= 60 ? 'badge-warning' : 'badge-danger'
                              }`}
                            >
                              {st.onTimeRatePercent}%
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {kitchenSpeedSubTab === 'ITEMS' && (
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '850px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Nama Menu / Produk' : 'Item / Product Name'}</th>
                      <th>{locale === 'id' ? 'Varian' : 'Variant'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Dipesan' : 'Total Ordered'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selesai Dimasak' : 'Completed Items'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rata-rata Durasi Masak' : 'Avg Cook Duration'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Durasi Terlama (Max)' : 'Max Duration'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Kategori Kecepatan' : 'Speed Category'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={7} message={locale === 'id' ? 'Menganalisis kecepatan per menu...' : 'Analyzing menu item prep times...'} />
                    ) : !kitchenSpeedData?.itemSpeedBreakdown || kitchenSpeedData.itemSpeedBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada menu yang dimasak pada periode ini.' : 'No menu items cooked in this period.'}
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const filtered = (kitchenSpeedData.itemSpeedBreakdown || []).filter(
                          (item: any) =>
                            !searchTerm ||
                            item.productName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            item.variantName?.toLowerCase().includes(searchTerm.toLowerCase())
                        );
                        const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                        if (paged.length === 0) {
                          return (
                            <tr>
                              <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? 'Tidak ada menu yang cocok dengan pencarian.' : 'No menu items matching search.'}
                              </td>
                            </tr>
                          );
                        }
                        return paged.map((item: any, idx: number) => (
                          <tr key={`${item.productId}_${idx}`}>
                            <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>{item.productName}</td>
                            <td>{item.variantName !== '-' ? <span className="badge badge-ghost">{item.variantName}</span> : '-'}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{item.totalOrdered}</td>
                            <td style={{ textAlign: 'right', color: '#10b981', fontWeight: 600 }}>{item.completedCount}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              ~{item.avgPrepMinutes} Menit
                            </td>
                            <td style={{ textAlign: 'right', color: item.maxDurationMinutes > 25 ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                              {item.maxDurationMinutes} Menit
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className={`badge ${
                                  item.avgPrepMinutes <= 15 ? 'badge-success' : item.avgPrepMinutes <= 25 ? 'badge-warning' : 'badge-danger'
                                }`}
                              >
                                {item.avgPrepMinutes <= 15
                                  ? (locale === 'id' ? 'Cepat' : 'Fast')
                                  : item.avgPrepMinutes <= 25
                                  ? (locale === 'id' ? 'Standar' : 'Standard')
                                  : (locale === 'id' ? 'Tertunda' : 'Delayed')}
                              </span>
                            </td>
                          </tr>
                        ));
                      })()
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {kitchenSpeedSubTab === 'LOGS' && (
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '1050px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'No. Tiket' : 'Ticket #'}</th>
                      <th>{locale === 'id' ? 'No. Order' : 'Order No.'}</th>
                      <th>{locale === 'id' ? 'Layanan & Meja' : 'Service & Table'}</th>
                      <th>{locale === 'id' ? 'Stasiun' : 'Station'}</th>
                      <th>{locale === 'id' ? 'Menu & Varian' : 'Item & Variant'}</th>
                      <th style={{ textAlign: 'center' }}>Qty</th>
                      <th style={{ textAlign: 'center' }}>Status</th>
                      <th>{locale === 'id' ? 'Waktu Tiket' : 'Ticket Time'}</th>
                      <th>{locale === 'id' ? 'Mulai Masak' : 'Start Cooking'}</th>
                      <th>{locale === 'id' ? 'Selesai Masak' : 'Finish Cooking'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Durasi Masak' : 'Cook Duration'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={11} message={locale === 'id' ? 'Memuat log tiket dapur real-time...' : 'Loading ticket logs...'} />
                    ) : !kitchenSpeedData?.logs || kitchenSpeedData.logs.length === 0 ? (
                      <tr>
                        <td colSpan={11} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada log tiket dapur pada periode ini.' : 'No kitchen ticket logs for this period.'}
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const filtered = (kitchenSpeedData.logs || []).filter(
                          (l: any) =>
                            !searchTerm ||
                            l.ticketNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            l.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            l.productName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            l.stationName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            l.tableName?.toLowerCase().includes(searchTerm.toLowerCase())
                        );
                        const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                        if (paged.length === 0) {
                          return (
                            <tr>
                              <td colSpan={11} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? 'Tidak ada tiket yang cocok dengan pencarian.' : 'No tickets matching search.'}
                              </td>
                            </tr>
                          );
                        }
                        return paged.map((l: any) => (
                          <tr key={l.id}>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{l.ticketNumber}</td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--brand-ocean)' }}>{l.orderNumber}</td>
                            <td>
                              <span className="badge badge-ghost">{l.diningType}</span>
                              {l.tableName !== '-' && <span style={{ marginLeft: '4px', fontWeight: 600 }}>({l.tableName})</span>}
                            </td>
                            <td>{l.stationName}</td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{l.productName}</div>
                              {l.variantName !== '-' && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{l.variantName}</div>}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 700 }}>{l.quantity}</td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className={`badge ${
                                  l.status === 'DONE' || l.status === 'CHECKED'
                                    ? 'badge-success'
                                    : l.status === 'COOKING'
                                    ? 'badge-warning'
                                    : l.status === 'VOIDED'
                                    ? 'badge-danger'
                                    : 'badge-ghost'
                                }`}
                              >
                                {l.status}
                              </span>
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                              {new Date(l.orderedAt).toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US')}
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                              {l.cookingStartedAt ? new Date(l.cookingStartedAt).toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US') : '-'}
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                              {l.doneAt ? new Date(l.doneAt).toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US') : '-'}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {l.prepDurationMinutes != null ? (
                                <span style={{ color: l.prepDurationMinutes <= 15 ? '#10b981' : l.prepDurationMinutes <= 25 ? '#f59e0b' : 'var(--color-danger)' }}>
                                  ~{l.prepDurationMinutes} Min
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{locale === 'id' ? 'Memasak...' : 'Cooking...'}</span>
                              )}
                            </td>
                          </tr>
                        ));
                      })()
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination for Kitchen Speed */}
            {((kitchenSpeedSubTab === 'ITEMS' && kitchenSpeedData?.itemSpeedBreakdown?.length > 0) ||
              (kitchenSpeedSubTab === 'LOGS' && kitchenSpeedData?.logs?.length > 0)) && (
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    kitchenSpeedSubTab === 'ITEMS'
                      ? (kitchenSpeedData.itemSpeedBreakdown || []).filter((i: any) => !searchTerm || i.productName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                      : (kitchenSpeedData.logs || []).filter((l: any) => !searchTerm || l.ticketNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || l.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || l.productName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'data tiket' : 'records'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 13: MANUFACTURING & RECIPE VARIANCE REPORT */}
      {activeTab === 'MANUFACTURING' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {manufacturingData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.08) 0%, rgba(14, 165, 233, 0.02) 100%)', border: '1px solid rgba(14, 165, 233, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total SPK Perintah Kerja' : 'Total Manufacturing Orders'}
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {manufacturingData.summary.totalOrders || 0} <span style={{ fontSize: '14px', fontWeight: 600 }}>MO</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {manufacturingData.summary.completedOrders || 0} {locale === 'id' ? 'selesai' : 'completed'} &bull; {manufacturingData.summary.inProgressOrders || 0} {locale === 'id' ? 'berjalan' : 'active'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Biaya Bahan Aktual' : 'Actual Material Cost'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  Rp {(manufacturingData.summary.totalActualCost || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Rencana: Rp ' : 'Planned: Rp '}{(manufacturingData.summary.totalPlannedCost || 0).toLocaleString('id-ID')}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(239, 68, 68, 0.02) 100%)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Selisih Biaya (Cost Variance)' : 'Cost Variance (Actual vs Planned)'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: manufacturingData.summary.costVariance > 0 ? 'var(--color-danger)' : '#10b981', marginTop: '4px' }}>
                  {manufacturingData.summary.costVariance > 0 ? '+' : ''}Rp {(manufacturingData.summary.costVariance || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {manufacturingData.summary.costVariancePercent > 0 ? `+${manufacturingData.summary.costVariancePercent}% over-budget` : `${manufacturingData.summary.costVariancePercent}% efisien`}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Rata-rata Rendemen Hasil (Yield)' : 'Average Recipe Yield Rate'}
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: '#8b5cf6', marginTop: '4px' }}>
                  {manufacturingData.summary.avgYieldRatePercent || 100}%
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Efisiensi output target vs aktual' : 'Target vs actual output efficiency'}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab view switch */}
          <div className="card">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setManufacturingSubTab('ORDERS')}
                  className={`btn btn-sm ${manufacturingSubTab === 'ORDERS' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📋 {locale === 'id' ? 'Surat Perintah Kerja (MO)' : 'Manufacturing Orders'}
                </button>
                <button
                  type="button"
                  onClick={() => setManufacturingSubTab('MATERIALS')}
                  className={`btn btn-sm ${manufacturingSubTab === 'MATERIALS' ? 'btn-primary' : 'btn-outline'}`}
                >
                  🌾 {locale === 'id' ? 'Konsumsi & Deviasi Bahan' : 'Material Consumption'}
                </button>
                <button
                  type="button"
                  onClick={() => setManufacturingSubTab('BOM_RECIPES')}
                  className={`btn btn-sm ${manufacturingSubTab === 'BOM_RECIPES' ? 'btn-primary' : 'btn-outline'}`}
                >
                  📑 {locale === 'id' ? 'Performa Formula Resep' : 'Recipe Formulas (BOM)'}
                </button>
              </div>

              <span className="badge badge-primary">
                {manufacturingSubTab === 'ORDERS'
                  ? `${manufacturingData?.orders?.length || 0} ${locale === 'id' ? 'Perintah Kerja' : 'Orders'}`
                  : manufacturingSubTab === 'MATERIALS'
                  ? `${manufacturingData?.materialBreakdown?.length || 0} ${locale === 'id' ? 'Bahan Baku' : 'Materials'}`
                  : `${manufacturingData?.bomBreakdown?.length || 0} ${locale === 'id' ? 'Resep' : 'Recipes'}`}
              </span>
            </div>

            {manufacturingSubTab === 'ORDERS' && (
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '1050px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'No. MO' : 'MO #'}</th>
                      <th>{locale === 'id' ? 'Resep / BOM' : 'Recipe / BOM'}</th>
                      <th>{locale === 'id' ? 'Outlet & Gudang' : 'Outlet & Warehouse'}</th>
                      <th style={{ textAlign: 'center' }}>Status</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Biaya Rencana' : 'Planned Cost'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Biaya Aktual' : 'Actual Cost'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih Biaya' : 'Cost Variance'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Rendemen Hasil' : 'Yield Output'}</th>
                      <th>{locale === 'id' ? 'Waktu Selesai' : 'Completion Time'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Rincian' : 'Details'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={10} message={locale === 'id' ? 'Menganalisis perintah kerja manufaktur...' : 'Loading manufacturing orders...'} />
                    ) : !manufacturingData?.orders || manufacturingData.orders.length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada perintah kerja manufaktur pada periode ini.' : 'No manufacturing orders in this period.'}
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const filtered = (manufacturingData.orders || []).filter(
                          (mo: any) =>
                            !searchTerm ||
                            mo.moNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            mo.bomName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            mo.bomCode?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            mo.outletName?.toLowerCase().includes(searchTerm.toLowerCase())
                        );
                        const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                        if (paged.length === 0) {
                          return (
                            <tr>
                              <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? 'Tidak ada MO yang cocok dengan pencarian.' : 'No orders matching search.'}
                              </td>
                            </tr>
                          );
                        }
                        return paged.map((mo: any) => (
                          <tr key={mo.id}>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--brand-ocean)' }}>{mo.moNumber}</td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{mo.bomName}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{mo.bomCode}</div>
                            </td>
                            <td>
                              <div>{mo.outletName}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{mo.warehouseName}</div>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className={`badge ${
                                  mo.status === 'COMPLETED'
                                    ? 'badge-success'
                                    : mo.status === 'IN_PROGRESS' || mo.status === 'CONFIRMED'
                                    ? 'badge-warning'
                                    : mo.status === 'CANCELLED'
                                    ? 'badge-danger'
                                    : 'badge-ghost'
                                }`}
                              >
                                {mo.status}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>Rp {(mo.plannedCost || 0).toLocaleString('id-ID')}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>Rp {(mo.actualCost || 0).toLocaleString('id-ID')}</td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 700,
                                color: mo.costVariance > 0 ? 'var(--color-danger)' : mo.costVariance < 0 ? '#10b981' : 'var(--text-muted)',
                              }}
                            >
                              {mo.costVariance > 0 ? `+Rp ${mo.costVariance.toLocaleString('id-ID')}` : `Rp ${mo.costVariance.toLocaleString('id-ID')}`}
                              {mo.costVariancePercent !== 0 && (
                                <div style={{ fontSize: '11px', fontWeight: 500 }}>
                                  ({mo.costVariancePercent > 0 ? `+${mo.costVariancePercent}%` : `${mo.costVariancePercent}%`})
                                </div>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className={`badge ${
                                  mo.yieldRatePercent >= 98 ? 'badge-success' : mo.yieldRatePercent >= 90 ? 'badge-warning' : 'badge-danger'
                                }`}
                              >
                                {mo.yieldRatePercent}%
                              </span>
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                              {mo.completedAt ? new Date(mo.completedAt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US') : '-'}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedMoDetail(mo)}
                                className="btn btn-xs btn-outline"
                                title={locale === 'id' ? 'Lihat Rincian Bahan & Hasil' : 'View Ingredient & Output Details'}
                              >
                                🔍 {locale === 'id' ? 'Rincian' : 'Details'}
                              </button>
                            </td>
                          </tr>
                        ));
                      })()
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {manufacturingSubTab === 'MATERIALS' && (
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Bahan Baku' : 'Raw Material'}</th>
                      <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                      <th>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Rencana' : 'Planned Qty'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Terpakai' : 'Consumed Qty'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih Qty (Variance)' : 'Qty Variance'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Deviasi %' : 'Deviation %'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Biaya Terpakai' : 'Total Consumed Cost'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={8} message={locale === 'id' ? 'Mengkalkulasi konsumsi bahan baku...' : 'Calculating material consumption...'} />
                    ) : !manufacturingData?.materialBreakdown || manufacturingData.materialBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada pemakaian bahan baku pada periode ini.' : 'No material consumption for this period.'}
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        const filtered = (manufacturingData.materialBreakdown || []).filter(
                          (m: any) =>
                            !searchTerm ||
                            m.productName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            m.sku?.toLowerCase().includes(searchTerm.toLowerCase())
                        );
                        const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                        if (paged.length === 0) {
                          return (
                            <tr>
                              <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? 'Tidak ada bahan baku yang cocok dengan pencarian.' : 'No materials matching search.'}
                              </td>
                            </tr>
                          );
                        }
                        return paged.map((m: any, idx: number) => (
                          <tr key={`${m.productId}_${idx}`}>
                            <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>{m.productName}</td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{m.sku}</td>
                            <td><span className="badge badge-ghost">{m.uomSymbol}</span></td>
                            <td style={{ textAlign: 'right' }}>{m.totalQtyRequired}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{m.totalQtyConsumed}</td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 700,
                                color: m.varianceQty > 0 ? 'var(--color-danger)' : m.varianceQty < 0 ? '#10b981' : 'var(--text-muted)',
                              }}
                            >
                              {m.varianceQty > 0 ? `+${m.varianceQty}` : m.varianceQty} {m.uomSymbol}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>
                              <span className={`badge ${m.variancePercent > 0 ? 'badge-danger' : m.variancePercent < 0 ? 'badge-success' : 'badge-ghost'}`}>
                                {m.variancePercent > 0 ? `+${m.variancePercent}%` : `${m.variancePercent}%`}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                              Rp {(m.totalCost || 0).toLocaleString('id-ID')}
                            </td>
                          </tr>
                        ));
                      })()
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {manufacturingSubTab === 'BOM_RECIPES' && (
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ minWidth: '900px', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Kode Resep' : 'Recipe Code'}</th>
                      <th>{locale === 'id' ? 'Nama Formula Resep / BOM' : 'Recipe / BOM Formula Name'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total SPK Diproses' : 'Total MOs Processed'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selesai Diproduksi' : 'Finished Production'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Biaya Rencana' : 'Total Planned Cost'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Biaya Aktual' : 'Total Actual Cost'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih Biaya (Variance)' : 'Cost Variance'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Rata-rata Rendemen Hasil' : 'Avg Yield Rate'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <TableLoadingState colSpan={8} message={locale === 'id' ? 'Menganalisis performa formula resep...' : 'Analyzing recipe formula performance...'} />
                    ) : !manufacturingData?.bomBreakdown || manufacturingData.bomBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Belum ada resep yang diproduksi pada periode ini.' : 'No recipes manufactured in this period.'}
                        </td>
                      </tr>
                    ) : (
                      manufacturingData.bomBreakdown.map((b: any) => (
                        <tr key={b.bomId}>
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{b.bomCode}</td>
                          <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>{b.bomName}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{b.totalRuns}x</td>
                          <td style={{ textAlign: 'right', color: '#10b981', fontWeight: 600 }}>{b.completedRuns}x</td>
                          <td style={{ textAlign: 'right' }}>Rp {(b.totalPlannedCost || 0).toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>Rp {(b.totalActualCost || 0).toLocaleString('id-ID')}</td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              color: b.costVariance > 0 ? 'var(--color-danger)' : b.costVariance < 0 ? '#10b981' : 'var(--text-muted)',
                            }}
                          >
                            {b.costVariance > 0 ? `+Rp ${b.costVariance.toLocaleString('id-ID')}` : `Rp ${b.costVariance.toLocaleString('id-ID')}`}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span
                              className={`badge ${
                                b.avgYieldRate >= 98 ? 'badge-success' : b.avgYieldRate >= 90 ? 'badge-warning' : 'badge-danger'
                              }`}
                            >
                              {b.avgYieldRate}%
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination for Manufacturing */}
            {((manufacturingSubTab === 'ORDERS' && manufacturingData?.orders?.length > 0) ||
              (manufacturingSubTab === 'MATERIALS' && manufacturingData?.materialBreakdown?.length > 0)) && (
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    manufacturingSubTab === 'ORDERS'
                      ? (manufacturingData.orders || []).filter((mo: any) => !searchTerm || mo.moNumber?.toLowerCase().includes(searchTerm.toLowerCase()) || mo.bomName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                      : (manufacturingData.materialBreakdown || []).filter((m: any) => !searchTerm || m.productName?.toLowerCase().includes(searchTerm.toLowerCase())).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'baris data' : 'records'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: KITCHEN FOOD WASTE & SPOILAGE */}
      {activeTab === 'KITCHEN_WASTE' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {kitchenWasteData?.summary && (
            <div className={`grid-4 ${loading ? 'loading-pulse' : ''}`} style={{ gap: '14px' }}>
              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(239, 68, 68, 0.02) 100%)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Kerugian Limbah' : 'Total Waste Loss'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--color-danger)', marginTop: '4px' }}>
                  Rp {(kitchenWasteData.summary.totalWasteCost || 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Estimasi kerugian HPP bahan/hidangan' : 'Estimated COGS loss from wasted food'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(245, 158, 11, 0.02) 100%)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Total Qty Terbuang' : 'Total Wasted Quantity'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#f59e0b', marginTop: '4px' }}>
                  {(kitchenWasteData.summary.totalWasteQuantity || 0).toLocaleString('id-ID')} <span style={{ fontSize: '13px', fontWeight: 600 }}>porsi/unit</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {(kitchenWasteData.logs || []).length} {locale === 'id' ? 'kejadian limbah' : 'waste incident logs'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(56, 189, 248, 0.02) 100%)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Rata-rata Kerugian / Log' : 'Average Loss / Incident'}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  Rp {((kitchenWasteData.logs || []).length > 0 ? Math.round((kitchenWasteData.summary.totalWasteCost || 0) / kitchenWasteData.logs.length) : 0).toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? 'Nilai per pemborosan tercatat' : 'Average cost per reported waste'}
                </div>
              </div>

              <div className="card" style={{ padding: '16px', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(139, 92, 246, 0.02) 100%)', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {locale === 'id' ? 'Kategori Alasan Terbanyak' : 'Top Waste Reason'}
                </div>
                <div style={{ fontSize: '17px', fontWeight: 800, color: '#8b5cf6', marginTop: '6px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {(kitchenWasteData.summary.reasonBreakdown && kitchenWasteData.summary.reasonBreakdown[0]?.reason) || '-'}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {((kitchenWasteData.summary.reasonBreakdown && kitchenWasteData.summary.reasonBreakdown[0]?.count) || 0)} {locale === 'id' ? 'kejadian' : 'incidents'}
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                🗑️ {locale === 'id' ? 'Buku Kerugian Limbah Makanan & Pemborosan Dapur' : 'Kitchen Food Waste & Spoilage Log'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? 'Log pencatatan makanan basi, tumpah, gosong, atau pesanan dibatalkan setelah proses masak berjalan' : 'Audit log of expired, spilled, burned food items or orders voided after cooking'}
              </p>
            </div>

            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Waktu Dicatat' : 'Logged Date'}</th>
                    <th>{locale === 'id' ? 'Outlet / Cabang' : 'Outlet'}</th>
                    <th>{locale === 'id' ? 'Menu / Produk' : 'Menu / Product'}</th>
                    <th>{locale === 'id' ? 'SKU' : 'SKU'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Jumlah Qty' : 'Waste Qty'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Biaya / Unit' : 'Unit Cost'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Kerugian (HPP)' : 'Total Loss (COGS)'}</th>
                    <th>{locale === 'id' ? 'Alasan Pemborosan' : 'Waste Reason'}</th>
                    <th>{locale === 'id' ? 'Dicatat Oleh' : 'Logged By'}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <TableLoadingState colSpan={9} message={locale === 'id' ? 'Memuat data limbah dapur...' : 'Loading food waste logs...'} />
                  ) : !kitchenWasteData?.logs || kitchenWasteData.logs.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? 'Belum ada catatan limbah makanan pada periode ini.' : 'No food waste logs recorded in this period.'}
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const filtered = (kitchenWasteData.logs || []).filter(
                        (w: any) =>
                          !searchTerm ||
                          w.outlet?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          w.product?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          w.sku?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          w.reason?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          w.loggedByName?.toLowerCase().includes(searchTerm.toLowerCase())
                      );
                      const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
                      if (paged.length === 0) {
                        return (
                          <tr>
                            <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                              {locale === 'id' ? 'Tidak ada data limbah yang cocok dengan pencarian.' : 'No waste logs matching search.'}
                            </td>
                          </tr>
                        );
                      }
                      return paged.map((w: any) => (
                        <tr key={w.id}>
                          <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            {new Date(w.date).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                          </td>
                          <td style={{ fontWeight: 600 }}>{w.outlet}</td>
                          <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>{w.product}</td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{w.sku}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{w.quantity}</td>
                          <td style={{ textAlign: 'right' }}>Rp {(w.unitCost || 0).toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-danger)' }}>
                            Rp {(w.totalCost || 0).toLocaleString('id-ID')}
                          </td>
                          <td>
                            <span className="badge badge-warning">{w.reason}</span>
                          </td>
                          <td style={{ color: 'var(--text-muted)', fontSize: '12.5px' }}>{w.loggedByName || '-'}</td>
                        </tr>
                      ));
                    })()
                  )}
                </tbody>
              </table>
            </div>

            {kitchenWasteData?.logs?.length > 0 && (
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={
                    (kitchenWasteData.logs || []).filter(
                      (w: any) =>
                        !searchTerm ||
                        w.outlet?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        w.product?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        w.sku?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        w.reason?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        w.loggedByName?.toLowerCase().includes(searchTerm.toLowerCase())
                    ).length
                  }
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel={locale === 'id' ? 'catatan limbah' : 'waste logs'}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: MO INGREDIENT & OUTPUT DETAILS */}
      {selectedMoDetail && (
        <ModalPortal isOpen={Boolean(selectedMoDetail)} onClose={() => setSelectedMoDetail(null)}>
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0, 0, 0, 0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 99999,
              padding: '20px',
            }}
            onClick={() => setSelectedMoDetail(null)}
          >
            <div
              className="card"
              style={{
                maxWidth: '850px',
                width: '100%',
                maxHeight: '90vh',
                overflowY: 'auto',
                padding: '24px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '12px',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '16px', marginBottom: '20px' }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                    🍳 {selectedMoDetail.moNumber} &bull; {selectedMoDetail.bomName}
                  </h3>
                  <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    {selectedMoDetail.outletName} &bull; {selectedMoDetail.warehouseName} &bull; Status:{' '}
                    <span className="badge badge-primary">{selectedMoDetail.status}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMoDetail(null)}
                  className="btn btn-sm btn-ghost"
                  style={{ fontSize: '18px', lineHeight: 1 }}
                >
                  ✕
                </button>
              </div>

              {/* Outputs Section */}
              <div style={{ marginBottom: '24px' }}>
                <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 10px', color: 'var(--text-main)' }}>
                  🎁 {locale === 'id' ? 'Hasil Produksi Jadi (Outputs)' : 'Finished Production Outputs'}
                </h4>
                <div className="table-responsive">
                  <table className="data-table" style={{ fontSize: '12.5px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Produk Hasil' : 'Output Product'}</th>
                        <th>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Target Qty' : 'Target Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aktual Qty' : 'Actual Qty'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Rendemen' : 'Yield'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP / Unit' : 'COGS / Unit'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedMoDetail.outputs || []).map((out: any, idx: number) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{out.productName}</td>
                          <td><span className="badge badge-ghost">{out.uomSymbol}</span></td>
                          <td style={{ textAlign: 'right' }}>{out.targetQuantity}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: '#10b981' }}>{out.actualQuantity}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span className={`badge ${out.yieldRate >= 98 ? 'badge-success' : 'badge-warning'}`}>
                              {out.yieldRate}%
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                            Rp {(out.unitCost || 0).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Lines / Materials Section */}
              <div>
                <h4 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 10px', color: 'var(--text-main)' }}>
                  🌾 {locale === 'id' ? 'Bahan Baku Yang Terpakai (Ingredients)' : 'Consumed Raw Materials'}
                </h4>
                <div className="table-responsive">
                  <table className="data-table" style={{ fontSize: '12.5px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Bahan Baku' : 'Raw Material'}</th>
                        <th>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Rencana (Required)' : 'Planned (Required)'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Terpakai (Consumed)' : 'Consumed'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Selisih (Variance)' : 'Variance'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Biaya (Rp)' : 'Total Cost (Rp)'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedMoDetail.lines || []).map((l: any, idx: number) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{l.productName}</td>
                          <td><span className="badge badge-ghost">{l.uomSymbol}</span></td>
                          <td style={{ textAlign: 'right' }}>{l.qtyRequired}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{l.qtyConsumed}</td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              color: l.varianceQty > 0 ? 'var(--color-danger)' : l.varianceQty < 0 ? '#10b981' : 'var(--text-muted)',
                            }}
                          >
                            {l.varianceQty > 0 ? `+${l.varianceQty}` : l.varianceQty}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>
                            Rp {(l.totalCost || 0).toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setSelectedMoDetail(null)}
                  className="btn btn-secondary btn-sm"
                >
                  {locale === 'id' ? 'Tutup Rincian' : 'Close Details'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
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
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>{locale === 'id' ? 'Dibuat Oleh:' : 'Prepared By:'}</div>
            <div style={{ height: '60px' }} />
            <div style={{ fontSize: '12px', fontWeight: 700, borderTop: '1px dotted #94a3b8', paddingTop: '4px' }}>
              {meta.printedBy || (locale === 'id' ? 'Staff Kasir' : 'Cashier Staff')}
            </div>
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>{locale === 'id' ? 'Kasir / Operator' : 'Cashier / Operator'}</div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>{locale === 'id' ? 'Diperiksa Oleh:' : 'Reviewed By:'}</div>
            <div style={{ height: '60px' }} />
            <div style={{ fontSize: '12px', fontWeight: 700, borderTop: '1px dotted #94a3b8', paddingTop: '4px' }}>
              ( _______________________ )
            </div>
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>{locale === 'id' ? 'Supervisor / Head Store' : 'Supervisor / Store Head'}</div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>{locale === 'id' ? 'Disetujui Oleh:' : 'Approved By:'}</div>
            <div style={{ height: '60px' }} />
            <div style={{ fontSize: '12px', fontWeight: 700, borderTop: '1px dotted #94a3b8', paddingTop: '4px' }}>
              ( _______________________ )
            </div>
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>{locale === 'id' ? 'Store Manager / Finance' : 'Store Manager / Finance'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
