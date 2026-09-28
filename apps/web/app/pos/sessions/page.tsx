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
  const { activeOutlet } = useAuth();
  const { locale, t } = useI18n();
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

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [sessionToClose, setSessionToClose] = useState<PosSessionSummary | null>(null);
  const [actualEndingCash, setActualEndingCash] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closingInProgress, setClosingInProgress] = useState(false);

  const [cashAdjustModalOpen, setCashAdjustModalOpen] = useState(false);
  const [sessionToAdjust, setSessionToAdjust] = useState<PosSessionSummary | null>(null);
  const [adjustType, setAdjustType] = useState<'CASH_IN' | 'CASH_OUT'>('CASH_IN');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustInProgress, setAdjustInProgress] = useState(false);

  const formatCurrency = (val: number | undefined | null) =>
    new Intl.NumberFormat(locale === 'id' ? 'id-ID' : 'en-US', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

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

      const [activeRes, closedRes, outletsRes] = await Promise.all([
        api.get<PosSessionSummary[]>(activeUrl).catch(() => []),
        api.get<PosSessionSummary[]>(closedUrl).catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        setActiveSessions(Array.isArray(activeRes) ? activeRes : []);
        setClosedSessions(Array.isArray(closedRes) ? closedRes : []);

        const outList = Array.isArray(outletsRes) ? outletsRes : [];
        setOutletsData(outList);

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

    const whs = outletObj.warehouses || [];
    let whId = openForm.warehouseId;
    if (!whs.some((w: any) => w.id === whId)) { const sw = whs.find((w: any) => w.isSalesWarehouse) || whs[0]; whId = sw?.id || ''; }
    if (!whId) { showToast('error', `${outletObj.name}: ${locale === 'id' ? 'Tidak ada gudang aktif' : 'No active warehouse'}`); return; }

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
    setSelectedSession(session); setReportModalType(type);
    try { const summary = await api.get<any>(`/pos/sessions/${session.id}/summary`); setXReportData(summary); setXReportModalOpen(true); }
    catch (err: any) { showToast('error', err.message || (locale === 'id' ? 'Gagal memuat laporan' : 'Failed to load report')); }
  };

  const handleOpenCloseModal = async (session: PosSessionSummary) => {
    setSessionToClose(session); setActualEndingCash(''); setSupervisorPin(''); setClosingNotes('');
    try { const summary = await api.get<any>(`/pos/sessions/${session.id}/summary`); setXReportData(summary); setCloseModalOpen(true); }
    catch (err: any) { showToast('error', err.message || (locale === 'id' ? 'Gagal memuat data kas' : 'Failed to load cash data')); }
  };

  const handleSubmitCloseSession = async (e: React.FormEvent) => {
    e.preventDefault(); if (!sessionToClose) return;
    setClosingInProgress(true);
    try {
      const endingCashVal = parseFloat(actualEndingCash) || 0;
      await api.post(`/pos/sessions/${sessionToClose.id}/close`, { closingCashActual: endingCashVal, actualEndingBalance: endingCashVal, supervisorPin: supervisorPin.trim(), closingNotes: closingNotes.trim() });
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
                <th>{t('sessions.sessionNo')}</th><th>{t('sessions.cashier')}</th><th>{t('sessions.register')}</th>
                <th>{locale === 'id' ? 'Outlet & Gudang' : 'Outlet & Warehouse'}</th><th>{t('sessions.openedAt')}</th>
                <th>{t('sessions.openingFloat')}</th><th>{locale === 'id' ? 'Omzet Shift' : 'Shift Sales'}</th>
                <th>{t('common.status')}</th><th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
              </tr>
            ) : (
              <tr>
                <th>{t('sessions.sessionNo')}</th><th>{t('sessions.cashier')}</th><th>{locale === 'id' ? 'Register & Outlet' : 'Register & Outlet'}</th>
                <th>{t('sessions.closedAt')}</th><th>{t('sessions.openingFloat')}</th><th>{locale === 'id' ? 'Total Omzet' : 'Total Sales'}</th>
                <th>{t('sessions.actualEndingCash')}</th><th>{t('sessions.cashDifference')}</th>
                <th>{t('common.status')}</th><th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Laporan' : 'Report'}</th>
              </tr>
            )}
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={activeTab === 'ACTIVE' ? 9 : 10} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                <div style={{ display: 'inline-block', animation: 'spin 1s linear infinite', fontSize: '22px' }}>⏳</div>
                <div style={{ marginTop: '10px', fontSize: '13px' }}>{t('common.loading')}</div>
              </td></tr>
            ) : activeTab === 'ACTIVE' ? (
              filteredList.length === 0 ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '56px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '40px', marginBottom: '12px' }}>🍃</div>
                  <div style={{ fontWeight: 700, fontSize: '15px', marginBottom: '6px' }}>{locale === 'id' ? 'Tidak Ada Shift Kasir Aktif' : 'No Active Cashier Shifts'}</div>
                  <div style={{ fontSize: '12px' }}>{locale === 'id' ? 'Klik "Buka Shift Baru" untuk memulai.' : 'Click "Open New Shift" to get started.'}</div>
                </td></tr>
              ) : paginatedList.map((s) => (
                <tr key={s.id}>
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
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{s.totalTransactions ?? (s as any)._count?.salesOrders ?? 0} {locale === 'id' ? 'Nota' : 'Receipts'}</div>
                  </td>
                  <td><span className="badge badge-success" style={{ fontSize: '11px' }}>🟢 {locale === 'id' ? 'AKTIF' : 'ACTIVE'}</span></td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '5px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <Link href="/pos" className="btn btn-primary btn-xs">POS</Link>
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
                <tr><td colSpan={10} style={{ textAlign: 'center', padding: '56px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '40px', marginBottom: '12px' }}>📂</div>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{locale === 'id' ? 'Belum Ada Riwayat Shift Ditutup' : 'No Closed Shift Records'}</div>
                </td></tr>
              ) : paginatedList.map((s) => {
                const closingCash = s.closingBalance ?? s.closingCashActual ?? 0;
                const expCalc = s.expectedBalance ?? s.closingCashExpected ?? 0;
                const diff = s.discrepancy ?? s.cashDifference ?? (closingCash - expCalc);
                return (
                  <tr key={s.id}>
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
                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: '13px' }}>{formatCurrency(s.totalSales || 0)}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '13px' }}>{formatCurrency(closingCash)}</td>
                    <td>
                      {diff === 0 ? <span className="badge badge-success">✓ {locale === 'id' ? 'Sesuai' : 'Balanced'}</span>
                        : diff > 0 ? <span className="badge badge-warning">+{formatCurrency(diff)} ({locale === 'id' ? 'Lebih' : 'Surplus'})</span>
                        : <span className="badge badge-danger">{formatCurrency(diff)} ({locale === 'id' ? 'Kurang' : 'Short'})</span>}
                    </td>
                    <td><span className="badge badge-neutral">🔒 {locale === 'id' ? 'DITUTUP' : 'CLOSED'}</span></td>
                    <td style={{ textAlign: 'right' }}><button type="button" className="btn btn-secondary btn-xs" onClick={() => handleOpenReportModal(s, 'Z_REPORT')}>📄 Z-Report</button></td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={currentPage} totalItems={filteredList.length} pageSize={pageSize} onPageChange={setCurrentPage} onPageSizeChange={setPageSize} itemLabel={locale === 'id' ? 'sesi kasir' : 'cashier shifts'} />

      {/* X/Z Report Modal */}
      <ModalPortal isOpen={xReportModalOpen && !!selectedSession && !!xReportData} onClose={() => setXReportModalOpen(false)}>
        {selectedSession && xReportData && (
          <div className="modal-card" style={{ maxWidth: '820px', width: '96vw', padding: '24px', background: 'var(--bg-surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-xl)', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ fontSize: '26px', background: 'rgba(56,189,248,0.12)', padding: '8px 12px', borderRadius: '10px' }}>{reportModalType === 'X_REPORT' ? '📊' : '📜'}</div>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>{reportModalType === 'X_REPORT' ? (locale === 'id' ? 'X-Report — Shift Berjalan' : 'X-Report — Real-Time Shift') : (locale === 'id' ? 'Z-Report — Tutup Shift' : 'Z-Report — End of Shift')}</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>#{selectedSession.sessionNumber} • {selectedSession.outlet?.name || 'Store'} • {selectedSession.register?.name || 'POS'}</p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setXReportModalOpen(false)}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '16px', background: 'var(--bg-canvas)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('sessions.cashier')}:</span> <strong>{selectedSession.cashier?.displayName || selectedSession.cashier?.email || '-'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('sessions.warehouse')}:</span> <strong>{selectedSession.warehouse?.name || '-'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('sessions.openedAt')}:</span> <strong>{fmtDateTime(selectedSession.openedAt)}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('sessions.closedAt')}:</span> <strong>{selectedSession.closedAt ? fmtDateTime(selectedSession.closedAt) : (locale === 'id' ? 'Sedang Berjalan' : 'Running')}</strong></div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px' }}>📈 {locale === 'id' ? 'Ringkasan Penjualan' : 'Sales Summary'}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {[
                  { label: locale === 'id' ? 'PENJUALAN KOTOR' : 'GROSS SALES', val: xReportData?.salesSummary?.totalGrossSales || xReportData?.totalSales || 0, color: 'var(--text-main)' },
                  { label: locale === 'id' ? 'DISKON' : 'DISCOUNTS', val: -(xReportData?.salesSummary?.totalDiscounts || 0), color: 'var(--color-warning)' },
                  { label: locale === 'id' ? 'RETUR' : 'RETURNS', val: -(xReportData?.salesSummary?.totalRefunds || 0), color: 'var(--color-danger)' },
                  { label: locale === 'id' ? 'OMZET BERSIH' : 'NET SALES', val: xReportData?.salesSummary?.totalNetSales || xReportData?.totalSales || 0, color: 'var(--color-success)' },
                ].map((k, i) => (
                  <div key={i} style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '10px 12px' }}>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>{k.label}</div>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: k.color, marginTop: '3px', fontFamily: 'var(--font-mono)' }}>{k.val < 0 ? `-${formatCurrency(Math.abs(k.val))}` : formatCurrency(k.val)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px' }}>💳 {locale === 'id' ? 'Rincian Metode Pembayaran' : 'Payment Breakdown'}</div>
              <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden' }}>
                <table className="data-table" style={{ margin: 0 }}>
                  <thead><tr>
                    <th style={{ fontSize: '11px' }}>{locale === 'id' ? 'Metode' : 'Method'}</th><th style={{ fontSize: '11px' }}>{locale === 'id' ? 'Tipe' : 'Type'}</th>
                    <th style={{ fontSize: '11px', textAlign: 'right' }}>{locale === 'id' ? 'Diterima' : 'Received'}</th>
                    <th style={{ fontSize: '11px', textAlign: 'right' }}>{locale === 'id' ? 'Refund' : 'Refunded'}</th>
                    <th style={{ fontSize: '11px', textAlign: 'right' }}>{locale === 'id' ? 'Neto' : 'Net'}</th>
                  </tr></thead>
                  <tbody>
                    {(xReportData?.paymentBreakdown || []).length === 0 ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', padding: '16px', color: 'var(--text-muted)', fontSize: '12px' }}>{locale === 'id' ? 'Belum ada transaksi pembayaran' : 'No payments recorded'}</td></tr>
                    ) : xReportData.paymentBreakdown.map((pm: any, idx: number) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600, fontSize: '12px' }}>{pm.type === 'CASH' ? '💵' : pm.type === 'EWALLET' ? '📱' : '💳'} {pm.name}</td>
                        <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{pm.type}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{formatCurrency(pm.totalReceived)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--color-danger)' }}>{pm.totalRefunded > 0 ? `-${formatCurrency(pm.totalRefunded)}` : '-'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)' }}>{formatCurrency(pm.netAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Daftar Transaksi Penjualan Sesi */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800 }}>🧾 {locale === 'id' ? 'Daftar Transaksi Sesi' : 'Session Transactions'}</div>
                <span className="badge badge-secondary" style={{ fontSize: '11px', fontWeight: 700 }}>
                  {(xReportData?.transactions || []).length} {locale === 'id' ? 'Nota Transaksi' : 'Receipts'}
                </span>
              </div>
              <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden', maxHeight: '280px', overflowY: 'auto' }}>
                <table className="data-table" style={{ margin: 0, fontSize: '12px' }}>
                  <thead>
                    <tr style={{ position: 'sticky', top: 0, background: 'var(--bg-canvas)', zIndex: 1 }}>
                      <th style={{ fontSize: '11px', width: '32px' }}>#</th>
                      <th style={{ fontSize: '11px' }}>{locale === 'id' ? 'No. Order' : 'Order No.'}</th>
                      <th style={{ fontSize: '11px' }}>{locale === 'id' ? 'Waktu' : 'Time'}</th>
                      <th style={{ fontSize: '11px' }}>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                      <th style={{ fontSize: '11px', textAlign: 'center' }}>{locale === 'id' ? 'Item / Qty' : 'Items / Qty'}</th>
                      <th style={{ fontSize: '11px', textAlign: 'right' }}>{locale === 'id' ? 'Diskon' : 'Discount'}</th>
                      <th style={{ fontSize: '11px', textAlign: 'right' }}>{locale === 'id' ? 'Pajak' : 'Tax'}</th>
                      <th style={{ fontSize: '11px' }}>{locale === 'id' ? 'Metode Bayar' : 'Payment'}</th>
                      <th style={{ fontSize: '11px', textAlign: 'right' }}>{locale === 'id' ? 'Total' : 'Total'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(xReportData?.transactions || []).length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontSize: '12px' }}>
                          {locale === 'id' ? 'Belum ada transaksi penjualan pada sesi ini' : 'No sales transactions in this session yet'}
                        </td>
                      </tr>
                    ) : (
                      xReportData.transactions.map((tx: any, idx: number) => (
                        <tr key={tx.id || idx}>
                          <td style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{idx + 1}</td>
                          <td>
                            <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                              {tx.orderNumber}
                            </strong>
                          </td>
                          <td style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>
                            {fmtTime(tx.createdAt)}
                          </td>
                          <td style={{ fontSize: '11px', color: tx.customerName !== '-' ? 'var(--text-main)' : 'var(--text-muted)' }}>
                            {tx.customerName || '-'}
                          </td>
                          <td style={{ textAlign: 'center', fontSize: '11px' }}>
                            <span style={{ fontWeight: 600 }}>{tx.totalQty || 0}</span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '10px', marginLeft: '3px' }}>
                              ({tx.itemCount || 0} item)
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '11px', color: tx.discountAmount > 0 ? 'var(--color-warning)' : 'var(--text-muted)' }}>
                            {tx.discountAmount > 0 ? `-${formatCurrency(tx.discountAmount)}` : '-'}
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '11px', color: tx.taxAmount > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                            {tx.taxAmount > 0 ? formatCurrency(tx.taxAmount) : '-'}
                          </td>
                          <td style={{ fontSize: '11px' }}>
                            <span className="badge badge-secondary" style={{ fontSize: '10px', padding: '1px 6px' }}>
                              {tx.paymentMethodStr || '-'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '12px', color: 'var(--color-success)' }}>
                            {formatCurrency(tx.totalAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {(xReportData?.transactions || []).length > 0 && (
                    <tfoot>
                      <tr style={{ background: 'var(--bg-canvas)', fontWeight: 800 }}>
                        <td colSpan={4} style={{ textAlign: 'right', fontSize: '11px' }}>
                          {locale === 'id' ? 'TOTAL TRANSAKSI:' : 'TOTAL:'}
                        </td>
                        <td style={{ textAlign: 'center', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
                          {(xReportData.transactions || []).reduce((s: number, t: any) => s + (t.totalQty || 0), 0)} pcs
                        </td>
                        <td style={{ textAlign: 'right', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--color-warning)' }}>
                          {(xReportData.transactions || []).reduce((s: number, t: any) => s + (t.discountAmount || 0), 0) > 0 ? `-${formatCurrency((xReportData.transactions || []).reduce((s: number, t: any) => s + (t.discountAmount || 0), 0))}` : '-'}
                        </td>
                        <td style={{ textAlign: 'right', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
                          {formatCurrency((xReportData.transactions || []).reduce((s: number, t: any) => s + (t.taxAmount || 0), 0))}
                        </td>
                        <td></td>
                        <td style={{ textAlign: 'right', fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--color-success)', fontWeight: 800 }}>
                          {formatCurrency((xReportData.transactions || []).reduce((s: number, t: any) => s + (t.totalAmount || 0), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            <div style={{ background: 'rgba(37,141,203,0.05)', border: '1px solid rgba(37,141,203,0.2)', borderRadius: '8px', padding: '14px', marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '10px' }}>🗄️ {locale === 'id' ? 'Rekonsiliasi Kas Laci' : 'Cash Drawer Reconciliation'}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                {[
                  { label: locale === 'id' ? 'Modal Awal Kas:' : 'Opening Float:', val: modalFloat, sign: '' },
                  { label: locale === 'id' ? '(+) Penjualan Tunai:' : '(+) Cash Sales:', val: modalCashSales, sign: '+', color: 'var(--color-success)' },
                  { label: locale === 'id' ? '(+) Kas Masuk:' : '(+) Cash In:', val: modalCashIn, sign: '+' },
                  { label: locale === 'id' ? '(-) Kas Keluar:' : '(-) Cash Out:', val: modalCashOut, sign: '-', color: 'var(--color-danger)' },
                ].map((row: any, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{row.label}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: row.color }}>{row.sign}{formatCurrency(row.val)}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-subtle)', paddingTop: '6px', marginTop: '2px', fontWeight: 800, fontSize: '13px' }}>
                  <span>{locale === 'id' ? '(=) Ekspektasi Kas di Laci:' : '(=) Expected Cash in Drawer:'}</span>
                  <span style={{ color: 'var(--brand-ocean)', fontSize: '15px', fontFamily: 'var(--font-mono)' }}>{formatCurrency(expectedCash)}</span>
                </div>
                {selectedSession.status === 'CLOSED' && selectedSession.closingCashActual != null && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '6px', marginTop: '4px', fontSize: '13px' }}>
                      <span style={{ fontWeight: 700 }}>{locale === 'id' ? 'Kas Fisik Aktual:' : 'Actual Physical Cash:'}</span>
                      <span style={{ fontWeight: 800, fontSize: '15px', fontFamily: 'var(--font-mono)' }}>{formatCurrency(selectedSession.closingCashActual)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                      <span style={{ fontWeight: 700 }}>{locale === 'id' ? 'Selisih Kas:' : 'Cash Discrepancy:'}</span>
                      <span style={{ fontWeight: 800, fontFamily: 'var(--font-mono)', color: (selectedSession.cashDifference || 0) === 0 ? 'var(--color-success)' : (selectedSession.cashDifference || 0) > 0 ? 'var(--color-warning)' : 'var(--color-danger)' }}>
                        {(selectedSession.cashDifference || 0) === 0 ? (locale === 'id' ? 'Rp 0 (Sesuai)' : 'Rp 0 (Balanced)')
                          : `${(selectedSession.cashDifference || 0) > 0 ? '+' : ''}${formatCurrency(selectedSession.cashDifference)} (${(selectedSession.cashDifference || 0) > 0 ? (locale === 'id' ? 'Lebih' : 'Surplus') : (locale === 'id' ? 'Kurang' : 'Short')})`}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {selectedSession.status === 'CLOSED' && (selectedSession.closingNotes || selectedSession.supervisorApprovedBy) && (
              <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '12px' }}>
                {selectedSession.supervisorApprovedBy && <div style={{ marginBottom: '4px' }}><span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Supervisor:' : 'Supervisor:'}</span> <strong>{selectedSession.supervisorApprovedBy.displayName || selectedSession.supervisorApprovedBy.email}</strong></div>}
                {selectedSession.closingNotes && <div><span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Catatan:' : 'Notes:'}</span> <em>"{selectedSession.closingNotes}"</em></div>}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>🖨️ {reportModalType === 'X_REPORT' ? (locale === 'id' ? 'Cetak X-Report' : 'Print X-Report') : (locale === 'id' ? 'Cetak Z-Report' : 'Print Z-Report')}</button>
              <button type="button" className="btn btn-primary" onClick={() => setXReportModalOpen(false)}>{locale === 'id' ? 'Tutup' : 'Close'}</button>
            </div>
          </div>
        )}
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
              const salesWhs = whs.filter((w: any) => w.isSalesWarehouse);
              const selWhs = salesWhs.length > 0 ? salesWhs : whs;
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
                        {selRegs.map((r: any) => <option key={r.id} value={r.id}>🖥️ {r.name} ({r.code})</option>)}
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
    </div>
  );
}
