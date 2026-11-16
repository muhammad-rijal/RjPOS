'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { useToast } from '@/lib/toast-context';

interface PosSessionSummary {
  id: string;
  sessionNumber: string;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt?: string;
  openingBalance: number;
  openingCashFloat?: number;
  closingBalance?: number;
  closingCashActual?: number;
  expectedBalance?: number;
  closingCashExpected?: number;
  discrepancy?: number;
  cashDifference?: number;
  totalSales: number;
  cashSales: number;
  nonCashSales: number;
  cashIn: number;
  cashOut: number;
  totalTransactions: number;
  closingNotes?: string;
  outletId?: string;
  warehouseId?: string;
  registerId?: string;
  cashierUserId?: string;
  cashier?: { displayName?: string; email: string };
  supervisorApprovedBy?: { displayName?: string; email: string };
  register?: { name: string; code: string };
  warehouse?: { name: string; code: string };
  outlet?: { name: string; code: string };
}

export default function PosSessionsPage() {
  const { user, activeOutlet, warehouses } = useAuth();
  const { locale, t } = useI18n();
  const isId = locale === 'id';
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [activeSessions, setActiveSessions] = useState<PosSessionSummary[]>([]);
  const [closedSessions, setClosedSessions] = useState<PosSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const [openModalOpen, setOpenModalOpen] = useState(false);
  const [openingInProgress, setOpeningInProgress] = useState(false);
  const [outletsData, setOutletsData] = useState<any[]>([]);
  const [openForm, setOpenForm] = useState({ outletId: '', warehouseId: '', registerId: '', openingCashFloat: 0 });

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [selectedSession, setSelectedSession] = useState<PosSessionSummary | null>(null);
  const [xReportData, setXReportData] = useState<any>(null);
  const [xReportModalOpen, setXReportModalOpen] = useState(false);
  const [reportModalType, setReportModalType] = useState<'X_REPORT' | 'Z_REPORT'>('X_REPORT');
  const [printFormat, setPrintFormat] = useState<'THERMAL' | 'A4'>('THERMAL');
  const [reportContentType, setReportContentType] = useState<'SUMMARY' | 'ITEM_SALES' | 'DETAIL'>('SUMMARY');
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);

  const toggleSelectSession = (id: string) => {
    setSelectedSessionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = (list: PosSessionSummary[]) => {
    const allIds = list.map((s) => s.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedSessionIds.includes(id));
    if (allSelected) {
      setSelectedSessionIds((prev) => prev.filter((id) => !allIds.includes(id)));
    } else {
      setSelectedSessionIds((prev) => Array.from(new Set([...prev, ...allIds])));
    }
  };

  const handlePrint = (format: 'THERMAL' | 'A4', contentType?: 'SUMMARY' | 'ITEM_SALES' | 'DETAIL') => {
    setPrintFormat(format);
    if (contentType) setReportContentType(contentType);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [sessionToClose, setSessionToClose] = useState<PosSessionSummary | null>(null);
  const [actualEndingCash, setActualEndingCash] = useState('');
  const [supervisors, setSupervisors] = useState<any[]>([]);
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closingInProgress, setClosingInProgress] = useState(false);

  // Interactive Session Orders Explorer State (Bukan Print Report)
  const [orderDetailModalOpen, setOrderDetailModalOpen] = useState(false);
  const [orderDetailSession, setOrderDetailSession] = useState<PosSessionSummary | null>(null);
  const [orderDetailData, setOrderDetailData] = useState<any>(null);
  const [orderDetailLoading, setOrderDetailLoading] = useState(false);
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [expandedOrderIds, setExpandedOrderIds] = useState<string[]>([]);

  const handleOpenOrderDetails = async (session: PosSessionSummary) => {
    setOrderDetailSession(session);
    setOrderDetailModalOpen(true);
    setOrderDetailLoading(true);
    setOrderSearchQuery('');
    setExpandedOrderIds([]);
    try {
      const res = await api.get<any>(`/pos/sessions/${session.id}/summary`);
      setOrderDetailData(res);
      if (res?.transactions) {
        setExpandedOrderIds(res.transactions.map((t: any) => t.id || t.orderNumber));
      }
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat rincian order sesi' : 'Failed to load session orders'));
    } finally {
      setOrderDetailLoading(false);
    }
  };

  const [cashAdjustModalOpen, setCashAdjustModalOpen] = useState(false);
  const [sessionToAdjust, setSessionToAdjust] = useState<PosSessionSummary | null>(null);
  const [adjustType, setAdjustType] = useState<'CASH_IN' | 'CASH_OUT'>('CASH_IN');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustInProgress, setAdjustInProgress] = useState(false);

  const formatCurrency = (val: number | undefined | null) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
      .format(val || 0)
      .replace(/\u00a0/g, ' ');


  const fmtDate = (dt?: string) => dt ? new Date(dt).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : '-';
  const fmtTime = (dt?: string) => dt ? new Date(dt).toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US') : '-';
  const fmtDateTime = (dt?: string) => dt ? new Date(dt).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US') : '-';

  const latestReqIdRef = useRef(0);

  const loadSessions = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedWarehouseId) params.append('warehouseId', selectedWarehouseId);

      const activeUrl = `/pos/sessions/active${params.toString() ? `?${params.toString()}` : ''}`;
      const closedParams = new URLSearchParams(params);
      closedParams.append('status', 'CLOSED');
      const closedUrl = `/pos/sessions?${closedParams.toString()}`;

      const [activeRes, closedRes, outletsRes, supRes] = await Promise.all([
        api.get<PosSessionSummary[]>(activeUrl).catch(() => []),
        api.get<PosSessionSummary[]>(closedUrl).catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        setActiveSessions(Array.isArray(activeRes) ? activeRes : []);
        setClosedSessions(Array.isArray(closedRes) ? closedRes : []);

        const outList = Array.isArray(outletsRes) ? outletsRes : [];
        setOutletsData(outList);

        const supList = Array.isArray(supRes) ? supRes : (supRes as any)?.data || [];
        setSupervisors(supList);

        if (outList.length > 0 && !openForm.outletId) {
          const defaultOut = (activeOutlet && outList.find((o) => o.id === activeOutlet.id)) || outList[0];
          const salesWh = defaultOut.warehouses?.find((w: any) => w.isSalesWarehouse) || defaultOut.warehouses?.[0];
          setOpenForm((prev) => ({ ...prev, outletId: defaultOut.id, warehouseId: salesWh?.id || '', registerId: defaultOut.registers?.[0]?.id || '' }));
        }
      }
    } catch (err: any) {
      if (reqId === latestReqIdRef.current) {
        showToast('error', err.message || (locale === 'id' ? 'Gagal memuat sesi kasir' : 'Failed to load cashier sessions'));
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const handleOutletChanged = () => {
      setSelectedWarehouseId('');
      setOpenModalOpen(false);
      setCloseModalOpen(false);
      setCashAdjustModalOpen(false);
      setXReportModalOpen(false);
      setSelectedSession(null);
      loadSessions();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  useEffect(() => { loadSessions(); /* eslint-disable-next-line */ }, [selectedWarehouseId]);

  useEffect(() => {
    const targetOutletId = (activeOutlet && activeOutlet.id !== 'ALL') ? activeOutlet.id : openForm.outletId;
    if (outletsData.length > 0 && targetOutletId) {
      const obj = outletsData.find((o: any) => o.id === targetOutletId) || outletsData[0];
      if (obj) {
        const salesWh = obj.warehouses?.find((w: any) => w.isSalesWarehouse) || obj.warehouses?.[0];
        const regs = obj.registers?.filter((r: any) => r.status === 'ACTIVE' || !r.status) || obj.registers || [];
        setOpenForm((prev) => ({ ...prev, outletId: obj.id, warehouseId: salesWh?.id || '', registerId: regs[0]?.id || obj.registers?.[0]?.id || '' }));
      }
    }
  }, [activeOutlet?.id, outletsData]);

  const handleOpenSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetOutletId = (activeOutlet && activeOutlet.id !== 'ALL') ? activeOutlet.id : (openForm.outletId || outletsData[0]?.id);
    const outletObj = outletsData.find((o: any) => o.id === targetOutletId) || outletsData[0];
    if (!outletObj) { showToast('error', locale === 'id' ? 'Outlet tidak ditemukan' : 'Outlet not found'); return; }

    if (outletObj.status && outletObj.status !== 'ACTIVE') {
      const statusNames: Record<string, string> = {
        RENOVATION: locale === 'id' ? 'Renovasi' : 'Renovation',
        TEMPORARILY_CLOSED: locale === 'id' ? 'Tutup Sementara' : 'Temporarily Closed',
        COMING_SOON: locale === 'id' ? 'Segera Hadir' : 'Coming Soon',
        INACTIVE: locale === 'id' ? 'Tidak Aktif / Diarsipkan' : 'Inactive / Archived',
      };
      const stText = statusNames[outletObj.status] || outletObj.status;
      showToast(
        'error',
        locale === 'id'
          ? `Outlet "${outletObj.name}" sedang berstatus "${stText}". Sesi kasir hanya dapat dibuka pada outlet Aktif.`
          : `Outlet "${outletObj.name}" is currently "${stText}". POS sessions can only be opened on Active outlets.`
      );
      return;
    }

    const regs = (outletObj.registers || []).filter((r: any) => r.status === 'ACTIVE' || !r.status);
    let regId = openForm.registerId;
    if (!regs.some((r: any) => r.id === regId)) regId = regs[0]?.id || outletObj.registers?.[0]?.id || '';
    if (!regId) { showToast('error', `${outletObj.name}: ${locale === 'id' ? 'Tidak ada register POS aktif' : 'No active POS register'}`); return; }

    const whs = (outletObj.warehouses && outletObj.warehouses.length > 0)
      ? outletObj.warehouses
      : (warehouses || []).filter((w: any) => w.outletId === outletObj.id);
    const salesWhs = whs.filter((w: any) => w.isSalesWarehouse);
    let whId = openForm.warehouseId;
    if (!salesWhs.some((w: any) => w.id === whId)) { const sw = salesWhs[0]; whId = sw?.id || ''; }
    if (!whId) { showToast('error', `${outletObj.name}: ${locale === 'id' ? 'Tidak ada gudang penjualan (Sales Warehouse) aktif' : 'No active sales warehouse'}`); return; }

    setOpeningInProgress(true);
    try {
      await api.post('/pos/sessions/open', { outletId: outletObj.id, warehouseId: whId, registerId: regId, openingCashFloat: Number(openForm.openingCashFloat) || 0 });
      showToast('success', locale === 'id' ? 'Sesi kasir baru berhasil dibuka!' : 'Cashier shift opened successfully!');
      setOpenModalOpen(false);
      await loadSessions();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal membuka sesi kasir' : 'Failed to open cashier session'));
    } finally { setOpeningInProgress(false); }
  };

  const handleOpenReportModal = async (session: PosSessionSummary, type: 'X_REPORT' | 'Z_REPORT') => {
    setSelectedSession(session);
    setReportModalType(type);
    setReportContentType('SUMMARY');
    try {
      const summary = await api.get<any>(`/pos/sessions/${session.id}/summary`);
      setXReportData(summary);
      setXReportModalOpen(true);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat laporan' : 'Failed to load report'));
    }
  };

  const handleOpenCombinedReport = async (sessionIds: string[]) => {
    if (!sessionIds.length) {
      showToast('warning', locale === 'id' ? 'Pilih minimal 1 atau 2 sesi kasir terlebih dahulu' : 'Select at least 1 or 2 cashier sessions first');
      return;
    }
    setReportContentType('SUMMARY');
    setLoading(true);

    try {
      const summaries = await Promise.all(
        sessionIds.map((id) => api.get<any>(`/pos/sessions/${id}/summary`))
      );

      const sessionNumbers = summaries.map((s) => s.session?.sessionNumber || s.sessionNumber).filter(Boolean);
      const outlets = Array.from(new Set(summaries.map((s) => s.session?.outlet?.name).filter(Boolean)));
      const registers = Array.from(new Set(summaries.map((s) => s.session?.register?.name).filter(Boolean)));
      const cashiers = Array.from(new Set(summaries.map((s) => s.session?.cashier?.displayName || s.session?.cashier?.email).filter(Boolean)));

      const allTransactions = summaries
        .flatMap((s) => s.transactions || [])
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      const paymentMap: Record<string, { paymentMethodId: string; name: string; type: string; totalReceived: number; totalRefunded: number; netAmount: number }> = {};
      for (const s of summaries) {
        for (const pb of s.paymentBreakdown || []) {
          const key = `${pb.name}_${pb.type}`;
          const curr = paymentMap[key] || {
            paymentMethodId: pb.paymentMethodId,
            name: pb.name,
            type: pb.type,
            totalReceived: 0,
            totalRefunded: 0,
            netAmount: 0,
          };
          curr.totalReceived += (pb.totalReceived || 0);
          curr.totalRefunded += (pb.totalRefunded || 0);
          curr.netAmount += (pb.netAmount || 0);
          paymentMap[key] = curr;
        }
      }

      const totalOpeningFloat = summaries.reduce((sum, s) => sum + (s.session?.openingCashFloat ?? s.openingBalance ?? 0), 0);
      const totalCashSales = summaries.reduce((sum, s) => sum + (s.cashSales ?? s.cashReconciliation?.cashSales ?? 0), 0);
      const totalCashRefunds = summaries.reduce((sum, s) => sum + (s.cashRefunds ?? s.cashReconciliation?.cashRefunds ?? 0), 0);
      const totalCashIn = summaries.reduce((sum, s) => sum + (s.cashIn ?? s.cashReconciliation?.cashIn ?? 0), 0);
      const totalCashOut = summaries.reduce((sum, s) => sum + (s.cashOut ?? s.cashReconciliation?.cashOut ?? 0), 0);
      const totalExpectedCash = summaries.reduce((sum, s) => sum + (s.expectedCash ?? s.cashReconciliation?.expectedCashInDrawer ?? 0), 0);
      const totalActualCash = summaries.reduce((sum, s) => sum + (s.session?.closingCashActual ?? s.cashReconciliation?.actualCashInDrawer ?? 0), 0);
      const totalCashDifference = totalActualCash - totalExpectedCash;

      const totalGrossSales = summaries.reduce((sum, s) => sum + (s.salesSummary?.totalGrossSales ?? s.totalSales ?? 0), 0);
      const totalDiscounts = summaries.reduce((sum, s) => sum + (s.salesSummary?.totalDiscounts ?? 0), 0);
      const totalRefunds = summaries.reduce((sum, s) => sum + (s.salesSummary?.totalRefunds ?? 0), 0);
      const totalNetSales = summaries.reduce((sum, s) => sum + (s.salesSummary?.totalNetSales ?? s.totalSales ?? 0), 0);

      const earliestOpened = summaries.map((s) => s.session?.openedAt).filter(Boolean).sort()[0];
      const latestClosed = summaries.map((s) => s.session?.closedAt).filter(Boolean).sort().reverse()[0];

      const combinedReport = {
        isCombined: true,
        sessionCount: summaries.length,
        sessionNumbers,
        session: {
          id: 'COMBINED',
          sessionNumber: sessionNumbers.join(' + '),
          status: summaries.every((s) => s.session?.status === 'CLOSED') ? 'CLOSED' : 'OPEN',
          openedAt: earliestOpened,
          closedAt: latestClosed,
          openingCashFloat: totalOpeningFloat,
          closingCashActual: totalActualCash,
          closingCashExpected: totalExpectedCash,
          cashDifference: totalCashDifference,
          cashier: { displayName: cashiers.join(', ') || '-' },
          outlet: { name: outlets.join(', ') || 'Multi-Outlet' },
          register: { name: registers.join(', ') || 'Multi-Register' },
        },
        salesSummary: {
          orderCount: allTransactions.length,
          totalGrossSales,
          totalDiscounts,
          totalRefunds,
          totalNetSales,
        },
        paymentBreakdown: Object.values(paymentMap),
        transactions: allTransactions,
        cashReconciliation: {
          openingCashFloat: totalOpeningFloat,
          cashSales: totalCashSales,
          cashRefunds: totalCashRefunds,
          cashIn: totalCashIn,
          cashOut: totalCashOut,
          expectedCashInDrawer: totalExpectedCash,
          actualCashInDrawer: totalActualCash,
          cashDifference: totalCashDifference,
        },
      };

      setSelectedSession(combinedReport.session as any);
      setXReportData(combinedReport);
      setReportModalType('Z_REPORT');
      setXReportModalOpen(true);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat data laporan gabungan' : 'Failed to load combined report'));
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCloseModal = async (session: PosSessionSummary) => {
    setSessionToClose(session); setActualEndingCash(''); setSupervisorUserId(''); setSupervisorPin(''); setClosingNotes('');
    try { const summary = await api.get<any>(`/pos/sessions/${session.id}/summary`); setXReportData(summary); setCloseModalOpen(true); }
    catch (err: any) { showToast('error', err.message || (locale === 'id' ? 'Gagal memuat data kas' : 'Failed to load cash data')); }
  };

  const handleSubmitCloseSession = async (e: React.FormEvent) => {
    e.preventDefault(); if (!sessionToClose) return;
    if (supervisors.length > 0 && !supervisorUserId) {
      showToast('error', locale === 'id' ? 'Pilih User Supervisor yang memberikan otorisasi' : 'Select authorizing supervisor');
      return;
    }
    setClosingInProgress(true);
    try {
      const endingCashVal = parseFloat(actualEndingCash) || 0;
      await api.post(`/pos/sessions/${sessionToClose.id}/close`, {
        closingCashActual: endingCashVal,
        actualEndingBalance: endingCashVal,
        supervisorPin: supervisorPin.trim(),
        supervisorUserId: supervisorUserId || undefined,
        closingNotes: closingNotes.trim(),
      });
      setCloseModalOpen(false);
      showToast('success', locale === 'id' ? `Sesi #${sessionToClose.sessionNumber} berhasil ditutup (Z-Report diterbitkan)` : `Session #${sessionToClose.sessionNumber} closed (Z-Report issued)`);
      loadSessions();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal menutup sesi. Periksa PIN.' : 'Failed to close session. Check PIN.'));
    } finally { setClosingInProgress(false); }
  };

  const handleOpenCashAdjustModal = (session: PosSessionSummary) => {
    setSessionToAdjust(session); setAdjustType('CASH_IN'); setAdjustAmount(''); setAdjustReason(''); setCashAdjustModalOpen(true);
  };

  const handleSubmitCashAdjust = async (e: React.FormEvent) => {
    e.preventDefault(); if (!sessionToAdjust) return;
    const amt = parseFloat(adjustAmount);
    if (!amt || amt <= 0) { showToast('error', locale === 'id' ? 'Nominal harus lebih dari 0' : 'Amount must be greater than 0'); return; }
    setAdjustInProgress(true);
    try {
      await api.post(`/pos/sessions/${sessionToAdjust.id}/cash-adjust`, {
        type: adjustType, amount: amt,
        reason: adjustReason.trim() || (adjustType === 'CASH_IN' ? (locale === 'id' ? 'Kas Masuk / Modal Tambahan' : 'Cash In / Float Addition') : (locale === 'id' ? 'Kas Keluar / Operasional' : 'Cash Out / Operations')),
      });
      showToast('success', `${adjustType === 'CASH_IN' ? (locale === 'id' ? 'Kas Masuk (+)' : 'Cash In (+)') : (locale === 'id' ? 'Kas Keluar (-)' : 'Cash Out (-)')} ${formatCurrency(amt)} ${locale === 'id' ? 'berhasil dicatat' : 'recorded'}`);
      setCashAdjustModalOpen(false); loadSessions();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal mencatat penyesuaian kas' : 'Failed to record cash adjustment'));
    } finally { setAdjustInProgress(false); }
  };

  const modalFloat = xReportData?.cashReconciliation?.openingCashFloat ?? xReportData?.openingBalance ?? xReportData?.openingCashFloat ?? xReportData?.session?.openingCashFloat ?? sessionToClose?.openingBalance ?? 0;
  const modalCashSales = xReportData?.cashReconciliation?.cashSales ?? xReportData?.cashSales ?? 0;
  const modalCashRefunds = xReportData?.cashReconciliation?.cashRefunds ?? 0;
  const modalCashIn = xReportData?.cashReconciliation?.cashIn ?? xReportData?.cashIn ?? 0;
  const modalCashOut = xReportData?.cashReconciliation?.cashOut ?? xReportData?.cashOut ?? 0;
  const expectedCash = xReportData?.cashReconciliation?.expectedCashInDrawer ?? (modalFloat + modalCashSales - modalCashRefunds + modalCashIn - modalCashOut);
  const actualCashNum = parseFloat(actualEndingCash) || 0;
  const closeDiscrepancy = actualCashNum - expectedCash;

  const filteredList = useMemo(() => {
    const baseList = activeTab === 'ACTIVE' ? activeSessions : closedSessions;
    return baseList.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!s.sessionNumber?.toLowerCase().includes(q) && !(s.cashier?.displayName || s.cashier?.email || '').toLowerCase().includes(q) && !s.register?.name?.toLowerCase().includes(q) && !s.warehouse?.name?.toLowerCase().includes(q)) return false;
      }
      if (startDate && new Date(s.openedAt) < new Date(startDate)) return false;
      if (endDate) { const ef = new Date(endDate); ef.setHours(23, 59, 59, 999); if (new Date(s.closedAt || s.openedAt) > ef) return false; }
      return true;
    });
  }, [activeTab, activeSessions, closedSessions, searchQuery, startDate, endDate]);

  const paginatedList = filteredList.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const activeCount = activeSessions.length;
  const totalFloatActive = activeSessions.reduce((sum, s) => sum + (s.openingBalance ?? s.openingCashFloat ?? 0), 0);
  const totalRunningTransactions = activeSessions.reduce((sum, s) => sum + (s.totalTransactions ?? (s as any)._count?.salesOrders ?? 0), 0);
  const totalRunningRevenue = activeSessions.reduce((sum, s) => sum + (s.totalSales || 0), 0);
  const activeOutletName = activeOutlet && activeOutlet.id !== 'ALL' ? activeOutlet.name : (locale === 'id' ? 'Semua Outlet' : 'All Outlets');

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💼</span> {t('sessions.title')}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0' }}>{t('sessions.subtitle')}</p>
          <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
            <span style={{ color: 'var(--text-muted)' }}>{t('header.outlet')}</span>
            <span style={{ background: 'rgba(37,141,203,0.12)', color: 'var(--brand-ocean)', border: '1px solid rgba(37,141,203,0.25)', borderRadius: '6px', padding: '2px 8px', fontWeight: 700 }}>
              🏪 {activeOutletName}
            </span>
          </div>
        </div>
        <div className="page-header-actions">
          <button type="button" className="btn btn-secondary" onClick={loadSessions}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 4v6h-6M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></svg>
            <span>Refresh</span>
          </button>
          <button type="button" className="btn btn-primary" style={{ fontWeight: 700 }} onClick={() => {
            const targetOut = (activeOutlet && activeOutlet.id !== 'ALL' && outletsData.find((o) => o.id === activeOutlet.id)) || outletsData[0];
            if (targetOut) {
              const salesWhs = targetOut.warehouses?.filter((w: any) => w.isSalesWarehouse);
              const chosenWh = salesWhs && salesWhs.length > 0 ? salesWhs[0] : targetOut.warehouses?.[0];
              const regs = targetOut.registers?.filter((r: any) => r.status === 'ACTIVE' || !r.status) || targetOut.registers || [];
              setOpenForm({ outletId: targetOut.id, warehouseId: chosenWh?.id || '', registerId: regs[0]?.id || targetOut.registers?.[0]?.id || '', openingCashFloat: 0 });
            }
            setOpenModalOpen(true);
          }}>
            ⚡ {t('sessions.openNew')}
          </button>
          <Link href="/pos" className="btn btn-secondary" style={{ fontWeight: 600 }}>🖥️ {t('sessions.enterPos')}</Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid-4" style={{ gap: '14px' }}>
        {[
          { label: t('sessions.activeShifts'), value: activeCount, sub: locale === 'id' ? 'Sesi Terbuka' : 'Open', color: 'var(--brand-ocean)', isCurrency: false },
          { label: t('sessions.totalFloat'), value: totalFloatActive, color: 'var(--text-main)', isCurrency: true },
          { label: t('sessions.runningTx'), value: totalRunningTransactions, sub: locale === 'id' ? 'Nota' : 'Receipts', color: 'var(--color-primary)', isCurrency: false },
          { label: t('sessions.runningRevenue'), value: totalRunningRevenue, color: 'var(--color-success)', isCurrency: true },
        ].map((kpi, i) => (
          <div key={i} className="card" style={{ padding: '16px 18px', borderLeft: `4px solid ${kpi.color}` }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{kpi.label}</div>
            <div style={{ fontSize: kpi.isCurrency ? '20px' : '26px', fontWeight: 800, color: kpi.color, marginTop: '4px', fontFamily: kpi.isCurrency ? 'var(--font-mono)' : undefined, display: 'flex', alignItems: 'baseline', gap: '6px' }}>
              {kpi.isCurrency ? formatCurrency(kpi.value as number) : kpi.value}
              {kpi.sub && <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>{kpi.sub}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Filter Toolbar */}
      <div className="card" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', alignItems: 'flex-end' }}>
          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px', fontWeight: 600 }}>{locale === 'id' ? 'Filter Gudang' : 'Filter Warehouse'}</label>
            <select className="form-input" style={{ height: '38px', fontSize: '13px' }} value={selectedWarehouseId} onChange={(e) => { setSelectedWarehouseId(e.target.value); setCurrentPage(1); }}>
              <option value="">📦 {locale === 'id' ? 'Semua Gudang' : 'All Warehouses'}</option>
              {(() => {
                const t2 = activeOutlet && activeOutlet.id !== 'ALL' ? outletsData.find((o: any) => o.id === activeOutlet.id) : null;
                const whs = t2 ? t2.warehouses || [] : outletsData.flatMap((o: any) => o.warehouses || []);
                return whs.map((wh: any) => <option key={wh.id} value={wh.id}>📦 {wh.name} ({wh.code})</option>);
              })()}
            </select>
          </div>
          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px', fontWeight: 600 }}>{locale === 'id' ? 'Dari Tanggal' : 'From Date'}</label>
            <input type="date" className="form-input" style={{ height: '38px', fontSize: '13px' }} value={startDate} onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }} />
          </div>
          <div>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px', fontWeight: 600 }}>{locale === 'id' ? 'Sampai Tanggal' : 'To Date'}</label>
            <input type="date" className="form-input" style={{ height: '38px', fontSize: '13px' }} value={endDate} onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }} />
          </div>
          <div style={{ flex: 2 }}>
            <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px', fontWeight: 600 }}>{locale === 'id' ? 'Cari Sesi / Kasir' : 'Search Session / Cashier'}</label>
            <input type="text" className="form-input" style={{ height: '38px', fontSize: '13px' }} placeholder={locale === 'id' ? 'Cari No. Sesi, kasir, register...' : 'Search session#, cashier...'} value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }} />
          </div>
          {(selectedWarehouseId || startDate || endDate || searchQuery) && (
            <div>
              <label className="form-label" style={{ fontSize: '11px', marginBottom: '4px', opacity: 0 }}>-</label>
              <button type="button" className="btn btn-secondary" style={{ height: '38px', width: '100%', fontSize: '12px' }} onClick={() => { setSelectedWarehouseId(''); setStartDate(''); setEndDate(''); setSearchQuery(''); setCurrentPage(1); }}>
                ✕ {locale === 'id' ? 'Reset Filter' : 'Clear Filters'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Session Selection Action Banner */}
      {selectedSessionIds.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(37,141,203,0.12)', border: '1px solid var(--brand-ocean)', padding: '10px 16px', borderRadius: '8px', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '20px' }}>📑</span>
            <div>
              <strong style={{ color: 'var(--brand-ocean)', fontSize: '13px' }}>
                {selectedSessionIds.length} {locale === 'id' ? 'Sesi Kasir Dipilih' : 'Shifts Selected'}
              </strong>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? 'Gabungkan beberapa shift menjadi 1 laporan rekonsiliasi kas, rekap per item produk, dan buku order.' : 'Combine multiple cashier shifts into 1 consolidated report.'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ fontWeight: 700 }}
              onClick={() => handleOpenCombinedReport(selectedSessionIds)}
            >
              📊 {locale === 'id' ? `Buka Laporan Gabungan (${selectedSessionIds.length} Sesi)` : `Combined Report (${selectedSessionIds.length})`}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSelectedSessionIds([])}
            >
              {locale === 'id' ? 'Batal Pilih' : 'Deselect All'}
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
        <button type="button" className={`btn ${activeTab === 'ACTIVE' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setActiveTab('ACTIVE'); setCurrentPage(1); }} style={{ fontWeight: 700 }}>
          🟢 {locale === 'id' ? 'Shift Aktif' : 'Active Shifts'}
          <span style={{ background: activeTab === 'ACTIVE' ? 'rgba(255,255,255,0.2)' : 'var(--bg-canvas)', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', marginLeft: '6px' }}>{activeSessions.length}</span>
        </button>
        <button type="button" className={`btn ${activeTab === 'HISTORY' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setActiveTab('HISTORY'); setCurrentPage(1); }} style={{ fontWeight: 700 }}>
          📁 {locale === 'id' ? 'Riwayat Shift Ditutup' : 'Closed Shifts History'}
          <span style={{ background: activeTab === 'HISTORY' ? 'rgba(255,255,255,0.2)' : 'var(--bg-canvas)', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', marginLeft: '6px' }}>{closedSessions.length}</span>
        </button>
      </div>

      {/* Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            {activeTab === 'ACTIVE' ? (
              <tr>
                <th style={{ width: '38px', textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={paginatedList.length > 0 && paginatedList.every((s) => selectedSessionIds.includes(s.id))}
                    onChange={() => toggleSelectAll(paginatedList)}
                    title={locale === 'id' ? 'Pilih Semua di Halaman Ini' : 'Select All on Page'}
                  />
                </th>
                <th>{t('sessions.sessionNo')}</th><th>{t('sessions.cashier')}</th><th>{t('sessions.register')}</th>
                <th>{locale === 'id' ? 'Outlet & Gudang' : 'Outlet & Warehouse'}</th><th>{t('sessions.openedAt')}</th>
                <th>{t('sessions.openingFloat')}</th><th>{locale === 'id' ? 'Omzet Shift' : 'Shift Sales'}</th>
                <th>{t('common.status')}</th><th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
              </tr>
            ) : (
              <tr>
                <th style={{ width: '38px', textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={paginatedList.length > 0 && paginatedList.every((s) => selectedSessionIds.includes(s.id))}
                    onChange={() => toggleSelectAll(paginatedList)}
                    title={locale === 'id' ? 'Pilih Semua di Halaman Ini' : 'Select All on Page'}
                  />
                </th>
                <th>{t('sessions.sessionNo')}</th><th>{t('sessions.cashier')}</th><th>{locale === 'id' ? 'Register & Outlet' : 'Register & Outlet'}</th>
                <th>{t('sessions.closedAt')}</th><th>{t('sessions.openingFloat')}</th><th>{locale === 'id' ? 'Total Omzet' : 'Total Sales'}</th>
                <th>{t('sessions.actualEndingCash')}</th><th>{t('sessions.cashDifference')}</th>
                <th>{t('common.status')}</th><th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Laporan' : 'Report'}</th>
              </tr>
            )}
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={activeTab === 'ACTIVE' ? 10 : 11} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                <div style={{ display: 'inline-block', animation: 'spin 1s linear infinite', fontSize: '22px' }}>⏳</div>
                <div style={{ marginTop: '10px', fontSize: '13px' }}>{t('common.loading')}</div>
              </td></tr>
            ) : activeTab === 'ACTIVE' ? (
              filteredList.length === 0 ? (
                <tr><td colSpan={10} style={{ textAlign: 'center', padding: '56px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '40px', marginBottom: '12px' }}>🍃</div>
                  <div style={{ fontWeight: 700, fontSize: '15px', marginBottom: '6px' }}>{locale === 'id' ? 'Tidak Ada Shift Kasir Aktif' : 'No Active Cashier Shifts'}</div>
                  <div style={{ fontSize: '12px' }}>{locale === 'id' ? 'Klik "Buka Shift Baru" untuk memulai.' : 'Click "Open New Shift" to get started.'}</div>
                </td></tr>
              ) : paginatedList.map((s) => (
                <tr key={s.id} style={{ background: selectedSessionIds.includes(s.id) ? 'rgba(37,141,203,0.06)' : undefined }}>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedSessionIds.includes(s.id)}
                      onChange={() => toggleSelectSession(s.id)}
                    />
                  </td>
                  <td><strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>#{s.sessionNumber}</strong></td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>{s.cashier?.displayName || s.cashier?.email || (locale === 'id' ? 'Kasir' : 'Cashier')}</div>
                    {s.cashier?.displayName && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.cashier.email}</div>}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>🖥️ {s.register?.name || 'Register POS'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.register?.code || '-'}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px' }}>🏪 {s.outlet?.name || '-'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>📦 {s.warehouse?.name || '-'}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px' }}>{fmtDate(s.openedAt)}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{fmtTime(s.openedAt)}</div>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: '13px' }}>{formatCurrency(s.openingBalance ?? s.openingCashFloat ?? 0)}</td>
                  <td>
                    <div style={{ color: 'var(--color-success)', fontWeight: 700, fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{formatCurrency(s.totalSales || 0)}</div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      style={{ fontSize: '11px', padding: '1px 6px', color: 'var(--brand-ocean)', textDecoration: 'underline', marginTop: '2px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      onClick={() => handleOpenOrderDetails(s)}
                      title={locale === 'id' ? 'Klik untuk melihat rincian order sesi ini' : 'Click to inspect orders'}
                    >
                      📦 {s.totalTransactions ?? (s as any)._count?.salesOrders ?? 0} {locale === 'id' ? 'Nota (Lihat)' : 'Receipts'}
                    </button>
                  </td>
                  <td><span className="badge badge-success" style={{ fontSize: '11px' }}>🟢 {locale === 'id' ? 'AKTIF' : 'ACTIVE'}</span></td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '5px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      {(s.cashierUserId === user?.id || s.cashier?.email === user?.email) && (
                        <Link href="/pos" className="btn btn-primary btn-xs">POS</Link>
                      )}
                      <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleOpenOrderDetails(s)}>📦 {locale === 'id' ? 'Detail Order' : 'Orders'}</button>
                      <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleOpenCashAdjustModal(s)}>{locale === 'id' ? 'Kas In/Out' : 'Cash Adjust'}</button>
                      <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleOpenReportModal(s, 'X_REPORT')}>📊 X-Report</button>
                      <button type="button" className="btn btn-ghost btn-xs" style={{ color: 'var(--color-danger)', border: '1px solid rgba(239,68,68,0.3)' }} onClick={() => handleOpenCloseModal(s)}>
                        🔒 {locale === 'id' ? 'Tutup Shift' : 'Close Shift'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              filteredList.length === 0 ? (
                <tr><td colSpan={11} style={{ textAlign: 'center', padding: '56px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '40px', marginBottom: '12px' }}>📂</div>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{locale === 'id' ? 'Belum Ada Riwayat Shift Ditutup' : 'No Closed Shift Records'}</div>
                </td></tr>
              ) : paginatedList.map((s) => {
                const closingCash = s.closingBalance ?? s.closingCashActual ?? 0;
                const expCalc = s.expectedBalance ?? s.closingCashExpected ?? 0;
                const diff = s.discrepancy ?? s.cashDifference ?? (closingCash - expCalc);
                return (
                  <tr key={s.id} style={{ background: selectedSessionIds.includes(s.id) ? 'rgba(37,141,203,0.06)' : undefined }}>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={selectedSessionIds.includes(s.id)}
                        onChange={() => toggleSelectSession(s.id)}
                      />
                    </td>
                    <td><strong style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>#{s.sessionNumber}</strong></td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '13px' }}>{s.cashier?.displayName || s.cashier?.email || (locale === 'id' ? 'Kasir' : 'Cashier')}</div>
                      {s.cashier?.displayName && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.cashier.email}</div>}
                    </td>
                    <td>
                      <div style={{ fontSize: '13px' }}>🖥️ {s.register?.name || 'Register'}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>🏪 {s.outlet?.name || '-'}</div>
                    </td>
                    <td>{s.closedAt ? <><div style={{ fontSize: '13px' }}>{fmtDate(s.closedAt)}</div><div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{fmtTime(s.closedAt)}</div></> : '-'}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{formatCurrency(s.openingBalance ?? s.openingCashFloat ?? 0)}</td>
                    <td>
                      <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: '13px' }}>{formatCurrency(s.totalSales || 0)}</div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        style={{ fontSize: '11px', padding: '1px 6px', color: 'var(--brand-ocean)', textDecoration: 'underline', marginTop: '2px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        onClick={() => handleOpenOrderDetails(s)}
                        title={locale === 'id' ? 'Klik untuk melihat rincian order sesi ini' : 'Click to inspect orders'}
                      >
                        📦 {s.totalTransactions ?? (s as any)._count?.salesOrders ?? 0} {locale === 'id' ? 'Nota (Lihat)' : 'Orders'}
                      </button>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '13px' }}>{formatCurrency(closingCash)}</td>
                    <td>
                      {diff === 0 ? <span className="badge badge-success">✓ {locale === 'id' ? 'Sesuai' : 'Balanced'}</span>
                        : diff > 0 ? <span className="badge badge-warning">+{formatCurrency(diff)} ({locale === 'id' ? 'Lebih' : 'Surplus'})</span>
                        : <span className="badge badge-danger">{formatCurrency(diff)} ({locale === 'id' ? 'Kurang' : 'Short'})</span>}
                    </td>
                    <td><span className="badge badge-neutral">🔒 {locale === 'id' ? 'DITUTUP' : 'CLOSED'}</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '5px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleOpenOrderDetails(s)}>📦 {locale === 'id' ? 'Detail Order' : 'Orders'}</button>
                        <button type="button" className="btn btn-secondary btn-xs" onClick={() => handleOpenReportModal(s, 'Z_REPORT')}>📄 Z-Report</button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}

          </tbody>
        </table>
      </div>

      <Pagination currentPage={currentPage} totalItems={filteredList.length} pageSize={pageSize} onPageChange={setCurrentPage} onPageSizeChange={setPageSize} itemLabel={locale === 'id' ? 'sesi kasir' : 'cashier shifts'} />

      {/* X/Z Report & Multi-Session Combined Report Modal */}
      <ModalPortal isOpen={xReportModalOpen && !!selectedSession && !!xReportData} onClose={() => setXReportModalOpen(false)}>
        {selectedSession && xReportData && (() => {
          const modalFloat = xReportData?.openingBalance ?? xReportData?.openingCashFloat ?? selectedSession?.openingCashFloat ?? 0;
          const modalCashSales = xReportData?.cashSales ?? xReportData?.cashReconciliation?.cashSales ?? 0;
          const modalCashIn = xReportData?.cashIn ?? xReportData?.cashReconciliation?.cashIn ?? 0;
          const modalCashOut = xReportData?.cashOut ?? xReportData?.cashReconciliation?.cashOut ?? 0;
          const expectedCash = xReportData?.expectedCash ?? xReportData?.cashReconciliation?.expectedCashInDrawer ?? (modalFloat + modalCashSales + modalCashIn - modalCashOut);
          const totalOrderCount = (xReportData?.transactions || []).length;
          const totalItemCountSold = (xReportData?.transactions || []).reduce((acc: number, t: any) => acc + (t.totalQty || 0), 0);
          const totalNetSales = xReportData?.salesSummary?.totalNetSales || xReportData?.totalSales || 0;
          const totalDiscounts = xReportData?.salesSummary?.totalDiscounts || 0;
          const totalGrossSales = xReportData?.salesSummary?.totalGrossSales || xReportData?.totalSales || 0;
          const totalRefunds = xReportData?.salesSummary?.totalRefunds || 0;
          const totalTaxes = xReportData?.salesSummary?.totalTaxes || 0;
          const actualCash = selectedSession?.closingCashActual ?? selectedSession?.closingBalance ?? xReportData?.session?.closingCashActual ?? xReportData?.session?.closingBalance ?? xReportData?.closingCashActual ?? null;
          const cashDiff = selectedSession?.cashDifference ?? selectedSession?.discrepancy ?? xReportData?.session?.cashDifference ?? (actualCash != null ? (actualCash - expectedCash) : 0);



          // Aggregated item sales computation
          const itemMap: Record<string, {
            productName: string;
            productSku: string;
            uomName: string;
            totalQty: number;
            unitPrice: number;
            totalGross: number;
            totalDiscount: number;
            totalNet: number;
            orderCount: number;
          }> = {};

          for (const tx of (xReportData?.transactions || [])) {
            for (const line of (tx.lines || [])) {
              const key = line.productSku && line.productSku !== '-' ? line.productSku : line.productName;
              if (!itemMap[key]) {
                itemMap[key] = {
                  productName: line.productName || 'Item',
                  productSku: line.productSku || '-',
                  uomName: line.uomName || 'Pcs',
                  totalQty: 0,
                  unitPrice: Number(line.unitPrice) || 0,
                  totalGross: 0,
                  totalDiscount: 0,
                  totalNet: 0,
                  orderCount: 0,
                };
              }
              const qty = Number(line.quantity) || 0;
              const price = Number(line.unitPrice) || 0;
              const disc = Number(line.discountAmount) || 0;
              const net = Number(line.subtotal) || (qty * price - disc);

              itemMap[key].totalQty += qty;
              itemMap[key].totalGross += (qty * price);
              itemMap[key].totalDiscount += disc;
              itemMap[key].totalNet += net;
              itemMap[key].orderCount += 1;
            }
          }

          const itemSalesList = Object.values(itemMap).sort((a, b) => b.totalNet - a.totalNet);
          const totalVariants = itemSalesList.length;

          return (
            <div className="modal-card" style={{ maxWidth: printFormat === 'THERMAL' ? '540px' : (reportContentType === 'DETAIL' || reportContentType === 'ITEM_SALES' ? '1020px' : '900px'), width: '96vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)', maxHeight: '92vh', overflowY: 'auto' }}>
              {/* Modal Header & Controls Switcher */}
              <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ fontSize: '26px', background: xReportData.isCombined ? 'rgba(168,85,247,0.14)' : 'rgba(56,189,248,0.12)', padding: '8px 12px', borderRadius: '10px' }}>
                    {xReportData.isCombined ? '📑' : (reportModalType === 'X_REPORT' ? '📊' : '📜')}
                  </div>
                  <div>
                    <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {xReportData.isCombined ? (
                        <>
                          <span>Laporan Gabungan ({xReportData.sessionCount} Sesi Kasir)</span>
                          <span className="badge badge-primary" style={{ fontSize: '11px' }}>COMBINED SHIFTS</span>
                        </>
                      ) : reportModalType === 'X_REPORT' ? (
                        locale === 'id' ? 'X-Report — Shift Berjalan' : 'X-Report — Real-Time Shift'
                      ) : (
                        locale === 'id' ? 'Z-Report — Rekonsiliasi Tutup Shift' : 'Z-Report — End of Shift'
                      )}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                      {xReportData.isCombined
                        ? `Sesi Terpilih: #${xReportData.sessionNumbers?.join(' • #')} • ${selectedSession.outlet?.name || 'Multi-Outlet'}`
                        : `#{selectedSession.sessionNumber} • ${selectedSession.outlet?.name || 'Store'} • ${selectedSession.register?.name || 'POS'}`}
                    </p>
                  </div>
                </div>

                {/* Double Toggle Pills: Tipe Laporan (3 Tipe) & Format Kertas (Thermal / A4) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  {/* Tipe Konten Laporan (3 Options) */}
                  <div style={{ display: 'flex', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '2px' }}>
                    <button
                      type="button"
                      className={`btn btn-xs ${reportContentType === 'SUMMARY' ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ fontWeight: reportContentType === 'SUMMARY' ? 700 : 500, borderRadius: '6px', fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => setReportContentType('SUMMARY')}
                    >
                      📊 {locale === 'id' ? 'Z-Report Kas' : 'Z-Report'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${reportContentType === 'ITEM_SALES' ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ fontWeight: reportContentType === 'ITEM_SALES' ? 700 : 500, borderRadius: '6px', fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => setReportContentType('ITEM_SALES')}
                    >
                      📦 {locale === 'id' ? 'Totalan Per Item' : 'Item Sales Recap'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${reportContentType === 'DETAIL' ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ fontWeight: reportContentType === 'DETAIL' ? 700 : 500, borderRadius: '6px', fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => setReportContentType('DETAIL')}
                    >
                      📋 {locale === 'id' ? 'Rincian Per Struk' : 'Itemized Ledger'}
                    </button>
                  </div>

                  {/* Format Kertas Print */}
                  <div style={{ display: 'flex', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '2px' }}>
                    <button
                      type="button"
                      className={`btn btn-xs ${printFormat === 'THERMAL' ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ fontWeight: printFormat === 'THERMAL' ? 700 : 500, borderRadius: '6px', fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => setPrintFormat('THERMAL')}
                    >
                      🧾 {locale === 'id' ? 'Thermal (Struk)' : 'Thermal'}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${printFormat === 'A4' ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ fontWeight: printFormat === 'A4' ? 700 : 500, borderRadius: '6px', fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => setPrintFormat('A4')}
                    >
                      📄 {locale === 'id' ? 'Dokumen (A4)' : 'A4 Document'}
                    </button>
                  </div>

                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setXReportModalOpen(false)}>✕</button>
                </div>
              </div>

              {/* ================================================================= */}
              {/* 1. THERMAL PRINT CONTAINER (SUMMARY / ITEM_SALES / DETAIL)        */}
              {/* ================================================================= */}
              {printFormat === 'THERMAL' && (
                <div className="printable-thermal" style={{ background: '#ffffff', color: '#000000', border: '1px dashed var(--border-strong)', padding: '16px', borderRadius: '8px', margin: '0 auto', maxWidth: '380px', fontFamily: 'var(--font-mono)', fontSize: '11px', lineHeight: 1.35 }}>
                  {/* Thermal Header */}
                  <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                    <div style={{ fontWeight: 800, fontSize: '14px', textTransform: 'uppercase' }}>{selectedSession.outlet?.name || 'RjPOS STORE'}</div>
                    <div style={{ fontSize: '10px', color: '#555' }}>
                      {xReportData.isCombined ? (isId ? `LAPORAN GABUNGAN ${xReportData.sessionCount} SESI KASIR` : `COMBINED REPORT ${xReportData.sessionCount} SESSIONS`) : (isId ? 'SISTEM KASIR & MANAJEMEN OPERASIONAL' : 'POS SYSTEM & OPERATIONS MANAGEMENT')}
                    </div>
                    <div className="thermal-double-divider" style={{ borderBottom: '2px solid #000', margin: '6px 0' }} />
                    <div style={{ fontWeight: 800, fontSize: '12px' }}>
                      {reportContentType === 'SUMMARY'
                        ? (xReportData.isCombined ? 'Z-REPORT (COMBINED RECAP)' : reportModalType === 'X_REPORT' ? 'X-REPORT (MID-SHIFT SUMMARY)' : 'Z-REPORT (CLOSING RECAP)')
                        : reportContentType === 'ITEM_SALES'
                        ? (xReportData.isCombined ? 'COMBINED ITEM SALES RECAP' : 'PRODUCT ITEM SALES RECAP')
                        : (xReportData.isCombined ? 'COMBINED ORDER AUDIT' : 'DETAILED ORDER AUDIT')}
                    </div>
                    <div style={{ fontSize: '10px' }}>#{selectedSession.sessionNumber}</div>
                  </div>

                  <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />

                  {/* Metadata */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Register:</span> <strong>{selectedSession.register?.name || 'POS'}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{isId ? 'Kasir:' : 'Cashier:'}</span> <strong>{selectedSession.cashier?.displayName || '-'}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{isId ? 'Buka:' : 'Opened:'}</span> <span>{fmtDateTime(selectedSession.openedAt)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{isId ? 'Tutup:' : 'Closed:'}</span> <span>{selectedSession.closedAt ? fmtDateTime(selectedSession.closedAt) : (isId ? 'Sedang Berjalan' : 'Running')}</span>
                    </div>
                  </div>

                  {/* THERMAL: 1. SUMMARY MODE (Z-REPORT KAS) */}
                  {reportContentType === 'SUMMARY' && (
                    <>
                      <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px' }}>
                        {isId ? '[ RINGKASAN PENJUALAN ]' : '[ SALES SUMMARY ]'}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? 'Penjualan Kotor:' : 'Gross Sales:'}</span>
                        <span>{formatCurrency(totalGrossSales)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? 'Total Diskon:' : 'Total Discounts:'}</span>
                        <span>-{formatCurrency(totalDiscounts)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? 'Total Retur/Refund:' : 'Total Returns/Refunds:'}</span>
                        <span>-{formatCurrency(totalRefunds)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '12px', marginTop: '2px' }}>
                        <span>{isId ? 'PENJUALAN BERSIH:' : 'NET SALES:'}</span>
                        <span>{formatCurrency(totalNetSales)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#555', marginTop: '2px' }}>
                        <span>{isId ? `Total Struk: ${totalOrderCount} Struk` : `Total Receipts: ${totalOrderCount}`}</span>
                        <span>{isId ? `Item Terjual: ${totalItemCountSold} Pcs` : `Items Sold: ${totalItemCountSold} Pcs`}</span>
                      </div>

                      {/* THERMAL: RESTAURANT & F&B OPERATIONS (M12-025) */}
                      {xReportData?.session?.outlet?.outletType === 'RESTAURANT' && xReportData?.restaurantSummary && (
                        (xReportData.restaurantSummary.totalServiceCharge > 0 ||
                         xReportData.restaurantSummary.totalPackagingFee > 0 ||
                         (xReportData.restaurantSummary.diningBreakdown?.dineIn?.orderCount || 0) > 0 ||
                         (xReportData.restaurantSummary.diningBreakdown?.takeaway?.orderCount || 0) > 0 ||
                         (xReportData.restaurantSummary.foodWaste?.totalCount || 0) > 0 ||
                         (xReportData.restaurantSummary.voidedOrders?.totalCount || 0) > 0)
                      ) && (
                        <>
                          <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
                          <div style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px' }}>
                            {isId ? '[ OPERASIONAL RESTORAN (F&B) ]' : '[ RESTAURANT OPERATIONS (F&B) ]'}
                          </div>
                          {(xReportData.restaurantSummary.diningBreakdown?.dineIn?.orderCount || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Dine-In ({xReportData.restaurantSummary.diningBreakdown.dineIn.orderCount} {isId ? 'Struk' : 'Rcpt'}):</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.diningBreakdown.dineIn.totalAmount)}</span>
                            </div>
                          )}
                          {(xReportData.restaurantSummary.diningBreakdown?.takeaway?.orderCount || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Takeaway ({xReportData.restaurantSummary.diningBreakdown.takeaway.orderCount} {isId ? 'Struk' : 'Rcpt'}):</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.diningBreakdown.takeaway.totalAmount)}</span>
                            </div>
                          )}
                          {(xReportData.restaurantSummary.diningBreakdown?.delivery?.orderCount || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Delivery ({xReportData.restaurantSummary.diningBreakdown.delivery.orderCount} {isId ? 'Struk' : 'Rcpt'}):</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.diningBreakdown.delivery.totalAmount)}</span>
                            </div>
                          )}
                          {(xReportData.restaurantSummary.totalServiceCharge || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Total Service Charge:</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.totalServiceCharge)}</span>
                            </div>
                          )}
                          {(xReportData.restaurantSummary.totalPackagingFee || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>{isId ? 'Biaya Kemasan Takeaway:' : 'Takeaway Packaging Fee:'}</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.totalPackagingFee)}</span>
                            </div>
                          )}
                          {(xReportData.restaurantSummary.foodWaste?.totalCount || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#555' }}>
                              <span>{isId ? 'Kerugian Limbah Dapur:' : 'Kitchen Food Waste Loss:'}</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.foodWaste.totalCost)}</span>
                            </div>
                          )}
                          {(xReportData.restaurantSummary.voidedOrders?.totalCount || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#555' }}>
                              <span>{isId ? `Menu Void (${xReportData.restaurantSummary.voidedOrders.totalCount} Order):` : `Voided Items (${xReportData.restaurantSummary.voidedOrders.totalCount} Orders):`}</span>
                              <span>{formatCurrency(xReportData.restaurantSummary.voidedOrders.totalAmount)}</span>
                            </div>
                          )}
                        </>
                      )}

                      <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px' }}>
                        {isId ? '[ RINCIAN PEMBAYARAN ]' : '[ PAYMENT BREAKDOWN ]'}
                      </div>

                      {(xReportData?.paymentBreakdown || []).map((pm: any, idx: number) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{pm.name} ({pm.type}):</span>
                          <span>{formatCurrency(pm.netAmount)}</span>
                        </div>
                      ))}

                      <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px' }}>
                        {isId ? '[ REKONSILIASI KAS LACI ]' : '[ CASH DRAWER RECONCILIATION ]'}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? 'Modal Kas Awal:' : 'Opening Cash Float:'}</span>
                        <span>{formatCurrency(modalFloat)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? '(+) Penjualan Tunai:' : '(+) Cash Sales:'}</span>
                        <span>+{formatCurrency(modalCashSales)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? '(+) Kas Masuk (In):' : '(+) Cash In:'}</span>
                        <span>+{formatCurrency(modalCashIn)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{isId ? '(-) Kas Keluar (Out):' : '(-) Cash Out:'}</span>
                        <span>-{formatCurrency(modalCashOut)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, borderTop: '1px dotted #000', paddingTop: '3px', marginTop: '2px' }}>
                        <span>{isId ? '(=) Ekspektasi Kas:' : '(=) Expected Cash:'}</span>
                        <span>{formatCurrency(expectedCash)}</span>
                      </div>

                      {actualCash != null && (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                            <span>{isId ? 'Kas Fisik Aktual:' : 'Actual Physical Cash:'}</span>
                            <span>{formatCurrency(actualCash)}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                            <span>{isId ? 'Selisih Kas:' : 'Cash Discrepancy:'}</span>
                            <span>
                              {(cashDiff || 0) === 0 ? (isId ? 'Rp 0 (SESUAI)' : 'Rp 0 (EXACT)') : `${(cashDiff || 0) > 0 ? '+' : ''}${formatCurrency(cashDiff)} (${(cashDiff || 0) > 0 ? (isId ? 'LEBIH' : 'OVER') : (isId ? 'KURANG' : 'SHORT')})`}
                            </span>
                          </div>
                        </>
                      )}

                    </>
                  )}

                  {/* THERMAL: 2. ITEM_SALES MODE (TOTALAN PENJUALAN PER PRODUK) */}
                  {reportContentType === 'ITEM_SALES' && (
                    <>
                      <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '6px', textAlign: 'center' }}>
                        {isId ? '[ REKAP PENJUALAN PER PRODUK ]' : '[ PRODUCT SALES SUMMARY ]'}
                      </div>
                      <div style={{ textAlign: 'center', fontSize: '10px', color: '#555', marginBottom: '8px' }}>
                        {totalVariants} {isId ? 'Varian Produk' : 'Product Variants'} • {totalItemCountSold} {isId ? 'Pcs Terjual' : 'Units Sold'}
                      </div>

                      {itemSalesList.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '12px 0', color: '#666' }}>{isId ? 'Belum ada item terjual' : 'No items sold yet'}</div>
                      ) : (
                        itemSalesList.map((it, idx) => {
                          const pct = totalNetSales > 0 ? Math.round((it.totalNet / totalNetSales) * 100) : 0;
                          return (
                            <div key={idx} style={{ marginBottom: '8px', borderBottom: '1px dotted #aaa', paddingBottom: '6px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                                <span>{idx + 1}. {it.productName}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#444' }}>
                                <span>SKU: {it.productSku}</span>
                                <span>{it.totalQty} {it.uomName}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px' }}>
                                <span>@ {formatCurrency(it.unitPrice)}</span>
                                <span style={{ fontWeight: 700 }}>{formatCurrency(it.totalNet)} ({pct}%)</span>
                              </div>
                              {it.totalDiscount > 0 && (
                                <div style={{ fontSize: '9px', color: '#d97706', textAlign: 'right' }}>
                                  {isId ? 'Diskon Item:' : 'Item Discount:'} -{formatCurrency(it.totalDiscount)}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}

                      <div className="thermal-double-divider" style={{ borderBottom: '2px solid #000', margin: '8px 0' }} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                        <span>{isId ? 'TOTAL ITEM TERJUAL:' : 'TOTAL UNITS SOLD:'}</span>
                        <span>{totalItemCountSold} Pcs</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '12px', marginTop: '2px' }}>
                        <span>{isId ? 'GRAND TOTAL OMZET:' : 'GRAND TOTAL REVENUE:'}</span>
                        <span>{formatCurrency(totalNetSales)}</span>
                      </div>
                    </>
                  )}

                  {/* THERMAL: 3. DETAIL MODE (RINCIAN ORDER LENGKAP) */}
                  {reportContentType === 'DETAIL' && (
                    <>
                      <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', marginBottom: '6px', textAlign: 'center' }}>
                        {isId ? '[ RINCIAN STRUK & ITEM TRANSAKSI ]' : '[ ORDER RECEIPT & ITEM AUDIT ]'}
                      </div>

                      {(xReportData?.transactions || []).length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '12px 0', color: '#666' }}>{isId ? 'Belum ada transaksi' : 'No transactions recorded'}</div>
                      ) : (
                        xReportData.transactions.map((tx: any, idx: number) => (
                          <div key={idx} style={{ marginBottom: '10px', borderBottom: '1px dotted #888', paddingBottom: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                              <span>#{idx + 1} {tx.orderNumber}</span>
                              <span>{fmtTime(tx.createdAt)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#444', marginBottom: '4px' }}>
                              <span>Cust: {tx.customerName || (isId ? 'Umum' : 'General')}</span>
                              <span>{isId ? 'Bayar:' : 'Pay:'} {tx.paymentMethodStr || 'CASH'}</span>
                            </div>

                            <div style={{ paddingLeft: '4px' }}>
                              {(tx.lines || []).map((line: any, lIdx: number) => (
                                <div key={lIdx} style={{ marginBottom: '3px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>{line.quantity}x {line.productName}</span>
                                    <span style={{ fontWeight: 600 }}>{formatCurrency(line.subtotal)}</span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: '#666' }}>
                                    <span>@ {formatCurrency(line.unitPrice)}</span>
                                    {line.discountAmount > 0 && <span style={{ color: '#d97706' }}>Disc: -{formatCurrency(line.discountAmount)}</span>}
                                  </div>
                                </div>
                              ))}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, borderTop: '1px dotted #ccc', paddingTop: '3px', marginTop: '4px' }}>
                              <span>{isId ? 'Total Order:' : 'Order Total:'}</span>
                              <span>{formatCurrency(tx.totalAmount)}</span>
                            </div>
                          </div>
                        ))
                      )}

                      <div className="thermal-double-divider" style={{ borderBottom: '2px solid #000', margin: '8px 0' }} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                        <span>{isId ? 'TOTAL TRANSAKSI:' : 'TOTAL TRANSACTIONS:'}</span>
                        <span>{totalOrderCount} {isId ? 'Struk' : 'Rcpt'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '12px', marginTop: '2px' }}>
                        <span>{isId ? 'GRAND TOTAL OMZET:' : 'GRAND TOTAL REVENUE:'}</span>
                        <span>{formatCurrency(totalNetSales)}</span>
                      </div>
                    </>
                  )}

                  <div className="thermal-divider" style={{ borderBottom: '1px dashed #000', margin: '10px 0 6px' }} />

                  {/* Signatures */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', textAlign: 'center', marginTop: '12px', fontSize: '10px' }}>
                    <div>
                      <div>{isId ? 'Kasir Bertugas' : 'Shift Cashier'}</div>
                      <div style={{ height: '36px' }} />
                      <div style={{ borderTop: '1px solid #000', paddingTop: '2px' }}>
                        ({selectedSession.cashier?.displayName || (isId ? 'Kasir' : 'Cashier')})
                      </div>
                    </div>
                    <div>
                      <div>{isId ? 'Supervisor / Lead' : 'Supervisor / Lead'}</div>
                      <div style={{ height: '36px' }} />
                      <div style={{ borderTop: '1px solid #000', paddingTop: '2px' }}>
                        ({selectedSession.supervisorApprovedBy?.displayName || 'Supervisor'})
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'center', fontSize: '9px', color: '#666', marginTop: '12px' }}>
                    *** {isId ? 'DOKUMEN RESMI AUDIT KASIR RjPOS' : 'OFFICIAL RjPOS CASHIER AUDIT DOCUMENT'} ***<br />
                    {isId ? 'Waktu Cetak:' : 'Printed At:'} {new Date().toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* 2. A4 CORPORATE REPORT CONTAINER (SUMMARY / ITEM_SALES / DETAIL)  */}
              {/* ================================================================= */}
              {printFormat === 'A4' && (
                <div className="printable-a4" style={{ background: '#ffffff', color: '#000000', padding: '16px', borderRadius: '8px' }}>
                  {/* A4 Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: '12px', marginBottom: '14px' }}>
                    <div>
                      <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 2px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {selectedSession.outlet?.name || 'RjPOS Flagship Store'}
                      </h2>
                      <p style={{ margin: 0, fontSize: '11px', color: '#475569' }}>
                        {xReportData.isCombined
                          ? `Laporan Konsolidasi Gabungan ${xReportData.sessionCount} Sesi Shift Kasir`
                          : reportContentType === 'SUMMARY'
                          ? 'Laporan Resmi Rekonsiliasi Finansial & Penutupan Sesi Kasir (Z-Report)'
                          : reportContentType === 'ITEM_SALES'
                          ? 'Laporan Rekapitulasi Totalan Penjualan Per Item Produk (Product Sales Summary)'
                          : 'Laporan Buku Besar & Rincian Lengkap Seluruh Transaksi Shift Kasir (Itemized Audit Ledger)'}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                        #{selectedSession.sessionNumber}
                      </div>
                      <span className={`badge ${selectedSession.status === 'CLOSED' ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: '10px' }}>
                        {xReportData.isCombined ? `GABUNGAN ${xReportData.sessionCount} SHIFT` : selectedSession.status === 'CLOSED' ? '✓ SHIFT SELESAI' : '⏳ SEDANG BERJALAN'}
                      </span>
                    </div>
                  </div>

                  {/* Metadata Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', background: '#f8fafc', padding: '10px 14px', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '14px', fontSize: '11px' }}>
                    <div><span style={{ color: '#64748b' }}>{isId ? 'Kasir Bertugas:' : 'Shift Cashier:'}</span><br /><strong>{selectedSession.cashier?.displayName || '-'}</strong></div>
                    <div><span style={{ color: '#64748b' }}>{isId ? 'Terminal Register:' : 'Terminal Register:'}</span><br /><strong>{selectedSession.register?.name || 'POS'}</strong></div>
                    <div><span style={{ color: '#64748b' }}>{isId ? 'Waktu Buka:' : 'Opening Time:'}</span><br /><strong>{fmtDateTime(selectedSession.openedAt)}</strong></div>
                    <div><span style={{ color: '#64748b' }}>{isId ? 'Waktu Tutup:' : 'Closing Time:'}</span><br /><strong>{selectedSession.closedAt ? fmtDateTime(selectedSession.closedAt) : (isId ? 'Berjalan' : 'Running')}</strong></div>
                  </div>

                  {/* 4 Summary Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '14px' }}>
                    {[
                      { label: isId ? 'TOTAL TRANSAKSI' : 'TOTAL TRANSACTIONS', val: `${totalOrderCount} ${isId ? 'Struk' : 'Rcpt'}`, color: '#0f172a', sub: `${totalItemCountSold} Pcs ${isId ? 'Item Terjual' : 'Items Sold'}` },
                      { label: isId ? 'PENJUALAN KOTOR' : 'GROSS SALES', val: formatCurrency(totalGrossSales), color: '#475569', sub: `${isId ? 'Diskon:' : 'Discount:'} -${formatCurrency(totalDiscounts)}` },
                      {
                        label: totalTaxes > 0 ? (isId ? 'PAJAK (PPN)' : 'TAXES (VAT)') : (isId ? 'TOTAL RETUR/REFUND' : 'TOTAL RETURNS/REFUND'),
                        val: totalTaxes > 0 ? `+${formatCurrency(totalTaxes)}` : `-${formatCurrency(totalRefunds)}`,
                        color: totalTaxes > 0 ? '#0284c7' : (totalRefunds > 0 ? '#dc2626' : '#64748b'),
                        sub: totalTaxes > 0 ? (isId ? 'Pajak Transaksi Kasir' : 'POS Transaction Taxes') : `${xReportData?.salesSummary?.returnCount || 0} ${isId ? 'Retur' : 'Returns'}`
                      },
                      { label: isId ? 'TOTAL OMZET BERSIH' : 'NET REVENUE', val: formatCurrency(totalNetSales), color: '#16a34a', sub: isId ? 'Gross - Diskon + PPN' : 'Gross - Disc + VAT' },
                    ].map((k, i) => (
                      <div key={i} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 700 }}>{k.label}</div>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: k.color, marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                          {k.val}
                        </div>
                        <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>{k.sub}</div>
                      </div>
                    ))}
                  </div>


                  {/* A4: 1. SUMMARY MODE (Z-REPORT KAS) */}
                  {reportContentType === 'SUMMARY' && (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '14px', marginBottom: '14px' }}>
                        {/* Payment Breakdown */}
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '6px' }}>
                            {isId ? '💳 Rincian Metode Pembayaran' : '💳 Payment Method Breakdown'}
                          </div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', border: '1px solid #e2e8f0' }}>
                            <thead>
                              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                                <th style={{ padding: '5px 8px', textAlign: 'left' }}>{isId ? 'Metode' : 'Method'}</th>
                                <th style={{ padding: '5px 8px', textAlign: 'right' }}>{isId ? 'Diterima' : 'Received'}</th>
                                <th style={{ padding: '5px 8px', textAlign: 'right' }}>{isId ? 'Neto' : 'Net'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(xReportData?.paymentBreakdown || []).map((pm: any, idx: number) => (
                                <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                  <td style={{ padding: '5px 8px', fontWeight: 600 }}>{pm.name} ({pm.type})</td>
                                  <td style={{ padding: '5px 8px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{formatCurrency(pm.totalReceived)}</td>
                                  <td style={{ padding: '5px 8px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{formatCurrency(pm.netAmount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Cash Drawer Reconciliation */}
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '6px' }}>
                            {isId ? '🗄️ Rekonsiliasi Kas Laci (Cash Drawer)' : '🗄️ Cash Drawer Reconciliation'}
                          </div>
                          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>{isId ? 'Modal Kas Awal:' : 'Opening Float:'}</span>
                              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{formatCurrency(modalFloat)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>{isId ? '(+) Penjualan Tunai:' : '(+) Cash Sales:'}</span>
                              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: '#16a34a' }}>+{formatCurrency(modalCashSales)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>{isId ? '(+) Kas Masuk:' : '(+) Cash In:'}</span>
                              <span style={{ fontFamily: 'var(--font-mono)' }}>+{formatCurrency(modalCashIn)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: '#64748b' }}>{isId ? '(-) Kas Keluar:' : '(-) Cash Out:'}</span>
                              <span style={{ fontFamily: 'var(--font-mono)', color: '#dc2626' }}>-{formatCurrency(modalCashOut)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #cbd5e1', paddingTop: '4px', marginTop: '2px', fontWeight: 800 }}>
                              <span>{isId ? '(=) Ekspektasi Kas:' : '(=) Expected Cash:'}</span>
                              <span style={{ color: '#0284c7', fontFamily: 'var(--font-mono)' }}>{formatCurrency(expectedCash)}</span>
                            </div>
                            {actualCash != null && (
                              <>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                                  <span>{isId ? 'Kas Fisik Aktual:' : 'Actual Physical Cash:'}</span>
                                  <span style={{ fontFamily: 'var(--font-mono)' }}>{formatCurrency(actualCash)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                                  <span>{isId ? 'Selisih Kas:' : 'Cash Discrepancy:'}</span>
                                  <span style={{ fontFamily: 'var(--font-mono)', color: (cashDiff || 0) === 0 ? '#16a34a' : '#dc2626' }}>
                                    {(cashDiff || 0) === 0 ? (isId ? 'Rp 0 (Sesuai)' : 'Rp 0 (Exact)') : `${(cashDiff || 0) > 0 ? '+' : ''}${formatCurrency(cashDiff)} (${(cashDiff || 0) > 0 ? (isId ? 'Lebih' : 'Over') : (isId ? 'Kurang' : 'Short')})`}
                                  </span>
                                </div>
                              </>
                            )}

                          </div>
                        </div>
                      </div>

                      {/* A4: RESTAURANT & F&B OPERATIONS BREAKDOWN (M12-025) */}
                      {xReportData?.session?.outlet?.outletType === 'RESTAURANT' && xReportData?.restaurantSummary && (
                        (xReportData.restaurantSummary.totalServiceCharge > 0 ||
                         xReportData.restaurantSummary.totalPackagingFee > 0 ||
                         (xReportData.restaurantSummary.diningBreakdown?.dineIn?.orderCount || 0) > 0 ||
                         (xReportData.restaurantSummary.diningBreakdown?.takeaway?.orderCount || 0) > 0 ||
                         (xReportData.restaurantSummary.foodWaste?.totalCount || 0) > 0 ||
                         (xReportData.restaurantSummary.voidedOrders?.totalCount || 0) > 0)
                      ) && (
                        <div style={{ background: 'var(--bg-card-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '10px 14px', marginBottom: '14px' }}>
                          <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '8px', color: 'var(--text-main)' }}>
                            {isId ? '🍽️ Rekapitulasi Operasional Restoran & F&B' : '🍽️ Restaurant & F&B Operations Summary'}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', fontSize: '11px' }}>
                            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 8px', borderRadius: '6px' }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Dine-In ({xReportData.restaurantSummary.diningBreakdown?.dineIn?.orderCount || 0} Trx)</div>
                              <div style={{ fontWeight: 800, color: '#0284c7', marginTop: '2px' }}>{formatCurrency(xReportData.restaurantSummary.diningBreakdown?.dineIn?.totalAmount || 0)}</div>
                            </div>
                            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 8px', borderRadius: '6px' }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Takeaway ({xReportData.restaurantSummary.diningBreakdown?.takeaway?.orderCount || 0} Trx)</div>
                              <div style={{ fontWeight: 800, color: '#d97706', marginTop: '2px' }}>{formatCurrency(xReportData.restaurantSummary.diningBreakdown?.takeaway?.totalAmount || 0)}</div>
                            </div>
                            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 8px', borderRadius: '6px' }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Delivery ({xReportData.restaurantSummary.diningBreakdown?.delivery?.orderCount || 0} Trx)</div>
                              <div style={{ fontWeight: 800, color: '#7c3aed', marginTop: '2px' }}>{formatCurrency(xReportData.restaurantSummary.diningBreakdown?.delivery?.totalAmount || 0)}</div>
                            </div>
                            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 8px', borderRadius: '6px' }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>Service Charge</div>
                              <div style={{ fontWeight: 800, color: '#16a34a', marginTop: '2px' }}>{formatCurrency(xReportData.restaurantSummary.totalServiceCharge || 0)}</div>
                            </div>
                            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 8px', borderRadius: '6px' }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>{isId ? 'Biaya Kemasan Takeaway' : 'Takeaway Packaging Fee'}</div>
                              <div style={{ fontWeight: 800, color: '#059669', marginTop: '2px' }}>{formatCurrency(xReportData.restaurantSummary.totalPackagingFee || 0)}</div>
                            </div>
                            <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '6px 8px', borderRadius: '6px' }}>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>{isId ? 'Limbah Dapur & Void' : 'Kitchen Waste & Void'}</div>
                              <div style={{ fontWeight: 800, color: '#dc2626', marginTop: '2px' }}>
                                {formatCurrency((xReportData.restaurantSummary.foodWaste?.totalCost || 0) + (xReportData.restaurantSummary.voidedOrders?.totalAmount || 0))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Brief Session Transactions Table */}
                      <div style={{ marginBottom: '14px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '6px' }}>
                          {isId ? `🧾 Buku Rekap Transaksi (${totalOrderCount} Transaksi)` : `🧾 Transaction Recap Ledger (${totalOrderCount} Transactions)`}
                        </div>
                        <div className="report-scroll-container-sm">
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9.5px', tableLayout: 'fixed' }}>
                            <thead>
                              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                                <th style={{ padding: '4px 6px', textAlign: 'center', width: '30px' }}>#</th>
                                <th style={{ padding: '4px 6px', textAlign: 'left', width: '150px' }}>{isId ? 'No. Order' : 'Order No'}</th>
                                <th style={{ padding: '4px 6px', textAlign: 'left', width: '80px' }}>{isId ? 'Waktu' : 'Time'}</th>
                                <th style={{ padding: '4px 6px', textAlign: 'left' }}>{isId ? 'Pelanggan' : 'Customer'}</th>
                                <th style={{ padding: '4px 6px', textAlign: 'center', width: '55px' }}>Qty</th>
                                <th style={{ padding: '4px 6px', textAlign: 'right', width: '80px' }}>{isId ? 'Diskon' : 'Discount'}</th>
                                <th style={{ padding: '4px 6px', textAlign: 'right', width: '85px' }}>{isId ? 'Metode' : 'Method'}</th>
                                <th style={{ padding: '4px 6px', textAlign: 'right', width: '100px' }}>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(xReportData?.transactions || []).length === 0 ? (
                                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '12px', color: '#64748b' }}>{isId ? 'Belum ada transaksi' : 'No transactions recorded'}</td></tr>
                              ) : (
                                xReportData.transactions.map((tx: any, idx: number) => (
                                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                    <td style={{ padding: '4px 6px', textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                                    <td style={{ padding: '4px 6px', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{tx.orderNumber}</td>
                                    <td style={{ padding: '4px 6px' }}>{fmtTime(tx.createdAt)}</td>
                                    <td style={{ padding: '4px 6px', wordBreak: 'break-word' }}>{tx.customerName || '-'}</td>
                                    <td style={{ padding: '4px 6px', textAlign: 'center' }}>{tx.totalQty || 0}</td>
                                    <td style={{ padding: '4px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{tx.discountAmount > 0 ? `-${formatCurrency(tx.discountAmount)}` : '-'}</td>
                                    <td style={{ padding: '4px 6px', textAlign: 'right', fontSize: '9px' }}>{tx.paymentMethodStr || '-'}</td>
                                    <td style={{ padding: '4px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{formatCurrency(tx.totalAmount)}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}

                  {/* A4: 2. ITEM_SALES MODE (REKAP TOTALAN PENJUALAN PER PRODUK) */}
                  {reportContentType === 'ITEM_SALES' && (
                    <div style={{ marginBottom: '16px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                        <span>{isId ? `📦 Tabel Rekapitulasi Penjualan Per Produk (${totalVariants} Jenis Barang)` : `📦 Product Sales Summary Table (${totalVariants} Items)`}</span>
                        <span style={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                          Volume: <strong style={{ color: '#0f172a' }}>{totalItemCountSold} Pcs</strong> • {isId ? 'Total Omzet:' : 'Total Net Revenue:'} <strong style={{ color: '#16a34a' }}>{formatCurrency(totalNetSales)}</strong>
                        </span>
                      </div>

                      <div className="report-scroll-container">
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9.5px', tableLayout: 'fixed' }}>
                          <thead>
                            <tr style={{ background: '#0f172a', color: '#ffffff' }}>
                              <th style={{ padding: '5px 4px', textAlign: 'center', width: '28px' }}>#</th>
                              <th style={{ padding: '5px 6px', textAlign: 'left' }}>{isId ? 'Nama Produk / Barang' : 'Product / Item Name'}</th>
                              <th style={{ padding: '5px 6px', textAlign: 'left', width: '90px' }}>SKU</th>
                              <th style={{ padding: '5px 4px', textAlign: 'center', width: '65px' }}>Qty</th>
                              <th style={{ padding: '5px 6px', textAlign: 'right', width: '85px' }}>{isId ? 'Harga Satuan' : 'Unit Price'}</th>
                              <th style={{ padding: '5px 6px', textAlign: 'right', width: '75px' }}>{isId ? 'Diskon Item' : 'Item Discount'}</th>
                              <th style={{ padding: '5px 6px', textAlign: 'right', width: '90px' }}>{isId ? 'Penjualan Kotor' : 'Gross Sales'}</th>
                              <th style={{ padding: '5px 6px', textAlign: 'right', width: '95px' }}>{isId ? 'Omzet Bersih' : 'Net Revenue'}</th>
                              <th style={{ padding: '5px 4px', textAlign: 'center', width: '45px' }}>%</th>
                            </tr>
                          </thead>
                          <tbody>
                            {itemSalesList.length === 0 ? (
                              <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>{isId ? 'Belum ada produk yang terjual' : 'No products sold yet'}</td></tr>
                            ) : (
                              itemSalesList.map((it, idx) => {
                                const pct = totalNetSales > 0 ? Math.round((it.totalNet / totalNetSales) * 100) : 0;
                                return (
                                  <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                    <td style={{ padding: '5px 4px', textAlign: 'center', fontWeight: 700, color: '#475569' }}>{idx + 1}</td>
                                    <td style={{ padding: '5px 6px', fontWeight: 600, wordBreak: 'break-word', lineHeight: 1.25 }}>{it.productName}</td>
                                    <td style={{ padding: '5px 6px', fontFamily: 'var(--font-mono)', color: '#64748b', fontSize: '8.5px', wordBreak: 'break-all' }}>{it.productSku || '-'}</td>
                                    <td style={{ padding: '5px 4px', textAlign: 'center', fontWeight: 700, color: '#0369a1', whiteSpace: 'nowrap' }}>
                                      {it.totalQty} {it.uomName ? (it.uomName.length > 5 ? 'Pcs' : it.uomName) : 'Pcs'}
                                    </td>
                                    <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{formatCurrency(it.unitPrice)}</td>
                                    <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: it.totalDiscount > 0 ? '#d97706' : '#94a3b8', whiteSpace: 'nowrap' }}>
                                      {it.totalDiscount > 0 ? `-${formatCurrency(it.totalDiscount)}` : '-'}
                                    </td>
                                    <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{formatCurrency(it.totalGross)}</td>
                                    <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 800, color: '#16a34a', whiteSpace: 'nowrap' }}>
                                      {formatCurrency(it.totalNet)}
                                    </td>
                                    <td style={{ padding: '5px 4px', textAlign: 'center', fontWeight: 700, fontSize: '9px' }}>
                                      {pct}%
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                          {itemSalesList.length > 0 && (
                            <tfoot>
                              <tr style={{ background: '#f1f5f9', borderTop: '2px solid #0f172a', fontWeight: 800 }}>
                                <td colSpan={3} style={{ padding: '6px 8px', textAlign: 'right' }}>TOTAL:</td>
                                <td style={{ padding: '6px 4px', textAlign: 'center', color: '#0369a1' }}>{totalItemCountSold} Pcs</td>
                                <td style={{ padding: '6px' }}>-</td>
                                <td style={{ padding: '6px', textAlign: 'right', color: '#d97706', fontFamily: 'var(--font-mono)' }}>-{formatCurrency(totalDiscounts)}</td>
                                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{formatCurrency(totalGrossSales)}</td>
                                <td style={{ padding: '6px', textAlign: 'right', color: '#16a34a', fontFamily: 'var(--font-mono)' }}>{formatCurrency(totalNetSales)}</td>
                                <td style={{ padding: '6px', textAlign: 'center' }}>100%</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </div>
                  )}

                  {/* A4: 3. DETAIL MODE (RINCIAN STRUK LENGKAP) */}
                  {reportContentType === 'DETAIL' && (
                    <div style={{ marginBottom: '16px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                        <span>{isId ? `📋 Rincian Lengkap Seluruh Order & Item Terjual (${totalOrderCount} Transaksi)` : `📋 Complete Itemized Order Audit (${totalOrderCount} Transactions)`}</span>
                        <span style={{ fontSize: '11px', color: '#64748b' }}>{isId ? 'Total Item Terjual:' : 'Total Units Sold:'} <strong>{totalItemCountSold} Pcs</strong></span>
                      </div>

                      <div className="report-scroll-container">
                        {(xReportData?.transactions || []).length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Belum ada transaksi</div>
                        ) : (
                          xReportData.transactions.map((tx: any, idx: number) => (
                            <div key={idx} style={{ borderBottom: idx < xReportData.transactions.length - 1 ? '2px solid #cbd5e1' : 'none', padding: '8px 10px', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc', pageBreakInside: 'avoid' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', fontSize: '10.5px' }}>
                                <div>
                                  <strong style={{ color: '#0f172a', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>#{idx + 1} {tx.orderNumber}</strong>
                                  <span style={{ color: '#64748b', marginLeft: '8px' }}>• Waktu: <strong>{fmtDateTime(tx.createdAt)}</strong></span>
                                  <span style={{ color: '#64748b', marginLeft: '8px' }}>• Pelanggan: <strong>{tx.customerName || 'Umum'}</strong></span>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '2px 6px', borderRadius: '4px', fontWeight: 700, fontSize: '9px' }}>
                                    💳 {tx.paymentMethodStr || 'CASH'}
                                  </span>
                                </div>
                              </div>

                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: '4px', marginBottom: '4px', tableLayout: 'fixed' }}>
                                <thead>
                                  <tr style={{ background: 'var(--bg-card-subtle)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                                    <th style={{ padding: '3px 4px', textAlign: 'center', width: '24px' }}>No</th>
                                    <th style={{ padding: '3px 6px', textAlign: 'left' }}>{isId ? 'Nama Produk / SKU' : 'Product / SKU'}</th>
                                    <th style={{ padding: '3px 4px', textAlign: 'center', width: '55px' }}>Qty</th>
                                    <th style={{ padding: '3px 6px', textAlign: 'right', width: '80px' }}>{isId ? 'Harga' : 'Price'}</th>
                                    <th style={{ padding: '3px 6px', textAlign: 'right', width: '70px' }}>{isId ? 'Diskon' : 'Discount'}</th>
                                    <th style={{ padding: '3px 6px', textAlign: 'right', width: '90px' }}>Subtotal</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(tx.lines || []).map((line: any, lIdx: number) => (
                                    <tr key={lIdx} style={{ borderBottom: '1px solid #f8fafc' }}>
                                      <td style={{ padding: '3px 4px', textAlign: 'center', color: '#64748b' }}>{lIdx + 1}</td>
                                      <td style={{ padding: '3px 6px', fontWeight: 600, wordBreak: 'break-word' }}>
                                        {line.productName}
                                        {line.productSku && line.productSku !== '-' && <span style={{ color: '#64748b', fontSize: '8.5px', marginLeft: '4px' }}>({line.productSku})</span>}
                                      </td>
                                      <td style={{ padding: '3px 4px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                        {line.quantity} {line.uomName ? (line.uomName.length > 5 ? 'Pcs' : line.uomName) : 'Pcs'}
                                      </td>
                                      <td style={{ padding: '3px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{formatCurrency(line.unitPrice)}</td>
                                      <td style={{ padding: '3px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: line.discountAmount > 0 ? '#d97706' : '#94a3b8', whiteSpace: 'nowrap' }}>
                                        {line.discountAmount > 0 ? `-${formatCurrency(line.discountAmount)}` : '-'}
                                      </td>
                                      <td style={{ padding: '3px 6px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatCurrency(line.subtotal)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>

                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', fontSize: '10px', fontWeight: 700 }}>
                                {tx.discountAmount > 0 && (
                                  <span style={{ color: '#d97706' }}>{isId ? 'Diskon Order:' : 'Order Discount:'} -{formatCurrency(tx.discountAmount)}</span>
                                )}
                                <span style={{ color: '#0f172a' }}>{isId ? 'Total Transaksi:' : 'Transaction Total:'} <strong style={{ color: '#16a34a', fontFamily: 'var(--font-mono)' }}>{formatCurrency(tx.totalAmount)}</strong></span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}


                  {/* Signatures */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', textAlign: 'center', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #e2e8f0', fontSize: '11px' }}>
                    <div>
                      <div style={{ fontWeight: 600, color: '#475569' }}>Kasir / Petugas</div>
                      <div style={{ height: '40px' }} />
                      <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '2px', fontWeight: 700 }}>
                        {selectedSession.cashier?.displayName || 'Kasir'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, color: '#475569' }}>Supervisor Toko</div>
                      <div style={{ height: '40px' }} />
                      <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '2px', fontWeight: 700 }}>
                        {selectedSession.supervisorApprovedBy?.displayName || 'Supervisor'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, color: '#475569' }}>Finance &amp; Audit</div>
                      <div style={{ height: '40px' }} />
                      <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '2px', fontWeight: 700 }}>
                        (................................)
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Actions Footer */}
              <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  💡 Mode Aktif: <strong>
                    {reportContentType === 'SUMMARY'
                      ? 'Z-Report (Rekonsiliasi Kas)'
                      : reportContentType === 'ITEM_SALES'
                      ? 'Rekapitulasi Totalan Per Item Produk'
                      : 'Buku Rincian Struk & Item Transaksi'}
                  </strong> • Kertas: <strong>{printFormat === 'THERMAL' ? 'Struk Kasir (Thermal 80mm)' : 'Dokumen Resmi (A4)'}</strong>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handlePrint('THERMAL')}
                    style={{ fontWeight: 700 }}
                  >
                    🧾 {locale === 'id' ? 'Cetak Struk Thermal' : 'Print Thermal'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handlePrint('A4')}
                    style={{ fontWeight: 700 }}
                  >
                    📄 {locale === 'id' ? 'Cetak Dokumen A4' : 'Print A4'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setXReportModalOpen(false)}
                  >
                    {locale === 'id' ? 'Tutup' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalPortal>

      {/* Close Session Modal */}
      <ModalPortal isOpen={closeModalOpen && !!sessionToClose} onClose={() => setCloseModalOpen(false)}>
        {sessionToClose && (
          <div className="modal-card" style={{ maxWidth: '560px', width: '94vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontSize: '22px', background: 'rgba(239,68,68,0.1)', padding: '6px 10px', borderRadius: '8px' }}>🔒</div>
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>{locale === 'id' ? 'Tutup Shift Kasir (Z-Report)' : 'Close Cashier Shift (Z-Report)'}</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>#{sessionToClose.sessionNumber} • {sessionToClose.register?.name || 'POS Register'}</p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCloseModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleSubmitCloseSession} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Modal Awal:' : 'Opening Float:'}</span><strong>{formatCurrency(modalFloat)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Penjualan Tunai (+):' : 'Cash Sales (+):'}</span><strong style={{ color: 'var(--color-success)' }}>+{formatCurrency(modalCashSales)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Kas Masuk / Keluar:' : 'Cash In / Out:'}</span><strong>+{formatCurrency(modalCashIn)} / -{formatCurrency(modalCashOut)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 800, borderTop: '1px dashed var(--border-subtle)', paddingTop: '6px', marginTop: '2px' }}>
                  <span>{locale === 'id' ? 'Ekspektasi Kas:' : 'Expected Cash:'}</span>
                  <span style={{ color: 'var(--brand-ocean)', fontSize: '16px', fontFamily: 'var(--font-mono)' }}>{formatCurrency(expectedCash)}</span>
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Hitung Kas Fisik di Laci (Counted Cash)' : 'Physical Cash Count'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                <input type="number" className="form-input" style={{ height: '48px', fontSize: '20px', fontWeight: 800, fontFamily: 'var(--font-mono)' }} value={actualEndingCash} onChange={(e) => setActualEndingCash(e.target.value)} placeholder="0" required min="0" autoFocus />
              </div>

              {actualEndingCash !== '' && (
                <div style={{ padding: '10px 14px', borderRadius: '8px', border: `1px solid ${closeDiscrepancy === 0 ? 'rgba(34,197,94,0.4)' : closeDiscrepancy > 0 ? 'rgba(234,179,8,0.4)' : 'rgba(239,68,68,0.4)'}`, background: `${closeDiscrepancy === 0 ? 'rgba(34,197,94,0.08)' : closeDiscrepancy > 0 ? 'rgba(234,179,8,0.08)' : 'rgba(239,68,68,0.08)'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>{closeDiscrepancy === 0 ? `✓ ${locale === 'id' ? 'Kas Seimbang' : 'Cash Balanced'}` : closeDiscrepancy > 0 ? `⚠️ ${locale === 'id' ? 'Kas Lebih (Surplus)' : 'Cash Surplus'}` : `❌ ${locale === 'id' ? 'Kas Kurang (Shortage)' : 'Cash Shortage'}`}</span>
                  <span style={{ fontSize: '15px', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{closeDiscrepancy === 0 ? 'Rp 0' : `${closeDiscrepancy > 0 ? '+' : ''}${formatCurrency(closeDiscrepancy)}`}</span>
                </div>
              )}

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Pilih Supervisor / Otorisator' : 'Supervisor / Authorizer'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                <select className="form-input" style={{ height: '40px', fontSize: '13px' }} value={supervisorUserId} onChange={(e) => setSupervisorUserId(e.target.value)} required>
                  <option value="">-- {locale === 'id' ? 'Pilih Supervisor yang Otorisasi' : 'Select Authorizing Supervisor'} --</option>
                  {supervisors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName} ({s.roles?.join(', ') || 'Supervisor'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', margin: 0 }}>{locale === 'id' ? 'PIN Supervisor' : 'Supervisor PIN'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                </div>
                <input type="password" className="form-input" style={{ height: '40px', fontSize: '14px', letterSpacing: '3px' }} value={supervisorPin} onChange={(e) => setSupervisorPin(e.target.value)} placeholder="••••" required />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Catatan Penutupan (Opsional)' : 'Closing Notes (Optional)'}</label>
                <input type="text" className="form-input" style={{ height: '38px', fontSize: '13px' }} value={closingNotes} onChange={(e) => setClosingNotes(e.target.value)} placeholder={locale === 'id' ? 'Contoh: Kas disetor ke brankas...' : 'E.g.: Cash deposited to safe...'} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCloseModalOpen(false)}>{t('common.cancel')}</button>
                <button type="submit" className="btn btn-primary" disabled={closingInProgress || actualEndingCash === ''} style={{ fontWeight: 800 }}>
                  {closingInProgress ? (locale === 'id' ? 'Menutup Shift...' : 'Closing Shift...') : `🔒 ${locale === 'id' ? 'Tutup Shift & Terbitkan Z-Report' : 'Close Shift & Issue Z-Report'}`}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>

      {/* Cash Adjust Modal */}
      <ModalPortal isOpen={cashAdjustModalOpen && !!sessionToAdjust} onClose={() => setCashAdjustModalOpen(false)}>
        {sessionToAdjust && (
          <div className="modal-card" style={{ maxWidth: '440px', width: '94vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontSize: '22px', background: 'rgba(37,141,203,0.1)', padding: '6px 10px', borderRadius: '8px' }}>💰</div>
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>{locale === 'id' ? 'Penyesuaian Kas Laci' : 'Cash Drawer Adjustment'}</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>#{sessionToAdjust.sessionNumber} • {sessionToAdjust.register?.name || 'Register'}</p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCashAdjustModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleSubmitCashAdjust} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button type="button" className={`btn ${adjustType === 'CASH_IN' ? 'btn-primary' : 'btn-secondary'}`} style={{ fontWeight: 700 }} onClick={() => setAdjustType('CASH_IN')}>📥 {t('pos.cashIn')}</button>
                <button type="button" className={`btn ${adjustType === 'CASH_OUT' ? 'btn-primary' : 'btn-secondary'}`} style={{ fontWeight: 700 }} onClick={() => setAdjustType('CASH_OUT')}>📤 {t('pos.cashOut')}</button>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Nominal Kas (Rp)' : 'Amount (Rp)'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                <input type="number" className="form-input" style={{ height: '44px', fontSize: '17px', fontWeight: 700, fontFamily: 'var(--font-mono)' }} value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} placeholder="0" min="1" step="1000" required autoFocus />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Keperluan / Alasan' : 'Reason / Notes'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                <input type="text" className="form-input" style={{ height: '38px', fontSize: '13px' }} value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder={adjustType === 'CASH_IN' ? (locale === 'id' ? 'Contoh: Tambah modal kembalian' : 'E.g.: Add change denominations') : (locale === 'id' ? 'Contoh: Beli galon air / operasional' : 'E.g.: Store operational expenses')} required />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCashAdjustModalOpen(false)}>{t('common.cancel')}</button>
                <button type="submit" className="btn btn-primary" disabled={adjustInProgress} style={{ fontWeight: 700 }}>
                  {adjustInProgress ? (locale === 'id' ? 'Menyimpan...' : 'Saving...') : (locale === 'id' ? 'Simpan Penyesuaian' : 'Save Adjustment')}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>

      {/* Open Session Modal */}
      {openModalOpen && (
        <ModalPortal isOpen={openModalOpen} onClose={() => setOpenModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '520px', width: '94vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontSize: '24px', background: 'rgba(234,179,8,0.12)', padding: '6px 10px', borderRadius: '8px' }}>⚡</div>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>{locale === 'id' ? 'Buka Shift Baru Kasir POS' : 'Open New Cashier Shift'}</h2>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>{locale === 'id' ? 'Pilih register & gudang, lalu tentukan modal awal' : 'Select register & warehouse, then set opening float'}</p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenModalOpen(false)}>✕</button>
            </div>

            {(() => {
              const curOutlet = outletsData.find((o) => o.id === (activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : openForm.outletId)) || outletsData[0];
              const whs = curOutlet?.warehouses || [];
              const selWhs = whs.filter((w: any) => w.isSalesWarehouse);
              const selRegs = (curOutlet?.registers || []).filter((r: any) => r.status === 'ACTIVE' || !r.status);
              const isOutletNonActive = curOutlet?.status && curOutlet?.status !== 'ACTIVE';

              const statusNames: Record<string, string> = {
                RENOVATION: locale === 'id' ? '🚧 Renovasi' : '🚧 Renovation',
                TEMPORARILY_CLOSED: locale === 'id' ? '⛔ Tutup Sementara' : '⛔ Temp. Closed',
                COMING_SOON: locale === 'id' ? '✨ Segera Hadir' : '✨ Coming Soon',
                INACTIVE: locale === 'id' ? '📦 Diarsipkan' : '📦 Archived',
              };

              return (
                <form onSubmit={handleOpenSessionSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{
                    background: isOutletNonActive ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-canvas)',
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    border: isOutletNonActive ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.4px' }}>{locale === 'id' ? 'Outlet Toko (Mengikuti Header)' : 'Store Outlet (Locked to Header)'}</div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>🏪 {curOutlet?.name || activeOutlet?.name || 'Outlet'} <span style={{ fontSize: '12px', color: 'var(--text-subtle)', fontWeight: 500 }}>({curOutlet?.code || '-'})</span></div>
                    </div>
                    {isOutletNonActive ? (
                      <span className="badge badge-danger" style={{ fontSize: '11px', padding: '4px 10px', fontWeight: 700 }}>
                        {statusNames[curOutlet.status] || curOutlet.status}
                      </span>
                    ) : (
                      <span className="badge badge-primary" style={{ fontSize: '11px', padding: '3px 8px' }}>🔒 {locale === 'id' ? 'Otomatis' : 'Auto'}</span>
                    )}
                  </div>

                  {isOutletNonActive && (
                    <div
                      style={{
                        background: 'rgba(239, 68, 68, 0.12)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#dc2626',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <span>⚠️</span>
                      <span>
                        {locale === 'id'
                          ? `Outlet ini sedang berstatus "${statusNames[curOutlet.status] || curOutlet.status}". Sesi kasir tidak dapat dibuka.`
                          : `This outlet is currently "${statusNames[curOutlet.status] || curOutlet.status}". POS session cannot be opened.`}
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Pilih Mesin Register' : 'Select Register'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                      <select className="form-select" value={openForm.registerId} onChange={(e) => setOpenForm({ ...openForm, registerId: e.target.value })} required disabled={isOutletNonActive} style={{ height: '40px' }}>
                        <option value="">-- {locale === 'id' ? 'Pilih Register' : 'Select Register'} --</option>
                        {selRegs.map((r: any) => {
                          const activeSess = activeSessions.find((s) => s.registerId === r.id);
                          const isOccupied = !!activeSess;
                          const occupiedName = activeSess?.cashier?.displayName || activeSess?.cashier?.email || (locale === 'id' ? 'Kasir Lain' : 'Other Cashier');
                          return (
                            <option key={r.id} value={r.id} disabled={isOccupied}>
                              🖥️ {r.name} ({r.code}) {isOccupied ? `— ⚠️ Sedang Digunakan (${occupiedName})` : `— ✅ ${locale === 'id' ? 'Tersedia' : 'Available'}`}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Pilih Gudang Stok' : 'Select Warehouse'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                      <select className="form-select" value={openForm.warehouseId} onChange={(e) => setOpenForm({ ...openForm, warehouseId: e.target.value })} required disabled={isOutletNonActive} style={{ height: '40px' }}>
                        <option value="">-- {locale === 'id' ? 'Pilih Gudang' : 'Select Warehouse'} --</option>
                        {selWhs.map((w: any) => <option key={w.id} value={w.id}>📦 {w.name} {w.isSalesWarehouse ? '✓' : ''} {w.isDefault ? '⭐' : ''}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="form-group" style={{ margin: 0, background: 'var(--bg-canvas)', padding: '14px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '13px', marginBottom: '6px' }}>{locale === 'id' ? 'Modal Awal Kas (Opening Float)' : 'Opening Cash Float'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                    <input type="number" className="form-input" min="0" step="1000" value={openForm.openingCashFloat} onChange={(e) => setOpenForm({ ...openForm, openingCashFloat: Number(e.target.value) })} required disabled={isOutletNonActive} style={{ height: '44px', fontSize: '18px', fontWeight: 700, fontFamily: 'var(--font-mono)' }} />
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                      {[0, 50000, 100000, 200000, 500000, 1000000].map((amt) => (
                        <button key={amt} type="button" disabled={isOutletNonActive} className={`btn btn-sm ${openForm.openingCashFloat === amt ? 'btn-primary' : 'btn-secondary'}`} style={{ padding: '4px 10px', fontSize: '11px', fontWeight: openForm.openingCashFloat === amt ? 700 : 500 }} onClick={() => setOpenForm({ ...openForm, openingCashFloat: amt })}>
                          {amt === 0 ? 'Rp 0' : `Rp ${amt.toLocaleString('id-ID')}`}
                        </button>
                      ))}
                    </div>
                    <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '8px 0 0' }}>💡 {locale === 'id' ? 'Uang kembalian awal di laci kasir.' : 'Initial change float in the cash drawer.'}</p>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '4px' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setOpenModalOpen(false)}>{t('common.cancel')}</button>
                    <button type="submit" className="btn btn-primary" disabled={openingInProgress || isOutletNonActive} style={{ padding: '8px 20px', fontWeight: 700 }}>
                      {openingInProgress ? (locale === 'id' ? 'Membuka Shift...' : 'Opening Shift...') : isOutletNonActive ? (locale === 'id' ? 'Outlet Tidak Aktif' : 'Outlet Inactive') : `⚡ ${locale === 'id' ? 'Buka Shift Kasir' : 'Open Cashier Shift'}`}
                    </button>
                  </div>
                </form>
              );
            })()}
          </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* INTERACTIVE SESSION ORDERS EXPLORER MODAL (BUKAN REPORT CETAK)          */}
      {/* ========================================================================= */}
      <ModalPortal isOpen={orderDetailModalOpen && !!orderDetailSession} onClose={() => setOrderDetailModalOpen(false)}>
        {orderDetailSession && (
          <div className="modal-card" style={{ maxWidth: '1000px', width: '96vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ fontSize: '26px', background: 'rgba(37,141,203,0.12)', padding: '8px 12px', borderRadius: '10px', color: 'var(--brand-ocean)' }}>
                  📦
                </div>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>{locale === 'id' ? 'Daftar & Detail Order Sesi' : 'Session Orders & Items'} #{orderDetailSession.sessionNumber}</span>
                    <span className={`badge ${orderDetailSession.status === 'CLOSED' ? 'badge-neutral' : 'badge-success'}`} style={{ fontSize: '11px' }}>
                      {orderDetailSession.status === 'CLOSED' ? (locale === 'id' ? '🔒 Shift Ditutup' : 'Closed') : (locale === 'id' ? '🟢 Shift Aktif' : 'Active')}
                    </span>
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    🏪 {orderDetailSession.outlet?.name || '-'} • 🖥️ {orderDetailSession.register?.name || 'POS'} • 👤 Kasir: <strong>{orderDetailSession.cashier?.displayName || orderDetailSession.cashier?.email || '-'}</strong>
                  </p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOrderDetailModalOpen(false)}>✕</button>
            </div>

            {/* Content */}
            {orderDetailLoading ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '28px', animation: 'spin 1s linear infinite', display: 'inline-block' }}>⏳</div>
                <div style={{ marginTop: '12px', fontSize: '14px' }}>{locale === 'id' ? 'Memuat seluruh transaksi dan item order...' : 'Loading session transactions & lines...'}</div>
              </div>
            ) : !orderDetailData ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Data transaksi tidak ditemukan.' : 'No transactions found.'}</div>
            ) : (() => {
              const txList: any[] = orderDetailData.transactions || [];
              const totalOrders = txList.length;
              const totalVolume = txList.reduce((acc, t) => acc + (t.totalQty || 0), 0);
              const totalNet = orderDetailData.salesSummary?.totalNetSales || orderDetailData.totalSales || txList.reduce((acc, t) => acc + (t.totalAmount || 0), 0);
              const totalDisc = orderDetailData.salesSummary?.totalDiscounts || 0;

              const filteredTxs = txList.filter((tx) => {
                if (!orderSearchQuery) return true;
                const q = orderSearchQuery.toLowerCase();
                const orderNoMatch = tx.orderNumber?.toLowerCase().includes(q);
                const custMatch = tx.customerName?.toLowerCase().includes(q);
                const payMatch = tx.paymentMethodStr?.toLowerCase().includes(q);
                const lineMatch = (tx.lines || []).some((l: any) => l.productName?.toLowerCase().includes(q) || l.productSku?.toLowerCase().includes(q));
                return orderNoMatch || custMatch || payMatch || lineMatch;
              });

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', overflowY: 'auto', flex: 1, paddingRight: '4px' }}>
                  {/* KPI Strip */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '10px 14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {isId ? 'TOTAL STRUK / NOTA' : 'TOTAL RECEIPTS'}
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px' }}>
                        {totalOrders} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>{isId ? 'Transaksi' : 'Orders'}</span>
                      </div>
                    </div>
                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '10px 14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {isId ? 'VOLUME ITEM TERJUAL' : 'ITEMS SOLD VOLUME'}
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--brand-ocean)', marginTop: '2px' }}>
                        {totalVolume} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Pcs</span>
                      </div>
                    </div>
                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '10px 14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {isId ? 'TOTAL DISKON DIBERIKAN' : 'TOTAL DISCOUNTS GIVEN'}
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-warning)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                        {totalDisc > 0 ? `-${formatCurrency(totalDisc)}` : 'Rp 0'}
                      </div>
                    </div>
                    <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '10px 14px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {isId ? 'TOTAL OMZET BERSIH' : 'TOTAL NET REVENUE'}
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-success)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                        {formatCurrency(totalNet)}
                      </div>
                    </div>
                  </div>

                  {/* Toolbar Search & Bulk Actions */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '220px' }}>
                      <input
                        type="text"
                        className="form-input"
                        style={{ height: '36px', fontSize: '12px' }}
                        placeholder={locale === 'id' ? '🔍 Cari no. order, pelanggan, nama produk, SKU, metode bayar...' : '🔍 Search order#, customer, product, SKU...'}
                        value={orderSearchQuery}
                        onChange={(e) => setOrderSearchQuery(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => setExpandedOrderIds(filteredTxs.map((t) => t.id || t.orderNumber))}
                      >
                        📂 {locale === 'id' ? 'Buka Semua Rincian' : 'Expand All'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setExpandedOrderIds([])}
                      >
                        📁 {locale === 'id' ? 'Tutup Rincian' : 'Collapse All'}
                      </button>
                    </div>
                  </div>

                  {/* Orders List Accordion */}
                  {filteredTxs.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px', background: 'var(--bg-canvas)', borderRadius: '8px', color: 'var(--text-muted)' }}>
                      <div style={{ fontSize: '30px', marginBottom: '8px' }}>🔍</div>
                      <div>{locale === 'id' ? 'Tidak ada transaksi yang cocok dengan pencarian.' : 'No matching transactions.'}</div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {filteredTxs.map((tx: any, idx: number) => {
                        const txKey = tx.id || tx.orderNumber;
                        const isExpanded = expandedOrderIds.includes(txKey);
                        const toggleExpand = () => {
                          setExpandedOrderIds((prev) =>
                            prev.includes(txKey) ? prev.filter((k) => k !== txKey) : [...prev, txKey]
                          );
                        };

                        return (
                          <div key={idx} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden', transition: 'border-color 0.2s' }}>
                            {/* Order Card Header */}
                            <div
                              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', background: isExpanded ? 'rgba(37,141,203,0.05)' : 'var(--bg-canvas)', cursor: 'pointer', userSelect: 'none', borderBottom: isExpanded ? '1px solid var(--border-subtle)' : 'none', flexWrap: 'wrap', gap: '8px' }}
                              onClick={toggleExpand}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{isExpanded ? '▼' : '▶'}</span>
                                <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                                  #{idx + 1} {tx.orderNumber}
                                </strong>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  ⏱️ {fmtDateTime(tx.createdAt)}
                                </span>
                                <span style={{ fontSize: '11px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', padding: '2px 8px', borderRadius: '12px' }}>
                                  👤 {tx.customerName || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}
                                </span>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                                  💳 {tx.paymentMethodStr || 'CASH'}
                                </span>
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                  {tx.totalQty || (tx.lines || []).reduce((s: number, l: any) => s + (l.quantity || 0), 0)} Pcs ({(tx.lines || []).length} Item)
                                </span>
                                <strong style={{ color: 'var(--color-success)', fontFamily: 'var(--font-mono)', fontSize: '14px' }}>
                                  {formatCurrency(tx.totalAmount)}
                                </strong>
                              </div>
                            </div>

                            {/* Order Lines Table (When expanded) */}
                            {isExpanded && (
                              <div style={{ padding: '12px 14px', background: 'var(--bg-surface)' }}>
                                <table className="data-table" style={{ fontSize: '12px', width: '100%' }}>
                                  <thead>
                                    <tr>
                                      <th style={{ width: '30px' }}>#</th>
                                      <th>{locale === 'id' ? 'Nama Produk & SKU' : 'Product & SKU'}</th>
                                      <th style={{ width: '90px', textAlign: 'center' }}>Qty</th>
                                      <th style={{ width: '120px', textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                                      <th style={{ width: '100px', textAlign: 'right' }}>{locale === 'id' ? 'Diskon Item' : 'Discount'}</th>
                                      <th style={{ width: '130px', textAlign: 'right' }}>Subtotal</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(tx.lines || []).length === 0 ? (
                                      <tr><td colSpan={6} style={{ textAlign: 'center', padding: '10px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Tidak ada rincian item' : 'No items recorded'}</td></tr>
                                    ) : (
                                      tx.lines.map((line: any, lIdx: number) => (
                                        <tr key={lIdx}>
                                          <td style={{ color: 'var(--text-muted)' }}>{lIdx + 1}</td>
                                          <td>
                                            <div style={{ fontWeight: 600 }}>{line.productName}</div>
                                            {line.productSku && line.productSku !== '-' && (
                                              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                                SKU: {line.productSku}
                                              </div>
                                            )}
                                          </td>
                                          <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--brand-ocean)' }}>
                                            {line.quantity} {line.uomName || 'Pcs'}
                                          </td>
                                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                                            {formatCurrency(line.unitPrice)}
                                          </td>
                                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', color: line.discountAmount > 0 ? 'var(--color-warning)' : 'var(--text-muted)' }}>
                                            {line.discountAmount > 0 ? `-${formatCurrency(line.discountAmount)}` : '-'}
                                          </td>
                                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-success)' }}>
                                            {formatCurrency(line.subtotal)}
                                          </td>
                                        </tr>
                                      ))
                                    )}
                                  </tbody>
                                </table>

                                {/* Order Footer summary */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px dashed var(--border-subtle)', paddingTop: '8px', marginTop: '8px', fontSize: '12px' }}>
                                  <div style={{ color: 'var(--text-muted)' }}>
                                    👤 Kasir: <strong>{tx.cashierName || orderDetailSession.cashier?.displayName || '-'}</strong>
                                  </div>
                                  <div style={{ display: 'flex', gap: '16px' }}>
                                    {tx.discountAmount > 0 && (
                                      <span style={{ color: 'var(--color-warning)' }}>
                                        Diskon Order: -{formatCurrency(tx.discountAmount)}
                                      </span>
                                    )}
                                    <span>
                                      Total Order: <strong style={{ color: 'var(--color-success)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{formatCurrency(tx.totalAmount)}</strong>
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', marginTop: '14px' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                💡 Klik salah satu baris order untuk melihat atau menutup rincian item belanja.
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setOrderDetailModalOpen(false)}>
                {locale === 'id' ? 'Tutup Rincian' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

